import { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase/config';
import { getInitials, parseDbAvatarRef } from '../utils/profileAvatars';

interface CacheEntry {
  version: string;
  dataUrl: string;
}

const dbAvatarCache = new Map<string, CacheEntry>();
const listeners = new Set<() => void>();

export function primeDbAvatarCache(uid: string, version: string, dataUrl: string): void {
  dbAvatarCache.set(uid, { version, dataUrl });
  listeners.forEach((fn) => fn());
}

interface AvatarImageProps {
  src?: string | null;
  name: string;
  className?: string;
  textClassName?: string;
}

export function AvatarImage({
  src,
  name,
  className = 'w-9 h-9',
  textClassName = 'text-xs',
}: AvatarImageProps) {
  const dbRef = parseDbAvatarRef(src);
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(() => {
    if (!src) return null;
    if (dbRef) {
      const cached = dbAvatarCache.get(dbRef.uid);
      return cached && cached.version === dbRef.version ? cached.dataUrl : null;
    }
    return src;
  });
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    if (!src) {
      setResolvedUrl(null);
      return;
    }
    const parsed = parseDbAvatarRef(src);
    if (!parsed) {
      setResolvedUrl(src);
      return;
    }

    const applyFromCache = () => {
      const cached = dbAvatarCache.get(parsed.uid);
      if (cached && cached.version === parsed.version) {
        setResolvedUrl(cached.dataUrl);
        return true;
      }
      return false;
    };

    if (applyFromCache()) return;

    let cancelled = false;
    const onCacheUpdate = () => {
      if (!cancelled) applyFromCache();
    };
    listeners.add(onCacheUpdate);

    void getDoc(doc(db, 'avatars', parsed.uid))
      .then((snap) => {
        if (cancelled || !snap.exists()) return;
        const dataUrl = snap.data()?.dataUrl;
        if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/')) {
          dbAvatarCache.set(parsed.uid, { version: parsed.version, dataUrl });
          setResolvedUrl(dataUrl);
        }
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
      listeners.delete(onCacheUpdate);
    };
  }, [src]);

  return (
    <span
      className={`inline-flex items-center justify-center rounded-full overflow-hidden bg-slate-200 text-slate-700 font-semibold shrink-0 select-none ${className}`}
    >
      {resolvedUrl && !failed ? (
        <img
          src={resolvedUrl}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="block w-full h-full object-cover"
        />
      ) : (
        <span className={textClassName}>{getInitials(name)}</span>
      )}
    </span>
  );
}
