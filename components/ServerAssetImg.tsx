'use client';

import React, { useEffect, useState } from 'react';
import {
  fetchAndCacheServerAsset,
  isServerAssetUrl,
  resolvePdfImageDataUrl,
} from '@/lib/asset-client';

/**
 * Resolves `/api/assets/<id>` URLs through authenticated fetch + in-memory cache
 * so images load reliably even inside strict iframes where cookies are not sent on `<img>`.
 */
export function useResolvedServerAssetUrl(url: string | null | undefined): string {
  const raw = typeof url === 'string' ? url.trim() : '';
  const initialCached = raw && isServerAssetUrl(raw) ? resolvePdfImageDataUrl(raw) : null;
  const [resolved, setResolved] = useState<string>(() => initialCached || raw);

  useEffect(() => {
    if (!raw) {
      setResolved('');
      return;
    }
    if (!isServerAssetUrl(raw)) {
      setResolved(raw);
      return;
    }
    const cached = resolvePdfImageDataUrl(raw);
    if (cached) {
      setResolved(cached);
      return;
    }
    let cancelled = false;
    setResolved(raw);
    void fetchAndCacheServerAsset(raw).then((dataUrl) => {
      if (!cancelled && dataUrl) {
        setResolved(dataUrl);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [raw]);

  return resolved;
}

export interface ServerAssetImgProps
  extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  src: string | null | undefined;
  fallback?: React.ReactNode;
}

/**
 * Drop-in `<img>` replacement that transparently authenticates `/api/assets/<id>` URLs,
 * uses `referrerPolicy="no-referrer"`, and renders a clean fallback if an image fails to load.
 */
export default function ServerAssetImg({
  src,
  alt = '',
  fallback = null,
  onError,
  ...rest
}: ServerAssetImgProps) {
  const resolvedSrc = useResolvedServerAssetUrl(src);
  const [failedForSrc, setFailedForSrc] = useState<string | null>(null);

  if (!resolvedSrc || failedForSrc === resolvedSrc) {
    return <>{fallback}</>;
  }

  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      {...rest}
      src={resolvedSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={(e) => {
        setFailedForSrc(resolvedSrc);
        onError?.(e);
      }}
    />
  );
}
