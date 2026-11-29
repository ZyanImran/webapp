import React, { useEffect, useState } from 'react';
import { Package } from 'lucide-react';
import { sanitizeImageUrl } from '../../lib/format';

interface ImageWithFallbackProps {
  src?: string;
  alt: string;
  className?: string;
  fallbackClassName?: string;
  iconClassName?: string;
  loading?: 'lazy' | 'eager';
}

export function ImageWithFallback({
  src,
  alt,
  className = 'w-10 h-10 object-cover rounded-lg',
  fallbackClassName = 'w-10 h-10 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center border border-emerald-100',
  iconClassName = 'w-4 h-4 shrink-0',
  loading = 'lazy',
}: ImageWithFallbackProps) {
  const safeSrc = sanitizeImageUrl(src);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [safeSrc]);

  if (!safeSrc || failed) {
    return (
      <div className={fallbackClassName} title={alt}>
        <Package className={iconClassName} />
      </div>
    );
  }

  return (
    <img
      src={safeSrc}
      alt={alt}
      loading={loading}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
