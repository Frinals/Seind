/*
# Add profile search function for friend lookup

1. Plain-English summary
   Adds a database function the app calls to find people when adding
   friends. It matches a search term against usernames (partial match)
   or email addresses (exact match). Emails live in a protected system
   table that regular users cannot query directly, so this function runs
   with elevated permission but only returns safe profile fields
   (id, username, display_name, avatar_color) — never the email itself.

2. New Functions
   - `search_profiles(search text)`: returns up to 10 matching profiles,
     excluding the caller. Callable only by signed-in users.

3. Security
   - Function is SECURITY DEFINER (needs to read the protected users
     table for exact email match) but locks `search_path` and revokes
     EXECUTE from the public/anon roles; only signed-in users can call it.
   - Callers can never see email addresses through this function.
*/

CREATE OR REPLACE FUNCTION public.search_profiles(search text)
RETURNS TABLE (
  id uuid,
  username text,
  display_name text,
  avatar_color text
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.id, p.username, p.display_name, p.avatar_color
  FROM public.profiles p
  WHERE p.id <> auth.uid()
    AND (
      p.username ILIKE '%' || search || '%'
      OR p.id IN (
        SELECT u.id FROM auth.users u
        WHERE lower(u.email) = lower(search)
      )
    )
  ORDER BY p.username
  LIMIT 10;
$$;

REVOKE EXECUTE ON FUNCTION public.search_profiles(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_profiles(text) TO authenticated;
