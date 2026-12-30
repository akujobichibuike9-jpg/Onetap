import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Screen, TopBar, Icon, Btn, naira } from '../components/ui';
import { useUser } from '../lib/user';
import { useLook, ink } from '../lib/look';
import api, { errMsg } from '../lib/api';

const PLATFORMS = [['sportybet', 'SportyBet'], ['bet9ja', 'Bet9ja'], ['1xbet', '1xBet'], ['betking', 'BetKing'], ['msport', 'MSport'], ['nairabet', 'NairaBet'], ['betway', 'Betway'], ['merrybet', 'MerryBet'], ['bangbet', 'BangBet'], ['melbet', 'MelBet'], ['livescorebet', 'LiveScoreBet'], ['paripesa', 'PariPesa'], ['naijabet', 'NaijaBet'], ['cloudbet', 'CloudBet']];
const AMOUNTS = [500, 1000, 2000, 5000];

export default function Betting() {
  const nav = useNavigate();
  const look = useLook();
  const { user } = useUser();
  const [p, setP] = useState(PLATFORMS[0]);
  const [all, setAll] = useState(false);
  const [uid, setUid] = useState('');
  const [acct, setAcct] = useState(null);
  const [checking, setChecking] = useState(false);
  const [amount, setAmount] = useState('');
  const [markup, setMarkup] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => { api.get('/settings/pricing').then((r) => setMarkup(Number(r.data?.betting_markup || 0))).catch(() => {}); }, []);

  const verify = async () => {
    if (!uid.trim()) return setError('Enter your customer ID.');
    setChecking(true); setError(''); setAcct(null);
    try { const r = await api.get('/betting/verify', { params: { service: p[0], userid: uid.trim() } }); if (r.data?.success) setAcct(r.data); else setError(r.data?.error || 'We couldn’t find that account.'); }
    catch (e) { setError(errMsg(e, 'We couldn’t find that account.')); }
    setChecking(false);
  };

  const amt = Number(amount || 0);
  const total = amt + Math.ceil(amt * markup / 100);
  const go = () => {
    if (!acct) return setError('Check the account first.');
    if (amt < 100) return setError('Minimum is ₦100.');
    if (total > Number(user?.balance || 0)) return setError(`Not enough in your wallet. You have ${naira(user?.balance)}.`);
    nav('/paying', { state: { req: { url: '/betting/fund', body: { service: p[0], userid: uid.trim(), amount: amt } }, amount: total, title: `${p[1]} top-up`, to: acct.customer || uid, again: { path: '/betting' } } });
  };

  const shown = all ? PLATFORMS : PLATFORMS.slice(0, 6);
  return (
    <Screen salt={121}>
      <TopBar title="Betting" />
      <h1 className="h1" style={{ marginTop: 16 }}>Fund your bet wallet</h1>
      <p className="sub" style={{ marginTop: 6 }}>Lands in seconds.</p>
      <span className="lbl" style={{ marginTop: 18 }}>Platform</span>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {shown.map((x) => { const on = p[0] === x[0]; return <button key={x[0]} type="button" aria-pressed={on} className={on ? 'chip tap' : 'chip g tap'} onClick={() => { setP(x); setAcct(null); }} style={on ? { background: look.c[0], color: ink(look.c[0]), border: 0 } : undefined}>{x[1]}</button>; })}
        {!all && <button type="button" className="chip g tap" onClick={() => setAll(true)}>More…</button>}
      </div>
      <label style={{ display: 'block', marginTop: 16 }}>
        <span className="lbl">Customer ID</span>
        <span className="fld g"><input placeholder={`Your ${p[1]} ID`} value={uid} onChange={(e) => { setUid(e.target.value.trim()); setAcct(null); }} /><Btn className="small" loading={checking} onClick={verify} style={{ height: 42 }}>Check</Btn></span>
      </label>
      {acct && <section className="g rise" style={{ marginTop: 12, borderRadius: 20, padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 12 }}><span style={{ width: 32, height: 32, borderRadius: 16, background: '#111', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon name="check" size={15} stroke={3} /></span><b>{acct.customer || 'Account found'}</b></section>}
      <section className="g" style={{ marginTop: 16, borderRadius: 26, padding: 18, opacity: acct ? 1 : .55 }}>
        <span className="lbl">Amount</span>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}><span style={{ fontSize: 40, fontWeight: 800 }}>₦</span><input aria-label="Amount in naira" inputMode="numeric" placeholder="0" disabled={!acct} value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 7))} className="num" style={{ border: 0, background: 'transparent', outline: 'none', fontSize: 48, fontWeight: 800, letterSpacing: '-0.05em', width: '100%' }} /></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8, marginTop: 12 }}>
          {AMOUNTS.map((a) => <button key={a} type="button" disabled={!acct} onClick={() => setAmount(String(a))} className="tap" style={{ height: 42, borderRadius: 21, border: amt === a ? 0 : '1.5px solid rgba(17,17,17,.16)', background: amt === a ? '#111' : 'rgba(255,255,255,.6)', color: amt === a ? '#fff' : '#111', fontSize: 13, fontWeight: 800 }}>{naira(a)}</button>)}
        </div>
        {markup > 0 && amt > 0 && <p className="num" style={{ marginTop: 10, fontSize: 13, fontWeight: 600 }}>Fee {naira(total - amt)} · You pay {naira(total)}</p>}
      </section>
      <p role="alert" className="msg err" style={{ marginTop: 12 }}>{error}</p>
      <div className="dock" style={{ position: 'fixed', left: 0, right: 0, bottom: 'calc(24px + env(safe-area-inset-bottom))', zIndex: 10 }}>
        <div style={{ maxWidth: 'var(--col)', margin: '0 auto', padding: '0 20px' }}>
          <button type="button" className="btn block" disabled={!acct || !amt} onClick={go} style={{ height: 60, borderRadius: 30 }}><span className="num">{amt ? `Fund ${p[1]} · ${naira(total)}` : 'Fund'}</span></button>
        </div>
      </div>
    </Screen>
  );
}
