// AI Study Hub: one-time unlock, then the hub opens full screen.
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Screen, TopBar, Icon, Btn, naira } from '../components/ui';
import { useUser } from '../lib/user';
import { useLook, ink, shapeStyle } from '../lib/look';
import api, { errMsg } from '../lib/api';

const PRICE = 1000;

export default function StudyHub() {
  const nav = useNavigate();
  const look = useLook();
  const { user, refreshUser } = useUser();
  const [access, setAccess] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { api.get('/services/studyhub/access').then((r) => setAccess(!!r.data.hasAccess)).catch(() => setAccess(false)); }, []);
  const buy = async () => {
    if (Number(user?.balance || 0) < PRICE) return setError(`You need ${naira(PRICE)}. Add money first.`);
    setBusy(true); setError('');
    try { const r = await api.post('/services/studyhub/purchase'); if (r.data.success) { setAccess(true); refreshUser(); } else setError(r.data.error || 'Couldn’t unlock it.'); }
    catch (e) { setError(errMsg(e, 'Couldn’t unlock it. Try again.')); }
    setBusy(false);
  };

  if (access) return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 50, background: look.bg }}>
      <button type="button" className="g icon-btn" aria-label="Back" onClick={() => nav(-1)} style={{ position: 'fixed', top: 12, left: 12, zIndex: 51 }}><Icon name="back" size={20} /></button>
      {!loaded && <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800 }}>Opening your Study Hub…</div>}
      <iframe src="https://buikecore.com" title="AI Study Hub" onLoad={() => setLoaded(true)} allow="clipboard-write; microphone; camera" style={{ width: '100%', height: '100%', border: 0, opacity: loaded ? 1 : 0 }} />
    </div>
  );

  return (
    <Screen salt={201}>
      <TopBar title="StudyHub" />
      {access === null ? <div className="g" style={{ marginTop: 18, height: 360, borderRadius: 30, opacity: .7 }} aria-busy="true" /> : (
        <section className="g rise" style={{ marginTop: 18, borderRadius: 30, padding: 24 }}>
          <div aria-hidden="true" style={{ display: 'flex', gap: 10 }}>{['circle', 'square', 'tri'].map((k, i) => <span key={k} style={shapeStyle(k, 48, look.c[i])} />)}</div>
          <h1 className="h1" style={{ marginTop: 18, fontSize: 38 }}>Your AI study buddy.</h1>
          <p className="sub" style={{ marginTop: 10, fontSize: 16 }}>Ask questions, get explanations and practise for exams. Pay once, keep it forever.</p>
          <div style={{ marginTop: 20, borderRadius: 22, padding: '16px 18px', background: look.c[0], color: ink(look.c[0]) }}>
            <p style={{ fontSize: 13, fontWeight: 700 }}>One-time payment</p>
            <p className="num" style={{ fontSize: 44, fontWeight: 800, letterSpacing: '-0.05em', lineHeight: 1.1 }}>{naira(PRICE)}</p>
            <p style={{ fontSize: 13, fontWeight: 600 }}>No subscriptions. No renewals.</p>
          </div>
          <p className="num" style={{ marginTop: 14, fontSize: 13, fontWeight: 600 }}>Wallet balance {naira(user?.balance)}</p>
          <p role="alert" className="msg err" style={{ marginTop: 8 }}>{error}</p>
          <Btn className="block" loading={busy} onClick={buy} style={{ marginTop: 6 }}>Unlock for {naira(PRICE)}</Btn>
        </section>
      )}
    </Screen>
  );
}
