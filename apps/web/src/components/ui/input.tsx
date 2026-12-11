import { useId, useState, type ComponentProps } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { cn } from '@/lib/utils';

export function Input({ className, type, ...props }: ComponentProps<'input'>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'flex min-h-12 w-full min-w-0 rounded-[var(--radius-control)] border border-input bg-background px-3 py-2 text-base text-foreground transition-[color,box-shadow] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-destructive aria-[invalid=true]:ring-destructive/20 md:text-sm [@media(pointer:coarse)]:text-base',
        className,
      )}
      {...props}
    />
  );
}

export function PasswordInput({
  className,
  containerClassName,
  disabled,
  ...props
}: Omit<ComponentProps<'input'>, 'type'> & { containerClassName?: string }) {
  const [visible, setVisible] = useState(false);
  const warningId = useId();

  return (
    <div
      className={cn(
        'flex min-h-12 w-full items-center gap-1 rounded-[var(--radius-control)] border border-input bg-background pr-1 pl-3 transition-[color,box-shadow] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50 has-[input:disabled]:cursor-not-allowed has-[input:disabled]:opacity-50 has-[input[aria-invalid="true"]]:border-destructive has-[input[aria-invalid="true"]]:ring-destructive/20',
        containerClassName,
      )}
    >
      <input
        type={visible ? 'text' : 'password'}
        data-slot="input"
        disabled={disabled}
        className={cn(
          'w-full min-w-0 bg-transparent py-2 text-base text-foreground outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50 md:text-sm [@media(pointer:coarse)]:text-base',
          className,
        )}
        {...props}
      />
      <button
        type="button"
        aria-pressed={visible}
        aria-label="Tampilkan kata sandi"
        aria-describedby={warningId}
        disabled={disabled}
        onClick={() => setVisible((prev) => !prev)}
        className="inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-control)] text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50"
      >
        {visible ? (
          <EyeOff className="size-[18px]" aria-hidden="true" />
        ) : (
          <Eye className="size-[18px]" aria-hidden="true" />
        )}
      </button>
      <span id={warningId} className="sr-only">
        Peringatan: opsi ini menampilkan kata sandi di layar.
      </span>
    </div>
  );
}

export function UnitInput({
  unit,
  className,
  ...props
}: ComponentProps<'input'> & { unit: string }) {
  return (
    <div className="flex min-h-12 w-full items-center rounded-[var(--radius-control)] border border-input bg-background pr-3 transition-[color,box-shadow] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50 has-[input[aria-invalid='true']]:border-destructive has-[input[aria-invalid='true']]:ring-destructive/20">
      <input
        data-slot="input"
        className={cn(
          'w-full min-w-0 bg-transparent px-3 py-2 font-mono text-base text-foreground outline-none placeholder:text-muted-foreground md:text-sm [@media(pointer:coarse)]:text-base',
          className,
        )}
        {...props}
      />
      <span className="shrink-0 font-mono text-sm text-muted-foreground select-none">
        {unit}
      </span>
    </div>
  );
}
