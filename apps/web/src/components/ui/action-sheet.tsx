import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { Button } from './button';

export function ActionSheet({
  open,
  onClose,
  title,
  description,
  dismissible = true,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  dismissible?: boolean;
  children: ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
    } else if (!open && dialog.open) {
      if (typeof dialog.close === 'function') {
        dialog.close();
      } else {
        dialog.removeAttribute('open');
      }
    }
  }, [open]);

  // Fallback for browsers without native <dialog closedby="any"> support.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (
      !dialog ||
      !dismissible ||
      typeof HTMLDialogElement === 'undefined' ||
      'closedBy' in HTMLDialogElement.prototype
    ) {
      return;
    }

    let pressedOutside = false;
    const isOutside = (event: PointerEvent) => {
      const rect = dialog.getBoundingClientRect();
      return (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
      );
    };

    const onPointerDown = (event: PointerEvent) => {
      pressedOutside = isOutside(event);
    };

    const onPointerUp = (event: PointerEvent) => {
      const wasOutside = pressedOutside;
      pressedOutside = false;
      if (wasOutside && isOutside(event) && dialog.open) {
        if (typeof dialog.close === 'function') dialog.close();
        else onClose();
      }
    };

    const onPointerCancel = () => {
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);
    dialog.addEventListener('pointercancel', onPointerCancel);
    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
      dialog.removeEventListener('pointercancel', onPointerCancel);
    };
  }, [dismissible, onClose]);

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: dismissible ? 'any' : 'none' } as Record<
        string,
        string
      >)}
      aria-labelledby={titleId}
      onCancel={(event) => {
        if (!dismissible) {
          event.preventDefault();
        }
      }}
      onClose={(event) => {
        const dialog = event.currentTarget;
        dialog.returnValue = '';
        if (!dismissible) {
          if (open && !dialog.open && typeof dialog.showModal === 'function') {
            dialog.showModal();
          }
          return;
        }
        onClose();
      }}
      className="fixed inset-x-0 top-auto bottom-0 m-0 mx-auto max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-border bg-card p-6 text-foreground shadow-lg sm:inset-0 sm:m-auto sm:rounded-[var(--radius-card)]"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="grid gap-1">
          <h1 id={titleId} className="text-lg font-semibold tracking-tight">
            {title}
          </h1>
          {description && (
            <p className="text-[13px] text-muted-foreground">{description}</p>
          )}
        </div>
        <Button
          type="button"
          variant="outline"
          size="icon"
          disabled={!dismissible}
          onClick={() => {
            if (!dismissible) return;
            if (
              dialogRef.current?.open &&
              typeof dialogRef.current.close === 'function'
            ) {
              dialogRef.current.close();
            } else {
              onClose();
            }
          }}
          aria-label="Tutup panel"
        >
          <X aria-hidden="true" />
        </Button>
      </div>
      <div className="mt-5 grid gap-3">{children}</div>
    </dialog>
  );
}
