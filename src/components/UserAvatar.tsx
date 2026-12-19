import { Avatar, AvatarFallback } from './ui/avatar';

interface UserAvatarProps {
  name: string;
  color: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const sizeClasses = {
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-14 w-14 text-lg',
};

export function UserAvatar({ name, color, size = 'md', className = '' }: UserAvatarProps) {
  const initials = name
    .trim()
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <Avatar className={`${sizeClasses[size]} ${className}`}>
      <AvatarFallback
        style={{ backgroundColor: color }}
        className="font-semibold text-white"
      >
        {initials || '?'}
      </AvatarFallback>
    </Avatar>
  );
}
