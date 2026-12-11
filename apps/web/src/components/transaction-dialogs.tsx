import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Check, CircleAlert, Copy, Info, LoaderCircle } from 'lucide-react';
import {
  describeTransactionError,
  voidTransaction,
  type SaveTransactionResult,
  type TransactionRecord,
} from '@/api/transaction';
import { ActionSheet } from '@/components/ui/action-sheet';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  buildWhatsappTransactionReceipt,
  formatCalendarDate,
  formatKg,
  formatRupiah,
} from '@/lib/format';

function WhatsappReceiptContent({
  transaction,
  initialCopyFailed = false,
}: {
  transaction: TransactionRecord;
  initialCopyFailed?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(
    initialCopyFailed
      ? 'Browser memblokir salin otomatis. Blok teks struk di atas lalu salin manual.'
      : null,
  );
  const lastAnnouncementRef = useRef('');
  const resetTimerRef = useRef<number | null>(null);
  const receiptText = buildWhatsappTransactionReceipt(transaction);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
    };
  }, []);

  async function handleCopy() {
    setCopyError(null);
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
    }

    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard API unavailable');
      }
      await navigator.clipboard.writeText(receiptText);
      setCopied(true);
      let message = 'Struk berhasil disalin ke clipboard';
      if (lastAnnouncementRef.current === message) {
        message = `${message}\u00A0`;
      }
      lastAnnouncementRef.current = message;
      setStatusMessage(message);
      resetTimerRef.current = window.setTimeout(() => {
        setCopied(false);
        setStatusMessage(null);
      }, 3000);
    } catch {
      setCopied(false);
      setStatusMessage(null);
      setCopyError(
        'Browser memblokir salin otomatis. Blok teks struk di atas lalu salin manual.',
      );
    }
  }

  return (
    <div className="grid gap-4">
      <pre
        aria-label="Pratinjau struk WhatsApp"
        className="overflow-x-auto rounded-[var(--radius-control)] bg-muted p-4 font-mono text-[13px] leading-[1.7] [overflow-wrap:anywhere] whitespace-pre-wrap text-foreground"
      >
        {receiptText}
      </pre>

      <Button
        type="button"
        autoFocus
        onClick={() => {
          void handleCopy();
        }}
      >
        {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        {copied ? 'Struk Disalin' : 'Salin Teks Struk'}
      </Button>

      <div
        role="status"
        aria-live="polite"
        className={
          statusMessage
            ? 'flex items-start gap-3 rounded-[var(--radius-control)] border border-border bg-accent p-4 text-[13px] leading-[1.6] text-accent-foreground'
            : 'sr-only'
        }
      >
        {statusMessage && (
          <>
            <Info className="mt-0.5 size-[18px] shrink-0" aria-hidden="true" />
            <span>{statusMessage}</span>
          </>
        )}
      </div>

      {copyError && (
        <Alert variant="warning">
          <CircleAlert
            className="mt-0.5 size-[18px] shrink-0"
            aria-hidden="true"
          />
          <span>{copyError}</span>
        </Alert>
      )}
    </div>
  );
}

export function WhatsappReceiptDialog({
  transaction,
  initialCopyFailed = false,
  onClose,
}: {
  transaction: TransactionRecord | null;
  initialCopyFailed?: boolean;
  onClose: () => void;
}) {
  return (
    <ActionSheet
      open={transaction !== null}
      onClose={onClose}
      title="Struk Pembelian WhatsApp"
    >
      {transaction && (
        <WhatsappReceiptContent
          key={`${transaction.id}-${initialCopyFailed ? 'fallback' : 'saved'}`}
          transaction={transaction}
          initialCopyFailed={initialCopyFailed}
        />
      )}
    </ActionSheet>
  );
}

