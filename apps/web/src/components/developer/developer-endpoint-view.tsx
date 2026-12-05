import { useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  KeyRound,
  LoaderCircle,
  Lock,
  Play,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import {
  buildCurlSnippet,
  buildFetchSnippet,
  buildPlaygroundUrl,
  executePlaygroundRequest,
  extractDeveloperErrorMessage,
  isValidApiBaseUrl,
  type ApiEndpointDoc,
  type ApiFieldDoc,
  type HttpMethod,
  type PlaygroundExecutionResult,
} from '@/api/developer';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

const METHOD_BADGE_STYLES: Record<HttpMethod, string> = {
  GET: 'border-masuk-border bg-masuk-bg text-masuk-text',
  POST: 'border-terjual-border bg-terjual-bg text-terjual-text',
  PUT: 'border-koreksi-border bg-koreksi-bg text-koreksi-text',
  DELETE: 'border-kematian-border bg-kematian-bg text-kematian-text',
};

function FieldTable({
  title,
  fields,
}: {
  title: string;
  fields: ApiFieldDoc[];
}) {
  if (fields.length === 0) return null;

  return (
    <div className="grid min-w-0 gap-2">
      <h3 className="text-sm font-semibold break-words">{title}</h3>
      <div
        tabIndex={0}
        role="region"
        aria-label={title}
        className="max-w-full min-w-0 overflow-x-auto rounded-[var(--radius-control)] border border-border"
      >
        <table className="w-full border-collapse text-left text-xs sm:text-sm">
          <caption className="sr-only">{title}</caption>
          <thead className="bg-muted text-xs font-semibold text-muted-foreground uppercase">
            <tr>
              <th scope="col" className="px-3 py-2">
                Field
              </th>
              <th scope="col" className="px-3 py-2">
                Type
              </th>
              <th scope="col" className="px-3 py-2">
                Required
              </th>
              <th scope="col" className="px-3 py-2">
                Description
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {fields.map((field) => (
              <tr key={field.name} className="align-top">
                <td className="px-3 py-2.5 font-mono text-xs font-semibold [overflow-wrap:anywhere] break-words text-foreground">
                  {field.name}
                </td>
                <td className="px-3 py-2.5 font-mono text-xs [overflow-wrap:anywhere] break-words text-muted-foreground">
                  {field.type}
                </td>
                <td className="px-3 py-2.5">
                  <Badge variant={field.required ? 'terjual' : 'neutral'}>
                    {field.required ? 'Required' : 'Optional'}
                  </Badge>
                </td>
                <td className="px-3 py-2.5 [overflow-wrap:anywhere] break-words text-muted-foreground">
                  <p className="text-foreground/90">{field.description}</p>
                  {field.constraints && (
                    <p className="mt-1 font-mono text-[11px] [overflow-wrap:anywhere] break-words text-muted-foreground">
                      {field.constraints}
                    </p>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

interface DeveloperEndpointViewProps {
  endpoint: ApiEndpointDoc;
  apiBaseUrl: string;
  onApiBaseUrlChange: (value: string) => void;
  bearerToken: string;
  onOpenAuthDialog: () => void;
}

export function DeveloperEndpointView({
  endpoint,
  apiBaseUrl,
  onApiBaseUrlChange,
  bearerToken,
  onOpenAuthDialog,
}: DeveloperEndpointViewProps) {
  const [pathValues, setPathValues] = useState<Record<string, string>>(() => {
    const initialPath: Record<string, string> = {};
    for (const param of endpoint.pathParams) {
      initialPath[param.name] =
        param.example !== undefined && param.example !== null
          ? String(param.example)
          : '';
    }
    return initialPath;
  });
  const [queryValues, setQueryValues] = useState<Record<string, string>>({});
  const [bodyText, setBodyText] = useState(() =>
    endpoint.requestBody
      ? JSON.stringify(endpoint.requestBody.example, null, 2)
      : '',
  );
  const [snippetTab, setSnippetTab] = useState<'curl' | 'fetch'>('curl');
  const [copiedTarget, setCopiedTarget] = useState<
    'snippet' | 'response' | null
  >(null);
  const [running, setRunning] = useState(false);
  const [runnerError, setRunnerError] = useState<string | null>(null);
  const [result, setResult] = useState<PlaygroundExecutionResult | null>(null);
  const [showHeaders, setShowHeaders] = useState(false);
  const copyTimerRef = useRef<number | null>(null);
  const requestAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      requestAbortRef.current?.abort();
    };
  }, []);

  const resolvedUrl = useMemo(
    () =>
      buildPlaygroundUrl(apiBaseUrl, endpoint.path, pathValues, queryValues),
    [apiBaseUrl, endpoint.path, pathValues, queryValues],
  );

  const snippet = useMemo(() => {
    const input = {
      method: endpoint.method,
      url: resolvedUrl,
      requiresCsrf: endpoint.requiresCsrf,
      includeBearer: endpoint.auth === 'admin',
      bearerToken,
      bodyText,
    };
    return snippetTab === 'curl'
      ? buildCurlSnippet(input)
      : buildFetchSnippet(input);
  }, [
    snippetTab,
    endpoint.method,
    endpoint.requiresCsrf,
    endpoint.auth,
    resolvedUrl,
    bearerToken,
    bodyText,
  ]);

  async function handleCopy(target: 'snippet' | 'response', value: string) {
    try {
      await navigator.clipboard.writeText(value);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      setCopiedTarget(target);
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedTarget(null);
        copyTimerRef.current = null;
      }, 1500);
    } catch {
      setCopiedTarget(null);
    }
  }

  function handleResetExampleBody() {
    if (!endpoint.requestBody) return;
    setBodyText(JSON.stringify(endpoint.requestBody.example, null, 2));
    setRunnerError(null);
  }

  async function handleRunRequest() {
    setRunnerError(null);

    if (!isValidApiBaseUrl(apiBaseUrl)) {
      setRunnerError(
        'Target API Base URL must start with /, http://, or https://.',
      );
      return;
    }

    const missingPath = endpoint.pathParams.find(
      (param) => !pathValues[param.name]?.trim(),
    );
    if (missingPath) {
      setRunnerError(
        `Path parameter :${missingPath.name} is required before sending.`,
      );
      return;
    }

    let parsedBody: unknown;
    if (
      endpoint.requestBody &&
      endpoint.method !== 'GET' &&
      endpoint.method !== 'DELETE'
    ) {
      if (bodyText.trim()) {
        try {
          parsedBody = JSON.parse(bodyText);
        } catch {
          setRunnerError('Request body must be valid JSON before sending.');
          return;
        }
      }
    }

    requestAbortRef.current?.abort();
    const controller = new AbortController();
    requestAbortRef.current = controller;

    setRunning(true);
    try {
      const execution = await executePlaygroundRequest({
        method: endpoint.method,
        url: resolvedUrl,
        requiresCsrf: endpoint.requiresCsrf,
        bearerToken: endpoint.auth === 'admin' ? bearerToken : '',
        bodyData: parsedBody,
        signal: controller.signal,
      });
      setResult(execution);
    } catch (err) {
      if (axios.isCancel(err)) return;
      setRunnerError(extractDeveloperErrorMessage(err));
    } finally {
      if (requestAbortRef.current === controller) {
        requestAbortRef.current = null;
        setRunning(false);
      }
    }
  }

  return (
    <div className="grid min-w-0 gap-6">
      <header className="grid min-w-0 gap-3 border-b border-border pb-5">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span
            className={cn(
              'inline-flex shrink-0 rounded-[var(--radius-control)] border px-2.5 py-1 font-mono text-xs font-semibold',
              METHOD_BADGE_STYLES[endpoint.method],
            )}
          >
            {endpoint.method}
          </span>
          <code className="max-w-full rounded-[var(--radius-control)] bg-muted px-2.5 py-1 font-mono text-sm font-semibold [overflow-wrap:anywhere] break-words">
            {endpoint.path}
          </code>
          {endpoint.auth === 'admin' ? (
            <Badge variant="koreksi">
              <Lock className="size-3" aria-hidden="true" />
              Admin Bearer JWT
            </Badge>
          ) : endpoint.auth === 'cookie' ? (
            <Badge variant="terjual">Refresh Cookie</Badge>
          ) : (
            <Badge variant="masuk">Public</Badge>
          )}
          {endpoint.requiresCsrf && (
            <Badge variant="neutral">X-CSRF-Protection: 1</Badge>
          )}
        </div>

        <h1 className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
          {endpoint.summary}
        </h1>
        <p className="max-w-3xl text-sm leading-relaxed text-pretty text-muted-foreground sm:text-base">
          {endpoint.description}
        </p>
      </header>

      <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] xl:items-start">
        {/* Documentation Spec Column */}
        <div className="grid min-w-0 gap-6">
          <Card className="min-w-0">
            <CardHeader className="min-w-0">
              <CardTitle>Request Contract</CardTitle>
            </CardHeader>
            <CardContent className="grid min-w-0 gap-5">
              {endpoint.pathParams.length === 0 &&
                endpoint.queryParams.length === 0 &&
                !endpoint.requestBody && (
                  <p className="text-sm text-muted-foreground">
                    This endpoint does not require path parameters, query
                    parameters, or a request body.
                  </p>
                )}

              <FieldTable
                title="Path Parameters"
                fields={endpoint.pathParams}
              />
              <FieldTable
                title="Query Parameters"
                fields={endpoint.queryParams}
              />
              {endpoint.requestBody && (
                <FieldTable
                  title={`Request Body — ${endpoint.requestBody.description}`}
                  fields={endpoint.requestBody.fields}
                />
              )}
            </CardContent>
          </Card>

          <Card className="min-w-0">
            <CardHeader className="min-w-0">
              <CardTitle>Expected Responses &amp; Error Codes</CardTitle>
            </CardHeader>
            <CardContent className="grid min-w-0 gap-4">
              {endpoint.responses.map((response) => (
                <div key={response.status} className="grid min-w-0 gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="masuk">{response.status}</Badge>
                    <span className="text-sm font-medium break-words">
                      {response.description}
                    </span>
                    <span className="font-mono text-xs break-words text-muted-foreground">
                      {response.contentType}
                    </span>
                  </div>
                  <pre className="max-w-full overflow-x-auto rounded-[var(--radius-control)] border border-border bg-muted/60 p-3 font-mono text-xs leading-relaxed [overflow-wrap:anywhere] break-words whitespace-pre-wrap">
                    <code>
                      {typeof response.example === 'string'
                        ? response.example
                        : JSON.stringify(response.example, null, 2)}
                    </code>
                  </pre>
                </div>
              ))}

              {endpoint.errorCodes.length > 0 && (
                <div className="grid min-w-0 gap-2 pt-2">
                  <h3 className="text-sm font-semibold">Error Codes</h3>
                  <div className="grid min-w-0 gap-2">
                    {endpoint.errorCodes.map((err) => (
                      <div
                        key={`${err.status}-${err.code}`}
                        className="flex min-w-0 flex-wrap items-center gap-2 rounded-[var(--radius-control)] border border-border px-3 py-2 text-xs"
                      >
                        <Badge variant="kematian">{err.status}</Badge>
                        <code className="font-mono font-semibold [overflow-wrap:anywhere] break-words">
                          {err.code}
                        </code>
                        <span className="min-w-0 break-words text-muted-foreground">
                          {err.description}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Live API Runner Column */}
        <div className="grid min-w-0 gap-6 xl:sticky xl:top-20 xl:max-h-[calc(100svh-5.5rem)] xl:overflow-y-auto xl:overscroll-contain xl:pr-1">
          <Card className="min-w-0">
            <CardHeader className="flex min-w-0 flex-row flex-wrap items-center justify-between gap-2">
              <CardTitle>Live API Runner</CardTitle>
              {endpoint.auth === 'admin' && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onOpenAuthDialog}
                >
                  {bearerToken ? (
                    <>
                      <ShieldCheck
                        className="size-3.5 text-primary"
                        aria-hidden="true"
                      />
                      Token Set
                    </>
                  ) : (
                    <>
                      <KeyRound className="size-3.5" aria-hidden="true" />
                      Set Admin Token
                    </>
                  )}
                </Button>
              )}
            </CardHeader>
            <CardContent className="grid min-w-0 gap-4">
              {endpoint.auth === 'admin' && !bearerToken && (
                <Alert variant="warning" className="min-w-0">
                  <div className="flex w-full min-w-0 flex-wrap items-center justify-between gap-2">
                    <span className="min-w-0 break-words">
                      Admin Bearer JWT required. Sign in or paste a token to run
                      this endpoint.
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={onOpenAuthDialog}
                    >
                      Authenticate
                    </Button>
                  </div>
                </Alert>
              )}

              <div className="grid min-w-0 gap-1.5">
                <Label htmlFor="runner-base-url">Target API Base URL</Label>
                <Input
                  id="runner-base-url"
                  className="min-h-10 font-mono text-xs"
                  value={apiBaseUrl}
                  onChange={(event) => onApiBaseUrlChange(event.target.value)}
                />
              </div>

              <div className="min-w-0 rounded-[var(--radius-control)] border border-border bg-muted/50 px-3 py-2 font-mono text-xs [overflow-wrap:anywhere] break-words">
                <span className="font-semibold text-primary">
                  {endpoint.method}
                </span>{' '}
                {resolvedUrl}
              </div>

              {endpoint.pathParams.length > 0 && (
                <div className="grid min-w-0 gap-2">
                  <p className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                    Path Parameters
                  </p>
                  {endpoint.pathParams.map((param) => (
                    <div key={param.name} className="grid min-w-0 gap-1">
                      <Label
                        htmlFor={`path-${param.name}`}
                        className="font-mono text-xs break-words"
                      >
                        :{param.name}
                      </Label>
                      <Input
                        id={`path-${param.name}`}
                        className="min-h-10 font-mono text-xs"
                        value={pathValues[param.name] ?? ''}
                        placeholder={
                          param.example !== undefined
                            ? String(param.example)
                            : param.name
                        }
                        onChange={(event) =>
                          setPathValues((prev) => ({
                            ...prev,
                            [param.name]: event.target.value,
                          }))
                        }
                      />
                    </div>
                  ))}
                </div>
              )}

              {endpoint.queryParams.length > 0 && (
                <div className="grid min-w-0 gap-2">
                  <p className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                    Query Parameters
                  </p>
                  <div className="grid min-w-0 gap-2 sm:grid-cols-2">
                    {endpoint.queryParams.map((param) => (
                      <div key={param.name} className="grid min-w-0 gap-1">
                        <Label
                          htmlFor={`query-${param.name}`}
                          className="font-mono text-xs break-words"
                        >
                          {param.name}
                        </Label>
                        <Input
                          id={`query-${param.name}`}
                          className="min-h-10 font-mono text-xs"
                          value={queryValues[param.name] ?? ''}
                          placeholder={
                            param.example !== undefined &&
                            param.example !== null
                              ? String(param.example)
                              : 'optional'
                          }
                          onChange={(event) =>
                            setQueryValues((prev) => ({
                              ...prev,
                              [param.name]: event.target.value,
                            }))
                          }
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {endpoint.requestBody && (
                <div className="grid min-w-0 gap-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label htmlFor="runner-json-body">
                      Request Body (JSON)
                    </Label>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleResetExampleBody}
                    >
                      <RotateCcw className="size-3.5" aria-hidden="true" />
                      Reset example
                    </Button>
                  </div>
                  <Textarea
                    id="runner-json-body"
                    className="min-h-44 font-mono text-xs leading-relaxed"
                    value={bodyText}
                    onChange={(event) => setBodyText(event.target.value)}
                  />
                </div>
              )}

              {runnerError && (
                <Alert variant="destructive" className="break-words">
                  {runnerError}
                </Alert>
              )}

              <Button
                type="button"
                onClick={handleRunRequest}
                disabled={running}
                className="w-full"
              >
                {running ? (
                  <>
                    <LoaderCircle
                      className="size-4 animate-spin"
                      aria-hidden="true"
                    />
                    Running Request…
                  </>
                ) : (
                  <>
                    <Play className="size-4" aria-hidden="true" />
                    Send Request
                  </>
                )}
              </Button>

              {result && (
                <div className="grid min-w-0 gap-2 rounded-[var(--radius-control)] border border-border bg-muted/40 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={result.ok ? 'masuk' : 'kematian'}>
                        {result.status} {result.statusText}
                      </Badge>
                      <span className="font-mono text-xs text-muted-foreground">
                        {result.durationMs} ms
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setShowHeaders((prev) => !prev)}
                      >
                        Headers
                        {showHeaders ? (
                          <ChevronUp className="size-3.5" aria-hidden="true" />
                        ) : (
                          <ChevronDown
                            className="size-3.5"
                            aria-hidden="true"
                          />
                        )}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleCopy('response', result.bodyText)}
                      >
                        {copiedTarget === 'response' ? (
                          <>
                            <Check className="size-3.5" aria-hidden="true" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="size-3.5" aria-hidden="true" />
                            Copy
                          </>
                        )}
                      </Button>
                    </div>
                  </div>

                  {showHeaders && (
                    <pre className="max-h-40 max-w-full overflow-auto rounded border border-border bg-background p-2.5 font-mono text-[11px] [overflow-wrap:anywhere] break-words whitespace-pre-wrap">
                      <code>{JSON.stringify(result.headers, null, 2)}</code>
                    </pre>
                  )}

                  <pre
                    aria-label="Live API response body"
                    className="max-h-80 max-w-full overflow-auto rounded border border-border bg-background p-3 font-mono text-xs leading-relaxed [overflow-wrap:anywhere] break-words whitespace-pre-wrap"
                  >
                    <code>{result.bodyText || '(empty response body)'}</code>
                  </pre>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="min-w-0">
            <CardHeader className="flex min-w-0 flex-row flex-wrap items-center justify-between gap-2 pb-2">
              <div className="flex flex-wrap items-center gap-1">
                <Button
                  type="button"
                  variant={snippetTab === 'curl' ? 'default' : 'ghost'}
                  size="sm"
                  onClick={() => setSnippetTab('curl')}
                >
                  cURL
                </Button>
                <Button
                  type="button"
                  variant={snippetTab === 'fetch' ? 'default' : 'ghost'}
                  size="sm"
                  onClick={() => setSnippetTab('fetch')}
                >
                  fetch
                </Button>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => handleCopy('snippet', snippet)}
              >
                {copiedTarget === 'snippet' ? (
                  <>
                    <Check className="size-3.5" aria-hidden="true" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="size-3.5" aria-hidden="true" />
                    Copy
                  </>
                )}
              </Button>
            </CardHeader>
            <CardContent className="min-w-0">
              <pre className="max-w-full overflow-x-auto rounded-[var(--radius-control)] border border-border bg-muted/60 p-3 font-mono text-xs leading-relaxed [overflow-wrap:anywhere] break-words whitespace-pre-wrap">
                <code>{snippet}</code>
              </pre>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
