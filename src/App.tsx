import { useCallback, useEffect, useRef, useState } from 'react';
import { Toaster } from './components/ui/sonner';
import { ThemeProvider } from './components/ThemeToggle';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { AuthScreen } from './components/AuthScreen';
import { ProfileSetup } from './components/ProfileSetup';
import { MapView } from './components/MapView';
import { FriendList } from './components/FriendList';
import { AddFriendModal } from './components/AddFriendModal';
import { BottomSheet } from './components/BottomSheet';
import { UserAvatar } from './components/UserAvatar';
import { ThemeToggle } from './components/ThemeToggle';
import { useGeolocation } from './hooks/useGeolocation';
import { useFriends } from './hooks/useFriends';
import { supabase } from './lib/supabase';
import { toast } from 'sonner';
import { Users, Share2, Share, ShieldOff, LogOut, Loader2, AlertCircle } from 'lucide-react';
import { Button } from './components/ui/button';

const UPSERT_INTERVAL_MS = 12000;
const SIGNIFICANT_MOVE_METERS = 50;

function haversineMeters(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) {
  const R = 6371000;
  const dLat = ((b.latitude - a.latitude) * Math.PI) / 180;
  const dLon = ((b.longitude - a.longitude) * Math.PI) / 180;
  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function AppRoutes() {
  const { session, profile, loading: authLoading } = useAuth();

  if (authLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-brand-500" />
      </div>
    );
  }

  if (!session) {
    return <AuthScreen onProfileCreated={() => undefined} />;
  }

  if (!profile) {
    const meta = session.user.user_metadata ?? {};
    return (
      <ProfileSetup
        userId={session.user.id}
        suggestedUsername={meta.username ?? `user_${session.user.id.slice(0, 6)}`}
        suggestedDisplayName={meta.display_name ?? ''}
        onComplete={() => window.location.reload()}
      />
    );
  }

  return <MainApp />;
}

