import axios from 'axios';
import { apiClient } from './client';
import { describeApiError } from './error';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';

export type EndpointAuthType = 'public' | 'admin' | 'cookie';

export interface ApiFieldDoc {
  name: string;
  type: 'string' | 'number' | 'integer' | 'boolean' | 'nullable-string';
  required: boolean;
  description: string;
  constraints?: string;
  example?: string | number | boolean | null;
}

export interface ApiResponseDoc {
  status: number;
  description: string;
  contentType: 'application/json' | 'text/csv';
  example: unknown;
}

export interface ApiErrorDoc {
  status: number;
  code: string;
  description: string;
}

export interface ApiEndpointDoc {
  id: string;
  tag: string;
  method: HttpMethod;
  path: string;
  summary: string;
  description: string;
  auth: EndpointAuthType;
  requiresCsrf: boolean;
  pathParams: ApiFieldDoc[];
  queryParams: ApiFieldDoc[];
  requestBody?: {
    description: string;
    fields: ApiFieldDoc[];
    example: Record<string, unknown>;
  };
  responses: ApiResponseDoc[];
  errorCodes: ApiErrorDoc[];
}

export interface GuideSection {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
  table?: {
    headers: string[];
    rows: string[][];
  };
  codeBlock?: {
    language: string;
    title?: string;
    code: string;
  };
  callout?: {
    tone: 'info' | 'warning';
    title: string;
    body: string;
  };
}

export interface ProjectGuideDoc {
  slug: string;
  title: string;
  summary: string;
  sections: GuideSection[];
}

export interface DeveloperDocsPayload {
  title: string;
  version: string;
  basePath: string;
  guides: ProjectGuideDoc[];
  endpoints: ApiEndpointDoc[];
}

export interface DeveloperSessionState {
  unlocked: boolean;
  gateEnabled: boolean;
}

export interface PlaygroundAdminSession {
  accessToken: string;
  user: {
    id: string;
    name: string;
    email: string;
    role: string;
  };
}

export interface PlaygroundExecutionResult {
  status: number;
  statusText: string;
  durationMs: number;
  headers: Record<string, string>;
  contentType: string;
  bodyText: string;
  ok: boolean;
}

export function getDefaultApiBaseUrl(): string {
  return (
    import.meta.env.VITE_API_BASE_URL?.trim() || 'http://localhost:3000/api/v1'
  );
}

export function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, '');
}

