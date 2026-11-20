import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { describeAuthError, signOut } from '@/api/auth';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';

export function DashboardPage() {
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submitting = useRef(false);
  async function logout() {
    if (submitting.current) return;
    submitting.current = true;
    setPending(true);
    setError(null);
    try {
      const message = await signOut();
      toast.success(message);
      navigate('/login', { replace: true, state: { success: message } });
    } catch (failure) {
      setError(describeAuthError(failure).message);
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }
  return (
    <main className="mx-auto min-h-svh max-w-6xl px-6 py-8">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b pb-6">
        <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
        <nav aria-label="Akun admin" className="flex items-center gap-2">
          <Button variant="ghost" asChild>
            <Link to="/settings/password">Ubah kata sandi</Link>
          </Button>
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => {
              void logout();
            }}
          >
            {pending ? 'Memproses…' : 'Keluar'}
          </Button>
        </nav>
      </header>
      {error && (
        <Alert variant="warning" className="mt-6">
          {error}
        </Alert>
      )}
    </main>
  );
}
