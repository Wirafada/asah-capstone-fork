import { useMemo } from 'react';
import { BookOpen, Lock, Search } from 'lucide-react';
import type {
  ApiEndpointDoc,
  HttpMethod,
  ProjectGuideDoc,
} from '@/api/developer';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

const METHOD_BADGE_STYLES: Record<HttpMethod, string> = {
  GET: 'border-masuk-border bg-masuk-bg text-masuk-text',
  POST: 'border-terjual-border bg-terjual-bg text-terjual-text',
  PUT: 'border-koreksi-border bg-koreksi-bg text-koreksi-text',
  DELETE: 'border-kematian-border bg-kematian-bg text-kematian-text',
};

interface DeveloperSidebarProps {
  guides: ProjectGuideDoc[];
  endpoints: ApiEndpointDoc[];
  search: string;
  onSearchChange: (value: string) => void;
  activeSelection:
    { kind: 'guide'; slug: string } | { kind: 'endpoint'; id: string };
  onSelectGuide: (slug: string) => void;
  onSelectEndpoint: (id: string) => void;
}

export function DeveloperSidebar({
  guides,
  endpoints,
  search,
  onSearchChange,
  activeSelection,
  onSelectGuide,
  onSelectEndpoint,
}: DeveloperSidebarProps) {
  const normalizedQuery = search.trim().toLowerCase();

  const filteredGuides = useMemo(
    () =>
      guides.filter((guide) => {
        if (!normalizedQuery) return true;
        return (
          guide.title.toLowerCase().includes(normalizedQuery) ||
          guide.summary.toLowerCase().includes(normalizedQuery)
        );
      }),
    [guides, normalizedQuery],
  );

  const groupedEndpoints = useMemo(() => {
    const filtered = endpoints.filter((endpoint) => {
      if (!normalizedQuery) return true;
      return (
        endpoint.path.toLowerCase().includes(normalizedQuery) ||
        endpoint.summary.toLowerCase().includes(normalizedQuery) ||
        endpoint.tag.toLowerCase().includes(normalizedQuery) ||
        endpoint.method.toLowerCase().includes(normalizedQuery)
      );
    });

    const grouped = new Map<string, ApiEndpointDoc[]>();
    for (const endpoint of filtered) {
      const group = grouped.get(endpoint.tag) ?? [];
      group.push(endpoint);
      grouped.set(endpoint.tag, group);
    }
    return Array.from(grouped.entries());
  }, [endpoints, normalizedQuery]);

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div
        role="search"
        aria-label="Filter guides and endpoints"
        className="relative min-w-0"
      >
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          type="search"
          aria-label="Filter guides and endpoints"
          placeholder="Filter endpoints or guides…"
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          className="min-h-10 pl-9 text-sm"
        />
      </div>

      <nav
        aria-label="Developer documentation"
        className="flex min-w-0 flex-col gap-6 pb-8"
      >
        {filteredGuides.length > 0 && (
          <section className="flex min-w-0 flex-col gap-1.5">
            <h2 className="px-2 font-mono text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
              Project Guides
            </h2>
            {filteredGuides.map((guide) => {
              const isActive =
                activeSelection.kind === 'guide' &&
                activeSelection.slug === guide.slug;
              return (
                <button
                  key={guide.slug}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => onSelectGuide(guide.slug)}
                  className={cn(
                    'flex min-h-11 w-full min-w-0 cursor-pointer items-start gap-2.5 rounded-[var(--radius-control)] px-2.5 py-2 text-left text-sm transition-colors',
                    isActive
                      ? 'bg-accent font-semibold text-accent-foreground'
                      : 'text-foreground hover:bg-muted',
                  )}
                >
                  <BookOpen
                    className="mt-0.5 size-4 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1 break-words">
                    {guide.title}
                  </span>
                </button>
              );
            })}
          </section>
        )}

        {groupedEndpoints.map(([tag, items]) => (
          <section key={tag} className="flex min-w-0 flex-col gap-1">
            <h2 className="px-2 font-mono text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
              {tag}
            </h2>
            {items.map((endpoint) => {
              const isActive =
                activeSelection.kind === 'endpoint' &&
                activeSelection.id === endpoint.id;
              return (
                <button
                  key={endpoint.id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => onSelectEndpoint(endpoint.id)}
                  className={cn(
                    'flex min-h-11 w-full min-w-0 cursor-pointer items-start gap-2 rounded-[var(--radius-control)] px-2.5 py-2 text-left transition-colors',
                    isActive
                      ? 'bg-accent text-accent-foreground'
                      : 'text-foreground hover:bg-muted',
                  )}
                >
                  <span
                    className={cn(
                      'mt-0.5 inline-flex w-13 shrink-0 justify-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold',
                      METHOD_BADGE_STYLES[endpoint.method],
                    )}
                  >
                    {endpoint.method}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p
                      className={cn(
                        'font-mono text-xs leading-snug [overflow-wrap:anywhere] break-words',
                        isActive ? 'font-semibold' : 'font-medium',
                      )}
                    >
                      {endpoint.path}
                    </p>
                    <p className="mt-0.5 text-xs leading-snug break-words text-muted-foreground">
                      {endpoint.summary}
                    </p>
                  </div>
                  {endpoint.auth === 'admin' && (
                    <Lock
                      className="mt-1 size-3.5 shrink-0 text-muted-foreground"
                      aria-label="Requires admin token"
                    />
                  )}
                </button>
              );
            })}
          </section>
        ))}

        {filteredGuides.length === 0 && groupedEndpoints.length === 0 && (
          <p className="px-2 text-sm text-muted-foreground">
            No matching guides or endpoints.
          </p>
        )}
      </nav>
    </div>
  );
}
