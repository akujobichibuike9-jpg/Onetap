// Admin data: the admin key, one loader for everything, and helpers for numbers and dates.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

const BASE = import.meta.env.VITE_API_URL || '/api';

export async function adminFetch(key, path, { method = 'GET', body, idemKey } = {}, base = '/admin') {
  const r = await fetch(`${BASE}${path.startsWith('/v2/') ? '' : base}${path}`, {
    method,
    headers: { 'x-admin-key': key, ...(body ? { 'Content-Type': 'application/json' } : {}), ...(idemKey ? { 'Idempotency-Key': idemKey } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = {};
  try { data = await r.json(); } catch { /* empty body */ }
  if (!r.ok) { const e = new Error(data.error || `That didn’t work (${r.status}).`); e.status = r.status; throw e; }
  return data;
}

const Ctx = createContext(null);
export const useAdmin = () => useContext(Ctx);

const EMPTY = { stats: null, users: [], usersTotal: 0, txs: [], logs: [], anns: [], pricing: {}, system: {}, rates: null };

// role 'admin': full control at /admin. role 'support': sub-admin at /support, read-only plus action requests.
export function AdminProvider({ children, role = 'admin' }) {
  const isAdmin = role === 'admin';
  const base = isAdmin ? '/admin' : '/subadmin';
  const root = isAdmin ? '/admin' : '/support';
  const KEY = isAdmin ? 'ot_admin' : 'ot_support';
  const [key, setKey] = useState(() => { try { return sessionStorage.getItem(KEY) || ''; } catch { return ''; } });
  const [d, setD] = useState(EMPTY);
  const [loading, setLoading] = useState(false);
  const [counts, setCounts] = useState({ unread: 0, pending: 0 });
  const [toast, setToast] = useState(null);

  const call = useCallback((path, opts) => adminFetch(key, path, opts, base), [key, base]);

  const signOut = useCallback(() => { try { sessionStorage.removeItem(KEY); } catch { /* ignore */ } setKey(''); setD(EMPTY); }, [KEY]);
  const signIn = useCallback(async (pw) => {
    let k = pw;
    if (isAdmin) { const stats = await adminFetch(pw, '/stats'); setD((x) => ({ ...x, stats })); }
    else { k = (await adminFetch('', '/login', { method: 'POST', body: { password: pw } }, base)).key; }
    try { sessionStorage.setItem(KEY, k); } catch { /* ignore */ }
    setKey(k);
  }, [isAdmin, base, KEY]);

  const loadCounts = useCallback(async () => {
    if (!key) return;
    const [u, p] = await Promise.all([
      adminFetch(key, '/support/unread', {}, base).catch(() => null),
      isAdmin ? adminFetch(key, '/action-requests?status=pending').catch(() => null) : null,
    ]);
    setCounts({ unread: u?.count || 0, pending: p?.pending_count || 0 });
  }, [key, base, isAdmin]);

  const refresh = useCallback(async () => {
    if (!key) return;
    setLoading(true);
    const get = (p, fb) => adminFetch(key, p, {}, base).catch((e) => { if (e.status === 401 || e.status === 403) throw e; return fb; });
    try {
      if (!isAdmin) {
        const [u, t, l] = await Promise.all([get('/users', {}), get('/transactions', {}), get('/logs', {})]);
        setD({ ...EMPTY, users: u.users || [], usersTotal: u.total || (u.users || []).length, txs: t.transactions || [], logs: l.logs || [] });
        setLoading(false); loadCounts(); return;
      }
      const [stats, u, t, l, a, p, sys, rates] = await Promise.all([
        get('/stats', null), get('/users', {}), get('/transactions', {}), get('/logs', {}), get('/announcements', {}),
        get('/settings/pricing', {}), get('/settings/system', {}), get('/exchange-rates', null),
      ]);
      setD({
        stats, users: u.users || [], usersTotal: u.total || (u.users || []).length, txs: t.transactions || [], logs: l.logs || [],
        anns: a.announcements || [], pricing: p.pricing || {}, system: sys.settings || sys.status || {}, rates,
      });
    } catch (e) { if (e.status === 401 || e.status === 403) signOut(); }
    setLoading(false);
    loadCounts();
  }, [key, base, isAdmin, loadCounts, signOut]);

  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => { if (!key) return undefined; const t = setInterval(loadCounts, 30000); return () => clearInterval(t); }, [key, loadCounts]);
  useEffect(() => { if (!toast) return undefined; const t = setTimeout(() => setToast(null), 3200); return () => clearTimeout(t); }, [toast]);

  const patch = useCallback((part) => setD((x) => ({ ...x, ...part })), []);
  const say = useCallback((text, bad = false) => setToast({ text, bad, id: Date.now() }), []);

  const value = useMemo(() => ({ key, signIn, signOut, call, refresh, loading, counts, loadCounts, patch, say, toast, role, isAdmin, root, ...d }), [key, signIn, signOut, call, refresh, loading, counts, loadCounts, patch, say, toast, role, isAdmin, root, d]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// ---- helpers ----
export const num = (v) => Number.parseFloat(v) || 0;
export const naira = (n) => '₦' + Math.round(num(n)).toLocaleString('en-NG');
export const short = (n) => {
  const v = num(n); const a = Math.abs(v);
  if (a >= 1e9) return `${(v / 1e9).toFixed(1).replace(/\.0$/, '')}B`;
  if (a >= 1e6) return `${(v / 1e6).toFixed(1).replace(/\.0$/, '')}M`;
  if (a >= 1e3) return `${(v / 1e3).toFixed(1).replace(/\.0$/, '')}k`;
  return String(Math.round(v));
};
export const nshort = (n) => '₦' + short(n);
export const fullName = (u) => [u?.first_name ?? u?.firstName, u?.last_name ?? u?.lastName].filter(Boolean).join(' ') || u?.email || 'Unknown';
export const initials = (u) => fullName(u).split(' ').map((s) => s[0]).slice(0, 2).join('').toUpperCase();
export const dayKey = (d) => { const x = new Date(d); return `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`; };
export const ago = (d) => {
  if (!d) return '';
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}d ago`;
  return new Date(d).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: '2-digit' });
};
export const stamp = (d) => (d ? new Date(d).toLocaleString('en-NG', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

// A purchase is money leaving a wallet for a service. Deposits come in as credits under "funding".
const NOT_SALES = new Set(['funding', 'admin', 'transfer', 'refund', 'bonus']);
export const isSale = (t) => t.type === 'debit' && t.status === 'success' && !NOT_SALES.has(t.category);
export const isDeposit = (t) => t.type === 'credit' && t.category === 'funding' && t.status !== 'failed';

export const CAT = {
  airtime: 'Airtime', data: 'Data', electricity: 'Power', cable: 'Cable TV', kyc: 'KYC', education: 'Exam PINs', giftcard: 'Gift cards',
  international: 'Intl top-up', betting: 'Betting', sms: 'Numbers', 'sms-pro': 'Numbers Pro', funding: 'Deposit', admin: 'Admin', transfer: 'Transfer',
  dollarcard: 'Dollar card', cbt: 'JAMB CBT', studyhub: 'StudyHub', bonus: 'Bonus', refund: 'Refund',
};
export const catName = (c) => CAT[c] || (c ? c[0].toUpperCase() + c.slice(1) : 'Other');
