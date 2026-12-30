import { useState } from 'react';
import { Screen, Logo } from '../components/ui';
import { useLook, shapeStyle } from '../lib/look';

export default function Maintenance() {
  const look = useLook();
  const [msg, setMsg] = useState('');
  const check = async () => {
    setMsg('Checking…');
    try { const r = await fetch('/api/system/status'); const d = await r.json(); if (!d.maintenance_mode) { window.location.href = '/home'; return; } } catch { /* still down */ }
    setMsg('Still tidying up. Try again in a few minutes.');
  };
  return (
    <Screen bare salt={221}>
      <div style={{ minHeight: '80dvh', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
        <Logo size={48} />
        <div aria-hidden="true" style={{ display: 'flex', gap: 10, marginTop: 28 }}>{['square', 'tri', 'circle'].map((k, i) => <span key={k} className="pop" style={{ ...shapeStyle(k, 52, look.c[i]), animationDelay: `${i * 0.1}s` }} />)}</div>
        <h1 className="h1" style={{ marginTop: 22, fontSize: 42 }}>We’re making OneTap better.</h1>
        <p className="sub" style={{ marginTop: 12, fontSize: 17 }}>Quick maintenance in progress. Your money is safe and nothing you bought is affected.</p>
        <button type="button" className="btn" style={{ marginTop: 26, alignSelf: 'flex-start' }} onClick={check}>Check again</button>
        <p role="status" style={{ marginTop: 12, fontSize: 14, fontWeight: 700 }}>{msg}</p>
      </div>
    </Screen>
  );
}
