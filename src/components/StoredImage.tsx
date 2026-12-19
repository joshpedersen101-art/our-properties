import { useEffect, useState } from 'react';
import { fileUrl } from '../lib/db';

/** A photo from private storage, shown through a short-lived signed link. */
export function StoredImage({ bucket, path, className, alt = '' }: { bucket: 'receipts' | 'deal-photos'; path: string; className?: string; alt?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    fileUrl(bucket, path).then((u) => live && setUrl(u)).catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [bucket, path]);
  if (!url) return <div className={`photo-placeholder ${className ?? ''}`} aria-hidden>{failed ? '⚠️' : '📷'}</div>;
  return (
    <a href={url} target="_blank" rel="noreferrer">
      <img src={url} className={className} alt={alt} loading="lazy" decoding="async" />
    </a>
  );
}
