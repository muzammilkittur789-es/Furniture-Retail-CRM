'use client';

import { useEffect } from 'react';

export function WorkspaceCookieSync({ slug }: { slug: string }) {
  useEffect(() => {
    if (!slug) return;
    fetch(`/api/workspace/select?slug=${encodeURIComponent(slug)}`, {
      method: 'GET',
      cache: 'no-store',
    }).catch(() => {});
  }, [slug]);

  return null;
}
