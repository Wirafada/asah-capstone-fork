import { useCallback, useEffect, useState } from 'react';
import { describeApiError } from '../api/error';
import { fetchPublicProduct, type PublicProduct } from '../api/product';

type PublicProductState =
  | { status: 'loading'; product: null; error: null }
  | { status: 'ready'; product: PublicProduct; error: null }
  | { status: 'error'; product: null; error: string };

const LOADING_STATE: PublicProductState = {
  status: 'loading',
  product: null,
  error: null,
};

const INITIAL_DATA_SCRIPT_ID = 'storefront-initial-data';

function isValidInitialProduct(value: unknown): value is PublicProduct {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.nama_produk === 'string' &&
    typeof candidate.harga_per_kg_rp === 'number' &&
    typeof candidate.rata_ikan_per_kg === 'number' &&
    typeof candidate.minimal_pemesanan_kg === 'number' &&
    typeof candidate.saldo_kg === 'number' &&
    typeof candidate.nomor_whatsapp === 'string'
  );
}

function readInitialStorefrontProduct(): PublicProduct | null {
  if (typeof document === 'undefined') return null;
  const el = document.getElementById(INITIAL_DATA_SCRIPT_ID);
  if (!el?.textContent) return null;
  try {
    const parsed: unknown = JSON.parse(el.textContent);
    el.remove();
    return isValidInitialProduct(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function usePublicProduct() {
  const [initialProduct] = useState<PublicProduct | null>(() =>
    readInitialStorefrontProduct(),
  );
  const [state, setState] = useState<PublicProductState>(() =>
    initialProduct
      ? { status: 'ready', product: initialProduct, error: null }
      : LOADING_STATE,
  );
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (attempt === 0 && initialProduct) {
      return;
    }
    const controller = new AbortController();
    void fetchPublicProduct(controller.signal).then(
      (product) => {
        if (!controller.signal.aborted) {
          setState({ status: 'ready', product, error: null });
        }
      },
      (error: unknown) => {
        if (!controller.signal.aborted) {
          setState({
            status: 'error',
            product: null,
            error: describeApiError(error).message,
          });
        }
      },
    );
    return () => controller.abort();
  }, [attempt, initialProduct]);

  useEffect(() => {
    let controller: AbortController | null = null;

    function refreshWhenVisible() {
      if (document.visibilityState !== 'visible') return;
      controller?.abort();
      const current = new AbortController();
      controller = current;
      void fetchPublicProduct(current.signal).then(
        (product) => {
          if (current.signal.aborted) return;
          setState((prev) =>
            prev.status === 'ready'
              ? { status: 'ready', product, error: null }
              : prev,
          );
        },
        () => undefined,
      );
    }

    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      document.removeEventListener('visibilitychange', refreshWhenVisible);
      controller?.abort();
    };
  }, []);

  const retry = useCallback(() => {
    setState(LOADING_STATE);
    setAttempt((value) => value + 1);
  }, []);

  return { state, retry };
}
