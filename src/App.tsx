import { useCallback, useEffect, useRef, useState } from 'react';
import { Toaster } from './components/ui/sonner';
import { ThemeProvider, ThemeToggle } from './components/ThemeToggle';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { AuthScreen } from './components/AuthScreen';
import { ProfileSetup } from './components/ProfileSetup';
import { MapView } from './components/MapView'; // ✅ именованный импорт
import { FriendList } from './components/FriendList';
import { AddFriendModal } from './components/AddFriendModal';
import { BottomSheet } from './components/BottomSheet';
import { UserAvatar } from './components/UserAvatar';
import { useGeolocation } from './hooks/useGeolocation';
import { useFriends } from './hooks/useFriends';
import { supabase } from './lib/supabase';
import { toast } from 'sonner';
import {
  Users,
  Share2,
  ShieldOff,
  LogOut,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { Button } from './components/ui/button';
import type { Profile } from './lib/types';

const UPSERT_INTERVAL_MS = 12000;
const SIGNIFICANT_MOVE_METERS = 50;

function haversineMeters(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number }
) {
  const R = 6371000;
  const dLat = ((b.latitude - a.latitude) * Math.PI) / 180;
  const dLon = ((b.longitude - a.longitude) * Math.PI) / 180;
  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function AppRoutes() {
  const { session, profile, loading: authLoading } = useAuth();

  if (authLoading) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!session) {
    return <AuthScreen onProfileCreated={() => window.location.reload()} />;
  }

  if (!profile) {
    const meta = session.user.user_metadata ?? {};
    return (
      <ProfileSetup
        userId={session.user.id}
        suggestedUsername={meta.username ?? ''}
        suggestedDisplayName={meta.display_name ?? ''}
        onComplete={() => window.location.reload()}
      />
    );
  }

  return <MainApp />;
}

