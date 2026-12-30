// Public page: check that someone claiming to work at OneTap really does (from a badge QR or a typed staff ID).
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Screen, Btn, Logo } from '../../components/ui';
import { Avatar } from '../admin/kit';

const BASE = import.meta.env.VITE_API_URL || '/api';

export default function StaffVerify() {
  const [params, setParams] = useSearchParams();
  const [id, setId] = useState(params.get('id') || '');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState(null);

  const check = async (v) => {
    const sid = v.trim().toUpperCase(); if (!sid) return;
    setBusy(true); setRes(null);
    try { const r = await fetch(`${BASE}/staff-verify/${encodeURIComponent(sid)}`); setRes({ ...(await r.json()), sid }); }
    catch { setRes({ error: 'Can’t reach OneTap right now. Try again.', sid }); }
    setBusy(false);
  };
  useEffect(() => { const q = params.get('id'); if (q) check(q); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const s = res?.staff;
  const state = !res ? null : res.verified ? 'ok' : res.status === 'fired' ? 'left' : res.status === 'suspended' ? 'suspended' : res.error && !res.status && res.error !== 'Staff ID not found' && !/not found/i.test(res.error) ? 'offline' : 'unknown';
  const TONE = {
    ok: ['#12753F', 'Verified OneTap staff', 'This person works at OneTap.'],
    left: ['#B3261E', 'Not OneTap staff', res?.message || 'This person no longer works at OneTap. Don’t share money or personal details with them.'],
    suspended: ['#8A5300', 'Suspended', res?.message || 'This person is currently suspended. Don’t act on their requests.'],
    unknown: ['#B3261E', 'No staff with this ID', 'If someone gave you this ID, they may not work at OneTap. Don’t share money, PINs or codes with them.'],
    offline: ['#111', 'Couldn’t check', res?.error],
  }[state] || [];

  return (
    <Screen bare salt={421}>
      <header style={{ display: 'flex', alignItems: 'center', gap: 8, height: 44, fontSize: 22, fontWeight: 800, letterSpacing: '-0.04em' }}><Logo size={30} />onetap</header>
      <h1 className="h1" style={{ marginTop: 18 }}>Verify staff</h1>
      <p className="sub" style={{ marginTop: 6 }}>Scan the QR on their badge, or type the staff ID.</p>
      <form onSubmit={(e) => { e.preventDefault(); setParams(id.trim() ? { id: id.trim().toUpperCase() } : {}, { replace: true }); check(id); }} style={{ marginTop: 18 }}>
        <label style={{ display: 'block' }}>
          <span className="lbl">Staff ID</span>
          <span className="fld g"><input value={id} onChange={(e) => setId(e.target.value.toUpperCase())} autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="e.g. OT-7KQ2-M9XA" className="num" style={{ letterSpacing: '0.06em', fontWeight: 800 }} /></span>
        </label>
        <Btn type="submit" className="block" loading={busy} disabled={!id.trim()} style={{ marginTop: 12 }}>Check</Btn>
      </form>

      {res && (
        <section role="status" className="rise" style={{ marginTop: 22, position: 'relative' }}>
          <div className="g g-strong" style={{ position: 'relative', borderRadius: 30, padding: 22 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span aria-hidden="true" style={{ width: 34, height: 34, borderRadius: 17, background: TONE[0], color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, fontWeight: 800, flex: 'none' }}>{state === 'ok' ? '✓' : '!'}</span>
              <span style={{ fontSize: 22, fontWeight: 800, letterSpacing: '-0.03em', color: TONE[0] }}>{TONE[1]}</span>
            </div>
            <p style={{ marginTop: 10, fontSize: 15, fontWeight: 600, lineHeight: 1.45 }}>{TONE[2]}</p>
            {s && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 16, paddingTop: 16, borderTop: '1px solid var(--line)' }}>
                {s.photo_url ? <img src={s.photo_url} alt={`Photo of ${s.full_name}`} style={{ width: 76, height: 76, borderRadius: 24, objectFit: 'cover', flex: 'none' }} /> : <Avatar user={{ first_name: s.full_name }} id={s.staff_id} size={76} />}
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 20, fontWeight: 800, letterSpacing: '-0.02em' }}>{s.full_name}</div>
                  <div style={{ fontSize: 14, fontWeight: 700 }}>{s.role}{s.department ? ` · ${s.department}` : ''}</div>
                  <div className="num" style={{ fontSize: 13, fontWeight: 800, marginTop: 2 }}>{s.staff_id}</div>
                  {s.date_employed && <div style={{ fontSize: 12, fontWeight: 600, opacity: 0.7 }}>With OneTap since {new Date(s.date_employed).toLocaleDateString('en-NG', { month: 'long', year: 'numeric' })}</div>}
                </div>
              </div>
            )}
            {!s && <p className="num" style={{ marginTop: 10, fontSize: 13, fontWeight: 800, opacity: 0.7 }}>ID checked: {res.sid}</p>}
          </div>
          <p style={{ marginTop: 12, fontSize: 13, fontWeight: 600, opacity: 0.75 }}>OneTap staff will never ask for your PIN, password or one-time codes.</p>
        </section>
      )}
    </Screen>
  );
}
