import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Screen, TopBar, Icon, naira } from '../components/ui';
import { useUser } from '../lib/user';
import { useLook, ink } from '../lib/look';
import api, { errMsg } from '../lib/api';

const COUNTRIES = [['US', 'US'], ['GB', 'UK'], ['CA', 'Canada'], ['NG', 'Nigeria'], ['DE', 'Germany'], ['FR', 'France'], ['GH', 'Ghana'], ['KE', 'Kenya']];
const SYM = { USD: '$', GBP: '£', EUR: '€', NGN: '₦', CAD: 'C$', AUD: 'A$', GHS: 'GH₵', KES: 'KSh ' };

export default function Gift() {
  const nav = useNavigate();
  const look = useLook();
  const { user } = useUser();
  const [country, setCountry] = useState('US');
  const [q, setQ] = useState('');
  const [products, setProducts] = useState(null);
  const [prod, setProd] = useState(null);
  const [idx, setIdx] = useState(null);
  const [custom, setCustom] = useState('');
  const [email, setEmail] = useState(user?.email || '');
  const [error, setError] = useState('');

  useEffect(() => {
    const t = setTimeout(() => {
      setProducts(null); setError('');
      const params = new URLSearchParams({ country }); if (q.length >= 2) params.append('productName', q);
      api.get(`/giftcards/products?${params}`).then((r) => setProducts(r.data.products || [])).catch((e) => { setProducts([]); setError(errMsg(e, 'Couldn’t load gift cards.')); });
    }, q ? 450 : 0);
    return () => clearTimeout(t);
  }, [country, q]);

  const cur = SYM[prod?.recipientCurrencyCode] || `${prod?.recipientCurrencyCode || ''} `;
  const fixed = prod?.denominationType !== 'RANGE';
  const amount = fixed ? prod?.fixedRecipientDenominations?.[idx] : Number(custom || 0);
  const price = useMemo(() => {
    if (!prod) return 0;
    if (fixed) return idx == null ? 0 : Number(prod.pricesNGN?.[idx]?.priceNGN || 0);
    const a = Number(custom || 0), mn = prod.minRecipientDenomination, mx = prod.maxRecipientDenomination;
    if (!a || a < mn || a > mx || !prod.minPriceNGN) return 0;
    return Math.ceil(prod.minPriceNGN + ((a - mn) / (mx - mn || 1)) * (prod.maxPriceNGN - prod.minPriceNGN));
  }, [prod, fixed, idx, custom]);

  const go = () => {
    if (!amount || !price) return setError(fixed ? 'Pick a value.' : `Enter between ${cur}${prod.minRecipientDenomination} and ${cur}${prod.maxRecipientDenomination}.`);
    if (!email.includes('@')) return setError('Enter the email the card should go to.');
    if (price > Number(user?.balance || 0)) return setError(`Not enough in your wallet. You have ${naira(user?.balance)}.`);
    nav('/paying', { state: { req: { url: '/giftcards/purchase', body: { productId: prod.productId, amount, recipientEmail: email.trim(), senderName: user?.name || 'OneTap User' } }, amount: price, title: `${prod.productName} ${cur}${amount}`, to: email.trim(), again: { path: '/giftcards' } } });
  };

  if (prod) {
    const c = look.c[0];
    return (
      <Screen salt={141}>
        <TopBar title="Gift card" onBack={() => { setProd(null); setIdx(null); setCustom(''); setError(''); }} />
        <section className="rise" style={{ position: 'relative', overflow: 'hidden', marginTop: 18, height: 196, borderRadius: 28, padding: '20px 22px', background: c, color: ink(c) }}>
          <span aria-hidden="true" style={{ position: 'absolute', right: -40, top: -40, width: 170, height: 170, borderRadius: '50%', background: look.c[1] }} />
          {prod.logoUrls?.[0] && <img src={prod.logoUrls[0]} alt="" style={{ position: 'relative', height: 34, borderRadius: 8, background: '#fff', padding: 4 }} />}
          <p style={{ position: 'relative', marginTop: 10, fontSize: 24, fontWeight: 800, letterSpacing: '-0.03em', maxWidth: '70%' }}>{prod.productName}</p>
          <p className="num" style={{ position: 'absolute', left: 22, bottom: 16, fontSize: 52, fontWeight: 800, letterSpacing: '-0.05em', lineHeight: 1 }}>{amount ? `${cur}${amount}` : '—'}</p>
        </section>
        <span className="lbl" style={{ marginTop: 18 }}>Value</span>
        {fixed ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
            {(prod.fixedRecipientDenominations || []).map((d, i) => (
              <button key={d} type="button" onClick={() => setIdx(i)} className={idx === i ? 'tap' : 'g tap'} style={{ height: 64, borderRadius: 20, border: idx === i ? 0 : undefined, background: idx === i ? '#111' : undefined, color: idx === i ? '#fff' : '#111', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                <span style={{ fontSize: 17, fontWeight: 800 }}>{cur}{d}</span><span className="num" style={{ fontSize: 12, fontWeight: 600, opacity: .8 }}>{naira(prod.pricesNGN?.[i]?.priceNGN)}</span>
              </button>
            ))}
          </div>
        ) : (
          <span className="fld g"><span style={{ fontSize: 20, fontWeight: 800 }}>{cur}</span><input inputMode="decimal" placeholder={`${prod.minRecipientDenomination}–${prod.maxRecipientDenomination}`} value={custom} onChange={(e) => setCustom(e.target.value.replace(/[^\d.]/g, ''))} /></span>
        )}
        <label style={{ display: 'block', marginTop: 16 }}><span className="lbl">Send the code to</span><span className="fld g"><input type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} /></span></label>
        <p role="alert" className="msg err" style={{ marginTop: 12 }}>{error}</p>
        <div style={{ position: 'fixed', left: 0, right: 0, bottom: 'calc(24px + env(safe-area-inset-bottom))', zIndex: 10 }}>
          <div style={{ maxWidth: 'var(--col)', margin: '0 auto', padding: '0 20px' }}>
            <button type="button" className="btn block" disabled={!price} onClick={go} style={{ height: 60, borderRadius: 30 }}><span className="num">{price ? `Buy · ${naira(price)}` : 'Buy'}</span></button>
          </div>
        </div>
      </Screen>
    );
  }

  return (
    <Screen salt={142}>
      <TopBar title="Gift cards" />
      <div style={{ display: 'flex', gap: 8, marginTop: 18, overflowX: 'auto', marginRight: -20, paddingBottom: 2 }}>
        {COUNTRIES.map(([code, name]) => <button key={code} type="button" className={`chip g tap ${country === code ? 'on' : ''}`} onClick={() => setCountry(code)}>{name}</button>)}
      </div>
      <label style={{ display: 'block', marginTop: 12 }}><span className="fld g"><Icon name="search" size={20} /><input placeholder="Amazon, Apple, Steam…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search gift cards" /></span></label>
      <p role="alert" className="msg err" style={{ marginTop: 8 }}>{error}</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10, marginTop: 4 }}>
        {products === null && Array.from({ length: 6 }, (_, i) => <div key={i} className="g" style={{ height: 110, borderRadius: 24, opacity: .6 }} />)}
        {products && !products.length && !error && <p className="sub" style={{ gridColumn: '1 / -1' }}>No cards found. Try another country or name.</p>}
        {(products || []).slice(0, 60).map((p, i) => (
          <button key={p.productId} type="button" className="g tap" onClick={() => setProd(p)} style={{ height: 110, borderRadius: 24, padding: 14, textAlign: 'left', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            {p.logoUrls?.[0] ? <img src={p.logoUrls[0]} alt="" loading="lazy" style={{ height: 34, maxWidth: '70%', objectFit: 'contain', borderRadius: 6, background: '#fff', padding: 3 }} /> : <span aria-hidden="true" style={{ width: 34, height: 34, borderRadius: 10, background: look.c[i % 4] }} />}
            <span style={{ fontSize: 14, fontWeight: 800, lineHeight: 1.2, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>{p.productName}</span>
          </button>
        ))}
      </div>
    </Screen>
  );
}
