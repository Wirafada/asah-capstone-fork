import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Code2,
  Download,
  KeyRound,
  LoaderCircle,
  Lock,
  Menu,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  downloadOpenApiSpec,
  extractDeveloperErrorMessage,
  getDefaultApiBaseUrl,
  getDeveloperDocs,
  getDeveloperSession,
  logoutAdminForPlayground,
  logoutDeveloperPortal,
  unlockDeveloperPortal,
  type DeveloperDocsPayload,
  type DeveloperSessionState,
  type PlaygroundAdminSession,
} from '@/api/developer';
import { DeveloperAuthDialog } from '@/components/developer/developer-auth-dialog';
import { DeveloperEndpointView } from '@/components/developer/developer-endpoint-view';
import { DeveloperGuideView } from '@/components/developer/developer-guide-view';
import { DeveloperSidebar } from '@/components/developer/developer-sidebar';
import { DeveloperUnlock } from '@/components/developer/developer-unlock';
import { ThemeToggle } from '@/components/theme-toggle';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

interface DeveloperPageProps {
  basePath?: string;
}

export function DeveloperPage({ basePath = '' }: DeveloperPageProps) {
  const { guideSlug, endpointId } = useParams<{
    guideSlug?: string;
    endpointId?: string;
  }>();
  const navigate = useNavigate();
  const drawerId = useId();
  const drawerRef = useRef<HTMLDialogElement>(null);

  const [session, setSession] = useState<DeveloperSessionState | null>(null);
  const [docs, setDocs] = useState<DeveloperDocsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [unlocking, setUnlocking] = useState(false);

  const [search, setSearch] = useState('');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [apiBaseUrl, setApiBaseUrl] = useState(getDefaultApiBaseUrl);
  const [bearerToken, setBearerToken] = useState('');
  const [adminUser, setAdminUser] = useState<
    PlaygroundAdminSession['user'] | null
  >(null);
  const [authDialogOpen, setAuthDialogOpen] = useState(false);
  const [downloadingSpec, setDownloadingSpec] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const fetchPortalData = useCallback(async () => {
    try {
      const nextSession = await getDeveloperSession();
      const docsPayload = nextSession.unlocked
        ? await getDeveloperDocs()
        : null;
      return { nextSession, docsPayload, error: null as string | null };
    } catch (err) {
      return {
        nextSession: null,
        docsPayload: null,
        error: extractDeveloperErrorMessage(
          err,
          'Unable to load the developer portal.',
        ),
      };
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetchPortalData().then((outcome) => {
      if (cancelled) return;
      setSession(outcome.nextSession);
      setDocs(outcome.docsPayload);
      setLoadError(outcome.error);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchPortalData]);

  useEffect(() => {
    const drawer = drawerRef.current;
    if (!drawer) return;
    if (mobileNavOpen && !drawer.open) {
      if (typeof drawer.showModal === 'function') {
        drawer.showModal();
      } else {
        drawer.setAttribute('open', '');
      }
    } else if (!mobileNavOpen && drawer.open) {
      if (typeof drawer.close === 'function') {
        drawer.close();
      } else {
        drawer.removeAttribute('open');
      }
    }
  }, [mobileNavOpen]);

  // Fallback for browsers without native <dialog closedby="any"> support (e.g. Safari).
  useEffect(() => {
    const drawer = drawerRef.current;
    if (
      !drawer ||
      typeof HTMLDialogElement === 'undefined' ||
      'closedBy' in HTMLDialogElement.prototype
    ) {
      return;
    }

    let pressedOutside = false;
    const isOutside = (event: PointerEvent) => {
      const rect = drawer.getBoundingClientRect();
      return (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
      );
    };

    const onPointerDown = (event: PointerEvent) => {
      pressedOutside = isOutside(event);
    };

    const onPointerUp = (event: PointerEvent) => {
      const wasOutside = pressedOutside;
      pressedOutside = false;
      if (wasOutside && isOutside(event) && drawer.open) {
        if (typeof drawer.close === 'function') drawer.close();
        else setMobileNavOpen(false);
      }
    };

    const onPointerCancel = () => {
      pressedOutside = false;
    };

    drawer.addEventListener('pointerdown', onPointerDown);
    drawer.addEventListener('pointerup', onPointerUp);
    drawer.addEventListener('pointercancel', onPointerCancel);
    return () => {
      drawer.removeEventListener('pointerdown', onPointerDown);
      drawer.removeEventListener('pointerup', onPointerUp);
      drawer.removeEventListener('pointercancel', onPointerCancel);
    };
  }, []);

  async function handleRetry() {
    setLoading(true);
    setLoadError(null);
    const outcome = await fetchPortalData();
    setSession(outcome.nextSession);
    setDocs(outcome.docsPayload);
    setLoadError(outcome.error);
    setLoading(false);
  }

  async function handleUnlock(accessKey: string) {
    setUnlocking(true);
    setUnlockError(null);
    try {
      const nextSession = await unlockDeveloperPortal(accessKey);
      setSession(nextSession);
      const docsPayload = await getDeveloperDocs();
      setDocs(docsPayload);
    } catch (err) {
      setUnlockError(
        extractDeveloperErrorMessage(err, 'Invalid developer access key.'),
      );
    } finally {
      setUnlocking(false);
    }
  }

  async function handleLock() {
    try {
      await Promise.allSettled([
        logoutDeveloperPortal(),
        ...(bearerToken || adminUser
          ? [logoutAdminForPlayground(apiBaseUrl)]
          : []),
      ]);
    } catch {
      // Clear local state regardless of network result.
    }
    setBearerToken('');
    setAdminUser(null);
    setActionError(null);
    setDocs(null);
    setSession((prev) =>
      prev
        ? { ...prev, unlocked: false }
        : { unlocked: false, gateEnabled: true },
    );
  }

  async function handleDownloadOpenApi() {
    setActionError(null);
    setDownloadingSpec(true);
    try {
      await downloadOpenApiSpec();
    } catch (err) {
      setActionError(
        extractDeveloperErrorMessage(
          err,
          'Unable to download the OpenAPI 3.1 specification.',
        ),
      );
    } finally {
      setDownloadingSpec(false);
    }
  }

  function closeMobileNav() {
    setMobileNavOpen(false);
  }

  function handleSelectGuide(slug: string) {
    setMobileNavOpen(false);
    navigate(`${basePath}/guides/${slug}`);
  }

  function handleSelectEndpoint(id: string) {
    setMobileNavOpen(false);
    navigate(`${basePath}/endpoints/${id}`);
  }

  const matchedEndpoint = endpointId
    ? docs?.endpoints.find((item) => item.id === endpointId)
    : undefined;
  const matchedGuide = guideSlug
    ? docs?.guides.find((item) => item.slug === guideSlug)
    : undefined;
  const unmatchedRoute = Boolean(
    docs && ((endpointId && !matchedEndpoint) || (guideSlug && !matchedGuide)),
  );

  const activeGuide =
    !docs || unmatchedRoute
      ? undefined
      : matchedEndpoint
        ? undefined
        : (matchedGuide ??
          (docs.endpoints.length === 0 ? docs.guides[0] : undefined));
  const activeEndpoint =
    !docs || unmatchedRoute
      ? undefined
      : (matchedEndpoint ?? (activeGuide ? undefined : docs.endpoints[0]));

  useEffect(() => {
    const previousTitle = document.title;
    if (activeEndpoint) {
      document.title = `${activeEndpoint.method} ${activeEndpoint.path} | Usaha Gurame Developer Portal`;
    } else if (activeGuide) {
      document.title = `${activeGuide.title} | Usaha Gurame Developer Portal`;
    } else if (unmatchedRoute) {
      document.title = 'Not Found | Usaha Gurame Developer Portal';
    } else if (session?.gateEnabled && !session.unlocked) {
      document.title = 'Unlock | Usaha Gurame Developer Portal';
    } else {
      document.title = 'Usaha Gurame Developer Portal';
    }
    return () => {
      document.title = previousTitle;
    };
  }, [activeEndpoint, activeGuide, unmatchedRoute, session]);

  if (loading) {
    return (
      <main
        lang="en"
        className="flex min-h-svh items-center justify-center bg-background p-6 text-foreground"
      >
        <div
          className="flex items-center gap-3 text-sm text-muted-foreground"
          role="status"
        >
          <LoaderCircle
            className="size-5 animate-spin text-primary"
            aria-hidden="true"
          />
          Loading developer portal…
        </div>
      </main>
    );
  }

  if (loadError) {
    return (
      <main
        lang="en"
        className="flex min-h-svh items-center justify-center bg-background p-6 text-foreground"
      >
        <div className="grid w-full max-w-md gap-4">
          <Alert variant="destructive">{loadError}</Alert>
          <Button type="button" onClick={() => void handleRetry()}>
            Retry
          </Button>
        </div>
      </main>
    );
  }

  if (session && session.gateEnabled && !session.unlocked) {
    return (
      <DeveloperUnlock
        onUnlock={handleUnlock}
        errorMessage={unlockError}
        submitting={unlocking}
      />
    );
  }

  if (!docs) {
    return null;
  }

  const activeSelection = activeEndpoint
    ? ({ kind: 'endpoint', id: activeEndpoint.id } as const)
    : ({
        kind: 'guide',
        slug: activeGuide?.slug ?? docs.guides[0]?.slug ?? '',
      } as const);

  return (
    <div
      lang="en"
      className="min-h-svh w-full max-w-full bg-background text-foreground"
    >
      <a
        href="#developer-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-[var(--radius-control)] focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground focus:shadow-lg"
      >
        Skip to main content
      </a>

      <header className="sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur">
        <div className="mx-auto flex min-h-16 max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-11 shrink-0 lg:hidden"
              aria-label="Toggle documentation menu"
              aria-expanded={mobileNavOpen}
              aria-controls={drawerId}
              onClick={() => setMobileNavOpen((prev) => !prev)}
            >
              {mobileNavOpen ? (
                <X className="size-4" aria-hidden="true" />
              ) : (
                <Menu className="size-4" aria-hidden="true" />
              )}
            </Button>

            <span className="grid size-9 shrink-0 place-items-center rounded-[var(--radius-control)] bg-primary text-primary-foreground">
              <Code2 className="size-4" aria-hidden="true" />
            </span>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="text-sm font-semibold sm:text-base">
                Usaha Gurame
              </span>
              <Badge variant="neutral" className="font-mono text-[11px]">
                Developer Portal v{docs.version}
              </Badge>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant={bearerToken ? 'outline' : 'default'}
              size="sm"
              aria-label={bearerToken ? 'Admin Auth Active' : 'Authorize'}
              onClick={() => setAuthDialogOpen(true)}
            >
              {bearerToken ? (
                <>
                  <ShieldCheck
                    className="size-4 text-primary"
                    aria-hidden="true"
                  />
                  <span className="hidden sm:inline">Admin Auth Active</span>
                  <span className="sm:hidden">Auth</span>
                </>
              ) : (
                <>
                  <KeyRound className="size-4" aria-hidden="true" />
                  <span className="hidden sm:inline">Authorize</span>
                </>
              )}
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={downloadingSpec}
              aria-label="Download OpenAPI 3.1 specification"
              onClick={() => void handleDownloadOpenApi()}
            >
              {downloadingSpec ? (
                <LoaderCircle
                  className="size-4 animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <Download className="size-4" aria-hidden="true" />
              )}
              <span className="hidden md:inline">OpenAPI 3.1</span>
            </Button>

            {session?.gateEnabled && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void handleLock()}
                aria-label="Lock developer portal"
              >
                <Lock className="size-4" aria-hidden="true" />
                <span className="hidden md:inline">Lock</span>
              </Button>
            )}

            <ThemeToggle className="size-10" />
          </div>
        </div>
      </header>

      <div className="mx-auto grid w-full max-w-[1440px] min-w-0 lg:grid-cols-[290px_minmax(0,1fr)]">
        {/* Desktop Sidebar */}
        <aside className="hidden min-w-0 border-r border-border bg-card/50 p-4 lg:sticky lg:top-16 lg:block lg:h-[calc(100svh-4rem)] lg:overflow-y-auto lg:overscroll-contain">
          <DeveloperSidebar
            guides={docs.guides}
            endpoints={docs.endpoints}
            search={search}
            onSearchChange={setSearch}
            activeSelection={activeSelection}
            onSelectGuide={handleSelectGuide}
            onSelectEndpoint={handleSelectEndpoint}
          />
        </aside>

        {/* Mobile Modal Navigation Drawer */}
        <dialog
          ref={drawerRef}
          id={drawerId}
          aria-label="Developer documentation navigation"
          {...({ closedby: 'any' } as Record<string, string>)}
          onClose={closeMobileNav}
          className="fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-[min(22rem,88dvw)] max-w-full overflow-x-hidden overflow-y-auto overscroll-contain border-0 border-r border-border bg-card p-0 text-foreground shadow-xl backdrop:bg-stone-950/55 backdrop:backdrop-blur-[2px] lg:hidden"
        >
          <div className="flex min-h-full min-w-0 flex-col gap-4 p-4">
            <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
              <span className="text-sm font-semibold">API &amp; Guides</span>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-11 shrink-0"
                aria-label="Close navigation menu"
                onClick={closeMobileNav}
              >
                <X className="size-4" aria-hidden="true" />
              </Button>
            </div>
            {mobileNavOpen && (
              <DeveloperSidebar
                guides={docs.guides}
                endpoints={docs.endpoints}
                search={search}
                onSearchChange={setSearch}
                activeSelection={activeSelection}
                onSelectGuide={handleSelectGuide}
                onSelectEndpoint={handleSelectEndpoint}
              />
            )}
          </div>
        </dialog>

        <main id="developer-main" tabIndex={-1} className="min-w-0 p-4 sm:p-8">
          {actionError && (
            <Alert variant="destructive" className="mb-6">
              {actionError}
            </Alert>
          )}
          {unmatchedRoute ? (
            <div className="grid max-w-lg gap-4 rounded-[var(--radius-card)] border border-border bg-card p-6">
              <h1 className="text-xl font-semibold">
                Documentation item not found
              </h1>
              <p className="text-sm text-muted-foreground">
                The requested guide or endpoint identifier does not exist in
                this API reference.
              </p>
              <div>
                <Button type="button" onClick={() => navigate(basePath || '/')}>
                  Back to API Reference
                </Button>
              </div>
            </div>
          ) : activeGuide ? (
            <DeveloperGuideView guide={activeGuide} />
          ) : activeEndpoint ? (
            <DeveloperEndpointView
              key={activeEndpoint.id}
              endpoint={activeEndpoint}
              apiBaseUrl={apiBaseUrl}
              onApiBaseUrlChange={setApiBaseUrl}
              bearerToken={bearerToken}
              onOpenAuthDialog={() => setAuthDialogOpen(true)}
            />
          ) : null}
        </main>
      </div>

      <DeveloperAuthDialog
        key={bearerToken || 'unauthenticated'}
        open={authDialogOpen}
        onClose={() => setAuthDialogOpen(false)}
        apiBaseUrl={apiBaseUrl}
        bearerToken={bearerToken}
        adminUser={adminUser}
        onSetBearerToken={(token, user) => {
          setBearerToken(token);
          setAdminUser(user);
        }}
      />
    </div>
  );
}
