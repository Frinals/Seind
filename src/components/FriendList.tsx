import { useState } from 'react';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { UserAvatar } from './UserAvatar';
import { MapPin, Clock, Check, X, Trash2, UserCheck } from 'lucide-react';
import type { FriendWithMeta, FriendRequest, Profile } from '../lib/types';

function timeAgo(dateStr: string | null): string {
  if (!dateStr) return 'never';
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

function isOnline(updatedAt: string | null): boolean {
  if (!updatedAt) return false;
  return Date.now() - new Date(updatedAt).getTime() < 5 * 60 * 1000;
}

function FriendSkeleton() {
  return (
    <div className="flex items-center gap-3 p-3">
      <div className="skeleton-shimmer h-10 w-10 rounded-full" />
      <div className="flex-1 space-y-2">
        <div className="skeleton-shimmer h-3.5 w-28 rounded" />
        <div className="skeleton-shimmer h-3 w-20 rounded" />
      </div>
    </div>
  );
}

interface FriendListProps {
  friends: FriendWithMeta[] | null;
  incoming: FriendRequest[];
  outgoing: FriendRequest[];
  profile: Profile;
  onAccept: (friendshipId: string) => void;
  onDecline: (friendshipId: string) => void;
  onRemove: (friendshipId: string, name: string) => void;
  onCenterFriend: (friend: FriendWithMeta) => void;
}

export function FriendList({
  friends,
  incoming,
  outgoing,
  profile,
  onAccept,
  onDecline,
  onRemove,
  onCenterFriend,
}: FriendListProps) {
  const [tab, setTab] = useState<'friends' | 'requests'>('friends');
  const requestCount = incoming.length + outgoing.length;

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b p-4">
        <UserAvatar name={profile.display_name} color={profile.avatar_color} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{profile.display_name}</p>
          <p className="truncate text-xs text-muted-foreground">@{profile.username}</p>
        </div>
      </div>

      <div className="flex gap-1 px-4 pt-3">
        <button
          type="button"
          onClick={() => setTab('friends')}
          className={`flex-1 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
            tab === 'friends'
              ? 'bg-accent text-foreground'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          Friends {friends ? `(${friends.length})` : ''}
        </button>
        <button
          type="button"
          onClick={() => setTab('requests')}
          className={`relative flex-1 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
            tab === 'requests'
              ? 'bg-accent text-foreground'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          Requests
          {requestCount > 0 && (
            <span className="ml-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-500 px-1 text-xs font-semibold text-white">
              {requestCount}
            </span>
          )}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto scrollbar-none p-2">
        {tab === 'friends' && (
          <>
            {!friends && (
              <>
                <FriendSkeleton />
                <FriendSkeleton />
                <FriendSkeleton />
              </>
            )}
            {friends && friends.length === 0 && (
              <div className="flex flex-col items-center py-12 text-center">
                <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent">
                  <UserCheck className="h-6 w-6 text-muted-foreground" />
                </div>
                <p className="text-sm font-medium">No friends yet</p>
                <p className="mt-1 px-6 text-xs text-muted-foreground">
                  Add friends by username or email to see them on the map.
                </p>
              </div>
            )}
            {friends &&
              friends.map((f) => {
                const online = isOnline(f.location?.updated_at ?? null);
                return (
                  <div
                    key={f.friendshipId}
                    className="group flex items-center gap-3 rounded-xl p-2 transition-colors hover:bg-accent"
                  >
                    <div className="relative shrink-0">
                      <UserAvatar
                        name={f.profile.display_name}
                        color={f.profile.avatar_color}
                        size="md"
                      />
                      {online && (
                        <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-card bg-emerald-500" />
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => f.location && onCenterFriend(f)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="truncate text-sm font-medium">{f.profile.display_name}</p>
                      <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                        {f.location ? (
                          <>
                            <Clock className="h-3 w-3" />
                            {timeAgo(f.location.updated_at)}
                            {online && ' · sharing'}
                          </>
                        ) : (
                          'not sharing'
                        )}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemove(f.friendshipId, f.profile.display_name)}
                      title="Remove friend"
                      className="rounded-lg p-2 text-muted-foreground opacity-0 transition-opacity hover:bg-destructive/10 hover:text-destructive group-hover:opacity-100"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                );
              })}
          </>
        )}

        {tab === 'requests' && (
          <>
            {incoming.length > 0 && (
              <div className="px-2 pt-2 pb-1">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Incoming
                </p>
              </div>
            )}
            {incoming.map((r) => (
              <div key={r.friendshipId} className="flex items-center gap-3 rounded-xl p-2">
                <UserAvatar name={r.profile.display_name} color={r.profile.avatar_color} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{r.profile.display_name}</p>
                  <p className="truncate text-xs text-muted-foreground">@{r.profile.username}</p>
                </div>
                <div className="flex gap-1.5">
                  <Button size="icon" variant="outline" className="h-8 w-8 rounded-lg" onClick={() => onDecline(r.friendshipId)} title="Decline">
                    <X className="h-4 w-4" />
                  </Button>
                  <Button size="icon" className="h-8 w-8 rounded-lg" onClick={() => onAccept(r.friendshipId)} title="Accept">
                    <Check className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
            {outgoing.length > 0 && (
              <div className="px-2 pt-3 pb-1">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Sent
                </p>
              </div>
            )}
            {outgoing.map((r) => (
              <div key={r.friendshipId} className="flex items-center gap-3 rounded-xl p-2">
                <UserAvatar name={r.profile.display_name} color={r.profile.avatar_color} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{r.profile.display_name}</p>
                  <p className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Clock className="h-3 w-3" /> pending
                  </p>
                </div>
              </div>
            ))}
            {requestCount === 0 && (
              <div className="flex flex-col items-center py-12 text-center">
                <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent">
                  <UserCheck className="h-6 w-6 text-muted-foreground" />
                </div>
                <p className="text-sm font-medium">No pending requests</p>
                <p className="mt-1 px-6 text-xs text-muted-foreground">
                  Requests you send and receive will show up here.
                </p>
              </div>
            )}
          </>
        )}
      </div>

      <Card className="m-3 flex items-start gap-2 rounded-xl border-dashed bg-muted/50 p-3">
        <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
        <p className="text-xs leading-relaxed text-muted-foreground">
          Location updates only while this app is open in the foreground — background tracking
          is not supported by browsers.
        </p>
      </Card>
    </div>
  );
}
