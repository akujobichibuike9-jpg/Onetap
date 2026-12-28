// Virtual numbers: pick a service and country, get a number, wait for the SMS code.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Screen, TopBar, Icon, Btn, naira } from '../components/ui';
import { useUser } from '../lib/user';
import { useLook } from '../lib/look';
import api, { errMsg } from '../lib/api';

const id = (x) => x?.ID ?? x?.id;
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

function Picker({ items, onPick, placeholder, loading }) {
  const [q, setQ] = useState('');
  const shown = (items || []).filter((x) => (x.name || '').toLowerCase().includes(q.toLowerCase())).slice(0, 80);
  return (
    <>
      <label style={{ display: 'block', marginTop: 16 }}><span className="fld g"><Icon name="search" size={20} /><input placeholder={placeholder} value={q} onChange={(e) => setQ(e.target.value)} aria-label={placeholder} /></span></label>
      <section className="g" style={{ marginTop: 12, borderRadius: 24, padding: '0 16px' }}>
        {loading && <p style={{ padding: '18px 0', fontWeight: 700 }}>Loading…</p>}
        {!loading && !shown.length && <p style={{ padding: '18px 0', fontWeight: 700 }}>Nothing matches “{q}”.</p>}
        {shown.map((x) => <button key={id(x)} type="button" className="row" onClick={() => onPick(x)} style={{ width: '100%', border: 0, borderBottom: '1px solid var(--line)', background: 'none', textAlign: 'left', fontSize: 15, fontWeight: 700, justifyContent: 'space-between' }}>{x.name}<Icon name="chev" size={16} stroke={2.4} /></button>)}
      </section>
    </>
  );
}

