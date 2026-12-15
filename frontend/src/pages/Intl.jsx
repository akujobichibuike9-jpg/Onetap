// International airtime top-up: country → network → amount → pay.
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Screen, TopBar, Icon, naira } from '../components/ui';
import { useUser } from '../lib/user';
import { useLook } from '../lib/look';
import api, { errMsg } from '../lib/api';

export default function IntlTopup() {
  const nav = useNavigate();
  const look = useLook();
  const { user } = useUser();
  const [countries, setCountries] = useState(null);
  const [q, setQ] = useState('');
  const [cty, setCty] = useState(null);
  const [ops, setOps] = useState(null);
  const [rate, setRate] = useState({ fx: 0, markup: 0 });
  const [op, setOp] = useState(null);
  const [fixedIdx, setFixedIdx] = useState(null);
  const [custom, setCustom] = useState('');
  const [price, setPrice] = useState(0);
  const [phone, setPhone] = useState('');
  const [error, setError] = useState('');

  useEffect(() => { api.get('/international/countries').then((r) => setCountries(r.data.countries || [])).catch(() => { setCountries([]); setError('Couldn’t load countries.'); }); }, []);
  const pickCountry = (c) => {
    setCty(c); setOp(null); setOps(null); setError('');
    api.get(`/international/operators?country=${c.isoName}`).then((r) => { setOps(r.data.operators || []); setRate({ fx: Number(r.data.exchangeRate || 0), markup: Number(r.data.markup || 0) }); }).catch((e) => { setOps([]); setError(errMsg(e, 'Couldn’t load networks.')); });
  };

  const fixed = op?.denominationType === 'FIXED';
  const amount = fixed ? op?.fixedAmounts?.[fixedIdx] : Number(custom || 0);
  useEffect(() => {
    setPrice(0);
    if (!op || !amount) return undefined;
    if (fixed) {
      const p = op.fixedAmountsNGN?.[fixedIdx]?.priceNGN || (op.localFixedAmounts?.[fixedIdx] && rate.fx ? Math.ceil(op.localFixedAmounts[fixedIdx] * rate.fx * (1 + rate.markup / 100)) : 0);
      setPrice(Number(p || 0)); return undefined;
    }
    const t = setTimeout(() => { api.post('/international/fx-rate', { operatorId: op.operatorId, amount }).then((r) => setPrice(Number(r.data.finalAmountNGN || 0))).catch(() => setPrice(0)); }, 400);
    return () => clearTimeout(t);
  }, [op, fixed, fixedIdx, amount, rate]);

  const go = () => {
    if (!amount || !price) return setError('Pick an amount.');
    if (phone.replace(/\D/g, '').length < 6) return setError('Enter their phone number.');
    if (price > Number(user?.balance || 0)) return setError(`Not enough in your wallet. You have ${naira(user?.balance)}.`);
    nav('/paying', { state: { req: { url: '/international/topup', body: { operatorId: op.operatorId, amount, phone: phone.replace(/\D/g, ''), countryCode: cty.isoName } }, amount: price, title: `${op.name} ${op.destinationCurrencyCode || ''} ${amount}`, to: `+${phone.replace(/\D/g, '')}`, again: { path: '/international' } } });
  };
  const back = op ? () => setOp(null) : cty ? () => setCty(null) : undefined;

  return (
    <Screen salt={191}>
      <TopBar title="International top-up" onBack={back} />
      {!cty && (
        <>
          <h1 className="h1" style={{ marginTop: 16 }}>Top up abroad</h1>
          <p className="sub" style={{ marginTop: 6 }}>Airtime to 150+ countries, paid in naira.</p>
          <label style={{ display: 'block', marginTop: 16 }}><span className="fld g"><Icon name="search" size={20} /><input placeholder="Search countries" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search countries" /></span></label>
          <section className="g" style={{ marginTop: 12, borderRadius: 24, padding: '0 16px' }}>
            {!countries && <p style={{ padding: '18px 0', fontWeight: 700 }}>Loading…</p>}
            {(countries || []).filter((c) => c.name.toLowerCase().includes(q.toLowerCase())).slice(0, 80).map((c) => (
              <button key={c.isoName} type="button" className="row" onClick={() => pickCountry(c)} style={{ width: '100%', border: 0, borderBottom: '1px solid var(--line)', background: 'none', textAlign: 'left', justifyContent: 'space-between', fontSize: 15, fontWeight: 700 }}>{c.name}<Icon name="chev" size={16} stroke={2.4} /></button>
            ))}
          </section>
        </>
      )}
      {cty && !op && (
        <>
          <h1 className="h1" style={{ marginTop: 16 }}>{cty.name}</h1>
          <p className="sub" style={{ marginTop: 6 }}>Pick their network.</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10, marginTop: 16 }}>
            {ops === null && [0, 1, 2, 3].map((i) => <div key={i} className="g" style={{ height: 96, borderRadius: 22, opacity: .6 }} />)}
            {ops && !ops.length && <p className="sub" style={{ gridColumn: '1 / -1' }}>No networks available here right now.</p>}
            {(ops || []).map((o, i) => (
              <button key={o.operatorId} type="button" className="g tap" onClick={() => { setOp(o); setFixedIdx(null); setCustom(''); }} style={{ height: 96, borderRadius: 22, padding: 14, textAlign: 'left', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                {o.logoUrls?.[0] ? <img src={o.logoUrls[0]} alt="" loading="lazy" style={{ height: 30, maxWidth: '60%', objectFit: 'contain', borderRadius: 6, background: '#fff', padding: 2 }} /> : <span aria-hidden="true" style={{ width: 30, height: 30, borderRadius: 9, background: look.c[i % 4] }} />}
                <span style={{ fontSize: 14, fontWeight: 800, lineHeight: 1.2 }}>{o.name}</span>
              </button>
            ))}
          </div>
          <p role="alert" className="msg err" style={{ marginTop: 10 }}>{error}</p>
        </>
      )}
      {op && (
        <>
          <h1 className="h1" style={{ marginTop: 16 }}>{op.name}</h1>
          <p className="sub" style={{ marginTop: 6 }}>{cty.name} · paid in naira</p>
          <label style={{ display: 'block', marginTop: 16 }}><span className="lbl">Their phone number</span><span className="fld g"><span style={{ fontWeight: 800 }}>+</span><input type="tel" inputMode="numeric" placeholder="With country code, e.g. 233 24 555 0192" value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^\d ]/g, ''))} /></span></label>
          <span className="lbl" style={{ marginTop: 16 }}>Amount ({op.destinationCurrencyCode})</span>
          {fixed ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
              {(op.fixedAmounts || []).map((a, i) => {
                const on = fixedIdx === i;
                return <button key={a} type="button" onClick={() => setFixedIdx(i)} className={on ? 'tap' : 'g tap'} style={{ height: 64, borderRadius: 20, border: on ? 0 : undefined, background: on ? '#111' : undefined, color: on ? '#fff' : '#111', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}><span style={{ fontSize: 17, fontWeight: 800 }}>{a}</span>{op.fixedAmountsNGN?.[i]?.priceNGN && <span className="num" style={{ fontSize: 12, fontWeight: 600, opacity: .8 }}>{naira(op.fixedAmountsNGN[i].priceNGN)}</span>}</button>;
              })}
            </div>
          ) : (
            <span className="fld g"><input inputMode="decimal" placeholder={`${op.minAmount} – ${op.maxAmount}`} value={custom} onChange={(e) => setCustom(e.target.value.replace(/[^\d.]/g, ''))} /><span style={{ paddingRight: 12, fontWeight: 800 }}>{op.destinationCurrencyCode}</span></span>
          )}
          {price > 0 && <p className="num" style={{ marginTop: 10, fontSize: 14, fontWeight: 700 }}>You pay {naira(price)}</p>}
          <p role="alert" className="msg err" style={{ marginTop: 10 }}>{error}</p>
          <div style={{ position: 'fixed', left: 0, right: 0, bottom: 'calc(24px + env(safe-area-inset-bottom))', zIndex: 10 }}>
            <div style={{ maxWidth: 'var(--col)', margin: '0 auto', padding: '0 20px' }}>
              <button type="button" className="btn block" disabled={!price} onClick={go} style={{ height: 60, borderRadius: 30 }}><span className="num">{price ? `Top up · ${naira(price)}` : 'Top up'}</span></button>
            </div>
          </div>
        </>
      )}
    </Screen>
  );
}
