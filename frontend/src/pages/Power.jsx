// Electricity: pick DisCo, verify meter, pay. Payment runs on the Paying screen.
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Screen, TopBar, Icon, Btn, naira, TaskLayout, Checkout } from '../components/ui';
import { useUser } from '../lib/user';
import api, { errMsg } from '../lib/api';

const AMOUNTS = [1000, 2000, 5000, 10000];

export default function Power() {
  const nav = useNavigate();
  const { user } = useUser();
  const [discos, setDiscos] = useState([]);
  const [disco, setDisco] = useState(null);
  const [type, setType] = useState('prepaid');
  const [meter, setMeter] = useState('');
  const [verified, setVerified] = useState(null);
  const [checking, setChecking] = useState(false);
  const [amount, setAmount] = useState('');
  const [markup, setMarkup] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/bills/electricity/discos').then((r) => setDiscos(r.data.discos || [])).catch(() => setError('Couldn’t load electricity companies.'));
    api.get('/settings/pricing').then((r) => setMarkup(Number(r.data.electricity_markup ?? 0))).catch(() => {});
  }, []);

  const verify = async () => {
    if (!disco) return setError('Pick your electricity company.');
    if (meter.length < 6) return setError('Enter your meter number.');
    setChecking(true); setError(''); setVerified(null);
    try { const r = await api.post('/bills/electricity/verify', { disco: disco.id, meterNumber: meter, meterType: type }); setVerified(r.data); }
    catch (e) { setError(errMsg(e, 'We couldn’t find that meter. Check the number and company.')); }
    setChecking(false);
  };

  const pay = Math.ceil(Number(amount || 0) * (1 + markup / 100));
  const go = () => {
    if (!verified) return setError('Check your meter first.');
    if (Number(amount) < 500) return setError('Minimum is ₦500.');
    if (pay > Number(user?.balance || 0)) return setError(`Not enough in your wallet. You have ${naira(user?.balance)}.`);
    nav('/paying', { state: { req: { url: '/bills/electricity/pay', body: { disco: disco.id, meterNumber: meter, amount: Number(amount), total: pay, meterType: type } }, amount: pay, title: `${disco.name} ${type}`, to: verified.customerName || meter, again: { path: '/electricity' } } });
  };

  return (
    <Screen task salt={101}>
      <TopBar title="Electricity" />
      <TaskLayout aside={
        <Checkout label={pay ? `Pay ${naira(pay)}` : 'Pay'} onClick={go} disabled={!verified || !amount} rows={[['Company', disco?.name], ['Meter', meter || null], ['Name', verified?.customerName], ['Type', verified ? type : null], ['Electricity', Number(amount) ? naira(Number(amount)) : null], ['You pay', pay ? naira(pay) : null, true]]} note={`Wallet balance ${naira(user?.balance)}`} />
      }>
      <label style={{ display: 'block', marginTop: 18 }}>
        <span className="lbl">Electricity company</span>
        <span className="fld g" style={{ paddingRight: 14 }}>
          <select value={disco?.id || ''} onChange={(e) => { setDisco(discos.find((d) => String(d.id) === e.target.value) || null); setVerified(null); }} aria-label="Electricity company" style={{ flex: 1, border: 0, background: 'transparent', fontSize: 17, fontWeight: 700, outline: 'none', appearance: 'none' }}>
            <option value="">{discos.length ? 'Choose your DisCo' : 'Loading…'}</option>
            {discos.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
          <Icon name="chev" size={18} stroke={2.4} />
        </span>
      </label>
      <div role="tablist" aria-label="Meter type" style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        {['prepaid', 'postpaid'].map((t) => <button key={t} type="button" role="tab" aria-selected={type === t} className={`chip g tap ${type === t ? 'on' : ''}`} onClick={() => { setType(t); setVerified(null); }} style={{ textTransform: 'capitalize' }}>{t}</button>)}
      </div>
      <label style={{ display: 'block', marginTop: 14 }}>
        <span className="lbl">Meter number</span>
        <span className="fld g">
          <input inputMode="numeric" placeholder="e.g. 4521 0937 551" value={meter} onChange={(e) => { setMeter(e.target.value.replace(/\D/g, '').slice(0, 13)); setVerified(null); }} />
          <Btn className="small" loading={checking} onClick={verify} style={{ height: 42 }}>Check</Btn>
        </span>
      </label>
      {verified && (
        <section className="g rise" style={{ marginTop: 12, borderRadius: 20, padding: '14px 16px', display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ width: 34, height: 34, borderRadius: 17, background: '#111', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}><Icon name="check" size={16} stroke={3} /></span>
          <div style={{ minWidth: 0 }}><p style={{ fontSize: 15, fontWeight: 800 }}>{verified.customerName || 'Meter found'}</p><p style={{ fontSize: 12, fontWeight: 600 }}>{verified.address || `Meter ${meter}`}</p></div>
        </section>
      )}
      <section className="g" style={{ marginTop: 16, borderRadius: 26, padding: 18, opacity: verified ? 1 : .55 }}>
        <span className="lbl">Amount</span>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
          <span style={{ fontSize: 40, fontWeight: 800 }}>₦</span>
          <input aria-label="Amount in naira" inputMode="numeric" placeholder="0" disabled={!verified} value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 7))} className="num" style={{ border: 0, background: 'transparent', outline: 'none', fontSize: 48, fontWeight: 800, letterSpacing: '-0.05em', width: '100%' }} />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8, marginTop: 12 }}>
          {AMOUNTS.map((a) => <button key={a} type="button" disabled={!verified} onClick={() => setAmount(String(a))} className="tap" style={{ height: 42, borderRadius: 21, border: Number(amount) === a ? 0 : '1.5px solid rgba(17,17,17,.16)', background: Number(amount) === a ? '#111' : 'rgba(255,255,255,.6)', color: Number(amount) === a ? '#fff' : '#111', fontSize: 13, fontWeight: 800 }}>{naira(a)}</button>)}
        </div>
        {markup > 0 && Number(amount) > 0 && <p className="num" style={{ marginTop: 10, fontSize: 13, fontWeight: 600 }}>You pay {naira(pay)} including fees</p>}
      </section>
      <p role="alert" className="msg err" style={{ marginTop: 12 }}>{error}</p>
      </TaskLayout>
    </Screen>
  );
}