export default function Numbers({ pro = false }) {
  const B = pro ? '/sms-pro' : '/sms';
  const first = pro ? 'country' : 'service';
  const look = useLook();
  const { user, refreshUser } = useUser();
  const [step, setStep] = useState(first);
  const [services, setServices] = useState(null);
  const [countries, setCountries] = useState(null);
  const [svc, setSvc] = useState(null);
  const [cty, setCty] = useState(null);
  const [price, setPrice] = useState(null);
  const [order, setOrder] = useState(null);
  const [code, setCode] = useState('');
  const [left, setLeft] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [ended, setEnded] = useState(null); // { refunded } once a number closes with no code
  const poll = useRef(null);

  const watch = (oid) => {
    clearInterval(poll.current);
    const check = async () => {
      try {
        const r = await api.get(`${B}/check/${oid}`);
        if (r.data.sms) { setCode(String(r.data.sms)); clearInterval(poll.current); }
        else if (['expired', 'cancelled', 'failed'].includes(r.data.status)) { clearInterval(poll.current); setEnded({ refunded: r.data.refunded }); setLeft(0); refreshUser(); }
        else if (r.data.time_left != null) setLeft(r.data.time_left);
      } catch { /* keep trying */ }
    };
    check(); poll.current = setInterval(check, 5000);
  };

  useEffect(() => {
    if (pro) api.get(`${B}/countries`).then((r) => setCountries(r.data.countries || [])).catch((e) => { setCountries([]); setError(errMsg(e, 'Couldn’t load countries.')); });
    else api.get(`${B}/services`).then((r) => setServices(r.data.services || [])).catch((e) => { setServices([]); setError(errMsg(e, 'Couldn’t load services.')); });
    api.get(`${B}/active`).then((r) => { const o = r.data.orders?.[0]; if (o) { setOrder(o); setStep('active'); watch(o.order_id); } }).catch(() => {});
    return () => clearInterval(poll.current);
  }, []);
  useEffect(() => { if (left <= 0) return undefined; const t = setTimeout(() => setLeft(left - 1), 1000); return () => clearTimeout(t); }, [left]);

  const quote = async (s, c) => {
    setBusy(true); setError('');
    try { const r = await api.post(`${B}/price`, { service: id(s), country: id(c) }); setPrice(r.data); setStep('confirm'); }
    catch (e) { setError(errMsg(e, pro ? 'No numbers for that app right now. Try another.' : 'No numbers for that country right now. Try another.')); }
    setBusy(false);
  };
  const pickService = (s) => {
    setSvc(s); setError('');
    if (pro) return quote(s, cty);
    setStep('country');
    if (!countries) api.get(`${B}/countries`).then((r) => setCountries(r.data.countries || [])).catch(() => setCountries([]));
  };
  const pickCountry = (c) => {
    setCty(c); setError('');
    if (!pro) return quote(svc, c);
    setServices(null); setStep('service');
    api.get(`${B}/services/${id(c)}`).then((r) => setServices(r.data.services || [])).catch((e) => { setServices([]); setError(errMsg(e, 'Couldn’t load apps for that country.')); });
  };
  const get = async () => {
    if (Number(price?.price_ngn || 0) > Number(user?.balance || 0)) return setError(`Not enough in your wallet. You have ${naira(user?.balance)}.`);
    setBusy(true); setError('');
    try {
      const r = await api.post(`${B}/order`, { service: id(svc), country: id(cty), service_name: svc.name, country_name: cty.name }, { headers: { 'Idempotency-Key': `${Date.now()}-${Math.random().toString(36).slice(2, 10)}` } });
      setOrder({ order_id: r.data.order_id, phone_number: r.data.phone_number, service_name: svc.name, country_name: cty.name, cost_ngn: r.data.cost_ngn });
      setLeft(r.data.expires_in || (pro ? 900 : 1200)); setCode(''); setEnded(null); setStep('active'); watch(r.data.order_id); refreshUser();
    } catch (e) { setError(errMsg(e, 'Couldn’t get a number. You weren’t charged.')); }
    setBusy(false);
  };
  const cancel = async () => {
    setBusy(true);
    try { await api.post(`${B}/cancel/${order.order_id}`); clearInterval(poll.current); setOrder(null); setStep(first); refreshUser(); }
    catch (e) { if (e?.response?.data?.sms) { setCode(String(e.response.data.sms)); clearInterval(poll.current); } setError(errMsg(e, 'Couldn’t cancel yet. Try again in a minute.')); }
    setBusy(false);
  };
  const back = pro ? { service: () => setStep('country'), confirm: () => setStep('service') }[step] : { country: () => setStep('service'), confirm: () => setStep('country') }[step];

  return (
    <Screen salt={151}>
      <TopBar title={pro ? 'Numbers Pro' : 'Virtual numbers'} onBack={back} />
      {step === 'active' && order && (
        <section className="g rise" style={{ marginTop: 18, borderRadius: 28, padding: '18px 20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, fontWeight: 700 }}><span>{order.service_name} · {order.country_name}</span>{left > 0 && <span className="num">{mmss(left)} left</span>}</div>
          <p className="num" style={{ marginTop: 6, fontSize: 28, fontWeight: 800, letterSpacing: '-0.02em' }}>+{String(order.phone_number).replace(/^\+/, '')}</p>
          <div aria-live="polite" style={{ marginTop: 14, minHeight: 76, borderRadius: 20, background: 'rgba(255,255,255,.6)', display: 'flex', alignItems: 'center', padding: '0 10px 0 18px', gap: 12 }}>
            {ended && !code ? (
              <div style={{ flex: 1 }}><p style={{ fontSize: 15, fontWeight: 800 }}>No code came.</p><p style={{ fontSize: 13, fontWeight: 600, marginTop: 2 }}>{ended.refunded ? `${naira(ended.refunded)} is back in your wallet.` : 'Your money is back in your wallet.'}</p></div>
            ) : code ? (
              <div className="pop" style={{ flex: 1, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div><p style={{ fontSize: 12, fontWeight: 700 }}>Your code</p><p className="num" style={{ fontSize: 30, fontWeight: 800, letterSpacing: '0.04em' }}>{code}</p></div>
                <button type="button" className="btn small" onClick={async () => { try { await navigator.clipboard.writeText(code); setCopied(true); } catch { /* ignore */ } }}>{copied ? 'Copied' : 'Copy'}</button>
              </div>
            ) : (
              <><span aria-hidden="true" style={{ display: 'flex', gap: 6 }}>{[0, 1, 2].map((i) => <span key={i} style={{ width: 12, height: 12, borderRadius: '50%', background: look.c[i], animation: `bob .6s ease-in-out ${i * 0.15}s infinite alternate` }} />)}</span><span style={{ fontSize: 15, fontWeight: 700 }}>Waiting for the SMS…</span></>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            {code || ended ? <button type="button" className="btn small" onClick={() => { setOrder(null); setEnded(null); setStep(first); }}>Done</button>
              : <Btn className="small ghost g" loading={busy} onClick={cancel}>Cancel &amp; refund</Btn>}
          </div>
          <p role="alert" className="msg err" style={{ marginTop: 10 }}>{error}</p>
        </section>
      )}
      {step === 'service' && (pro
        ? (<><h1 className="h1" style={{ marginTop: 16 }}>{cty?.name}</h1><p className="sub" style={{ marginTop: 6 }}>Which app is the code for?</p><p role="alert" className="msg err" style={{ marginTop: 8 }}>{error}</p><Picker items={services} loading={!services || busy} onPick={pickService} placeholder="Search apps" /></>)
        : (<><h1 className="h1" style={{ marginTop: 16 }}>Get a number</h1><p className="sub" style={{ marginTop: 6 }}>For WhatsApp, Telegram and more. Pick the app first.</p><Link to="/virtual-numbers-pro" className="chip g tap" style={{ marginTop: 12, display: 'inline-flex' }}>No numbers? Try Numbers Pro</Link><Picker items={services} loading={!services} onPick={pickService} placeholder="Search apps" /></>))}
      {step === 'country' && (pro
        ? (<><h1 className="h1" style={{ marginTop: 16 }}>Numbers Pro</h1><p className="sub" style={{ marginTop: 6 }}>A second supplier for when the usual one runs out. Pick the country first.</p><p role="alert" className="msg err" style={{ marginTop: 8 }}>{error}</p><Picker items={countries} loading={!countries} onPick={pickCountry} placeholder="Search countries" /></>)
        : (<><h1 className="h1" style={{ marginTop: 16 }}>{svc?.name}</h1><p className="sub" style={{ marginTop: 6 }}>Which country should the number be from?</p><p role="alert" className="msg err" style={{ marginTop: 8 }}>{error}</p><Picker items={countries} loading={!countries || busy} onPick={pickCountry} placeholder="Search countries" /></>))}
      {step === 'confirm' && price && (
        <section className="g rise" style={{ marginTop: 18, borderRadius: 28, padding: 22 }}>
          <p style={{ fontSize: 14, fontWeight: 700 }}>{svc.name} · {cty.name}</p>
          <p className="num" style={{ marginTop: 6, fontSize: 48, fontWeight: 800, letterSpacing: '-0.05em' }}>{naira(price.price_ngn)}</p>
          {price.success_rate != null && <p style={{ fontSize: 14, fontWeight: 600 }}>{Math.round(price.success_rate)}% of codes arrive</p>}
          <p className="sub" style={{ marginTop: 10, fontSize: 14 }}>If no code comes, you get your money back automatically. You can also cancel any time before a code arrives.</p>
          <p role="alert" className="msg err" style={{ marginTop: 10 }}>{error}</p>
          <Btn className="block" loading={busy} onClick={get} style={{ marginTop: 8 }}>Get number · {naira(price.price_ngn)}</Btn>
        </section>
      )}
    </Screen>
  );
}
