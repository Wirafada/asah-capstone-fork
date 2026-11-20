export function assertDedicatedTestDatabase(
  application: string | undefined,
  test: string | undefined,
): string {
  if (!application || !test)
    throw new Error(
      'Isi DATABASE_URL dan TEST_DATABASE_URL pada apps/api/.env sebelum menjalankan test:db. Tidak ada database yang dibuat.',
    );
  try {
    const appUrl = new URL(application);
    const testUrl = new URL(test);
    const protocols = ['postgres:', 'postgresql:'];
    const database = (url: URL) => decodeURIComponent(url.pathname).slice(1);

    const unsafeParameters = (url: URL) =>
      ['database', 'dbname', 'options'].some((key) =>
        url.searchParams.has(key),
      );
    if (
      !protocols.includes(appUrl.protocol) ||
      !protocols.includes(testUrl.protocol) ||
      !database(appUrl) ||
      !database(testUrl) ||
      database(appUrl) === database(testUrl) ||
      unsafeParameters(testUrl) ||
      unsafeParameters(appUrl)
    )
      throw new Error();
    return test;
  } catch {
    throw new Error(
      'Gunakan URI PostgreSQL valid dengan nama database aplikasi dan test yang berbeda. Parameter database, dbname, dan options tidak diizinkan untuk test:db.',
    );
  }
}