export function isValidApiBaseUrl(baseUrl: string): boolean {
  const normalized = normalizeBaseUrl(baseUrl);
  if (!normalized) return false;
  if (normalized.startsWith('/') && !normalized.startsWith('//')) {
    return true;
  }
  try {
    const parsed = new URL(normalized);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function resolveSnippetUrl(url: string): string {
  if (
    url.startsWith('/') &&
    !url.startsWith('//') &&
    typeof window !== 'undefined'
  ) {
    return `${window.location.origin}${url}`;
  }
  return url;
}

export async function getDeveloperSession(): Promise<DeveloperSessionState> {
  const response = await apiClient.get<{ data: DeveloperSessionState }>(
    '/developer/session',
    { withCredentials: true },
  );
  return response.data.data;
}

export async function unlockDeveloperPortal(
  accessKey: string,
): Promise<DeveloperSessionState> {
  const response = await apiClient.post<{ data: DeveloperSessionState }>(
    '/developer/auth',
    { accessKey },
    {
      withCredentials: true,
      headers: { 'X-CSRF-Protection': '1' },
    },
  );
  return response.data.data;
}

export async function logoutDeveloperPortal(): Promise<void> {
  await apiClient.post(
    '/developer/logout',
    {},
    {
      withCredentials: true,
      headers: { 'X-CSRF-Protection': '1' },
    },
  );
}

export async function getDeveloperDocs(): Promise<DeveloperDocsPayload> {
  const response = await apiClient.get<{ data: DeveloperDocsPayload }>(
    '/developer/docs',
    { withCredentials: true },
  );
  return response.data.data;
}

export function getOpenApiDownloadUrl(
  baseUrl = getDefaultApiBaseUrl(),
): string {
  const safeBase = isValidApiBaseUrl(baseUrl)
    ? normalizeBaseUrl(baseUrl)
    : normalizeBaseUrl(getDefaultApiBaseUrl());
  return `${safeBase}/developer/openapi.json?download=1`;
}

export async function downloadOpenApiSpec(): Promise<void> {
  const response = await apiClient.get<Blob>(
    '/developer/openapi.json?download=1',
    {
      withCredentials: true,
      responseType: 'blob',
    },
  );
  const blobUrl = URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = 'usaha-gurame-openapi.json';
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
}

export async function loginAdminForPlayground(
  baseUrl: string,
  email: string,
  password: string,
  signal?: AbortSignal,
): Promise<PlaygroundAdminSession> {
  if (!isValidApiBaseUrl(baseUrl)) {
    throw new Error(
      'Target API Base URL must start with /, http://, or https://.',
    );
  }
  const response = await axios.post<{ data: PlaygroundAdminSession }>(
    `${normalizeBaseUrl(baseUrl)}/auth/login`,
    { email, password },
    {
      withCredentials: true,
      headers: { 'X-CSRF-Protection': '1' },
      timeout: 65_000,
      ...(signal ? { signal } : {}),
    },
  );
  return response.data.data;
}

export async function logoutAdminForPlayground(baseUrl: string): Promise<void> {
  if (!isValidApiBaseUrl(baseUrl)) return;
  await axios.post(
    `${normalizeBaseUrl(baseUrl)}/auth/logout`,
    {},
    {
      withCredentials: true,
      headers: { 'X-CSRF-Protection': '1' },
      timeout: 15_000,
    },
  );
}

export function buildPlaygroundUrl(
  baseUrl: string,
  endpointPath: string,
  pathParams: Record<string, string>,
  queryParams: Record<string, string>,
): string {
  const resolvedPath = endpointPath.replace(/:([A-Za-z0-9_]+)/g, (_, key) =>
    encodeURIComponent(pathParams[key]?.trim() || `:${key}`),
  );
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(queryParams)) {
    const trimmed = value.trim();
    if (trimmed !== '') {
      search.set(key, trimmed);
    }
  }
  const queryString = search.toString();
  return `${normalizeBaseUrl(baseUrl)}${resolvedPath}${queryString ? `?${queryString}` : ''}`;
}

function escapeDoubleQuotedShell(value: string): string {
  return value.replace(/(["\\$`])/g, '\\$1');
}

function escapeSingleQuotedShell(value: string): string {
  return value.replace(/'/g, "'\\''");
}

export function buildCurlSnippet(options: {
  method: HttpMethod;
  url: string;
  requiresCsrf: boolean;
  includeBearer: boolean;
  bearerToken: string;
  bodyText: string;
}): string {
  const snippetUrl = resolveSnippetUrl(options.url);
  const lines = [
    `curl -X ${options.method} "${escapeDoubleQuotedShell(snippetUrl)}"`,
  ];
  if (options.includeBearer) {
    const tokenDisplay = options.bearerToken.trim() || '<ADMIN_ACCESS_TOKEN>';
    lines.push(
      `  -H "Authorization: Bearer ${escapeDoubleQuotedShell(tokenDisplay)}"`,
    );
  }
  if (options.requiresCsrf) {
    lines.push('  -H "X-CSRF-Protection: 1"');
  }
  if (
    options.bodyText.trim() &&
    options.method !== 'GET' &&
    options.method !== 'DELETE'
  ) {
    lines.push('  -H "Content-Type: application/json"');
    lines.push(`  -d '${escapeSingleQuotedShell(options.bodyText.trim())}'`);
  }
  return lines.join(' \\\n');
}

export function buildFetchSnippet(options: {
  method: HttpMethod;
  url: string;
  requiresCsrf: boolean;
  includeBearer: boolean;
  bearerToken: string;
  bodyText: string;
}): string {
  const snippetUrl = resolveSnippetUrl(options.url);
  const headers: Record<string, string> = {};
  if (options.includeBearer) {
    const tokenDisplay = options.bearerToken.trim() || '<ADMIN_ACCESS_TOKEN>';
    headers.Authorization = `Bearer ${tokenDisplay}`;
  }
  if (options.requiresCsrf) {
    headers['X-CSRF-Protection'] = '1';
  }
  const hasBody =
    Boolean(options.bodyText.trim()) &&
    options.method !== 'GET' &&
    options.method !== 'DELETE';
  if (hasBody) {
    headers['Content-Type'] = 'application/json';
  }

  const initLines: string[] = [
    `  method: ${JSON.stringify(options.method)}`,
    `  credentials: "include"`,
  ];
  if (Object.keys(headers).length > 0) {
    const formattedHeaders = JSON.stringify(headers, null, 2)
      .split('\n')
      .map((line, index) => (index === 0 ? line : `  ${line}`))
      .join('\n');
    initLines.push(`  headers: ${formattedHeaders}`);
  }
  if (hasBody) {
    const indentedBody = options.bodyText.trim().split('\n').join('\n  ');
    initLines.push(`  body: JSON.stringify(${indentedBody})`);
  }

  return `const response = await fetch(${JSON.stringify(snippetUrl)}, {\n${initLines.join(',\n')}\n});\nconst payload = await response.json();`;
}

export async function executePlaygroundRequest(options: {
  method: HttpMethod;
  url: string;
  requiresCsrf: boolean;
  bearerToken: string;
  bodyData?: unknown;
  signal?: AbortSignal;
}): Promise<PlaygroundExecutionResult> {
  const headers: Record<string, string> = {};
  if (options.bearerToken.trim()) {
    headers.Authorization = `Bearer ${options.bearerToken.trim()}`;
  }
  if (options.requiresCsrf) {
    headers['X-CSRF-Protection'] = '1';
  }
  if (options.bodyData !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const startedAt = performance.now();
  const response = await axios.request<unknown>({
    method: options.method,
    url: options.url,
    headers,
    data: options.bodyData,
    withCredentials: true,
    timeout: 65_000,
    ...(options.signal ? { signal: options.signal } : {}),
    responseType: 'text',
    transformResponse: [(raw: unknown) => raw],
    validateStatus: () => true,
  });
  const durationMs = Math.max(1, Math.round(performance.now() - startedAt));

  const normalizedHeaders: Record<string, string> = {};
  for (const [key, value] of Object.entries(response.headers)) {
    if (value !== undefined) {
      normalizedHeaders[key] = Array.isArray(value)
        ? value.join(', ')
        : String(value);
    }
  }

  const contentType = normalizedHeaders['content-type'] ?? 'text/plain';
  const rawBody =
    typeof response.data === 'string'
      ? response.data
      : JSON.stringify(response.data ?? '', null, 2);

  let bodyText = rawBody;
  if (contentType.includes('application/json') && rawBody.trim()) {
    try {
      bodyText = JSON.stringify(JSON.parse(rawBody), null, 2);
    } catch {
      bodyText = rawBody;
    }
  }

  return {
    status: response.status,
    statusText: response.statusText || '',
    durationMs,
    headers: normalizedHeaders,
    contentType,
    bodyText,
    ok: response.status >= 200 && response.status < 300,
  };
}

export function extractDeveloperErrorMessage(
  error: unknown,
  fallback = 'Request failed. Please check your input and try again.',
): string {
  if (axios.isAxiosError(error)) {
    const apiMessage = error.response?.data?.error?.message;
    if (typeof apiMessage === 'string' && apiMessage.trim()) {
      return apiMessage;
    }
    if (!error.response) {
      return 'Unable to reach the API server. Check your connection or CORS settings.';
    }
  }
  const described = describeApiError(error);
  return described.message || fallback;
}