function MainApp() {
  const { session, profile } = useAuth();
  // ✅ После проверки в AppRoutes profile гарантированно не null
  const safeProfile = profile as Profile;
  const userId = session!.user.id;

  const { position, permission, errorMsg, request } = useGeolocation();
  const {
    friends,
    incoming,
    outgoing,
    loading: friendsLoading,
    error: friendsError,
    acceptRequest,
    declineRequest,
    removeFriend,
  } = useFriends(userId);

  const [sharing, setSharing] = useState(false);
  const [recenterTarget, setRecenterTarget] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const lastPushedRef = useRef<{
    coords: { latitude: number; longitude: number };
    at: number;
  } | null>(null);

  const pushLocation = useCallback(
    async (coords: { latitude: number; longitude: number; accuracy: number | null }) => {
      const { error } = await supabase.from('locations').upsert(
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
        toast.error('Не удалось обновить геолокацию. Повторим позже…');
      } else {
        lastPushedRef.current = { coords, at: Date.now() };
      }
    },
    [userId]
  );

  useEffect(() => {
    if (!position || !sharing) return;
    const last = lastPushedRef.current;
    const now = Date.now();
    const movedEnough =
      !last || haversineMeters(last.coords, position) >= SIGNIFICANT_MOVE_METERS;
    const staleEnough = !last || now - last.at >= UPSERT_INTERVAL_MS;
    if (movedEnough || staleEnough) {
      void pushLocation(position);
    }
  }, [position, sharing, pushLocation]);

  const toggleSharing = () => {
    setSharing((prev) => {
      const next = !prev;
      if (next && position) void pushLocation(position);
      return next;
    });
  };

  const centerOnMe = () => {
    if (position) {
      setRecenterTarget({ latitude: position.latitude, longitude: position.longitude });
    }
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    const { error } = await supabase.auth.signOut();
    if (error) {
      toast.error('Не удалось выйти из аккаунта');
      setSigningOut(false);
      return;
    }
    window.location.reload();
  };

  // ✅ Фильтруем друзей с локацией — MapView ожидает location не null
  const friendsWithLocation = friends.filter(
    (f): f is typeof f & { location: NonNullable<typeof f.location> } =>
      Boolean(f.location)
  );

  return (
    <div className="relative h-screen w-full overflow-hidden bg-background">
      <MapView
        friends={friendsWithLocation}
        me={position}
        recenterTarget={recenterTarget}
        onRecenter={centerOnMe}
      />

      <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between p-4">
        <div className="pointer-events-auto flex items-center gap-3 rounded-2xl glass-strong px-4 py-2 shadow-soft">
          <UserAvatar
            name={safeProfile.display_name}
            color={safeProfile.avatar_color}
            size="sm"
          />
          <div className="leading-tight">
            <p className="text-sm font-semibold">{safeProfile.display_name}</p>
            <p className="text-xs text-muted-foreground">@{safeProfile.username}</p>
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <ThemeToggle />
          <Button
            variant="secondary"
            size="icon"
            onClick={toggleSharing}
            title={sharing ? 'Остановить передачу геолокации' : 'Начать передачу геолокации'}
          >
            {sharing ? <Share2 className="h-5 w-5" /> : <ShieldOff className="h-5 w-5" />}
          </Button>
          <Button
            variant="secondary"
            size="icon"
            onClick={handleSignOut}
            disabled={signingOut}
            title="Выйти из аккаунта"
          >
            {signingOut ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <LogOut className="h-5 w-5" />
            )}
          </Button>
        </div>
      </header>

      {permission === 'denied' && (
        <div className="absolute inset-x-4 top-24 z-20 flex items-center gap-3 rounded-2xl bg-destructive/90 px-4 py-3 text-destructive-foreground shadow-float">
          <AlertCircle className="h-5 w-5 shrink-0" />
          <p className="text-sm flex-1">{errorMsg}</p>
          <Button size="sm" variant="secondary" onClick={request}>
            Повторить
          </Button>
        </div>
      )}

      {friendsError && (
        <div className="absolute inset-x-4 top-24 z-20 flex items-center gap-3 rounded-2xl bg-destructive/90 px-4 py-3 text-destructive-foreground shadow-float">
          <AlertCircle className="h-5 w-5 shrink-0" />
          <p className="text-sm flex-1">{friendsError}</p>
        </div>
      )}

      {friendsLoading && (
        <div className="absolute left-1/2 top-20 z-20 -translate-x-1/2 rounded-full bg-background/90 px-3 py-1.5 text-xs shadow-soft backdrop-blur">
          <span className="inline-flex items-center gap-2">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Загрузка друзей…
          </span>
        </div>
      )}

      <div className="absolute inset-x-0 bottom-0 z-20">
        <BottomSheet
          open={sheetOpen}
          onOpenChange={setSheetOpen}
          title="Друзья"
          trigger={
            <Button
              className="w-full rounded-t-2xl rounded-b-none shadow-float"
              onClick={() => setSheetOpen(true)}
            >
              <Users className="mr-2 h-5 w-5" />
              Друзья и заявки
              {incoming.length > 0 && (
                <span className="ml-2 rounded-full bg-destructive px-2 py-0.5 text-xs text-destructive-foreground">
                  {incoming.length}
                </span>
              )}
            </Button>
          }
        >
          <FriendList
            friends={friends}
            incoming={incoming}
            outgoing={outgoing}
            profile={safeProfile}
            onAccept={acceptRequest}
            onDecline={declineRequest}
            onRemove={removeFriend}
            onCenterFriend={(f) => {
              if (f.location) {
                setRecenterTarget({
                  latitude: f.location.latitude,
                  longitude: f.location.longitude,
                });
                setSheetOpen(false);
              }
            }}
          />
        </BottomSheet>
      </div>

      <div className="absolute bottom-24 right-4 z-20">
        <AddFriendModal currentUserId={userId} />
      </div>

      <Toaster position="top-center" richColors />
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </ThemeProvider>
  );
}
