import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export function Input({ className, type, ...props }: ComponentProps<'input'>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'flex min-h-12 w-full min-w-0 rounded-[var(--radius-control)] border border-input bg-background px-3 py-2 text-base transition-[color,box-shadow] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 md:text-sm [@media(pointer:coarse)]:text-base',
        className,
      )}
      {...props}
    />
  );
}

export function UnitInput({
  unit,
  className,
  containerClassName,
  ...props
}: ComponentProps<'input'> & { unit: string; containerClassName?: string }) {
  return (
    <div
      className={cn(
        'flex min-h-12 w-full items-center gap-2 rounded-[var(--radius-control)] border border-input bg-background px-3 transition-[color,box-shadow] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50 has-[input:disabled]:cursor-not-allowed has-[input:disabled]:opacity-50 has-[input[aria-invalid="true"]]:border-destructive has-[input[aria-invalid="true"]]:ring-destructive/20',
        containerClassName,
      )}
    >
      <input
        data-slot="input"
        className={cn(
          'w-full min-w-0 bg-transparent py-2 font-mono text-base text-foreground outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50 md:text-sm [@media(pointer:coarse)]:text-base',
          className,
        )}
        {...props}
      />
      <span
        aria-hidden="true"
        className="shrink-0 font-mono text-[13px] text-muted-foreground"
      >
        {unit}
      </span>
    </div>
  );
}
