export type AppMode = 'all' | 'customer' | 'admin';

/**
 * Determine which route surface to expose based on the configured admin host.
 * Leaves all routes active when `VITE_ADMIN_HOST` is empty (local dev & tests).
 */
export function resolveAppMode(
  adminHost = import.meta.env.VITE_ADMIN_HOST,
  currentHostname = typeof window !== 'undefined'
    ? window.location.hostname
    : undefined,
): AppMode {
  const normalizedAdminHost = adminHost?.trim().toLowerCase();
  if (!normalizedAdminHost) return 'all';

  const normalizedCurrentHost = currentHostname?.trim().toLowerCase();
  return normalizedCurrentHost === normalizedAdminHost ? 'admin' : 'customer';
}
