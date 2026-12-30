// Public page: confirm a OneTap statement of account is genuine (from its QR code or a typed number).
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Screen, Btn, Logo } from '../components/ui';

const BASE = import.meta.env.VITE_API_URL || '/api';
const money = (n) => `₦${Number(n || 0).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = (s) => new Date(`${s}T12:00:00+01:00`).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Lagos' });

export default function StatementVerify() {
  const [params, setParams] = useSearchParams();
  const [code, setCode] = useState(params.get('code') || '');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState(null);

  const check = async (v) => {
    const c = v.trim().toUpperCase(); if (!c) return;
    setBusy(true); setRes(null);
    try { const r = await fetch(`${BASE}/statement-verify/${encodeURIComponent(c)}`); setRes(r.status === 404 ? { valid: false } : await r.json()); }
    catch { setRes({ offline: true }); }
    setBusy(false);
  };
  useEffect(() => { const q = params.get('code'); if (q) check(q); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const s = res?.statement;
  const tone = !res ? null : res.valid ? ['#12753F', 'Genuine OneTap statement', 'This statement was issued by OneTap. Check that the figures on the copy you were given match these.']
    : res.offline ? ['#111', 'Couldn’t check', 'We can’t reach OneTap right now. Try again in a moment.']
    : ['#B3261E', 'Not a OneTap statement', 'We have no statement with this number. The copy you were given may have been altered or made up.'];

  return (
    <Screen bare salt={433}>
      <header style={{ display: 'flex', alignItems: 'center', gap: 8, height: 44, fontSize: 22, fontWeight: 800, letterSpacing: '-0.04em' }}><Logo size={30} />onetap</header>
      <h1 className="h1" style={{ marginTop: 18 }}>Verify a statement</h1>
      <p className="sub" style={{ marginTop: 6 }}>Scan the QR code on the statement, or type its number.</p>
      <form onSubmit={(e) => { e.preventDefault(); setParams(code.trim() ? { code: code.trim().toUpperCase() } : {}, { replace: true }); check(code); }} style={{ marginTop: 18 }}>
        <label style={{ display: 'block' }}>
          <span className="lbl">Statement number</span>
          <span className="fld g"><input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="e.g. ST-9F2A61C04B" className="num" style={{ letterSpacing: '0.06em', fontWeight: 800 }} /></span>
        </label>
        <Btn type="submit" className="block" loading={busy} disabled={!code.trim()} style={{ marginTop: 12 }}>Check</Btn>
      </form>

      {res && (
        <section role="status" className="rise" style={{ marginTop: 22 }}>
          <div className="g g-strong" style={{ borderRadius: 30, padding: 22 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span aria-hidden="true" style={{ width: 34, height: 34, borderRadius: 17, background: tone[0], color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, fontWeight: 800, flex: 'none' }}>{res.valid ? '✓' : '!'}</span>
              <span style={{ fontSize: 22, fontWeight: 800, letterSpacing: '-0.03em', color: tone[0] }}>{tone[1]}</span>
            </div>
            <p style={{ marginTop: 10, fontSize: 15, fontWeight: 600, lineHeight: 1.45 }}>{tone[2]}</p>
            {s && (
              <dl style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px 16px', marginTop: 16, paddingTop: 16, borderTop: '1px solid var(--line)' }}>
                {[['Account holder', s.holder], ['Statement', s.code], ['Period', `${day(s.from)} – ${day(s.to)}`], ['Transactions', s.count], ['Opening balance', money(s.opening)], ['Closing balance', money(s.closing)], ['Money in', money(s.moneyIn)], ['Money out', money(s.moneyOut)]].map(([k, v]) => (
                  <div key={k}><dt className="lbl" style={{ margin: 0 }}>{k}</dt><dd className="num" style={{ fontSize: 16, fontWeight: 800 }}>{v}</dd></div>
                ))}
              </dl>
            )}
          </div>
        </section>
      )}
    </Screen>
  );
}
