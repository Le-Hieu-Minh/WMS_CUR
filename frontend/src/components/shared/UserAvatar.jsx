import { cn } from '@/lib/utils';

function getInitials(name) {
  if (!name) return '?';
  return name
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

export function UserAvatar({ name, url, className }) {
  if (url) {
    return (
      <img
        src={url}
        alt={name || 'Avatar'}
        className={cn('rounded-full object-cover bg-muted', className)}
      />
    );
  }

  return (
    <div
      className={cn(
        'flex items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary',
        className
      )}
    >
      {getInitials(name)}
    </div>
  );
}
