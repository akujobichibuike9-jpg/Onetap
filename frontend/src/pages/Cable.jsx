// Cable TV: provider, smartcard check, plan. Payment runs on the Paying screen.
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Screen, TopBar, Icon, Btn, naira } from '../components/ui';
import { useUser } from '../lib/user';
import { useLook, ink } from '../lib/look';
import api, { errMsg } from '../lib/api';

export default function Cable() {
  const nav = useNavigate();
  const look = useLook();
  const { user } = useUser();
  const [providers, setProviders] = useState([]);
  const [prov, setProv] = useState(null);
  const [card, setCard] = useState('');
  const [verified, setVerified] = useState(null);
  const [checking, setChecking] = useState(false);
  const [plans, setPlans] = useState(null);
  const [plan, setPlan] = useState(null);
  const [markup, setMarkup] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/bills/cable/providers').then((r) => { const p = r.data.providers || []; setProviders(p); setProv(p[0] || null); }).catch(() => setError('Couldn’t load TV providers.'));
    api.get('/settings/pricing').then((r) => setMarkup(Number(r.data.cable_markup ?? 0))).catch(() => {});
  }, []);
  useEffect(() => {
    if (!prov) return;
    setPlans(null); setPlan(null);
    api.get(`/bills/cable/plans/${prov.id}`).then((r) => setPlans((r.data.plans || []).map((p) => ({ ...p, price: Math.ceil(Number(p.price) * (1 + markup / 100)) })))).catch(() => setPlans([]));
  }, [prov, markup]);

  const verify = async () => {
    if (card.length < 8) return setError('Enter your smartcard or IUC number.');
    setChecking(true); setError(''); setVerified(null);
    try { const r = await api.post('/bills/cable/verify', { provider: prov.id, smartcardNumber: card }); setVerified(r.data); }
    catch (e) { setError(errMsg(e, 'We couldn’t find that card. Check the number and provider.')); }
    setChecking(false);
  };

  const go = () => {
    if (!verified) return setError('Check your card first.');
    if (!plan) return setError('Pick a plan.');
    if (plan.price > Number(user?.balance || 0)) return setError(`Not enough in your wallet. You have ${naira(user?.balance)}.`);
    nav('/paying', { state: { req: { url: '/bills/cable/pay', body: { provider: prov.id, smartcardNumber: card, planId: plan.id, total: plan.price } }, amount: plan.price, title: `${prov.name} · ${plan.name}`, to: verified.customerName || card, again: { path: '/cable' } } });
  };

  return (
    <Screen salt={111}>
      <TopBar title="Cable TV" />
      <div role="radiogroup" aria-label="Provider" style={{ display: 'flex', gap: 8, marginTop: 18 }}>
        {providers.map((p, i) => {
          const on = prov?.id === p.id; const col = look.c[i % 4];
          return <button key={p.id} type="button" role="radio" aria-checked={on} onClick={() => { setProv(p); setVerified(null); }} className={on ? 'tap' : 'g tap'} style={{ flex: 1, height: 46, borderRadius: 23, border: on ? 0 : undefined, background: on ? col : undefined, color: on ? ink(col) : '#111', fontSize: 14, fontWeight: 800 }}>{p.name}</button>;
        })}
      </div>
      <label style={{ display: 'block', marginTop: 14 }}>
        <span className="lbl">Smartcard / IUC number</span>
        <span className="fld g">
          <input inputMode="numeric" placeholder="e.g. 7034 5521 98" value={card} onChange={(e) => { setCard(e.target.value.replace(/\D/g, '').slice(0, 12)); setVerified(null); }} />
          <Btn className="small" loading={checking} onClick={verify} style={{ height: 42 }} disabled={!prov}>Check</Btn>
        </span>
      </label>
      {verified && (
        <section className="g rise" style={{ marginTop: 12, borderRadius: 20, padding: '14px 16px', display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ width: 34, height: 34, borderRadius: 17, background: '#111', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}><Icon name="check" size={16} stroke={3} /></span>
          <div><p style={{ fontSize: 15, fontWeight: 800 }}>{verified.customerName || 'Card found'}</p><p style={{ fontSize: 12, fontWeight: 600 }}>{verified.currentPlan ? `Now on ${verified.currentPlan}` : `Card ${card}`}</p></div>
        </section>
      )}
      <h2 className="h2" style={{ marginTop: 18 }}>Pick a plan</h2>
      <div role="radiogroup" aria-label="Plan" style={{ display: 'grid', gap: 8, marginTop: 10 }}>
        {plans === null && Array.from({ length: 4 }, (_, i) => <div key={i} className="g" style={{ height: 58, borderRadius: 18, opacity: .6 }} />)}
        {plans && !plans.length && <p className="sub">No plans for this provider right now.</p>}
        {(plans || []).map((p) => {
          const on = plan?.id === p.id;
          return <button key={p.id} type="button" role="radio" aria-checked={on} onClick={() => setPlan(p)} className={on ? 'tap' : 'g tap'} style={{ minHeight: 58, borderRadius: 18, padding: '0 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, border: on ? 0 : undefined, background: on ? '#111' : undefined, color: on ? '#fff' : '#111', textAlign: 'left' }}><span style={{ fontSize: 15, fontWeight: 800 }}>{p.name}</span><span className="num" style={{ fontSize: 15, fontWeight: 800 }}>{naira(p.price)}</span></button>;
        })}
      </div>
      <p role="alert" className="msg err" style={{ marginTop: 12 }}>{error}</p>
      <div className="dock" style={{ position: 'fixed', left: 0, right: 0, bottom: 'calc(24px + env(safe-area-inset-bottom))', zIndex: 10 }}>
        <div style={{ maxWidth: 'var(--col)', margin: '0 auto', padding: '0 20px' }}>
          <button type="button" className="btn block" disabled={!verified || !plan} onClick={go} style={{ height: 60, borderRadius: 30 }}><span className="num">{plan ? `Pay ${naira(plan.price)}` : 'Pay'}</span></button>
        </div>
      </div>
    </Screen>
  );
}
