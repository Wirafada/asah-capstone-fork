export type AppMode = 'all' | 'customer' | 'admin' | 'developer';

/**
 * Determine which route surface to expose based on configured admin and developer hosts.
 * Leaves all routes active when both `VITE_ADMIN_HOST` and `VITE_DEVELOPER_HOST` are empty.
 */
export function resolveAppMode(
  adminHost = import.meta.env.VITE_ADMIN_HOST,
  currentHostname = typeof window !== 'undefined'
    ? window.location.hostname
    : undefined,
  developerHost = import.meta.env.VITE_DEVELOPER_HOST,
): AppMode {
  const normalizedAdminHost = adminHost?.trim().toLowerCase();
  const normalizedDeveloperHost = developerHost?.trim().toLowerCase();
  if (!normalizedAdminHost && !normalizedDeveloperHost) return 'all';

  const normalizedCurrentHost = currentHostname?.trim().toLowerCase();
  if (
    normalizedDeveloperHost &&
    normalizedCurrentHost === normalizedDeveloperHost
  ) {
    return 'developer';
  }
  if (normalizedAdminHost && normalizedCurrentHost === normalizedAdminHost) {
    return 'admin';
  }
  return 'customer';
}
