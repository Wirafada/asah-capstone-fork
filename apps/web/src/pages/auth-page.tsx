import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  LoaderCircle,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  changePassword,
  describeAuthError,
  forgotPassword,
  resetPassword,
  signIn,
  type AuthFailure,
} from '@/api/auth';
import { useAuth } from '@/hooks/use-auth';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

type Mode = 'login' | 'forgot' | 'reset' | 'change';
const content = {
  login: {
    title: 'Masuk admin',
    description: 'Masuk untuk mengelola usaha gurame Anda.',
    submit: 'Masuk',
  },
  forgot: {
    title: 'Lupa kata sandi?',
    description: 'Masukkan email admin untuk menerima tautan pemulihan.',
    submit: 'Kirim tautan pemulihan',
  },
  reset: {
    title: 'Atur ulang kata sandi',
    description: 'Buat kata sandi baru untuk akun admin Anda.',
    submit: 'Simpan kata sandi baru',
  },
  change: {
    title: 'Ubah kata sandi',
    description: 'Setelah perubahan, Anda akan keluar dari semua sesi.',
    submit: 'Ubah kata sandi',
  },
};
interface Field {
  name: string;
  label: string;
  type: 'email' | 'password';
  autoComplete: string;
}
const fields: Record<Mode, Field[]> = {
  login: [
    { name: 'email', label: 'Email', type: 'email', autoComplete: 'username' },
    {
      name: 'password',
      label: 'Kata sandi',
      type: 'password',
      autoComplete: 'current-password',
    },
  ],
  forgot: [
    { name: 'email', label: 'Email', type: 'email', autoComplete: 'email' },
  ],
  reset: [
    {
      name: 'newPassword',
      label: 'Kata sandi baru',
      type: 'password',
      autoComplete: 'new-password',
    },
    {
      name: 'confirmPassword',
      label: 'Konfirmasi kata sandi',
      type: 'password',
      autoComplete: 'new-password',
    },
  ],
  change: [
    {
      name: 'currentPassword',
      label: 'Kata sandi saat ini',
      type: 'password',
      autoComplete: 'current-password',
    },
    {
      name: 'newPassword',
      label: 'Kata sandi baru',
      type: 'password',
      autoComplete: 'new-password',
    },
    {
      name: 'confirmPassword',
      label: 'Konfirmasi kata sandi',
      type: 'password',
      autoComplete: 'new-password',
    },
  ],
};

