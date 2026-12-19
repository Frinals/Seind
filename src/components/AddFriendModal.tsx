import { useState, type FormEvent } from 'react';
import { Loader2, UserPlus, Search } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from './ui/dialog';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { supabase } from '../lib/supabase';
import type { Profile } from '../lib/types';
import { UserAvatar } from './UserAvatar';
import { toast } from 'sonner';

interface AddFriendModalProps {
  currentUserId: string;
  trigger?: React.ReactNode;
}

export function AddFriendModal({ currentUserId, trigger }: AddFriendModalProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<Profile[]>([]);
  const [searched, setSearched] = useState(false);
  const [pendingIds, setPendingIds] = useState<Set<string>>(new Set());

  const handleSearch = async (e: FormEvent) => {
    e.preventDefault();
    const q = query.trim().toLowerCase();
    if (!q) return;

    setSearching(true);
    setSearched(true);
    const { data, error } = await supabase.rpc('search_profiles', { search: q });

    if (error) {
      console.error(error);
      setResults([]);
    } else {
      setResults((data as Profile[]) ?? []);
    }
    setSearching(false);
  };

  const sendRequest = async (profile: Profile) => {
    setPendingIds((prev) => new Set(prev).add(profile.id));
    const { error } = await supabase.from('friendships').insert({
      requester_id: currentUserId,
      addressee_id: profile.id,
      status: 'pending',
    });
    if (error) {
      if (error.code === '23505') {
        toast.info(`Friend request to ${profile.display_name} was already sent.`);
      } else {
        toast.error('Could not send friend request. Try again.');
      }
      console.error(error);
    } else {
      toast.success(`Friend request sent to ${profile.display_name}!`);
    }
    setPendingIds((prev) => {
      const next = new Set(prev);
      next.delete(profile.id);
      return next;
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button className="w-full rounded-xl" size="sm">
            <UserPlus className="mr-2 h-4 w-4" />
            Add friend
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="rounded-2xl sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add a friend</DialogTitle>
          <DialogDescription>
            Search by username to send a friend request.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSearch} className="flex gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search username…"
              className="pl-9"
            />
          </div>
          <Button type="submit" disabled={searching || !query.trim()}>
            {searching && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Search
          </Button>
        </form>

        <div className="max-h-72 space-y-2 overflow-y-auto">
          {searched && !searching && results.length === 0 && (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No users found for “{query}”.
            </p>
          )}
          {results.map((profile) => (
            <div
              key={profile.id}
              className="flex items-center justify-between rounded-xl border bg-card p-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <UserAvatar name={profile.display_name} color={profile.avatar_color} size="sm" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{profile.display_name}</p>
                  <p className="truncate text-xs text-muted-foreground">@{profile.username}</p>
                </div>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => sendRequest(profile)}
                disabled={pendingIds.has(profile.id)}
              >
                {pendingIds.has(profile.id) ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  'Add'
                )}
              </Button>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
