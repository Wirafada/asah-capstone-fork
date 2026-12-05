import { useState, type FormEvent } from 'react';
import { KeyRound, LoaderCircle, Lock } from 'lucide-react';
import { ThemeToggle } from '@/components/theme-toggle';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface DeveloperUnlockProps {
  onUnlock: (accessKey: string) => Promise<void>;
  errorMessage: string | null;
  submitting: boolean;
}

export function DeveloperUnlock({
  onUnlock,
  errorMessage,
  submitting,
}: DeveloperUnlockProps) {
  const [accessKey, setAccessKey] = useState('');

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accessKey.trim() || submitting) return;
    await onUnlock(accessKey);
  }

  return (
    <main
      lang="en"
      className="flex min-h-svh flex-col items-center justify-center bg-background px-4 py-12 text-foreground"
    >
      <div className="mb-6 flex w-full max-w-md items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-[var(--radius-control)] bg-primary text-primary-foreground">
            <KeyRound className="size-4" aria-hidden="true" />
          </span>
          <div>
            <p className="font-mono text-xs font-medium tracking-widest text-muted-foreground uppercase">
              Usaha Gurame
            </p>
            <p className="text-sm font-semibold">Developer Portal</p>
          </div>
        </div>
        <ThemeToggle />
      </div>

      <Card className="w-full max-w-md">
        <CardHeader>
          <div className="flex items-center gap-2 text-primary">
            <Lock className="size-4" aria-hidden="true" />
            <span className="font-mono text-xs font-medium tracking-wider uppercase">
              Protected Reference
            </span>
          </div>
          <CardTitle className="mt-1">Unlock API Documentation</CardTitle>
          <CardDescription>
            Enter the shared developer access key configured on the API server
            to view endpoint specs, project guides, and run live requests.
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={handleSubmit} className="grid gap-4">
            {errorMessage && (
              <Alert variant="destructive">{errorMessage}</Alert>
            )}

            <div className="grid gap-2">
              <Label htmlFor="developer-access-key">Developer access key</Label>
              <Input
                id="developer-access-key"
                type="password"
                autoComplete="current-password"
                placeholder="Enter shared developer access key"
                value={accessKey}
                onChange={(event) => setAccessKey(event.target.value)}
                disabled={submitting}
                required
              />
            </div>

            <Button type="submit" disabled={submitting || !accessKey.trim()}>
              {submitting ? (
                <>
                  <LoaderCircle
                    className="size-4 animate-spin"
                    aria-hidden="true"
                  />
                  Verifying…
                </>
              ) : (
                'Unlock Developer Portal'
              )}
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
