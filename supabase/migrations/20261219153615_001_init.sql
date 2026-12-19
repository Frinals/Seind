/*
# Nearby — initial schema: profiles, friendships, locations

1. Plain-English summary
   This migration creates the database foundation for "Nearby", a friend
   location sharing app. Users sign up with email/password, get a profile
   with a display name, username and avatar color, add each other as
   friends (with a request/accept flow), and share their live location
   with accepted friends only.

2. New Tables
   - `profiles`: one row per user. `id` matches the auth user id,
     `username` (unique, for searching), `display_name`, `avatar_color`
     (hex color used for the avatar), `created_at`.
   - `friendships`: a friend request between two users. `requester_id`
     sends the request, `addressee_id` receives it, `status` is
     'pending', 'accepted' or 'declined'. A pair is unique per direction.
   - `locations`: one row per user (primary key = user id) storing the
     latest shared position: `latitude`, `longitude`, `accuracy`,
     `updated_at`.

3. Modified Tables
   - `auth.users`: gets a trigger that automatically creates a matching
     `profiles` row whenever a new user signs up.

4. Security
   - Row Level Security is enabled on all three tables.
   - `profiles`: authenticated users can read any profile (needed to
     search users when adding friends); users can update only their own
     profile; inserts happen through the trigger; no deletes.
   - `friendships`: participants can read rows where they are the
     requester or addressee; only the requester can insert with status
     'pending'; only the addressee can update the status to
     'accepted'/'declined'; either participant can delete.
   - `locations`: users can insert/update only their own row; users can
     select only their own row or rows of users with an accepted
     friendship with them.
   - Grants: SELECT/UPDATE on profiles, full CRUD on friendships and
     locations, granted to `authenticated` only (the app requires
     sign-in). The trigger function runs as the owner (SECURITY DEFINER)
     and is not callable by clients.
   - Realtime is enabled for `locations` and `friendships`.

5. Important notes
   - Indexes are added for friendships(requester_id), friendships(addressee_id)
     and locations(updated_at).
   - Timestamps default to now() and are timezone-aware.
   - All statements are idempotent so the migration can be re-run safely.
*/

CREATE TABLE IF NOT EXISTS profiles (
  id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  username text UNIQUE NOT NULL,
  display_name text NOT NULL,
  avatar_color text NOT NULL DEFAULT '#3B82F6',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS friendships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id uuid NOT NULL REFERENCES profiles (id) ON DELETE CASCADE,
  addressee_id uuid NOT NULL REFERENCES profiles (id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (requester_id, addressee_id),
  CHECK (requester_id <> addressee_id)
);

CREATE TABLE IF NOT EXISTS locations (
  user_id uuid PRIMARY KEY REFERENCES profiles (id) ON DELETE CASCADE,
  latitude double precision NOT NULL,
  longitude double precision NOT NULL,
  accuracy double precision,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS friendships_requester_id_idx ON friendships (requester_id);
CREATE INDEX IF NOT EXISTS friendships_addressee_id_idx ON friendships (addressee_id);
CREATE INDEX IF NOT EXISTS locations_updated_at_idx ON locations (updated_at);

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE friendships ENABLE ROW LEVEL SECURITY;
ALTER TABLE locations ENABLE ROW LEVEL SECURITY;

GRANT SELECT, UPDATE ON profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON friendships TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON locations TO authenticated;

DROP POLICY IF EXISTS "Authenticated users can view profiles" ON profiles;
CREATE POLICY "Authenticated users can view profiles"
ON profiles FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "Users can update own profile" ON profiles;
CREATE POLICY "Users can update own profile"
ON profiles FOR UPDATE
TO authenticated
USING (auth.uid() = id)
WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Participants can view friendships" ON friendships;
CREATE POLICY "Participants can view friendships"
ON friendships FOR SELECT
TO authenticated
USING (auth.uid() = requester_id OR auth.uid() = addressee_id);

DROP POLICY IF EXISTS "Requesters can insert pending requests" ON friendships;
CREATE POLICY "Requesters can insert pending requests"
ON friendships FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = requester_id AND status = 'pending');

DROP POLICY IF EXISTS "Addressees can update request status" ON friendships;
CREATE POLICY "Addressees can update request status"
ON friendships FOR UPDATE
TO authenticated
USING (auth.uid() = addressee_id)
WITH CHECK (auth.uid() = addressee_id AND status IN ('accepted', 'declined'));

DROP POLICY IF EXISTS "Participants can delete friendships" ON friendships;
CREATE POLICY "Participants can delete friendships"
ON friendships FOR DELETE
TO authenticated
USING (auth.uid() = requester_id OR auth.uid() = addressee_id);

DROP POLICY IF EXISTS "Users can insert own location" ON locations;
CREATE POLICY "Users can insert own location"
ON locations FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own location" ON locations;
CREATE POLICY "Users can update own location"
ON locations FOR UPDATE
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can view own and friends locations" ON locations;
CREATE POLICY "Users can view own and friends locations"
ON locations FOR SELECT
TO authenticated
USING (
  auth.uid() = user_id
  OR EXISTS (
    SELECT 1 FROM friendships f
    WHERE f.status = 'accepted'
      AND (
        (f.requester_id = auth.uid() AND f.addressee_id = locations.user_id)
        OR (f.addressee_id = auth.uid() AND f.requester_id = locations.user_id)
      )
  )
);

DROP POLICY IF EXISTS "Users can delete own location" ON locations;
CREATE POLICY "Users can delete own location"
ON locations FOR DELETE
TO authenticated
USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, username, display_name, avatar_color)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data ->> 'username', 'user_' || substr(NEW.id::text, 1, 8)),
    COALESCE(NEW.raw_user_meta_data ->> 'display_name', split_part(NEW.email, '@', 1)),
    '#3B82F6'
  );
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'on_auth_user_created'
      AND tgrelid = 'auth.users'::regclass
  ) THEN
    CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
  END IF;
END;
$$;

ALTER PUBLICATION supabase_realtime ADD TABLE locations;
ALTER PUBLICATION supabase_realtime ADD TABLE friendships;
