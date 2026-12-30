import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Screen, TopBar, naira } from '../components/ui';
import { useUser } from '../lib/user';
import { useLook, ink } from '../lib/look';
import api from '../lib/api';

const R = ['36px 36px 36px 8px', '8px 36px 36px 36px', '36px 8px 36px 36px', '36px 36px 8px 36px'];

export default function Exam() {
  const nav = useNavigate();
  const look = useLook();
  const { user } = useUser();
  const [providers, setProviders] = useState(null);
  const [prov, setProv] = useState(null);
  const [pins, setPins] = useState(null);
  const [pin, setPin] = useState(null);
  const [qty, setQty] = useState(1);
  const [phone, setPhone] = useState((user?.phone || '').replace(/\D/g, ''));
  const [error, setError] = useState('');

  useEffect(() => { api.get('/education/providers').then((r) => { const p = r.data.providers || []; setProviders(p); setProv(p[0] || null); }).catch(() => { setProviders([]); setError('Couldn’t load exams right now.'); }); }, []);
  useEffect(() => { if (!prov) return; setPins(null); setPin(null); api.get(`/education/pins/${prov.id}`).then((r) => { const p = r.data.pins || r.data.plans || []; setPins(p); setPin(p[0] || null); }).catch(() => setPins([])); }, [prov]);

  const total = pin ? Number(pin.price) * qty : 0;
  const go = () => {
    if (!pin) return setError('Pick a PIN type.');
    if (phone.length !== 11) return setError('Phone number should be 11 digits.');
    if (total > Number(user?.balance || 0)) return setError(`Not enough in your wallet. You have ${naira(user?.balance)}.`);
    nav('/paying', { state: { req: { url: '/education/purchase', body: { providerId: prov.id, pinId: pin.id, phone, quantity: qty } }, amount: total, title: `${qty} ${prov.name} PIN${qty > 1 ? 's' : ''}`, to: phone, again: { path: '/education' } } });
  };

  return (
    <Screen salt={131}>
      <TopBar title="Exam PINs" />
      <h1 className="h1" style={{ marginTop: 16 }}>Exam PINs</h1>
      <p className="sub" style={{ marginTop: 6 }}>Result checkers and registration PINs.</p>
      <div role="radiogroup" aria-label="Exam" style={{ marginTop: 18, display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
        {providers === null && [0, 1, 2, 3].map((i) => <div key={i} className="g" style={{ height: 110, borderRadius: R[i], opacity: .6 }} />)}
        {(providers || []).map((p, i) => {
          const c = look.c[i % 4], on = prov?.id === p.id;
          return (
            <button key={p.id} type="button" role="radio" aria-checked={on} onClick={() => setProv(p)} className="tap"
              style={{ height: 110, border: 0, borderRadius: R[i % 4], padding: 16, textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 2, background: c, color: ink(c), outline: `3px solid ${on ? '#111' : 'transparent'}`, outlineOffset: 3 }}>
              <span style={{ fontSize: 24, fontWeight: 800, letterSpacing: '-0.04em' }}>{p.name}</span>
              <span style={{ fontSize: 12, fontWeight: 600 }}>{p.description}</span>
            </button>
          );
        })}
      </div>
      {pins && pins.length > 1 && (
        <div style={{ display: 'flex', gap: 8, marginTop: 14, overflowX: 'auto', marginRight: -20 }}>
          {pins.map((x) => <button key={x.id} type="button" className={`chip g tap ${pin?.id === x.id ? 'on' : ''}`} onClick={() => setPin(x)}>{x.name} · {naira(x.price)}</button>)}
        </div>
      )}
      <section className="g" style={{ marginTop: 14, borderRadius: 22, height: 64, padding: '0 8px 0 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ fontSize: 15, fontWeight: 700 }}>How many?</span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <button type="button" aria-label="One fewer" onClick={() => setQty(Math.max(1, qty - 1))} style={{ width: 46, height: 46, borderRadius: 23, border: 0, background: 'rgba(17,17,17,.08)', fontSize: 24, fontWeight: 700 }}>−</button>
          <span className="num" aria-live="polite" style={{ width: 40, textAlign: 'center', fontSize: 22, fontWeight: 800 }}>{qty}</span>
          <button type="button" aria-label="One more" onClick={() => setQty(Math.min(10, qty + 1))} style={{ width: 46, height: 46, borderRadius: 23, border: 0, background: '#111', color: '#fff', fontSize: 24, fontWeight: 700 }}>+</button>
        </span>
      </section>
      <label style={{ display: 'block', marginTop: 14 }}>
        <span className="lbl">Phone for the PIN SMS</span>
        <span className="fld g"><input type="tel" inputMode="numeric" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 11))} /></span>
      </label>
      <p className="sub" style={{ marginTop: 12, fontSize: 13 }}>PINs show on the next screen and in your history.</p>
      <p role="alert" className="msg err" style={{ marginTop: 8 }}>{error}</p>
      <div className="dock" style={{ position: 'fixed', left: 0, right: 0, bottom: 'calc(24px + env(safe-area-inset-bottom))', zIndex: 10 }}>
        <div style={{ maxWidth: 'var(--col)', margin: '0 auto', padding: '0 20px' }}>
          <button type="button" className="btn block" disabled={!pin} onClick={go} style={{ height: 60, borderRadius: 30 }}><span className="num">{pin ? `Buy ${qty} · ${naira(total)}` : 'Buy'}</span></button>
        </div>
      </div>
    </Screen>
  );
}
