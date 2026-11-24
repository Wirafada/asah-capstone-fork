import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  CircleAlert,
  CircleCheck,
  Eye,
  EyeOff,
  Info,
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
import pondHero from '@/assets/pond-hero.jpg';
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
import { useAuth } from '@/hooks/use-auth';

type Mode = 'login' | 'forgot' | 'reset' | 'change';

const content: Record<
  Mode,
  { title: string; description: string; submit: string }
> = {
  login: {
    title: 'Masuk admin',
    description: 'Masuk untuk mengelola usaha gurame Anda.',
    submit: 'Masuk',
  },
  forgot: {
    title: 'Lupa kata sandi?',
    description: 'Kami akan mengirim tautan pemulihan ke email Anda.',
    submit: 'Kirim tautan pemulihan',
  },
  reset: {
    title: 'Atur ulang kata sandi',
    description: 'Buat kata sandi baru untuk mengamankan akun Anda.',
    submit: 'Simpan kata sandi',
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
  placeholder?: string;
}

const fields: Record<Mode, Field[]> = {
  login: [
    {
      name: 'email',
      label: 'Email',
      type: 'email',
      autoComplete: 'username',
      placeholder: 'admin@usahagurame.id',
    },
    {
      name: 'password',
      label: 'Kata sandi',
      type: 'password',
      autoComplete: 'current-password',
    },
  ],
  forgot: [
    {
      name: 'email',
      label: 'Email',
      type: 'email',
      autoComplete: 'email',
      placeholder: 'admin@usahagurame.id',
    },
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
      label: 'Konfirmasi kata sandi baru',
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
      label: 'Konfirmasi kata sandi baru',
      type: 'password',
      autoComplete: 'new-password',
    },
  ],
};

