import { useCallback, useEffect, useState } from 'react';
import { api } from './api';

// Fetch helper that re-runs when deps change; returns { data, error, loading, reload, setData }
export function useApi(path, params, deps = []) {
  const [state, setState] = useState({ data: null, error: null, loading: !!path });
  const key = path ? `${path}?${JSON.stringify(params || {})}` : null;
  const load = useCallback(async () => {
    if (!path) return;
    setState((s) => ({ ...s, loading: true, error: null }));
    try { setState({ data: await api.get(path, params), error: null, loading: false }); }
    catch (e) { setState({ data: null, error: e, loading: false }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ...deps]);
  useEffect(() => { load(); }, [load]);
  return { ...state, reload: load, setData: (d) => setState((s) => ({ ...s, data: typeof d === 'function' ? d(s.data) : d })) };
}

const masterCache = new Map();
export function useMaster(type, parentId) {
  const key = `${type}:${parentId ?? ''}`;
  const [items, setItems] = useState(masterCache.get(key) || []);
  useEffect(() => {
    if (!type || (parentId === null)) { setItems([]); return; }
    if (masterCache.has(key)) { setItems(masterCache.get(key)); return; }
    api.get(`/masters/${type}/items`, parentId ? { parentId } : undefined).then((r) => { masterCache.set(key, r); setItems(r); }).catch(() => setItems([]));
  }, [type, parentId, key]);
  return items;
}
export function clearMasterCache() { masterCache.clear(); }