function MainApp() {
  const { session, profile } = useAuth();
  const userId = session!.user.id;
  const { position, permission, errorMsg, request } = useGeolocation();
  const { friends, incoming, outgoing, loading: friendsLoading, error: friendsError, acceptRequest, declineRequest, removeFriend } = useFriends(userId);
  const [sharing, setSharing] = useState(false);
  const [recenterTarget, setRecenterTarget] = useState<{ latitude: number; longitude: number } | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const lastPushedRef = useRef<{ coords: { latitude: number; longitude: number }; at: number } | null>(null);
  const sharingRef = useRef(false);

  const pushLocation = useCallback(
    async (coords: { latitude: number; longitude: number; accuracy: number | null }) => {
      const { error } = await supabase
        .from('locations')
        .upsert(
          {
            user_id: userId,
            latitude: coords.latitude,
            longitude: coords.longitude,
            accuracy: coords.accuracy,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id' }
        );
      if (error) {
        console.error('Failed to share location', error);
        toast.error('Could not update your location. Retrying soon…');
      } else {
        lastPushedRef.current = { coords, at: Date.now() };
      }
    },
    [userId]
  );

  useEffect(() => {
    sharingRef.current = sharing;
    if (!sharing) {
      lastPushedRef.current = null;
      return;
    }
    if (permission === 'idle') {
      request();
    }
  }, [sharing, permission, request]);

  useEffect(() => {
    if (!sharing || !position) return;

    const last = lastPushedRef.current;
    const movedEnough =
      !last || haversineMeters(last.coords, position) > SIGNIFICANT_MOVE_METERS;
    const stale = !last || Date.now() - last.at > UPSERT_INTERVAL_MS;
    if (movedEnough || stale) {
      pushLocation(position);
    }
  }, [sharing, position, pushLocation]);

  useEffect(() => {
    if (!sharing) return;
    const id = window.setInterval(() => {
      if (position && sharingRef.current) {
        pushLocation(position);
      }
    }, UPSERT_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [sharing, position, pushLocation]);

  const handleSignOut = async () => {
    await supabase.auth.signOut();
  };

  const handleRemoveFriend = async (friendshipId: string, name: string) => {
    if (!window.confirm(`Remove ${name} from your friends?`)) return;
    await removeFriend(friendshipId);
  };

  const centerOnFriend = (friend: { location: { latitude: number; longitude: number } | null }) => {
    if (!friend.location) return;
    setRecenterTarget({ ...friend.location });
    setSheetOpen(false);
  };

  if (!profile) return null;

  const friendsWithLocations = friends
    .filter((f) => f.location)
    .map((f) => ({ profile: f.profile, location: f.location! }));

  const permissionNotice =
    permission === 'denied' || permission === 'unavailable' ? errorMsg : null;

  return (
    <div className="relative h-dvh w-full overflow-hidden">
      <MapView
        friends={friendsWithLocations}
        me={sharing && position ? position : null}
        onRecenter={() => undefined}
        recenterTarget={recenterTarget}
      />

      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between p-4">
        <div className="pointer-events-auto glass flex items-center gap-2 rounded-full py-2 pl-4 pr-2 shadow-soft">
          <span className="text-sm font-semibold tracking-tight">Nearby</span>
          <ThemeToggle />
        </div>
        <div className="pointer-events-auto flex items-center gap-2">
          <div className="glass flex items-center rounded-full shadow-soft">
            <ThemeToggle />
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            title="Sign out"
            className="glass flex h-10 w-10 items-center justify-center rounded-full shadow-soft transition-transform hover:scale-105 active:scale-95"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Desktop sidebar */}
      <aside className="pointer-events-auto absolute right-4 top-20 bottom-6 z-20 hidden w-80 flex-col overflow-hidden rounded-3xl glass-strong shadow-float md:flex">
        <div className="flex items-center justify-between gap-2 px-4 pt-4">
          <AddFriendModal currentUserId={userId} />
          <Button
            size="sm"
            variant={sharing ? 'default' : 'outline'}
            onClick={() => setSharing((s) => !s)}
            className="rounded-xl"
          >
            {sharing ? <Share2 className="mr-2 h-4 w-4" /> : <Share className="mr-2 h-4 w-4" />}
            {sharing ? 'Sharing on' : 'Share my location'}
          </Button>
        </div>
        {permissionNotice && (
          <div className="mx-4 mt-3 flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            {permissionNotice}
          </div>
        )}
        <div className="mt-2 flex-1 overflow-hidden">
          {friendsError ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
              <AlertCircle className="h-8 w-8 text-destructive" />
              <p className="text-sm text-muted-foreground">{friendsError}</p>
            </div>
          ) : (
            <FriendList
              friends={friendsLoading ? null : friends}
              incoming={incoming}
              outgoing={outgoing}
              profile={profile}
              onAccept={acceptRequest}
              onDecline={declineRequest}
              onRemove={handleRemoveFriend}
              onCenterFriend={centerOnFriend}
            />
          )}
        </div>
      </aside>

      {/* Mobile floating controls */}
      <div className="absolute bottom-6 left-1/2 z-30 flex -translate-x-1/2 items-center gap-3 md:hidden">
        <button
          type="button"
          onClick={() => setSharing((s) => !s)}
          className={`flex h-12 items-center gap-2 rounded-full px-5 text-sm font-semibold shadow-float transition-all ${
            sharing ? 'bg-brand-500 text-white' : 'glass-strong'
          }`}
        >
          {sharing ? <Share2 className="h-4 w-4" /> : <Share className="h-4 w-4" />}
          {sharing ? 'Sharing' : 'Share'}
        </button>
        <BottomSheet
          open={sheetOpen}
          onOpenChange={setSheetOpen}
          title="Friends"
          trigger={
            <button
              type="button"
              className="flex h-12 items-center gap-2 rounded-full bg-brand-500 px-5 text-sm font-semibold text-white shadow-float"
            >
              <Users className="h-4 w-4" />
              Friends
              {incoming.length > 0 && (
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-white/25 px-1 text-xs">
                  {incoming.length}
                </span>
              )}
            </button>
          }
        >
          <div className="h-[65vh]">
            <div className="px-4 pb-2">
              <AddFriendModal currentUserId={userId} />
            </div>
            {permissionNotice && (
              <div className="mx-4 mb-2 flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                {permissionNotice}
              </div>
            )}
            <div className="h-full overflow-hidden">
              <FriendList
                friends={friendsLoading ? null : friends}
                incoming={incoming}
                outgoing={outgoing}
                profile={profile}
                onAccept={acceptRequest}
                onDecline={declineRequest}
                onRemove={handleRemoveFriend}
                onCenterFriend={centerOnFriend}
              />
            </div>
          </div>
        </BottomSheet>
        <UserAvatar name={profile.display_name} color={profile.avatar_color} size="sm" className="shadow-float" />
      </div>

      {sharing && permission === 'loading' && !position && (
        <div className="absolute left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2 rounded-2xl glass-strong px-5 py-3 shadow-float">
          <p className="flex items-center gap-2 text-sm font-medium">
            <Loader2 className="h-4 w-4 animate-spin text-brand-500" />
            Finding your location…
          </p>
        </div>
      )}

      {!sharing && (
        <div className="pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 md:left-auto md:right-96 md:translate-x-0">
          <div className="pointer-events-auto glass-strong flex max-w-xs items-start gap-3 rounded-2xl p-4 shadow-float">
            <ShieldOff className="mt-0.5 h-5 w-5 shrink-0 text-brand-500" />
            <div>
              <p className="text-sm font-semibold">Location sharing is off</p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                Turn it on to let accepted friends see your live position. Only friends you
                accept can ever see you.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <AppRoutes />
        <Toaster position="top-center" richColors />
      </AuthProvider>
    </ThemeProvider>
  );
}
