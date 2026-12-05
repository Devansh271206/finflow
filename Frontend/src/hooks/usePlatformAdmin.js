import { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { getPlatformMe } from '../services/platformAdminService';

// One lookup per signed-in user per page load.
const cache = new Map();

function lookup(userId) {
  if (!cache.has(userId)) {
    cache.set(
      userId,
      getPlatformMe().then(({ data, error }) => {
        if (error) cache.delete(userId); // retry next time
        return Boolean(data?.isPlatformAdmin);
      })
    );
  }
  return cache.get(userId);
}

/**
 * Is the signed-in user a FinFlow super admin (profiles.is_platform_admin)?
 * Returns { isPlatformAdmin, checking }. The server still checks the flag
 * on every /api/platform request; this only decides what to show.
 */
export default function usePlatformAdmin() {
  const { user, authReady } = useApp();
  const userId = user?.isAuthenticated ? user?.id : null;
  const [result, setResult] = useState({ userId: null, isPlatformAdmin: false });

  useEffect(() => {
    if (!userId) return undefined;
    let active = true;
    lookup(userId).then((isPlatformAdmin) => {
      if (active) setResult({ userId, isPlatformAdmin });
    });
    return () => {
      active = false;
    };
  }, [userId]);

  const checking = !authReady || (Boolean(userId) && result.userId !== userId);
  return { isPlatformAdmin: Boolean(userId) && result.userId === userId && result.isPlatformAdmin, checking };
}