function PasswordField({
  field,
  error,
  disabled,
}: {
  field: Field;
  error?: string;
  disabled: boolean;
}) {
  const [visible, setVisible] = useState(false);
  const hint = field.name === 'newPassword';
  const describedBy =
    [error ? `${field.name}-error` : '', hint ? `${field.name}-hint` : '']
      .filter(Boolean)
      .join(' ') || undefined;
  return (
    <div className="grid gap-2.5">
      <Label htmlFor={field.name}>{field.label}</Label>
      <div className="relative">
        <Input
          id={field.name}
          name={field.name}
          type={field.type === 'password' && visible ? 'text' : field.type}
          autoComplete={field.autoComplete}
          required
          disabled={disabled}
          aria-invalid={!!error}
          aria-describedby={describedBy}
          className={field.type === 'password' ? 'pr-11' : ''}
        />
        {field.type === 'password' && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="absolute top-0 right-0"
            disabled={disabled}
            aria-label={`${visible ? 'Sembunyikan' : 'Tampilkan'} ${field.label.toLowerCase()}`}
            aria-pressed={visible}
            onClick={() => setVisible(!visible)}
          >
            {visible ? <EyeOff /> : <Eye />}
          </Button>
        )}
      </div>
      {hint && (
        <p
          id={`${field.name}-hint`}
          className="text-xs leading-relaxed text-muted-foreground"
        >
          Gunakan 15–128 karakter. Spasi dan karakter Unicode diperbolehkan.
        </p>
      )}
      {error && (
        <p id={`${field.name}-error`} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export function AuthPage({ mode }: { mode: Mode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const session = useAuth();
  const [token] = useState(() =>
    mode === 'reset'
      ? (new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '')
      : '',
  );
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  const [failure, setFailure] = useState<AuthFailure | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const feedbackRef = useRef<HTMLDivElement>(null);
  const copy = content[mode];
  useEffect(() => {
    if (mode === 'reset' && window.location.hash)
      window.history.replaceState(
        window.history.state,
        '',
        `${window.location.pathname}${window.location.search}`,
      );
  }, [mode]);
  useEffect(() => {
    if (failure) feedbackRef.current?.focus();
  }, [failure]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const values = Object.fromEntries(
      new FormData(event.currentTarget),
    ) as Record<string, string>;
    const errors: Record<string, string> = {};
    for (const field of fields[mode])
      if (!values[field.name])
        errors[field.name] = `${field.label} wajib diisi.`;
    if (
      values.newPassword &&
      (Array.from(values.newPassword).length < 15 ||
        Array.from(values.newPassword).length > 128)
    )
      errors.newPassword = 'Kata sandi harus berisi 15–128 karakter.';
    if (values.confirmPassword && values.confirmPassword !== values.newPassword)
      errors.confirmPassword = 'Konfirmasi kata sandi tidak cocok.';
    if (Object.keys(errors).length) {
      setFailure({
        message: 'Periksa kembali data yang Anda masukkan.',
        fields: errors,
        warning: false,
      });
      return;
    }
    submitting.current = true;
    setPending(true);
    setFailure(null);
    setSuccess(null);
    try {
      let message: string;
      if (mode === 'login')
        message = await signIn(values.email!, values.password!);
      else if (mode === 'forgot') message = await forgotPassword(values.email!);
      else if (mode === 'reset')
        message = await resetPassword(
          token,
          values.newPassword!,
          values.confirmPassword!,
        );
      else
        message = await changePassword(
          values.currentPassword!,
          values.newPassword!,
          values.confirmPassword!,
        );
      toast.success(message);
      if (mode === 'forgot') setSuccess(message);
      else
        navigate(mode === 'login' ? '/dashboard' : '/login', {
          replace: true,
          state: { success: message },
        });
    } catch (error) {
      const described = describeAuthError(error);
      setFailure(described);
      if (described.warning) toast.warning(described.message);
      else toast.error(described.message);
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }
  const flash = (location.state as { success?: string } | null)?.success;
  const invalidLink = mode === 'reset' && !/^[A-Za-z0-9_-]{43}$/.test(token);
  return (
    <main className="flex min-h-svh items-center justify-center px-4 py-12 sm:px-6">
      <div className="w-full max-w-md">
        <div className="mb-7 flex items-center justify-center gap-2 text-sm font-medium text-primary">
          <ShieldCheck className="size-5" aria-hidden="true" />
          Area admin
        </div>
        <Card>
          <CardHeader>
            <CardTitle>{copy.title}</CardTitle>
            <CardDescription>{copy.description}</CardDescription>
          </CardHeader>
          <CardContent>
            <form
              noValidate
              onSubmit={(event) => {
                void submit(event);
              }}
              className="grid gap-5"
              aria-busy={pending}
            >
              {mode === 'login' && flash && (
                <Alert variant="success">{flash}</Alert>
              )}
              {mode === 'login' && session.notice && (
                <Alert variant="warning">{session.notice}</Alert>
              )}
              {success && <Alert variant="success">{success}</Alert>}
              {invalidLink && (
                <Alert variant="warning">
                  Tautan pemulihan tidak valid. Silakan minta tautan baru.
                </Alert>
              )}
              {failure && (
                <Alert
                  ref={feedbackRef}
                  tabIndex={-1}
                  variant={failure.warning ? 'warning' : 'destructive'}
                >
                  {failure.message}
                </Alert>
              )}
              {fields[mode].map((field) => (
                <PasswordField
                  key={field.name}
                  field={field}
                  disabled={pending || invalidLink}
                  {...(failure?.fields[field.name]
                    ? { error: failure.fields[field.name] }
                    : {})}
                />
              ))}
              {mode === 'login' && (
                <Link
                  to="/forgot-password"
                  className="justify-self-end text-sm text-primary underline-offset-4 hover:underline"
                >
                  Lupa kata sandi?
                </Link>
              )}
              <Button
                type="submit"
                disabled={pending || invalidLink}
                className="w-full"
              >
                {pending && (
                  <LoaderCircle className="animate-spin" aria-hidden="true" />
                )}
                {pending ? 'Memproses…' : copy.submit}
              </Button>
            </form>
          </CardContent>
          <CardFooter className="justify-center">
            <Link
              className="flex items-center gap-2 text-sm text-muted-foreground underline-offset-4 hover:underline"
              to={
                mode === 'login'
                  ? '/'
                  : mode === 'change'
                    ? '/dashboard'
                    : '/login'
              }
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              {mode === 'login'
                ? 'Kembali ke beranda'
                : mode === 'change'
                  ? 'Kembali ke dashboard'
                  : 'Kembali ke halaman masuk'}
            </Link>
          </CardFooter>
          {mode === 'reset' && (
            <div className="px-6 text-center text-sm">
              <Link
                className="text-primary underline-offset-4 hover:underline"
                to="/forgot-password"
              >
                Minta tautan pemulihan baru
              </Link>
            </div>
          )}
        </Card>
      </div>
    </main>
  );
}
