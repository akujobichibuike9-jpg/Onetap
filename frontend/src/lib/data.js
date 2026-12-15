// Small data hooks shared by the new screens.
import { useCallback, useEffect, useState } from 'react';
import api from './api';

export function useTransactions() {
  const [txs, setTxs] = useState(null);
  const [error, setError] = useState(false);
  const load = useCallback(async () => {
    try { const r = await api.get('/wallet/transactions'); setTxs(r.data.transactions || []); setError(false); }
    catch { setError(true); setTxs((t) => t || []); }
  }, []);
  useEffect(() => { load(); }, [load]);
  return { txs, error, reload: load };
}

/** Per-device preferences. */
export const pref = {
  get(key, fallback) { try { const v = localStorage.getItem(`ot_${key}`); return v === null ? fallback : JSON.parse(v); } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(`ot_${key}`, JSON.stringify(value)); } catch { /* ignore */ } }
};

export function usePref(key, fallback) {
  const [v, setV] = useState(() => pref.get(key, fallback));
  const set = useCallback((nv) => { setV(nv); pref.set(key, nv); }, [key]);
  return [v, set];
}

export const firstName = (u) => (u?.firstName || u?.first_name || (u?.name || '').split(' ')[0] || 'there');

export function txTitle(t) {
  return t.description || (t.category ? t.category[0].toUpperCase() + t.category.slice(1) : t.type === 'credit' ? 'Money in' : 'Payment');
}

export function when(d) {
  const t = new Date(d);
  if (Number.isNaN(t.getTime())) return '';
  const now = new Date();
  const y = new Date(now); y.setDate(now.getDate() - 1);
  const time = t.toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit', hour12: false });
  if (t.toDateString() === now.toDateString()) return `Today, ${time}`;
  if (t.toDateString() === y.toDateString()) return `Yesterday, ${time}`;
  return t.toLocaleDateString('en-NG', { day: 'numeric', month: 'short' }) + `, ${time}`;
}
