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

export function usePublicProduct() {
  const [state, setState] = useState<PublicProductState>(LOADING_STATE);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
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
  }, [attempt]);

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
