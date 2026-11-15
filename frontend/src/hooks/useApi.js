import { useCallback, useEffect, useState } from 'react';
import { api, apiRaw } from '../api.js';

// Loads data when the component appears (or when `path` changes).
// path = null means "do not load yet". Returns { data, error, loading, reload }.
export function useApi(path, { raw = false } = {}) {
  const [state, setState] = useState({ data: null, error: '', loading: Boolean(path) });

  const load = useCallback(() => {
    if (!path) { setState({ data: null, error: '', loading: false }); return Promise.resolve(); }
    setState((s) => ({ ...s, loading: true, error: '' }));
    return (raw ? apiRaw(path) : api(path))
      .then((data) => setState({ data, error: '', loading: false }))
      .catch((e) => setState({ data: null, error: e.message, loading: false }));
  }, [path, raw]);

  useEffect(() => { load(); }, [load]);
  return { ...state, reload: load };
}
