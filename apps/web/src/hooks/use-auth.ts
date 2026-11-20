import { useEffect, useSyncExternalStore } from 'react';
import {
  getSessionSnapshot,
  restoreSession,
  subscribeSession,
} from '@/api/auth';

export function useAuth() {
  const session = useSyncExternalStore(subscribeSession, getSessionSnapshot);
  // Module-level single flight survives StrictMode remounts without aborting rotation.
  useEffect(() => {
    void restoreSession();
  }, []);
  return session;
}