function VoidTransactionContent({
  transaction,
  onClose,
  onVoided,
  onConflict,
  onSubmittingChange,
}: {
  transaction: TransactionRecord;
  onClose: () => void;
  onVoided: (result: SaveTransactionResult) => void;
  onConflict?: (() => void) | undefined;
  onSubmittingChange: (submitting: boolean) => void;
}) {
  const reasonId = useId();
  const reasonErrorId = useId();
  const [voidReason, setVoidReason] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const inFlight = useRef(false);
  const reasonInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      onSubmittingChange(false);
    };
  }, [onSubmittingChange]);

  const badgeLabel = transaction.nama_pembeli.trim()
    ? `${transaction.id_transaksi} • ${formatCalendarDate(transaction.tanggal_transaksi)} • ${transaction.nama_pembeli.trim()}`
    : `${transaction.id_transaksi} • ${formatCalendarDate(transaction.tanggal_transaksi)}`;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;

    const trimmed = voidReason.trim();
    if (!trimmed) {
      setFieldError('Alasan pembatalan wajib diisi.');
      reasonInputRef.current?.focus();
      return;
    }
    if (trimmed.length > 500) {
      setFieldError('Alasan pembatalan maksimal 500 karakter.');
      reasonInputRef.current?.focus();
      return;
    }

    inFlight.current = true;
    setSubmitting(true);
    onSubmittingChange(true);
    setFieldError(null);
    setServerError(null);

    try {
      const result = await voidTransaction(transaction.id, {
        alasan_pembatalan: trimmed,
      });
      onVoided(result);
    } catch (failure) {
      const described = describeTransactionError(failure);
      const reasonFieldError = described.fields.alasan_pembatalan;
      if (reasonFieldError) {
        setFieldError(reasonFieldError);
      }
      setServerError(described.message);
      if (described.code === 'ALREADY_VOIDED') {
        onConflict?.();
      }
    } finally {
      inFlight.current = false;
      setSubmitting(false);
      onSubmittingChange(false);
    }
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        void handleSubmit(event);
      }}
      className="grid gap-4"
      aria-busy={submitting}
    >
      <Badge variant="neutral">{badgeLabel}</Badge>

      <p className="font-mono text-[28px] leading-tight font-semibold tracking-tight text-foreground">
        {formatRupiah(transaction.total_rp)}
      </p>

      <Alert variant="info">
        <Info className="mt-0.5 size-[18px] shrink-0" aria-hidden="true" />
        <span>
          Membatalkan transaksi ini mengembalikan{' '}
          <strong>+{formatKg(transaction.berat_kg)} kg</strong> dan{' '}
          <strong>+{transaction.jumlah_ekor} ekor</strong> ke Stok Siap Jual
          serta mengecualikan transaksi dari total kas masuk.
        </span>
      </Alert>

      {serverError && (
        <Alert variant="destructive">
          <CircleAlert
            className="mt-0.5 size-[18px] shrink-0"
            aria-hidden="true"
          />
          <span>{serverError}</span>
        </Alert>
      )}

      <div className="grid gap-2">
        <Label htmlFor={reasonId}>Alasan Pembatalan (wajib)</Label>
        <Input
          ref={reasonInputRef}
          id={reasonId}
          name="alasan_pembatalan"
          type="text"
          autoFocus
          required
          maxLength={500}
          placeholder="Contoh: Salah memasukkan berat transaksi"
          value={voidReason}
          disabled={submitting}
          aria-invalid={!!fieldError}
          aria-describedby={fieldError ? reasonErrorId : undefined}
          onChange={(e) => {
            setVoidReason(e.target.value);
            if (fieldError) setFieldError(null);
            if (serverError) setServerError(null);
          }}
        />
        {fieldError && (
          <p
            id={reasonErrorId}
            role="alert"
            className="text-[13px] text-destructive"
          >
            {fieldError}
          </p>
        )}
      </div>

      <Button
        type="submit"
        variant="destructive"
        disabled={submitting}
        className="w-full"
      >
        {submitting && (
          <LoaderCircle className="animate-spin" aria-hidden="true" />
        )}
        {submitting ? 'Membatalkan…' : 'Batalkan Transaksi'}
      </Button>

      <Button
        type="button"
        variant="outline"
        disabled={submitting}
        onClick={onClose}
        className="w-full"
      >
        Kembali
      </Button>

      <p className="text-[13px] leading-[1.6] text-muted-foreground">
        Riwayat tetap tersimpan. Pembatalan yang sama tidak mengembalikan stok
        dua kali.
      </p>
    </form>
  );
}

export function VoidTransactionDialog({
  transaction,
  onClose,
  onVoided,
  onConflict,
}: {
  transaction: TransactionRecord | null;
  onClose: () => void;
  onVoided: (result: SaveTransactionResult) => void;
  onConflict?: (() => void) | undefined;
}) {
  const [submitting, setSubmitting] = useState(false);

  return (
    <ActionSheet
      open={transaction !== null}
      onClose={onClose}
      dismissible={!submitting}
      title="Batalkan Transaksi"
    >
      {transaction && (
        <VoidTransactionContent
          key={transaction.id}
          transaction={transaction}
          onClose={onClose}
          onVoided={onVoided}
          onConflict={onConflict}
          onSubmittingChange={setSubmitting}
        />
      )}
    </ActionSheet>
  );
}
