/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_ADMIN_HOST?: string;
  readonly VITE_DEVELOPER_HOST?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
