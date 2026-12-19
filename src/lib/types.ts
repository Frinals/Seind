export interface Profile {
  id: string;
  username: string;
  display_name: string;
  avatar_color: string;
  created_at: string;
}

export type FriendshipStatus = 'pending' | 'accepted' | 'declined';

export interface Friendship {
  id: string;
  requester_id: string;
  addressee_id: string;
  status: FriendshipStatus;
  created_at: string;
  updated_at: string;
}

export interface LocationRow {
  user_id: string;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  updated_at: string;
}

export type GeoPermissionState = 'idle' | 'loading' | 'granted' | 'denied' | 'unavailable';

export interface FriendWithMeta {
  friendshipId: string;
  since: string;
  profile: Profile;
  location: LocationRow | null;
}

export interface FriendRequest {
  friendshipId: string;
  createdAt: string;
  profile: Profile;
}
