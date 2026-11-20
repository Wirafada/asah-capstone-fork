import { useCallback, useEffect, useState } from 'react';
import { getHealth } from '../api/health';

type ConnectionState = 'loading' | 'connected' | 'failed';

export function useApiHealth() {
  const [state, setState] = useState<ConnectionState>('loading');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void getHealth(controller.signal).then(
      () => {
        if (!controller.signal.aborted) setState('connected');
      },
      () => {
        if (!controller.signal.aborted) setState('failed');
      },
    );
    return () => controller.abort();
  }, [attempt]);

  const retry = useCallback(() => {
    setState('loading');
    setAttempt((value) => value + 1);
  }, []);

  return { state, retry };
}
