import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { MapPin, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { INITIALS_COLORS } from '../lib/colors';

interface ProfileSetupProps {
  userId: string;
  suggestedUsername: string;
  suggestedDisplayName: string;
  onComplete: () => void;
}

export function ProfileSetup({ userId, suggestedUsername, suggestedDisplayName, onComplete }: ProfileSetupProps) {
  const [username, setUsername] = useState(suggestedUsername);
  const [displayName, setDisplayName] = useState(suggestedDisplayName);
  const [avatarColor, setAvatarColor] = useState(INITIALS_COLORS[0]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async () => {
    const uname = username.trim().toLowerCase();
    if (uname.length < 3) {
      setError('Username must be at least 3 characters.');
      return;
    }
    if (displayName.trim().length < 2) {
      setError('Please enter your display name.');
      return;
    }

    setSaving(true);
    setError(null);

    const { error: usernameTaken } = await supabase
      .from('profiles')
      .select('id')
      .eq('username', uname)
      .neq('id', userId)
      .maybeSingle();
    if (usernameTaken) {
      setError('That username is already taken.');
      setSaving(false);
      return;
    }

    const { error: updateError } = await supabase
      .from('profiles')
      .update({ username: uname, display_name: displayName.trim(), avatar_color: avatarColor })
      .eq('id', userId);

    setSaving(false);
    if (updateError) {
      setError('Could not save your profile. Try again.');
      return;
    }
    onComplete();
  };

  return (
    <div className="flex min-h-dvh items-center justify-center bg-gradient-to-br from-brand-600 via-brand-800 to-slate-950 px-6">
      <div className="w-full max-w-sm rounded-3xl bg-white p-8 shadow-float dark:bg-slate-900">
        <div className="mb-6 flex items-center gap-2">
          <MapPin className="h-6 w-6 text-brand-500" />
          <h1 className="text-xl font-semibold">Set up your profile</h1>
        </div>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="setupDisplayName">Display name</Label>
            <Input
              id="setupDisplayName"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={40}
              placeholder="Alex Rivera"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="setupUsername">Username</Label>
            <Input
              id="setupUsername"
              value={username}
              onChange={(e) => setUsername(e.target.value.replace(/\s/g, '').toLowerCase())}
              maxLength={24}
              placeholder="alexr"
            />
          </div>
          <div className="space-y-1.5">
            <Label>Avatar color</Label>
            <div className="flex gap-2">
              {INITIALS_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => setAvatarColor(color)}
                  style={{ backgroundColor: color }}
                  className={`h-8 w-8 rounded-full transition-transform ${
                    avatarColor === color
                      ? 'scale-110 ring-2 ring-offset-2 ring-brand-500 ring-offset-white dark:ring-offset-slate-900'
                      : 'hover:scale-105'
                  }`}
                  aria-label={`Choose color ${color}`}
                />
              ))}
            </div>
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}

          <Button onClick={handleSave} disabled={saving} className="w-full rounded-xl">
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Save and continue
          </Button>
        </div>
      </div>
    </div>
  );
}
