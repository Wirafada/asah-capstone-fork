import { useApiHealth } from '../hooks/use-api-health';
import { resolveAppMode } from '../lib/app-mode';

const messages = {
  loading: 'Checking the API connection…',
  connected: 'The API is connected and ready.',
  failed: 'Unable to connect to the API. Please try again.',
};

export function StatusPage({
  showAdminLink = resolveAppMode() !== 'customer',
}: {
  showAdminLink?: boolean;
}) {
  const { state, retry } = useApiHealth();

  return (
    <main className="flex min-h-svh items-center justify-center bg-background px-6 py-16 text-foreground">
      <section
        lang="en"
        className="w-full max-w-lg rounded-[var(--radius-card)] border border-border bg-card p-8 sm:p-12"
      >
        <p className="font-mono text-xs font-medium tracking-widest text-muted-foreground uppercase">
          Usaha Gurame
        </p>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
          A fresh start.
        </h1>
        <p className="mt-4 leading-relaxed text-muted-foreground">
          Your application is up and running. Check the connection below to get
          started.
        </p>
        {showAdminLink && (
          <a
            href="/login"
            lang="id"
            className="mt-6 inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            Masuk admin
          </a>
        )}
        <div className="mt-8 rounded-[var(--radius-control)] border border-border bg-muted p-5">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                state === 'connected'
                  ? 'bg-emerald-500'
                  : state === 'failed'
                    ? 'bg-destructive'
                    : 'bg-amber-500'
              }`}
            />
            <p
              role="status"
              aria-live="polite"
              className="font-mono text-sm leading-6"
            >
              {messages[state]}
            </p>
          </div>
          {state === 'failed' && (
            <button
              type="button"
              onClick={retry}
              className="mt-4 min-h-12 cursor-pointer rounded-[var(--radius-control)] bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
            >
              Retry connection
            </button>
          )}
        </div>
      </section>
    </main>
  );
}
