import React, { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';

const mediaCache = new Map<string, string>();
const listeners = new Set<() => void>();

function notifyListeners() {
  for (const listener of listeners) {
    listener();
  }
}

export function setMediaCacheEntry(assetId: string, dataUrl: string): void {
  if (!assetId) return;
  mediaCache.set(assetId, dataUrl);
  notifyListeners();
}

export function getMediaCacheEntry(assetId?: string | null): string | undefined {
  if (!assetId) return undefined;
  return mediaCache.get(assetId);
}

export function clearMediaCache(assetId?: string): void {
  if (assetId) {
    mediaCache.delete(assetId);
  } else {
    mediaCache.clear();
  }
  notifyListeners();
}

export function useMediaUrl(assetId?: string | null, fallbackUrl?: string | null): string {
  const [, setVersion] = useState(0);

  useEffect(() => {
    const onChange = () => setVersion((v) => v + 1);
    listeners.add(onChange);
    return () => {
      listeners.delete(onChange);
    };
  }, []);

  useEffect(() => {
    if (!assetId || mediaCache.has(assetId)) return;
    let active = true;
    getDoc(doc(db, 'media_assets', assetId))
      .then((snap) => {
        if (!active) return;
        if (snap.exists()) {
          const data = snap.data() as { dataUrl?: string };
          if (data.dataUrl) {
            setMediaCacheEntry(assetId, data.dataUrl);
          }
        }
      })
      .catch(() => {
        // Silent fallback when not signed in or missing
      });
    return () => {
      active = false;
    };
  }, [assetId]);

  if (assetId && mediaCache.has(assetId)) {
    return mediaCache.get(assetId) as string;
  }
  return fallbackUrl || '';
}

interface MediaImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  assetId?: string | null;
  fallbackSrc?: string;
  fallbackNode?: React.ReactNode;
}

export const MediaImage: React.FC<MediaImageProps> = ({
  assetId,
  fallbackSrc,
  fallbackNode,
  alt,
  className,
  ...rest
}) => {
  const resolvedSrc = useMediaUrl(assetId, fallbackSrc);
  const [errored, setErrored] = useState(false);

  useEffect(() => {
    setErrored(false);
  }, [resolvedSrc]);

  if (!resolvedSrc || errored) {
    if (fallbackNode) return <>{fallbackNode}</>;
    return (
      <div
        className={`flex items-center justify-center bg-slate-100 text-slate-400 text-xs font-medium ${className || ''}`}
        aria-label={alt}
      >
        {(alt || 'IMG').slice(0, 2).toUpperCase()}
      </div>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      className={className}
      referrerPolicy="no-referrer"
      onError={() => setErrored(true)}
      {...rest}
    />
  );
};
