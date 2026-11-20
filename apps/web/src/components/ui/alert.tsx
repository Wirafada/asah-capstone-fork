import type { ComponentProps } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const variants = cva(
  'relative w-full rounded-lg border px-4 py-3 text-sm leading-relaxed',
  {
    variants: {
      variant: {
        default: 'bg-background text-foreground',
        destructive: 'border-destructive/30 bg-destructive/5 text-destructive',
        warning: 'border-amber-300 bg-amber-50 text-amber-900',
        success: 'border-emerald-200 bg-emerald-50 text-emerald-900',
      },
    },
    defaultVariants: { variant: 'default' },
  },
);
export function Alert({
  className,
  variant,
  ...props
}: ComponentProps<'div'> & VariantProps<typeof variants>) {
  return (
    <div
      data-slot="alert"
      role="alert"
      className={cn(variants({ variant }), className)}
      {...props}
    />
  );
}