function AuthField({
  field,
  visible,
  error,
  disabled,
  clearError,
}: {
  field: Field;
  visible: boolean;
  error?: string;
  disabled: boolean;
  clearError: () => void;
}) {
  const hint = field.name === 'newPassword';
  const describedBy =
    [error ? `${field.name}-error` : '', hint ? `${field.name}-hint` : '']
      .filter(Boolean)
      .join(' ') || undefined;

  return (
    <div className="grid gap-2">
      <Label htmlFor={field.name}>{field.label}</Label>
      <Input
        id={field.name}
        name={field.name}
        type={field.type === 'password' && visible ? 'text' : field.type}
        autoComplete={field.autoComplete}
        placeholder={field.placeholder}
        autoCorrect={field.type === 'email' ? 'off' : undefined}
        autoCapitalize={field.type === 'email' ? 'none' : undefined}
        spellCheck={field.type === 'email' ? false : undefined}
        required
        disabled={disabled}
        aria-invalid={!!error}
        aria-describedby={describedBy}
        onChange={clearError}
      />
      {hint && (
        <p
          id={`${field.name}-hint`}
          className="font-mono text-[13px] leading-[1.6] text-muted-foreground"
        >
          Gunakan 15–128 karakter. Spasi dan karakter Unicode diperbolehkan.
        </p>
      )}
      {error && (
        <p id={`${field.name}-error`} className="text-[13px] text-destructive">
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
  const [showPasswords, setShowPasswords] = useState(false);
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  const [failure, setFailure] = useState<AuthFailure | null>(null);
  const [failureCount, setFailureCount] = useState(0);
  const [success, setSuccess] = useState<string | null>(null);
  const feedbackRef = useRef<HTMLDivElement>(null);
  const copy = content[mode];

  useEffect(() => {
    if (mode === 'reset' && window.location.hash) {
      window.history.replaceState(
        window.history.state,
        '',
        `${window.location.pathname}${window.location.search}`,
      );
    }
  }, [mode]);

  useEffect(() => {
    if (failure) feedbackRef.current?.focus();
  }, [failure, failureCount]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const values = Object.fromEntries(
      new FormData(event.currentTarget),
    ) as Record<string, string>;
    const errors: Record<string, string> = {};
    for (const field of fields[mode]) {
      if (!values[field.name]) {
        errors[field.name] = `${field.label} wajib diisi.`;
      }
    }
    if (
      values.newPassword &&
      (Array.from(values.newPassword).length < 15 ||
        Array.from(values.newPassword).length > 128)
    ) {
      errors.newPassword = 'Kata sandi harus berisi 15–128 karakter.';
    }
    if (
      values.confirmPassword &&
      values.confirmPassword !== values.newPassword
    ) {
      errors.confirmPassword = 'Konfirmasi kata sandi tidak cocok.';
    }
    if (Object.keys(errors).length) {
      setFailure({
        message: 'Periksa kembali data yang Anda masukkan.',
        fields: errors,
        warning: false,
      });
      setFailureCount((c) => c + 1);
      return;
    }

    submitting.current = true;
    setPending(true);
    setFailure(null);
    setSuccess(null);
    try {
      let message: string;
      if (mode === 'login') {
        message = await signIn(values.email!, values.password!);
      } else if (mode === 'forgot') {
        message = await forgotPassword(values.email!);
      } else if (mode === 'reset') {
        message = await resetPassword(
          token,
          values.newPassword!,
          values.confirmPassword!,
        );
      } else {
        message = await changePassword(
          values.currentPassword!,
          values.newPassword!,
          values.confirmPassword!,
        );
      }
      toast.success(message);
      if (mode === 'forgot') {
        setSuccess(message);
      } else {
        navigate(mode === 'login' ? '/dashboard' : '/login', {
          replace: true,
          state: { success: message },
        });
      }
    } catch (error) {
      const described = describeAuthError(error);
      setFailure(described);
      setFailureCount((c) => c + 1);
      if (described.warning) toast.warning(described.message);
      else toast.error(described.message);
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  const flash = (location.state as { success?: string } | null)?.success;
  const invalidLink = mode === 'reset' && !/^[A-Za-z0-9_-]{43}$/.test(token);
  const hasPasswordField = fields[mode].some((f) => f.type === 'password');

  function clearFieldError(name: string) {
    if (!failure?.fields[name]) return;
    setFailure((prev) => {
      if (!prev) return null;
      const nextFields = { ...prev.fields };
      delete nextFields[name];
      return { ...prev, fields: nextFields };
    });
  }

  const formContent = (
    <form
      noValidate
      onSubmit={(event) => {
        void submit(event);
      }}
      className="grid gap-5"
      aria-busy={pending}
    >
      {mode === 'login' && flash && (
        <Alert variant="success">
          <CircleCheck
            className="mt-0.5 size-[18px] shrink-0"
            aria-hidden="true"
          />
          <span>{flash}</span>
        </Alert>
      )}
      {mode === 'login' && session.notice && (
        <Alert variant="warning">
          <CircleAlert
            className="mt-0.5 size-[18px] shrink-0"
            aria-hidden="true"
          />
          <span>{session.notice}</span>
        </Alert>
      )}
      {success && (
        <Alert variant="info">
          <Info className="mt-0.5 size-[18px] shrink-0" aria-hidden="true" />
          <span>{success}</span>
        </Alert>
      )}
      {invalidLink && (
        <Alert variant="warning">
          <CircleAlert
            className="mt-0.5 size-[18px] shrink-0"
            aria-hidden="true"
          />
          <span>Tautan pemulihan tidak valid. Silakan minta tautan baru.</span>
        </Alert>
      )}
      {failure && (
        <Alert
          ref={feedbackRef}
          tabIndex={-1}
          variant={failure.warning ? 'warning' : 'destructive'}
        >
          <CircleAlert
            className="mt-0.5 size-[18px] shrink-0"
            aria-hidden="true"
          />
          <span>{failure.message}</span>
        </Alert>
      )}

      {fields[mode].map((field) => (
        <AuthField
          key={field.name}
          field={field}
          visible={showPasswords}
          disabled={pending || invalidLink}
          clearError={() => clearFieldError(field.name)}
          {...(failure?.fields[field.name]
            ? { error: failure.fields[field.name] }
            : {})}
        />
      ))}

      {hasPasswordField && (
        <button
          type="button"
          aria-pressed={showPasswords}
          disabled={pending || invalidLink}
          onClick={() => setShowPasswords((v) => !v)}
          className="inline-flex min-h-11 w-fit cursor-pointer items-center gap-2.5 text-[13px] text-muted-foreground transition-colors hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
        >
          {showPasswords ? (
            <EyeOff className="size-[18px]" aria-hidden="true" />
          ) : (
            <Eye className="size-[18px]" aria-hidden="true" />
          )}
          <span>
            {showPasswords ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
          </span>
        </button>
      )}

      {mode === 'login' && (
        <Link
          to="/forgot-password"
          className="inline-flex min-h-11 items-center justify-self-end text-[13px] font-medium text-accent-foreground underline-offset-4 hover:underline"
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

      {mode === 'reset' && (
        <div className="text-center text-[13px]">
          <Link
            className="font-medium text-primary underline-offset-4 hover:underline"
            to="/forgot-password"
          >
            Minta tautan pemulihan baru
          </Link>
        </div>
      )}
    </form>
  );

  if (mode === 'change') {
    return (
      <div className="mx-auto grid w-full max-w-xl gap-6">
        <div className="grid gap-1.5">
          <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.02em]">
            {copy.title}
          </h1>
          <p className="text-sm text-muted-foreground">{copy.description}</p>
        </div>
        <Card>
          <CardHeader>
            <CardTitle>Keamanan akun admin</CardTitle>
            <CardDescription>
              Perbarui kata sandi secara berkala untuk menjaga keamanan data
              kolam dan transaksi.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-5">
            {formContent}
            <Link
              to="/dashboard"
              className="inline-flex min-h-11 w-fit items-center gap-2 text-[13px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              Kembali ke ringkasan
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <main className="grid min-h-svh bg-background text-foreground lg:grid-cols-2">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-[var(--brand-forest)] p-12 text-[var(--brand-forest-foreground)] lg:flex">
        <img
          src={pondHero}
          alt=""
          width={720}
          height={960}
          loading="lazy"
          decoding="async"
          aria-hidden="true"
          className="absolute inset-0 size-full object-cover"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[var(--dark-canvas)] via-transparent to-[var(--brand-forest)] opacity-80"
        />
        <div className="relative z-10 flex items-center gap-3 text-[15px] font-medium">
          <ShieldCheck className="size-[22px]" aria-hidden="true" />
          <span>Area Admin • Usaha Gurame</span>
        </div>
        <div className="relative z-10 grid gap-5">
          <p className="text-5xl leading-[1.12] font-semibold tracking-[-0.04em]">
            Dari kolam, tercatat rapi.
          </p>
          <p className="max-w-[460px] text-lg leading-[1.6] opacity-90">
            Pantau Stok Siap Jual, Catatan Panen, &amp; Kas Masuk Secara Akurat
          </p>
        </div>
      </aside>

      <section className="flex flex-col bg-card">
        <div className="flex items-center gap-3 border-b border-border bg-background px-5 py-4 lg:hidden">
          <ShieldCheck
            className="size-[18px] text-primary"
            aria-hidden="true"
          />
          <span className="text-[13px] font-medium">
            Area Admin • Usaha Gurame
          </span>
        </div>

        <div className="flex flex-1 flex-col gap-8 p-5 sm:p-10">
          <div className="flex items-center justify-between gap-3">
            <Link
              to={mode === 'login' ? '/' : '/login'}
              className="inline-flex min-h-11 items-center gap-2.5 text-[13px] text-foreground underline-offset-4 hover:underline"
            >
              <ArrowLeft className="size-[18px]" aria-hidden="true" />
              <span>
                {mode === 'login'
                  ? 'Kembali ke beranda'
                  : 'Kembali ke halaman masuk'}
              </span>
            </Link>
            <ThemeToggle />
          </div>

          <div className="flex flex-1 flex-col justify-center pb-10 lg:pb-20">
            <div className="mx-auto grid w-full max-w-[400px] gap-6">
              <div className="grid gap-2">
                <h1 className="text-2xl leading-tight font-semibold tracking-[-0.02em] sm:text-[28px]">
                  {copy.title}
                </h1>
                <p className="text-sm leading-[1.6] text-muted-foreground">
                  {copy.description}
                </p>
              </div>
              {formContent}
              <p className="text-[13px] leading-[1.6] text-muted-foreground">
                Akses khusus pengelola Usaha Gurame.
              </p>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
