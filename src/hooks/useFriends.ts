import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { supabase } from '../lib/supabase';
import type {
  Friendship,
  FriendWithMeta,
  FriendRequest,
  LocationRow,
  Profile,
} from '../lib/types';

interface UseFriendsResult {
  friends: FriendWithMeta[];
  incoming: FriendRequest[];
  outgoing: FriendRequest[];
  loading: boolean;
  error: string | null;
  acceptRequest: (friendshipId: string) => Promise<void>;
  declineRequest: (friendshipId: string) => Promise<void>;
  removeFriend: (friendshipId: string) => Promise<void>;
}

interface ProfileMap {
  [id: string]: Profile;
}

export function useFriends(currentUserId: string): UseFriendsResult {
  const [friendships, setFriendships] = useState<Friendship[]>([]);
  const [profiles, setProfiles] = useState<ProfileMap>({});
  const [locations, setLocations] = useState<Record<string, LocationRow>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const handledRef = useRef(new Set<string>());

  const profilesRef = useRef<ProfileMap>({});
  profilesRef.current = profiles;

  const loadProfiles = useCallback(async (ids: string[]) => {
    const missing = ids.filter((id) => !profilesRef.current[id]);
    if (missing.length === 0) return;
    const { data, error: err } = await supabase
      .from('profiles')
      .select('*')
      .in('id', missing);
    if (err) {
      console.error('Failed to load profiles', err);
      return;
    }
    setProfiles((prev) => {
      const next = { ...prev };
      ((data as Profile[]) ?? []).forEach((p) => {
        next[p.id] = p;
      });
      return next;
    });
  }, []);

  useEffect(() => {
    let cancelled = false;

    const loadAll = async () => {
      setLoading(true);
      setError(null);

      const { data: friendshipData, error: fError } = await supabase
        .from('friendships')
        .select('*')
        .or(`requester_id.eq.${currentUserId},addressee_id.eq.${currentUserId}`);

      if (cancelled) return;
      if (fError) {
        console.error(fError);
        setError('Could not load your friends. Check your connection and try again.');
        setLoading(false);
        return;
      }

      const fList = (friendshipData as Friendship[]) ?? [];
      setFriendships(fList);

      const otherIds = fList.map((f) =>
        f.requester_id === currentUserId ? f.addressee_id : f.requester_id
      );
      if (otherIds.length > 0) {
        const { data: profileData, error: pError } = await supabase
          .from('profiles')
          .select('*')
          .in('id', otherIds);
        if (!cancelled && !pError && profileData) {
          setProfiles((prev) => {
            const next = { ...prev };
            (profileData as Profile[]).forEach((p) => {
              next[p.id] = p;
            });
            return next;
          });
        }
      }

      const { data: locationData, error: lError } = await supabase
        .from('locations')
        .select('*')
        .neq('user_id', currentUserId);

      if (!cancelled && !lError && locationData) {
        setLocations((prev) => {
          const next = { ...prev };
          (locationData as LocationRow[]).forEach((l) => {
            next[l.user_id] = l;
          });
          return next;
        });
      }

      if (!cancelled) setLoading(false);
    };

    loadAll();
    return () => {
      cancelled = true;
    };
  }, [currentUserId]);

  useEffect(() => {
    const channel = supabase
      .channel(`friends-${currentUserId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'friendships',
          filter: `requester_id=eq.${currentUserId}`,
        },
        () => undefined
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'friendships',
          filter: `addressee_id=eq.${currentUserId}`,
        },
        (payload) => {
          const row = payload.new as Friendship | null;
          const oldRow = payload.old as Friendship | null;
          setFriendships((prev) => {
            if (payload.eventType === 'INSERT' && row) {
              if (handledRef.current.has(row.id)) return prev;
              handledRef.current.add(row.id);
              loadProfiles([row.requester_id, row.addressee_id]);
              if (row.status === 'pending' && row.addressee_id === currentUserId) {
                toast.info('You have a new friend request!');
              }
              return [...prev, row];
            }
            if (payload.eventType === 'UPDATE' && row) {
              return prev.map((f) => (f.id === row.id ? row : f));
            }
            if (payload.eventType === 'DELETE' && oldRow) {
              return prev.filter((f) => f.id !== oldRow.id);
            }
            return prev;
          });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'locations' },
        (payload) => {
          const newRow = payload.new as LocationRow | null;
          const oldRow = payload.old as LocationRow | null;
          setLocations((prev) => {
            const next = { ...prev };
            if (payload.eventType === 'DELETE' && oldRow) {
              delete next[oldRow.user_id];
            } else if (newRow) {
              next[newRow.user_id] = newRow;
            }
            return next;
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [currentUserId]);

  const acceptRequest = useCallback(
    async (friendshipId: string) => {
      const { error: err } = await supabase
        .from('friendships')
        .update({ status: 'accepted', updated_at: new Date().toISOString() })
        .eq('id', friendshipId);
      if (err) {
        toast.error('Could not accept request. Try again.');
        console.error(err);
      } else {
        toast.success('Friend added!');
      }
    },
    []
  );

  const declineRequest = useCallback(async (friendshipId: string) => {
    const { error: err } = await supabase
      .from('friendships')
      .delete()
      .eq('id', friendshipId);
    if (err) {
      toast.error('Could not decline request. Try again.');
      console.error(err);
    }
  }, []);

  const removeFriend = useCallback(async (friendshipId: string) => {
    const { error: err } = await supabase
      .from('friendships')
      .delete()
      .eq('id', friendshipId);
    if (err) {
      toast.error('Could not remove friend. Try again.');
      console.error(err);
    } else {
      toast.info('Friend removed.');
    }
  }, []);

  const friends: FriendWithMeta[] = friendships
    .filter((f) => f.status === 'accepted')
    .map((f) => {
      const otherId = f.requester_id === currentUserId ? f.addressee_id : f.requester_id;
      return {
        friendshipId: f.id,
        since: f.updated_at,
        profile:
          profiles[otherId] ??
          ({
            id: otherId,
            username: 'loading…',
            display_name: 'Loading…',
            avatar_color: '#94a3b8',
            created_at: '',
          } as Profile),
        location: locations[otherId] ?? null,
      };
    });

  const incoming: FriendRequest[] = friendships
    .filter((f) => f.status === 'pending' && f.addressee_id === currentUserId)
    .map((f) => ({
      friendshipId: f.id,
      createdAt: f.created_at,
      profile:
        profiles[f.requester_id] ??
        ({
          id: f.requester_id,
          username: 'loading…',
          display_name: 'Loading…',
          avatar_color: '#94a3b8',
          created_at: '',
        } as Profile),
    }));

  const outgoing: FriendRequest[] = friendships
    .filter((f) => f.status === 'pending' && f.requester_id === currentUserId)
    .map((f) => ({
      friendshipId: f.id,
      createdAt: f.created_at,
      profile:
        profiles[f.addressee_id] ??
        ({
          id: f.addressee_id,
          username: 'loading…',
          display_name: 'Loading…',
          avatar_color: '#94a3b8',
          created_at: '',
        } as Profile),
    }));

  return {
    friends,
    incoming,
    outgoing,
    loading,
    error,
    acceptRequest,
    declineRequest,
    removeFriend,
  };
}
