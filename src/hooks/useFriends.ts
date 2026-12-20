import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import type {
  FriendRequest,
  FriendWithMeta,
  LocationRow,
  Profile,
} from '../lib/types';

interface FriendshipRow {
  id: string;
  requester_id: string;
  addressee_id: string;
  status: string;
  created_at: string;
}

interface UseFriendsResult {
  friends: FriendWithMeta[];
  incoming: FriendRequest[];
  outgoing: FriendRequest[];
  loading: boolean;
  error: string | null;
  acceptRequest: (friendshipId: string) => Promise<void>;
  declineRequest: (friendshipId: string) => Promise<void>;
  removeFriend: (friendshipId: string) => Promise<void>;
  refresh: () => Promise<void>;
}

export function useFriends(currentUserId: string): UseFriendsResult {
  const [friendships, setFriendships] = useState<FriendshipRow[]>([]);
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});
  const [locations, setLocations] = useState<Record<string, LocationRow>>({});
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const userIdRef = useRef(currentUserId);
  userIdRef.current = currentUserId;

  const loadProfiles = useCallback(async (ids: string[]) => {
    if (ids.length === 0) return;

    const { data, error: profError } = await supabase
      .from('profiles')
      .select('*')
      .in('id', ids);

    if (profError) {
      console.error('loadProfiles error:', profError);
      return;
    }

    const rows = (data ?? []) as Profile[];
    if (rows.length === 0) return;

    setProfiles((prev) => {
      const next = { ...prev };
      for (const p of rows) {
        next[p.id] = p;
      }
      return next;
    });
  }, []);

  const loadLocations = useCallback(async (ids: string[]) => {
    if (ids.length === 0) return;

    const { data, error: locError } = await supabase
      .from('locations')
      .select('*')
      .in('user_id', ids);

    if (locError) {
      console.error('loadLocations error:', locError);
      return;
    }

    const rows = (data ?? []) as LocationRow[];
    setLocations((prev) => {
      const next = { ...prev };
      for (const loc of rows) {
        next[loc.user_id] = loc;
      }
      return next;
    });
  }, []);

  const loadAll = useCallback(async () => {
    const userId = userIdRef.current;
    if (!userId) {
      setFriendships([]);
      setProfiles({});
      setLocations({});
      setLoading(false);
      return;
    }

    setError(null);

    const { data: fsData, error: fsError } = await supabase
      .from('friendships')
      .select('id, requester_id, addressee_id, status, created_at')
      .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`);

    if (fsError) {
      console.error('loadAll friendships error:', fsError);
      setError('Не удалось загрузить список друзей.');
      setLoading(false);
      return;
    }

    const rows = (fsData ?? []) as FriendshipRow[];
    setFriendships(rows);

    const otherIds = Array.from(
      new Set(
        rows.map((r) =>
          r.requester_id === userId ? r.addressee_id : r.requester_id
        )
      )
    );

    const acceptedOtherIds = rows
      .filter((r) => r.status === 'accepted')
      .map((r) =>
        r.requester_id === userId ? r.addressee_id : r.requester_id
      );

    await Promise.all([
      loadProfiles(otherIds),
      loadLocations(Array.from(new Set(acceptedOtherIds))),
    ]);

    setLoading(false);
  }, [loadLocations, loadProfiles]);

  // Первичная загрузка
  useEffect(() => {
    setLoading(true);
    void loadAll();
  }, [loadAll]);

  // Realtime: друзья, заявки, профили и координаты
  useEffect(() => {
    const userId = userIdRef.current;
    if (!userId) return;

    const channel = supabase
      .channel(`friends-realtime-${userId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'friendships' },
        () => {
          void loadAll();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'locations' },
        (payload) => {
          const newRow = payload.new as Partial<LocationRow> | undefined;
          const oldRow = payload.old as Partial<LocationRow> | undefined;

          if (payload.eventType === 'DELETE') {
            const id = oldRow?.user_id;
            if (!id) return;
            setLocations((prev) => {
              const next = { ...prev };
              delete next[id];
              return next;
            });
            return;
          }

          if (!newRow?.user_id) return;

          const loc = newRow as LocationRow;
          setLocations((prev) => ({
            ...prev,
            [loc.user_id]: loc,
          }));
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'profiles' },
        (payload) => {
          const updated = payload.new as Profile | undefined;
          if (!updated?.id) return;
          setProfiles((prev) => ({
            ...prev,
            [updated.id]: updated,
          }));
        }
      )
      .subscribe((status) => {
        if (status === 'CHANNEL_ERROR') {
          console.error('Realtime channel error');
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [loadAll]);

  const acceptRequest = useCallback(
    async (friendshipId: string) => {
      const { error: updError } = await supabase
        .from('friendships')
        .update({ status: 'accepted' })
        .eq('id', friendshipId);

      if (updError) {
        console.error('acceptRequest error:', updError);
        setError('Не удалось принять заявку.');
        return;
      }

      setFriendships((prev) =>
        prev.map((f) =>
          f.id === friendshipId ? { ...f, status: 'accepted' } : f
        )
      );

      // Подгрузим локацию нового друга
      const row = friendships.find((f) => f.id === friendshipId);
      if (row) {
        const otherId =
          row.requester_id === userIdRef.current
            ? row.addressee_id
            : row.requester_id;
        await loadLocations([otherId]);
      }
    },
    [friendships, loadLocations]
  );

  const declineRequest = useCallback(async (friendshipId: string) => {
    const { error: delError } = await supabase
      .from('friendships')
      .delete()
      .eq('id', friendshipId);

    if (delError) {
      console.error('declineRequest error:', delError);
      setError('Не удалось отклонить заявку.');
      return;
    }

    setFriendships((prev) => prev.filter((f) => f.id !== friendshipId));
  }, []);

  const removeFriend = useCallback(
    async (friendshipId: string) => {
      const { error: delError } = await supabase
        .from('friendships')
        .delete()
        .eq('id', friendshipId);

      if (delError) {
        console.error('removeFriend error:', delError);
        setError('Не удалось удалить друга.');
        return;
      }

      const row = friendships.find((f) => f.id === friendshipId);
      setFriendships((prev) => prev.filter((f) => f.id !== friendshipId));

      if (row) {
        const otherId =
          row.requester_id === userIdRef.current
            ? row.addressee_id
            : row.requester_id;
        setLocations((prev) => {
          if (!(otherId in prev)) return prev;
          const next = { ...prev };
          delete next[otherId];
          return next;
        });
      }
    },
    [friendships]
  );

  const refresh = useCallback(async () => {
    setLoading(true);
    await loadAll();
  }, [loadAll]);

  // Приводим к типам из lib/types.ts (friendshipId, since, createdAt)
  const friends = useMemo<FriendWithMeta[]>(() => {
    const userId = userIdRef.current;
    return friendships
      .filter((f) => f.status === 'accepted')
      .map((f) => {
        const otherId =
          f.requester_id === userId ? f.addressee_id : f.requester_id;
        const profile = profiles[otherId];
        if (!profile) return null;
        return {
          friendshipId: f.id,
          since: f.created_at,
          profile,
          location: locations[otherId] ?? null,
        };
      })
      .filter((v): v is FriendWithMeta => v !== null);
  }, [friendships, profiles, locations]);

  const incoming = useMemo<FriendRequest[]>(() => {
    const userId = userIdRef.current;
    return friendships
      .filter((f) => f.status === 'pending' && f.addressee_id === userId)
      .map((f) => {
        const profile = profiles[f.requester_id];
        if (!profile) return null;
        return {
          friendshipId: f.id,
          createdAt: f.created_at,
          profile,
        };
      })
      .filter((v): v is FriendRequest => v !== null);
  }, [friendships, profiles]);

  const outgoing = useMemo<FriendRequest[]>(() => {
    const userId = userIdRef.current;
    return friendships
      .filter((f) => f.status === 'pending' && f.requester_id === userId)
      .map((f) => {
        const profile = profiles[f.addressee_id];
        if (!profile) return null;
        return {
          friendshipId: f.id,
          createdAt: f.created_at,
          profile,
        };
      })
      .filter((v): v is FriendRequest => v !== null);
  }, [friendships, profiles]);

  return {
    friends,
    incoming,
    outgoing,
    loading,
    error,
    acceptRequest,
    declineRequest,
    removeFriend,
    refresh,
  };
}
