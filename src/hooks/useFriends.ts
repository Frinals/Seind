import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { Profile, LocationRow } from '../lib/types';

export interface FriendWithMeta {
  friendship_id: string;
  profile: Profile;
  location: LocationRow | null;
}

export interface FriendRequest {
  id: string;
  profile: Profile;
}

interface FriendshipRow {
  id: string;
  requester_id: string;
  addressee_id: string;
  status: string;
}

interface UseFriendsResult {
  friends: FriendWithMeta[];
  incoming: FriendRequest[];
  outgoing: FriendRequest[];
  loading: boolean;
  error: string | null;
  acceptRequest: (requestId: string) => Promise<void>;
  declineRequest: (requestId: string) => Promise<void>;
  removeFriend: (friendIdOrFriendshipId: string) => Promise<void>;
}

export function useFriends(userId: string | null | undefined): UseFriendsResult {
  const [friends, setFriends] = useState<FriendWithMeta[]>([]);
  const [incoming, setIncoming] = useState<FriendRequest[]>([]);
  const [outgoing, setOutgoing] = useState<FriendRequest[]>([]);
  const [locations, setLocations] = useState<Record<string, LocationRow>>({});
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    if (!userId) {
      setFriends([]);
      setIncoming([]);
      setOutgoing([]);
      setLocations({});
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      // 1. Загружаем все связи пользователя
      const { data: friendships, error: fsError } = await supabase
        .from('friendships')
        .select('id, requester_id, addressee_id, status')
        .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`);

      if (fsError) throw fsError;

      const rows = (friendships ?? []) as FriendshipRow[];

      const acceptedRows = rows.filter((r) => r.status === 'accepted');
      const incomingRows = rows.filter(
        (r) => r.status === 'pending' && r.addressee_id === userId
      );
      const outgoingRows = rows.filter(
        (r) => r.status === 'pending' && r.requester_id === userId
      );

      const friendIds = acceptedRows.map((r) =>
        r.requester_id === userId ? r.addressee_id : r.requester_id
      );
      const incomingIds = incomingRows.map((r) => r.requester_id);
      const outgoingIds = outgoingRows.map((r) => r.addressee_id);

      const allProfileIds = Array.from(
        new Set([...friendIds, ...incomingIds, ...outgoingIds])
      );

      // 2. Профили всех связанных пользователей
      const profilesMap = new Map<string, Profile>();
      if (allProfileIds.length > 0) {
        const { data: profiles, error: profError } = await supabase
          .from('profiles')
          .select('*')
          .in('id', allProfileIds);

        if (profError) throw profError;

        (profiles ?? []).forEach((p) => {
          const profile = p as Profile;
          profilesMap.set(profile.id, profile);
        });
      }

      // 3. Локации друзей
      const nextLocations: Record<string, LocationRow> = {};
      if (friendIds.length > 0) {
        const { data: locs, error: locError } = await supabase
          .from('locations')
          .select('*')
          .in('user_id', friendIds);

        if (locError) throw locError;

        (locs ?? []).forEach((loc) => {
          const l = loc as LocationRow;
          nextLocations[l.user_id] = l;
        });
      }

      setLocations(nextLocations);

      // 4. Собираем списки
      const nextFriends: FriendWithMeta[] = acceptedRows
        .map((row) => {
          const otherId =
            row.requester_id === userId ? row.addressee_id : row.requester_id;
          const profile = profilesMap.get(otherId);
          if (!profile) return null;
          return {
            friendship_id: row.id,
            profile,
            location: nextLocations[otherId] ?? null,
          };
        })
        .filter((v): v is FriendWithMeta => v !== null);

      const nextIncoming: FriendRequest[] = incomingRows
        .map((row) => {
          const profile = profilesMap.get(row.requester_id);
          if (!profile) return null;
          return { id: row.id, profile };
        })
        .filter((v): v is FriendRequest => v !== null);

      const nextOutgoing: FriendRequest[] = outgoingRows
        .map((row) => {
          const profile = profilesMap.get(row.addressee_id);
          if (!profile) return null;
          return { id: row.id, profile };
        })
        .filter((v): v is FriendRequest => v !== null);

      setFriends(nextFriends);
      setIncoming(nextIncoming);
      setOutgoing(nextOutgoing);
    } catch (err) {
      console.error('useFriends loadAll error:', err);
      const message =
        err instanceof Error ? err.message : 'Ошибка загрузки друзей';
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Realtime: обновление друзей и их локаций
  useEffect(() => {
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
          const row = (payload.new ?? payload.old) as LocationRow | undefined;
          if (!row || !row.user_id) return;

          setLocations((prev) => {
            if (payload.eventType === 'DELETE') {
              const copy = { ...prev };
              delete copy[row.user_id];
              return copy;
            }
            return { ...prev, [row.user_id]: row };
          });

          setFriends((prev) =>
            prev.map((f) =>
              f.profile.id === row.user_id
                ? {
                    ...f,
                    location:
                      payload.eventType === 'DELETE' ? null : row,
                  }
                : f
            )
          );
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [userId, loadAll]);

  const acceptRequest = useCallback(
    async (requestId: string) => {
      const { error: updError } = await supabase
        .from('friendships')
        .update({ status: 'accepted' })
        .eq('id', requestId);

      if (updError) {
        setError(updError.message);
        return;
      }
      await loadAll();
    },
    [loadAll]
  );

  const declineRequest = useCallback(
    async (requestId: string) => {
      const { error: delError } = await supabase
        .from('friendships')
        .delete()
        .eq('id', requestId);

      if (delError) {
        setError(delError.message);
        return;
      }
      await loadAll();
    },
    [loadAll]
  );

  const removeFriend = useCallback(
    async (friendIdOrFriendshipId: string) => {
      if (!userId) return;

      const { error: delError } = await supabase
        .from('friendships')
        .delete()
        .or(
          `id.eq.${friendIdOrFriendshipId},` +
            `and(requester_id.eq.${userId},addressee_id.eq.${friendIdOrFriendshipId}),` +
            `and(requester_id.eq.${friendIdOrFriendshipId},addressee_id.eq.${userId})`
        );

      if (delError) {
        setError(delError.message);
        return;
      }
      await loadAll();
    },
    [userId, loadAll]
  );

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
