import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest } from '../api';

export function useApi(path: string, params?: Record<string, any>, enabled = true) {
  const [body, setBody] = useState<any>(null);
  const [loading, setLoading] = useState<boolean>(enabled);
  const [error, setError] = useState('');
  const key = JSON.stringify(params ?? {});
  const seq = useRef(0);

  const reload = useCallback(async () => {
    const id = ++seq.current;
    setLoading(true);
    setError('');
    const res = await apiRequest('GET', path, JSON.parse(key));
    if (id !== seq.current) return;
    if (res.ok) setBody(res.body);
    else setError(res.error || 'تعذر تحميل البيانات');
    setLoading(false);
  }, [path, key]);

  useEffect(() => {
    if (enabled) void reload();
  }, [reload, enabled]);

  return { body, loading, error, reload };
}
