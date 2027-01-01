import { useState, useEffect, useCallback, useRef } from 'react';

/**
 * Tiny data-fetching hook: runs `fn` (re-created when `deps` change), tracking
 * data/loading/error and exposing `refetch`.
 *
 * const { data, loading, error, refetch } = useApi(() => StudentsAPI.list(), []);
 */
export function useApi(fn, deps = [], { immediate = true } = {}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(immediate);
  const [error, setError] = useState(null);
  const seq = useRef(0);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(async (...args) => {
    const my = ++seq.current;
    setLoading(true);
    setError(null);
    try {
      const result = await fn(...args);
      if (seq.current === my) setData(result);
      return result;
    } catch (e) {
      if (seq.current === my) setError(e);
      throw e;
    } finally {
      if (seq.current === my) setLoading(false);
    }
  }, deps);

  useEffect(() => {
    if (immediate) run().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return { data, loading, error, refetch: run, setData };
}
