// Home, in three styles: Hello, Playground and Daily. "Surprise me" picks one per login.
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Screen, Icon, Logo, naira, useMedia, DESKTOP } from '../components/ui';
import { useUser } from '../lib/user';
import { useLook, ink, shapeStyle, rollLook } from '../lib/look';
import { useTransactions, usePref, pref, firstName, txTitle, when } from '../lib/data';
import api from '../lib/api';

const LINES = ['Wetin we dey buy today?', 'Your phone looks thirsty.', 'Data low? Not on our watch.', 'Light don go? We fit sort am.', 'One tap. That’s the whole thing.', 'Travelling soon? Grab an eSIM.'];
const SERVICES = [['phone', 'Airtime', '/airtime'], ['wifi', 'Data', '/data'], ['bolt', 'Power', '/electricity'], ['tv', 'TV', '/cable']];
// Shown on tablets and desktop, where there's room under the main tiles.
const MORE = [['Exam PINs', 'WAEC, NECO, JAMB', '/education'], ['Betting', 'Fund your account', '/betting'], ['ID check', 'NIN and BVN lookups', '/kyc'], ['Statement', 'PDF or Word', '/statement']];
const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

function Header() {
  const { user } = useUser();
  const [dot, setDot] = useState(false);
  useEffect(() => { api.get('/support/unread').then((r) => setDot((r.data.count || 0) > 0)).catch(() => {}); }, []);
  const initials = (user?.name || 'O T').split(' ').map((s) => s[0]).slice(0, 2).join('').toUpperCase();
  return (
    <header className="home-head" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 44 }}>
      <button type="button" className="hide-desk" onClick={rollLook} aria-label="onetap: shuffle the look" style={{ display: 'flex', alignItems: 'center', gap: 8, border: 0, background: 'none', fontSize: 24, fontWeight: 800, letterSpacing: '-0.04em' }}><Logo size={32} />onetap</button>
      <div style={{ display: 'flex', gap: 8, marginLeft: 'auto' }}>
        <Link to="/notifications" className="g icon-btn tap" aria-label={dot ? 'Notifications, support replied' : 'Notifications'} style={{ position: 'relative' }}><Icon name="bell" size={20} />{dot && <span aria-hidden="true" style={{ position: 'absolute', top: 9, right: 10, width: 9, height: 9, borderRadius: '50%', background: '#E5243B', border: '2px solid #fff' }} />}</Link>
        <Link to="/profile" className="g icon-btn tap" aria-label="Profile" style={{ fontSize: 14, fontWeight: 700 }}>{initials}</Link>
      </div>
    </header>
  );
}

