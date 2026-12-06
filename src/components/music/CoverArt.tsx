import React, { useState } from 'react';
import { Music2 } from 'lucide-react';

interface CoverArtProps {
  src?: string;
  alt: string;
  fallbackLabel?: string;
  className?: string;
}

export const CoverArt: React.FC<CoverArtProps> = ({
  src,
  alt,
  fallbackLabel,
  className = 'w-10 h-10 rounded-xl object-cover',
}) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    const label = String(fallbackLabel || alt || 'RM')
      .trim()
      .slice(0, 2)
      .toUpperCase();
    return (
      <div
        aria-label={alt}
        className={`${className} bg-gradient-to-br from-[#2563EB]/30 to-[#3B82F6]/15 border border-white/10 flex items-center justify-center text-xs font-bold text-[#93C5FD] select-none`}
      >
        {label || <Music2 className="w-4 h-4" />}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
