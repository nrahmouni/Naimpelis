import React from 'react';

export interface AvatarProps {
  src?: string | null;
  name?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  online?: boolean;
  color?: string;
  className?: string;
}

const SIZE_CLASSES = {
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-12 h-12 text-base',
  xl: 'w-16 h-16 text-lg',
} as const;

export const Avatar: React.FC<AvatarProps> = ({
  src,
  name = 'R',
  size = 'md',
  online,
  color,
  className = '',
}) => {
  const initial = (name.trim().charAt(0) || 'R').toUpperCase();
  const isImageUrl = Boolean(src && (src.startsWith('http') || src.startsWith('/') || src.startsWith('data:')));

  return (
    <div className={`relative inline-flex shrink-0 ${SIZE_CLASSES[size]} ${className}`}>
      <div
        className="w-full h-full rounded-full overflow-hidden flex items-center justify-center font-display font-bold text-white border border-[var(--border-strong)] bg-[var(--bg-elevated)]"
        style={color ? { backgroundColor: color } : undefined}
      >
        {isImageUrl ? (
          <img src={src || ''} alt={name} className="w-full h-full object-cover" loading="lazy" />
        ) : src && src.length <= 4 ? (
          <span>{src}</span>
        ) : (
          <span>{initial}</span>
        )}
      </div>
      {typeof online === 'boolean' && (
        <span
          aria-label={online ? 'Online' : 'Offline'}
          className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full ring-2 ring-[var(--bg-obsidian)] ${
            online ? 'bg-[var(--semantic-win)]' : 'bg-[var(--text-muted)]'
          }`}
        />
      )}
    </div>
  );
};