function Balance({ compact }) {
  const { user } = useUser();
  const look = useLook();
  const [hidden, setHidden] = usePref('hide_balance', false);
  const nav = useNavigate();
  const amount = Number(user?.balance || 0);
  const acct = user?.virtualAccount ? `${user?.virtualBank || 'Wallet'} · ${user.virtualAccount}` : 'Wallet';
  const dots = (
    <span role="img" aria-label="Balance hidden" style={{ display: 'flex', gap: 8, alignItems: 'center', height: compact ? 32 : 44 }}>
      {['circle', 'tri', 'square', 'circle', 'half'].map((k, i) => <span key={i} className="pop" style={{ ...shapeStyle(k, compact ? 22 : 30, look.c[i % 4]), animationDelay: `${i * 0.06}s` }} />)}
    </span>
  );
  const figure = (
    <span className="num" style={{ fontSize: compact ? 32 : 44, fontWeight: 800, letterSpacing: '-0.04em', lineHeight: 1 }}>
      {naira(Math.floor(amount))}{!compact && <span style={{ fontSize: 26 }}>.{String(Math.round((amount % 1) * 100)).padStart(2, '0')}</span>}
    </span>
  );
  if (compact) return (
    <section className="g" style={{ borderRadius: 26, padding: '0 12px 0 22px', height: 84, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
      <div><p style={{ fontSize: 13, fontWeight: 600 }}>Wallet</p><div style={{ marginTop: 3 }}>{hidden ? dots : figure}</div></div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <Link to="/send" className="g icon-btn tap" aria-label="Send money" style={{ width: 48, height: 48 }}><Icon name="send" size={20} stroke={2.2} /></Link>
        <button type="button" className="btn small" onClick={() => nav('/fund-wallet')}>Add money</button>
      </div>
    </section>
  );
  return (
    <section className="g" style={{ borderRadius: 28, padding: 20, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 24 }}>
        <p style={{ fontSize: 13, fontWeight: 600 }}>{acct}</p>
        <button type="button" onClick={() => setHidden(!hidden)} aria-label={hidden ? 'Show balance' : 'Hide balance'} style={{ width: 36, height: 36, margin: '-6px -6px -6px 0', border: 0, background: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon name="eye" size={20} /></button>
      </div>
      <div style={{ height: 44, display: 'flex', alignItems: 'center' }}>{hidden ? dots : figure}</div>
      <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
        <Link to="/fund-wallet" className="btn small tap" style={{ flex: 1, height: 50 }}>Add money</Link>
        <Link to="/send" className="btn small ghost g tap" style={{ flex: 1, height: 50 }}>Send</Link>
      </div>
    </section>
  );
}

function Tiles({ h = 78 }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 10 }}>
      {SERVICES.map(([icon, label, to]) => (
        <Link key={to} to={to} className="g tap" style={{ borderRadius: 22, height: h, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 7, fontSize: 13, fontWeight: 700 }}><Icon name={icon} />{label}</Link>
      ))}
    </div>
  );
}

function More() {
  const look = useLook();
  const kinds = ['circle', 'square', 'tri', 'half'];
  return (
    <section className="wide-only" aria-label="More services">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', height: 36 }}><h2 className="h2">More for you</h2><Link to="/services" style={{ fontSize: 13, fontWeight: 700 }}>All services</Link></div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
        {MORE.map(([title, sub, to], i) => (
          <Link key={to} to={to} className="g tap" style={{ borderRadius: 22, padding: '16px 18px', display: 'flex', alignItems: 'center', gap: 14 }}>
            <span aria-hidden="true" style={{ ...shapeStyle(kinds[i], 34, look.c[i]), flex: 'none', height: kinds[i] === 'half' ? 20 : 34 }} />
            <span style={{ minWidth: 0 }}><span style={{ display: 'block', fontSize: 15, fontWeight: 800 }}>{title}</span><span style={{ display: 'block', fontSize: 13, fontWeight: 600, marginTop: 2 }}>{sub}</span></span>
          </Link>
        ))}
      </div>
    </section>
  );
}

function Recent({ txs, n = 2 }) {
  if (!txs) return <section className="g" style={{ borderRadius: 26, height: 72 }} aria-busy="true" />;
  if (!txs.length) return (
    <section className="g" style={{ borderRadius: 26, padding: '16px 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
      <p style={{ fontSize: 15, fontWeight: 700 }}>Nothing here yet. Your first top-up will show up here.</p>
    </section>
  );
  return (
    <section className="g" style={{ borderRadius: 26, padding: '6px 18px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', height: 36 }}><h2 className="h2">Recent</h2><Link to="/history" style={{ fontSize: 13, fontWeight: 700 }}>All</Link></div>
      {txs.slice(0, n).map((t) => (
        <Link key={t.id || t.reference} to={`/receipt/${t.reference || t.id}`} className="row" style={{ justifyContent: 'space-between' }}>
          <div style={{ minWidth: 0 }}><p style={{ fontSize: 15, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{txTitle(t)}</p><p style={{ fontSize: 12, fontWeight: 500, marginTop: 2 }}>{when(t.created_at)}</p></div>
          <p className="num" style={{ fontSize: 15, fontWeight: 800, whiteSpace: 'nowrap', flex: 'none', paddingLeft: 10, color: t.type === 'credit' ? 'var(--ok)' : undefined }}>{t.type === 'credit' ? '+' : '−'}{naira(t.amount)}</p>
        </Link>
      ))}
    </section>
  );
}

function Hello({ txs, n }) {
  const { user } = useUser();
  const look = useLook();
  const line = useMemo(() => LINES[look.seed % LINES.length], [look.seed]);
  return (
    <>
      <div className="rise">
        <h1 style={{ fontSize: 34, fontWeight: 800, letterSpacing: '-0.045em', lineHeight: 1.02 }}>{greeting()},<br />{firstName(user)}</h1>
        <p style={{ marginTop: 8, fontSize: 16, fontWeight: 600 }}>{line}</p>
      </div>
      <div className="home-grid">
        <div className="home-main"><Balance /><Tiles /><More /></div>
        <aside className="home-side"><Recent txs={txs} n={n} /></aside>
      </div>
    </>
  );
}

function Play({ txs, n }) {
  const look = useLook();
  const nav = useNavigate();
  const [hit, setHit] = useState(-1);
  const kinds = useMemo(() => {
    const k = ['circle', 'square', 'tri', 'half', 'blob', 'arch'];
    return [0, 1, 2, 3].map((i) => k[(look.seed >> (i * 3)) % k.length]);
  }, [look.seed]);
  const pos = [[2, 6], [52, 30], [3, 206], [50, 222]];
  const go = (i, to) => { setHit(i); setTimeout(() => nav(to), 280); };
  return (
    <div className="home-grid">
      <div className="home-main">
      <Balance compact />
      <p style={{ fontSize: 15, fontWeight: 700, marginTop: 6 }}>What are we buying?</p>
      <div style={{ position: 'relative', height: 392 }}>
        {SERVICES.map(([icon, label, to], i) => {
          const k = kinds[i]; const col = look.c[i]; const size = 'min(43vw, 172px)';
          let r = '50%', clip, pad = 0, h = size;
          if (k === 'square') r = '40px';
          if (k === 'blob') r = '58% 42% 55% 45% / 46% 56% 44% 54%';
          if (k === 'arch') r = '90px 90px 24px 24px';
          if (k === 'half') { r = '172px 172px 18px 18px'; h = 'min(27vw, 108px)'; pad = 22; }
          if (k === 'tri') { r = '0'; clip = 'polygon(50% 0, 100% 100%, 0 100%)'; pad = 56; }
          const rot = [-6, 7, -4, 8][i];
          return (
            <button key={to} type="button" onClick={() => go(i, to)} aria-label={label}
              style={{ position: 'absolute', left: `${pos[i][0]}%`, top: pos[i][1], width: size, height: h, border: 0, padding: 0, background: 'none', transform: `rotate(${rot}deg) scale(${hit === i ? 0.9 : 1})`, transition: 'transform .25s cubic-bezier(.3,1.6,.5,1)', animation: `bob ${3 + i * 0.7}s ease-in-out -${i}s infinite alternate` }}>
              <span style={{ width: '100%', height: '100%', background: col, color: ink(col), borderRadius: r, clipPath: clip, paddingTop: pad, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 17, fontWeight: 800 }}>
                <span style={{ transform: `rotate(${-rot}deg)`, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}><Icon name={icon} size={26} stroke={2} />{label}</span>
              </span>
            </button>
          );
        })}
        <Link to="/services" className="g tap" style={{ position: 'absolute', left: 'calc(50% - 36px)', top: 160, width: 72, height: 72, borderRadius: 36, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 800, zIndex: 2 }}>More</Link>
      </div>
      </div>
      <aside className="home-side"><Recent txs={txs} n={Math.max(1, n - 1)} /></aside>
    </div>
  );
}

function Daily({ txs, n }) {
  const look = useLook();
  const today = new Date().toDateString();
  const [caught, setCaught] = usePref('drop_day', '');
  const [msg, setMsg] = useState('');
  const opened = caught === today;
  const catchIt = async () => {
    if (opened) return;
    setCaught(today);
    try { const r = await api.post('/rewards/daily'); setMsg(r.data?.message || 'Reward added to your wallet.'); }
    catch { setMsg('Daily drops go live soon. Your streak is saved.'); }
  };
  const streak = useMemo(() => {
    // Counts consecutive days the app was opened on this device.
    const last = pref.get('streak_day', ''); let n = pref.get('streak', 0);
    const y = new Date(); y.setDate(y.getDate() - 1);
    if (last !== today) { n = last === y.toDateString() ? n + 1 : 1; pref.set('streak', n); pref.set('streak_day', today); }
    return Math.max(1, n);
  }, [today]);
  return (
    <div className="home-grid">
      <div className="home-main">
      <Balance compact />
      <section className="g" style={{ borderRadius: 30, padding: '18px 20px 20px', height: 300, display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><h2 className="h2">Today’s drop</h2><span style={{ fontSize: 13, fontWeight: 700, padding: '4px 10px', borderRadius: 12, background: '#111', color: '#fff' }}>{streak}-day streak</span></div>
        <div style={{ flex: 1, position: 'relative' }}>
          <button type="button" onClick={catchIt} aria-label={opened ? 'Caught' : 'Tap the ball'} style={{ position: 'absolute', left: '50%', top: '50%', width: 120, height: 120, margin: '-60px 0 0 -60px', border: 0, padding: 0, background: 'none', transition: 'transform .6s cubic-bezier(.3,1.4,.5,1)', transform: opened ? 'translate(110px,-64px) scale(.3)' : 'none' }}>
            <span style={{ display: 'block', width: 120, height: 120, borderRadius: '50%', background: look.c[0], boxShadow: 'inset -14px -16px 0 rgba(0,0,0,.12), inset 12px 12px 0 rgba(255,255,255,.28)', animation: opened ? 'none' : 'hop 2.4s ease-in-out infinite' }} />
          </button>
          {opened && <p className="rise" aria-live="polite" style={{ position: 'absolute', left: 0, right: 60, top: '50%', transform: 'translateY(-50%)', fontSize: 24, fontWeight: 800, letterSpacing: '-0.03em', lineHeight: 1.15 }}>{msg || 'Caught it. Come back tomorrow.'}</p>}
        </div>
        {!opened && <p style={{ textAlign: 'center', fontSize: 14, fontWeight: 600 }}>Tap the ball to catch today’s drop</p>}
      </section>
      </div>
      <aside className="home-side"><Tiles h={70} /><Recent txs={txs} n={Math.max(1, n - 1)} /></aside>
    </div>
  );
}

export default function Home() {
  const look = useLook();
  const [style] = usePref('home_style', 'hello');
  const { txs } = useTransactions();
  const pick = style === 'surprise' ? ['hello', 'play', 'daily'][look.seed % 3] : style;
  const View = pick === 'play' ? Play : pick === 'daily' ? Daily : Hello;
  const desk = useMedia(DESKTOP);
  const tablet = useMedia('(min-width: 600px)');
  return (
    <Screen nav hub salt={pick.length} shapes={pick === 'play' ? 2 : 5}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Header />
        <View txs={txs} n={desk ? 7 : tablet ? 4 : 2} />
      </div>
    </Screen>
  );
}
