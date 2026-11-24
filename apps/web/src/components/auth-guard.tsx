import { Navigate, Outlet } from 'react-router-dom';
import { LoaderCircle } from 'lucide-react';
import { retrySession } from '@/api/auth';
import { useAuth } from '@/hooks/use-auth';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';

export function AuthGuard({ guest = false }: { guest?: boolean }) {
  const session = useAuth();
  if (session.status === 'loading')
    return (
      <main
        className="flex min-h-svh items-center justify-center gap-3 bg-background text-foreground"
        role="status"
      >
        <LoaderCircle
          className="size-5 animate-spin text-primary"
          aria-hidden="true"
        />
        Memeriksa sesi…
      </main>
    );
  if (session.status === 'unavailable')
    return (
      <main className="mx-auto flex min-h-svh max-w-md flex-col justify-center gap-4 px-6">
        <Alert variant="warning">{session.notice}</Alert>
        <Button
          onClick={() => {
            void retrySession();
          }}
        >
          Coba lagi
        </Button>
      </main>
    );
  if (guest && session.status === 'authenticated')
    return <Navigate to="/dashboard" replace />;
  if (!guest && session.status !== 'authenticated')
    return <Navigate to="/login" replace />;
  return <Outlet />;
}
