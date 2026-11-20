import { useApiHealth } from '../hooks/use-api-health';

const messages = {
  loading: 'Checking the API connection…',
  connected: 'The API is connected and ready.',
  failed: 'Unable to connect to the API. Please try again.',
};

export function StatusPage() {
  const { state, retry } = useApiHealth();

  return (
    <main className="flex min-h-svh items-center justify-center bg-stone-100 px-6 py-16 text-stone-900">
      <section
        lang="en"
        className="w-full max-w-lg rounded-3xl border border-stone-200 bg-white p-8 shadow-sm sm:p-12"
      >
        <p className="text-xs font-semibold tracking-widest text-stone-500 uppercase">
          Fullstack
        </p>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
          A fresh start.
        </h1>
        <p className="mt-4 leading-relaxed text-stone-600">
          Your application is up and running. Check the connection below to get
          started.
        </p>
        <a
          href="/login"
          lang="id"
          className="mt-6 inline-flex text-sm font-medium text-emerald-800 underline-offset-4 hover:underline"
        >
          Masuk admin
        </a>
        <div className="mt-8 rounded-2xl bg-stone-50 p-5">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                state === 'connected'
                  ? 'bg-emerald-500'
                  : state === 'failed'
                    ? 'bg-red-500'
                    : 'bg-amber-500'
              }`}
            />
            <p role="status" aria-live="polite" className="text-sm leading-6">
              {messages[state]}
            </p>
          </div>
          {state === 'failed' && (
            <button
              type="button"
              onClick={retry}
              className="mt-4 rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-stone-700 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-stone-900"
            >
              Retry connection
            </button>
          )}
        </div>
      </section>
    </main>
  );
}
