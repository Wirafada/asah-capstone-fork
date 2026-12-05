import { useEffect, useRef, useState, type FormEvent } from 'react';
import axios from 'axios';
import { KeyRound, LoaderCircle, LogOut, ShieldCheck } from 'lucide-react';
import {
  extractDeveloperErrorMessage,
  loginAdminForPlayground,
  type PlaygroundAdminSession,
} from '@/api/developer';
import { ActionSheet } from '@/components/ui/action-sheet';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

interface DeveloperAuthDialogProps {
  open: boolean;
  onClose: () => void;
  apiBaseUrl: string;
  bearerToken: string;
  adminUser: PlaygroundAdminSession['user'] | null;
  onSetBearerToken: (
    token: string,
    user: PlaygroundAdminSession['user'] | null,
  ) => void;
}

export function DeveloperAuthDialog({
  open,
  onClose,
  apiBaseUrl,
  bearerToken,
  adminUser,
  onSetBearerToken,
}: DeveloperAuthDialogProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [manualToken, setManualToken] = useState(bearerToken);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open) {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
    }
    return () => {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
    };
  }, [open]);

  async function handleAdminSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!email.trim() || !password) return;
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setLoading(true);
    setError(null);
    try {
      const session = await loginAdminForPlayground(
        apiBaseUrl,
        email.trim(),
        password,
        controller.signal,
      );
      setManualToken(session.accessToken);
      onSetBearerToken(session.accessToken, session.user);
      setPassword('');
      onClose();
    } catch (err) {
      if (axios.isCancel(err)) return;
      setError(extractDeveloperErrorMessage(err, 'Admin sign-in failed.'));
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
        setLoading(false);
      }
    }
  }

  function handleSaveManualToken() {
    onSetBearerToken(manualToken.trim(), null);
    onClose();
  }

  function handleClearToken() {
    setManualToken('');
    onSetBearerToken('', null);
    onClose();
  }

  return (
    <ActionSheet
      open={open}
      onClose={onClose}
      title="Playground Authorization"
      description="Tokens are kept in browser memory only and attached to admin API requests."
    >
      {bearerToken && (
        <Alert variant="success" className="items-center justify-between">
          <div className="flex items-start gap-2.5">
            <ShieldCheck
              className="mt-0.5 size-4 shrink-0"
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold">Admin Bearer token active</p>
              <p className="text-xs">
                {adminUser
                  ? `Signed in as ${adminUser.name} (${adminUser.email})`
                  : 'Using manually provided JWT token.'}
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleClearToken}
          >
            <LogOut className="size-3.5" aria-hidden="true" />
            Clear
          </Button>
        </Alert>
      )}

      {error && <Alert variant="destructive">{error}</Alert>}

      <form
        onSubmit={handleAdminSignIn}
        className="grid gap-3 rounded-[var(--radius-control)] border border-border p-4"
      >
        <p className="text-sm font-semibold">Sign in with Admin Account</p>
        <div className="grid gap-1.5">
          <Label htmlFor="playground-admin-email">Admin email</Label>
          <Input
            id="playground-admin-email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="admin@example.com"
            disabled={loading}
            required
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="playground-admin-password">Admin password</Label>
          <Input
            id="playground-admin-password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Enter admin password"
            disabled={loading}
            required
          />
        </div>
        <Button type="submit" disabled={loading || !email.trim() || !password}>
          {loading ? (
            <>
              <LoaderCircle
                className="size-4 animate-spin"
                aria-hidden="true"
              />
              Signing in…
            </>
          ) : (
            <>
              <KeyRound className="size-4" aria-hidden="true" />
              Sign in &amp; Apply Token
            </>
          )}
        </Button>
      </form>

      <div className="grid gap-2 rounded-[var(--radius-control)] border border-border p-4">
        <Label htmlFor="playground-manual-token">
          Or paste Bearer JWT manually
        </Label>
        <Textarea
          id="playground-manual-token"
          className="min-h-20 font-mono text-xs"
          placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
          value={manualToken}
          onChange={(event) => setManualToken(event.target.value)}
        />
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleSaveManualToken}
          >
            Apply Token
          </Button>
        </div>
      </div>
    </ActionSheet>
  );
}
