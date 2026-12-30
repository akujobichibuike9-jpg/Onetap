// Buy airtime or data. Payment runs on the Paying screen.
import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Screen, TopBar, Icon, naira } from '../components/ui';
import { useUser } from '../lib/user';
import { useLook, ink } from '../lib/look';
import { usePref } from '../lib/data';
import api from '../lib/api';

const AMOUNTS = [100, 200, 500, 1000, 2000];
const digits = (s) => s.replace(/\D/g, '').slice(0, 11);
const pretty = (p) => p.replace(/(\d{4})(\d{3})(\d{0,4})/, '$1 $2 $3').trim();

export default function Buy() {
  const loc = useLocation();
  const nav = useNavigate();
  const look = useLook();
  const { user } = useUser();
  const [tab, setTab] = useState(loc.pathname === '/airtime' ? 'airtime' : 'data');
  const [networks, setNetworks] = useState([]);
  const [net, setNet] = useState(null);
  const [phone, setPhone] = useState(digits(loc.state?.phone || user?.phone || ''));
  const [people, setPeople] = usePref('people', []);
  const [amount, setAmount] = useState('');
  const [plans, setPlans] = useState(null);
  const [ptype, setPtype] = useState('');
  const [plan, setPlan] = useState(null);
  const [error, setError] = useState('');
  const [markup, setMarkup] = useState(0);

  useEffect(() => {
    api.get('/vtu/networks').then((r) => { const n = r.data.networks || []; setNetworks(n); setNet((cur) => cur || n[0] || null); })
      .catch(() => setError('Couldn’t load networks. Pull to refresh or try again.'));
    api.get('/settings/pricing').then((r) => setMarkup(Number(r.data.airtime_markup ?? r.data.vtu_markup ?? 0))).catch(() => {});
  }, []);

  useEffect(() => {
    if (tab !== 'data' || !net) return;
    setPlans(null); setPlan(null);
    api.get(`/vtu/data-plans/${net.id}`).then((r) => { const p = r.data.plans || []; setPlans(p); setPtype(p[0]?.type || ''); })
      .catch(() => { setPlans([]); setError('Couldn’t load data plans for this network.'); });
  }, [tab, net]);

  const types = useMemo(() => [...new Set((plans || []).map((p) => p.type).filter(Boolean))], [plans]);
  const shown = (plans || []).filter((p) => !ptype || p.type === ptype);
  const price = tab === 'airtime' ? Math.ceil(Number(amount || 0) * (1 + markup / 100)) : Number(plan?.price || 0);
  const balance = Number(user?.balance || 0);

  const pay = () => {
    if (!net) return setError('Pick a network.');
    if (phone.length !== 11) return setError('Phone number should be 11 digits.');
    if (tab === 'airtime' && Number(amount) < 50) return setError('Minimum airtime is ₦50.');
    if (tab === 'data' && !plan) return setError('Pick a data plan.');
    if (price > balance) return setError(`Not enough in your wallet. You have ${naira(balance)}.`);
    setError('');
    if (!people.find((p) => p.phone === phone)) setPeople([{ phone, name: phone === digits(user?.phone || '') ? 'Me' : '' }, ...people].slice(0, 6));
    const req = tab === 'airtime'
      ? { url: '/vtu/airtime', body: { network: net.id, phone, amount: Number(amount), total: price } }
      : { url: '/vtu/data', body: { network: net.id, phone, planId: plan.id, total: price } };
    nav('/paying', { state: { req, amount: price, title: tab === 'airtime' ? `${net.name} airtime` : `${net.name} data · ${plan.size}`, to: pretty(phone), again: { path: `/${tab}`, phone } } });
  };

  return (
    <Screen salt={21}>
      <TopBar right={
        <div role="tablist" aria-label="Product" className="g" style={{ display: 'flex', borderRadius: 22, padding: 4, height: 44 }}>
          {['airtime', 'data'].map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => { setTab(t); setError(''); }} style={{ padding: '0 16px', borderRadius: 18, border: 0, background: tab === t ? '#111' : 'transparent', color: tab === t ? '#fff' : '#111', fontSize: 14, fontWeight: 700, textTransform: 'capitalize' }}>{t}</button>
          ))}
        </div>
      } />
      <h1 className="h1" style={{ marginTop: 16 }}>{tab === 'airtime' ? 'Buy airtime' : 'Buy data'}</h1>

      <div role="radiogroup" aria-label="Network" style={{ display: 'flex', gap: 8, marginTop: 18 }}>
        {(networks.length ? networks : [{ id: 'x1', name: 'MTN' }, { id: 'x2', name: 'Airtel' }, { id: 'x3', name: 'Glo' }, { id: 'x4', name: '9mobile' }]).map((n, i) => {
          const on = net?.id === n.id; const col = look.c[i % 4];
          return <button key={n.id} type="button" role="radio" aria-checked={on} disabled={!networks.length} onClick={() => setNet(n)} className={on ? 'tap' : 'g tap'} style={{ flex: 1, height: 46, borderRadius: 23, border: on ? 0 : undefined, background: on ? col : undefined, color: on ? ink(col) : '#111', fontSize: 14, fontWeight: 800 }}>{n.name}</button>;
        })}
      </div>

      <label style={{ display: 'block', marginTop: 16 }}>
        <span className="lbl">Phone number</span>
        <span className="fld g">
          <input type="tel" inputMode="numeric" autoComplete="tel" placeholder="0806 412 9461" value={pretty(phone)} onChange={(e) => setPhone(digits(e.target.value))} />
          {'contacts' in navigator && (
            <button type="button" className="icon-btn" aria-label="Pick from contacts" style={{ border: 0, background: 'rgba(255,255,255,.8)', borderRadius: 14 }}
              onClick={async () => { try { const [c] = await navigator.contacts.select(['tel'], { multiple: false }); if (c?.tel?.[0]) setPhone(digits(c.tel[0].replace(/^\+?234/, '0'))); } catch { /* cancelled */ } }}>
              <Icon name="user" size={20} />
            </button>
          )}
        </span>
      </label>
      {people.length > 0 && (
        <div style={{ display: 'flex', gap: 8, marginTop: 10, overflowX: 'auto', marginRight: -20, paddingBottom: 2 }}>
          {people.map((p) => <button key={p.phone} type="button" className={`chip g tap ${p.phone === phone ? 'on' : ''}`} onClick={() => setPhone(p.phone)}>{p.name || pretty(p.phone)}</button>)}
        </div>
      )}

      {tab === 'airtime' ? (
        <section className="g" style={{ marginTop: 18, borderRadius: 26, padding: 18 }}>
          <span className="lbl">Amount</span>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
            <span style={{ fontSize: 40, fontWeight: 800 }}>₦</span>
            <input aria-label="Amount in naira" inputMode="numeric" placeholder="0" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 6))} className="num" style={{ border: 0, background: 'transparent', outline: 'none', fontSize: 48, fontWeight: 800, letterSpacing: '-0.05em', width: '100%' }} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 6, marginTop: 12 }}>
            {AMOUNTS.map((a) => <button key={a} type="button" onClick={() => setAmount(String(a))} className="tap" style={{ height: 42, borderRadius: 21, border: Number(amount) === a ? 0 : '1.5px solid rgba(17,17,17,.16)', background: Number(amount) === a ? '#111' : 'rgba(255,255,255,.6)', color: Number(amount) === a ? '#fff' : '#111', fontSize: 13, fontWeight: 800 }}>{a >= 1000 ? `${a / 1000}k` : a}</button>)}
          </div>
        </section>
      ) : (
        <section style={{ marginTop: 18 }}>
          {types.length > 1 && (
            <div style={{ display: 'flex', gap: 8, overflowX: 'auto', marginRight: -20, marginBottom: 10 }}>
              {types.map((t) => <button key={t} type="button" className={`chip g tap ${t === ptype ? 'on' : ''}`} onClick={() => setPtype(t)}>{t}</button>)}
            </div>
          )}
          <div role="radiogroup" aria-label="Data plan" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
            {plans === null && Array.from({ length: 6 }, (_, i) => <div key={i} className="g" style={{ height: 88, borderRadius: 18, opacity: .6 }} />)}
            {plans && !shown.length && <p className="sub" style={{ gridColumn: '1 / -1' }}>No plans for this network right now.</p>}
            {shown.map((p) => {
              const on = plan?.id === p.id;
              return (
                <button key={p.id} type="button" role="radio" aria-checked={on} onClick={() => setPlan(p)} className={on ? 'tap' : 'g tap'}
                  style={{ height: 88, borderRadius: 18, padding: '12px 12px', textAlign: 'left', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', border: on ? 0 : undefined, background: on ? '#111' : undefined, color: on ? '#fff' : '#111' }}>
                  <span style={{ fontSize: 19, fontWeight: 800, letterSpacing: '-0.03em' }}>{p.size}</span>
                  <span style={{ fontSize: 12, fontWeight: 600, opacity: .8 }}>{p.validity}</span>
                  <span className="num" style={{ fontSize: 14, fontWeight: 800 }}>{naira(p.price)}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <p role="alert" className="msg err" style={{ marginTop: 12 }}>{error}</p>
      <p style={{ fontSize: 13, fontWeight: 600 }}>Wallet balance <span className="num">{naira(balance)}</span></p>

      <div className="dock" style={{ position: 'fixed', left: 0, right: 0, bottom: 'calc(24px + env(safe-area-inset-bottom))', zIndex: 10 }}>
        <div style={{ maxWidth: 'var(--col)', margin: '0 auto', padding: '0 20px' }}>
          <button type="button" className="btn block" onClick={pay} disabled={!price} style={{ height: 60, borderRadius: 30, justifyContent: 'space-between', padding: '0 8px 0 26px' }}>
            <span className="num">{price ? `Pay ${naira(price)}` : 'Pay'}</span>
            <span style={{ width: 44, height: 44, borderRadius: 22, background: look.c[0], color: ink(look.c[0]), display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon name="send" size={20} stroke={2.4} /></span>
          </button>
        </div>
      </div>
    </Screen>
  );
}
