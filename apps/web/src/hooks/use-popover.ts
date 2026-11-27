import { useCallback, useEffect, useRef, useState } from 'react';

export function hasNativeOrPolyfilledPopover(): boolean {
  return (
    typeof HTMLElement !== 'undefined' &&
    Object.hasOwn(HTMLElement.prototype, 'popover') &&
    typeof HTMLElement.prototype.showPopover === 'function'
  );
}

export function isPolyfilledPopover(): boolean {
  return (
    hasNativeOrPolyfilledPopover() &&
    !/native code/i.test(HTMLElement.prototype.showPopover.toString())
  );
}

/**
 * Manage native/polyfilled `popover="auto"` state with keyboard and focus restoration.
 */
export function usePopover(options: { onBeforeOpen?: () => void } = {}) {
  const { onBeforeOpen } = options;
  const [popoverReady, setPopoverReady] = useState(
    hasNativeOrPolyfilledPopover,
  );
  const [open, setOpen] = useState(false);

  const openRef = useRef(open);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  useEffect(() => {
    if (hasNativeOrPolyfilledPopover()) return;
    let cancelled = false;
    void import('@oddbird/popover-polyfill').then(() => {
      if (cancelled) return;
      const ready = hasNativeOrPolyfilledPopover();
      setPopoverReady(ready);
      if (ready && openRef.current && popoverRef.current) {
        try {
          popoverRef.current.showPopover();
        } catch {
          // Ignore if already open or detached.
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const popoverEl = popoverRef.current;
    if (!popoverEl) return;

    const onToggle = (event: Event) => {
      const nextOpen =
        (event as Event & { newState?: string }).newState === 'open';
      if (nextOpen) {
        onBeforeOpen?.();
      }
      setOpen(nextOpen);
    };

    popoverEl.addEventListener('toggle', onToggle);
    return () => {
      popoverEl.removeEventListener('toggle', onToggle);
    };
  }, [onBeforeOpen]);

  useEffect(() => {
    if (!open || popoverReady) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (
        target instanceof Node &&
        containerRef.current &&
        !containerRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open, popoverReady]);

  const closePopover = useCallback((restoreFocus = true) => {
    const popoverEl = popoverRef.current;
    if (popoverEl && typeof popoverEl.hidePopover === 'function') {
      try {
        popoverEl.hidePopover();
      } catch {
        // Popover may already be closed.
      }
    }
    setOpen(false);
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  }, []);

  const handleTriggerClick = useCallback(() => {
    if (popoverReady) return;
    if (!openRef.current) {
      onBeforeOpen?.();
    }
    setOpen((prev) => !prev);
  }, [onBeforeOpen, popoverReady]);

  return {
    popoverReady,
    open,
    containerRef,
    triggerRef,
    popoverRef,
    closePopover,
    handleTriggerClick,
    polyfilledOpenStyle:
      open && isPolyfilledPopover() ? { display: 'grid' as const } : undefined,
  };
}
