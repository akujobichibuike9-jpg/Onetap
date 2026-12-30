import { useEffect, useState } from 'react';
// Shared building blocks for every OneTap screen.
import { useNavigate, useLocation, NavLink, Link } from 'react-router-dom';
import api from '../lib/api';
import { useLook, useShapes, shapeStyle } from '../lib/look';
import { useUser } from '../lib/user';
import { usePref } from '../lib/data';

export const TOP = 'M64 8L24 56H52Z', BOT = 'M48 44H76L36 92Z';

/** The split-bolt mark on its tile. Black and white only. */
export function Logo({ size = 32, dark = true }) {
  return (
    <span style={{ display: 'inline-flex', width: size, height: size, borderRadius: size * 0.28, background: dark ? '#111' : '#fff', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
      <svg viewBox="0 0 100 100" width={size * 0.72} height={size * 0.72} aria-hidden="true"><path d={`${TOP} ${BOT}`} fill={dark ? '#fff' : '#111'} /></svg>
    </span>
  );
}

export function Wordmark({ size = 24, onClick }) {
  const inner = (<><Logo size={size * 1.33} />onetap</>);
  const style = { display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: size, fontWeight: 800, letterSpacing: '-0.04em', background: 'none', border: 0, padding: 0 };
  return onClick ? <button type="button" onClick={onClick} style={style} aria-label="onetap">{inner}</button> : <span style={style}>{inner}</span>;
}

/** Drifting background shapes in the current look. */
export function Shapes({ count = 5, salt = 0 }) {
  const look = useLook();
  const shapes = useShapes(look, count, salt);
  return (
    <div aria-hidden="true" style={{ position: 'fixed', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}>
      {shapes.map((s, i) => (
        <div key={i} style={{ position: 'absolute', left: s.left, top: s.top, animation: `d${s.path} ${s.dur}s ease-in-out -${s.delay}s infinite alternate` }}>
          <div style={{ ...shapeStyle(s.kind, s.size, s.color), transform: `rotate(${s.rot}deg)` }} />
        </div>
      ))}
    </div>
  );
}

/** A full screen: look background + shapes + centred column. */
// Matches a CSS media query and follows it as the window changes (resizing, unfolding a foldable, rotating a tablet).
export function useMedia(query) {
  const get = () => typeof window !== 'undefined' && !!window.matchMedia?.(query).matches;
  const [on, setOn] = useState(get);
  useEffect(() => {
    const m = window.matchMedia?.(query);
    if (!m) return undefined;
    const f = () => setOn(m.matches);
    f(); m.addEventListener?.('change', f);
    return () => m.removeEventListener?.('change', f);
  }, [query]);
  return on;
}
export const DESKTOP = '(min-width: 1024px)';

// Every signed-in screen. Phones and tablets get the floating bottom bar (nav screens only);
// desktop gets a sidebar on every screen. `hub` = a top-level page that may use the full desktop width;
// `bare` = public pages with no app navigation.
export function Screen({ children, shapes = 5, salt = 0, nav = false, hub = false, task = false, bare = false, className = '' }) {
  const desk = useMedia(DESKTOP);
  const signedIn = typeof window !== 'undefined' && !!localStorage.getItem('token');
  const side = desk && signedIn && !bare;
  return (
    <div className={`screen${side ? ' with-side' : ''}`}>
      <Shapes count={shapes} salt={salt} />
      {side && <Sidebar />}
      <main className={`col ${nav || side ? '' : 'nonav'} ${hub ? 'hub' : ''} ${task ? 'task-col' : ''} ${className}`}>{children}</main>
      {nav && !side && <FloatingNav />}
    </div>
  );
}

// Purchase screens: the form, plus a checkout that is a docked Pay button on phones/tablets
// and a sticky order summary beside the form on desktop.
export function TaskLayout({ children, aside }) {
  return (
    <div className="task">
      <div className="task-main">{children}</div>
      {aside && <aside className="task-side">{aside}</aside>}
    </div>
  );
}

export function Checkout({ rows = [], label, onClick, disabled, busy, accent = '#111', note, children }) {
  const desk = useMedia(DESKTOP) && typeof window !== 'undefined' && !!localStorage.getItem('token');
  const btn = (
    <button type="button" className="btn block" onClick={onClick} disabled={disabled || busy} style={{ height: 60, borderRadius: 30, justifyContent: 'space-between', padding: '0 8px 0 26px' }}>
      <span className="num">{busy ? 'Please wait…' : label}</span>
      <span style={{ width: 44, height: 44, borderRadius: 22, background: accent, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon name="send" size={20} stroke={2.4} /></span>
    </button>
  );
  if (!desk) return (
    <div className="dock" style={{ position: 'fixed', left: 0, right: 0, bottom: 'calc(24px + env(safe-area-inset-bottom))', zIndex: 10 }}>
      <div style={{ maxWidth: 'var(--col)', margin: '0 auto', padding: '0 20px' }}>{btn}</div>
    </div>
  );
  const shown = rows.filter((r) => r && r[1] != null && r[1] !== '');
  return (
    <section className="g g-strong checkout" aria-label="Summary">
      <h2 className="h2" style={{ fontSize: 17 }}>Summary</h2>
      {shown.length ? (
        <dl style={{ marginTop: 10 }}>
          {shown.map(([k, v, strong]) => (
            <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 14, padding: '10px 0', borderBottom: '1px solid var(--line)' }}>
              <dt style={{ fontSize: 14, fontWeight: 600 }}>{k}</dt>
              <dd className="num" style={{ fontSize: strong ? 18 : 14, fontWeight: 800, textAlign: 'right', overflowWrap: 'anywhere' }}>{v}</dd>
            </div>
          ))}
        </dl>
      ) : <p className="sub" style={{ marginTop: 8, fontSize: 14 }}>Fill in the details and your summary shows up here.</p>}
      {children}
      <div style={{ marginTop: 16 }}>{btn}</div>
      {note && <p style={{ marginTop: 10, fontSize: 13, fontWeight: 600, lineHeight: 1.4 }}>{note}</p>}
    </section>
  );
}

// Desktop sidebar for older screens that don't use <Screen> (JAMB CBT).
export function AppFrame({ children }) {
  const desk = useMedia(DESKTOP);
  const signedIn = typeof window !== 'undefined' && !!localStorage.getItem('token');
  if (!desk || !signedIn) return children;
  return <div className="screen with-side frame"><Sidebar />{children}</div>;
}

function Sidebar() {
  const { user } = useUser() || {};
  const unread = useSupportUnread(true);
  const [hidden] = usePref('hide_balance', false);
  const amount = Number(user?.balance || 0);
  return (
    <aside className="side g" aria-label="Main">
      <Link to="/home" className="side-brand" aria-label="OneTap home"><Logo size={34} />onetap</Link>
      <nav className="side-nav">
        {APP_ITEMS.map(([to, icon, label]) => (
          <NavLink key={to} to={to} end={to === '/home'} className={({ isActive }) => `side-link tap${isActive ? ' on' : ''}`}>
            {({ isActive }) => (
              <>
                <Icon name={icon} size={22} stroke={isActive ? 2.4 : 1.9} />
                <span>{label}</span>
                {to === '/help' && unread > 0 && <span className="side-badge" aria-label={`${unread} new`}>{unread > 99 ? '99+' : unread}</span>}
              </>
            )}
          </NavLink>
        ))}
      </nav>
      <Link to="/chat" className="side-ask tap">
        <svg viewBox="0 0 100 100" width={22} height={22} aria-hidden="true"><path d={`${TOP} ${BOT}`} fill="#fff" /></svg>
        Ask PAY ENGINE
      </Link>
      <div style={{ flex: 1 }} />
      <section className="side-wallet" aria-label="Wallet">
        <p style={{ fontSize: 13, fontWeight: 600 }}>Wallet</p>
        <p className="num" style={{ fontSize: 26, fontWeight: 800, letterSpacing: '-0.04em', marginTop: 2 }}>{hidden ? '₦ • • • •' : naira(Math.floor(amount))}</p>
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <Link to="/fund-wallet" className="btn small tap" style={{ flex: 1, height: 44, whiteSpace: 'nowrap', padding: '0 12px' }}>Add money</Link>
          <Link to="/send" className="g icon-btn tap" aria-label="Send money" style={{ width: 44, height: 44, flex: 'none' }}><Icon name="send" size={18} stroke={2.2} /></Link>
        </div>
      </section>
    </aside>
  );
}

export function TopBar({ title, right, back = true, onBack }) {
  const nav = useNavigate();
  return (
    <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 44, gap: 12 }}>
      {back ? (
        <button type="button" className="g icon-btn tap" aria-label="Back" onClick={onBack || (() => (window.history.length > 1 ? nav(-1) : nav('/home')))}>
          <Icon name="back" size={20} />
        </button>
      ) : <span style={{ width: 44 }} />}
      {title && <span style={{ fontSize: 17, fontWeight: 800 }}>{title}</span>}
      {right || <span style={{ width: 44 }} />}
    </header>
  );
}

export function Field({ label, error, right, ...props }) {
  return (
    <label style={{ display: 'block' }}>
      {label && <span className="lbl">{label}</span>}
      <span className={`fld g ${error ? 'err' : ''}`}>
        <input {...props} aria-invalid={!!error} />
        {right}
      </span>
    </label>
  );
}

export function Btn({ loading, children, className = '', ...props }) {
  return (
    <button type="button" className={`btn ${className}`} disabled={loading || props.disabled} {...props}>
      {loading ? <span className="spinner" aria-label="Loading" /> : children}
    </button>
  );
}

const PATHS = {
  back: <path d="M15 5l-7 7 7 7" />,
  home: <path d="M3.5 10.5 12 3.5l8.5 7V20a1 1 0 0 1-1 1H15v-6h-6v6H4.5a1 1 0 0 1-1-1z" />,
  grid: <><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.5" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  user: <><circle cx="12" cy="8.5" r="4" /><path d="M4 20.5c1.5-4 4.5-6 8-6s6.5 2 8 6" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  phone: <><rect x="7" y="2.5" width="10" height="19" rx="2.5" /><path d="M11 18.5h2" /></>,
  wifi: <><path d="M2.5 9a14 14 0 0 1 19 0M5.5 12.5a9.5 9.5 0 0 1 13 0M8.5 16a5 5 0 0 1 7 0" /><circle cx="12" cy="19.2" r=".8" /></>,
  bolt: <path d="M13 2.5 4.5 13.5H12l-1 8 8.5-11H12l1-8z" />,
  tv: <><rect x="3" y="6" width="18" height="12" rx="2" /><path d="M8 21h8M9 2.5l3 3.5 3-3.5" /></>,
  eye: <><path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z" /><circle cx="12" cy="12" r="2.8" /></>,
  bell: <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5h4" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  chev: <path d="m9 6 6 6-6 6" />,
  copy: <><rect x="8" y="8" width="12" height="12" rx="2.5" /><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8" /></>,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4 4" /></>,
  globe: <><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c2.5 3 2.5 14 0 17M12 3.5c-2.5 3-2.5 14 0 17" /></>,
  card: <><rect x="3" y="5.5" width="18" height="13" rx="2.5" /><path d="M3 10h18" /></>,
  send: <path d="M5 12h14M13 6l6 6-6 6" />,
  chart: <path d="M4 20V10M10 20V4M16 20v-7M21 20H3" />,
  inbox: <><path d="M3.5 13.5 6 5h12l2.5 8.5V19a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1z" /><path d="M3.5 13.5H8l1.5 2.5h5l1.5-2.5h4.5" /></>,
  more: <><circle cx="5.5" cy="12" r="1.4" /><circle cx="12" cy="12" r="1.4" /><circle cx="18.5" cy="12" r="1.4" /></>,
  gear: <><circle cx="12" cy="12" r="3" /><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" /></>,
  trash: <path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13" />,
  lock: <><rect x="5" y="10.5" width="14" height="10" rx="2.5" /><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3" /></>,
  refresh: <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4v4.5H15" />,
  megaphone: <path d="M4 10v4h3l8 4.5v-13L7 10zM18 9.5a3.5 3.5 0 0 1 0 5" />,
  list: <path d="M8.5 6.5h12M8.5 12h12M8.5 17.5h12M4 6.5h.5M4 12h.5M4 17.5h.5" />,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  chat: <path d="M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-7.5L7 20.5v-3H5A1.5 1.5 0 0 1 3.5 16V7A1.5 1.5 0 0 1 5 5.5z" />
};

export function Icon({ name, size = 24, stroke = 1.9 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{PATHS[name]}</svg>
  );
}

// Bottom nav. Scrolling down tucks the pill left into a single Home button; scrolling up opens it again.
// The round button on the right is the action: the OneTap bolt (PAY ENGINE) in the app.
const APP_ITEMS = [['/home', 'home', 'Home'], ['/services', 'grid', 'Services'], ['/history', 'clock', 'History'], ['/help', 'chat', 'Messages'], ['/profile', 'user', 'Profile']];

// Unread support replies for the Messages button; checked on every page change and once a minute.
function useSupportUnread(on) {
  const { pathname } = useLocation();
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!on) return undefined;
    if (pathname === '/help') { setN(0); return undefined; }
    const get = () => api.get('/support/unread').then((r) => setN(r.data?.count || 0)).catch(() => {});
    get();
    const t = setInterval(get, 60000);
    return () => clearInterval(t);
  }, [on, pathname]);
  return n;
}
export function FloatingNav({ items: given, tuckIcon = 'home', action, end = false }) {
  const nav = useNavigate();
  const unread = useSupportUnread(!given);
  const items = given || APP_ITEMS.map((it) => (it[0] === '/help' ? [...it, unread] : it));
  const [tucked, setTucked] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    const on = () => {
      const y = window.scrollY;
      if (y < 40) setTucked(false);
      else if (y > last + 6) setTucked(true);
      else if (y < last - 6) setTucked(false);
      last = y;
    };
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  const act = action || { label: 'Ask PAY ENGINE', onClick: () => nav('/chat') };
  const ease = 'cubic-bezier(.2,.9,.2,1)';
  return (
    <nav aria-label="Main" className="floatnav" style={{ position: 'fixed', left: 0, right: 0, bottom: 'calc(20px + env(safe-area-inset-bottom))', zIndex: 20, pointerEvents: 'none' }}>
      <div style={{ maxWidth: 'var(--nav-col, var(--col))', margin: '0 auto', padding: '0 16px', display: 'flex', justifyContent: 'space-between', gap: 10 }}>
        <div className="g" style={{ pointerEvents: 'auto', position: 'relative', overflow: 'hidden', height: 64, borderRadius: 32, width: tucked ? 64 : 'min(calc(100% - 74px), 520px)', transition: `width .42s ${ease}`, padding: tucked ? 0 : 6 }}>
          <div aria-hidden={tucked} style={{ display: 'grid', gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))`, height: '100%', width: '100%', opacity: tucked ? 0 : 1, transform: tucked ? 'translateX(-24px) scale(.9)' : 'none', transition: `opacity .25s, transform .42s ${ease}`, visibility: tucked ? 'hidden' : 'visible' }}>
            {items.map(([to, icon, label, badge]) => (
              <NavLink key={to} to={to} end={end || to === items[0][0]} aria-label={badge ? `${label}, ${badge} new` : label} tabIndex={tucked ? -1 : 0} style={({ isActive }) => ({ position: 'relative', borderRadius: 26, display: 'flex', alignItems: 'center', justifyContent: 'center', background: isActive ? 'rgba(17,17,17,.10)' : 'transparent' })}>
                {({ isActive }) => (<><Icon name={icon} stroke={isActive ? 2.4 : 1.9} />{badge > 0 && <span aria-hidden="true" style={{ position: 'absolute', top: 6, right: 'calc(50% - 22px)', minWidth: 18, height: 18, padding: '0 5px', borderRadius: 9, background: '#E5243B', color: '#fff', fontSize: 11, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box' }}>{badge > 99 ? '99+' : badge}</span>}</>)}
              </NavLink>
            ))}
          </div>
          <button type="button" aria-label="Open menu" tabIndex={tucked ? 0 : -1} onClick={() => setTucked(false)} style={{ position: 'absolute', inset: 0, border: 0, background: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: tucked ? 1 : 0, pointerEvents: tucked ? 'auto' : 'none', transition: 'opacity .25s .12s' }}>
            <Icon name={tuckIcon} stroke={2.2} />
          </button>
        </div>
        <button type="button" className="tap" aria-label={act.label} onClick={act.onClick} style={{ pointerEvents: 'auto', flex: 'none', width: 64, height: 64, borderRadius: 32, border: 0, padding: 0, background: '#111', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 10px 30px rgba(20,20,20,.18)' }}>
          <svg viewBox="0 0 100 100" width={34} height={34} aria-hidden="true" style={act.spin ? { animation: 'spin .8s linear infinite' } : undefined}><path d={`${TOP} ${BOT}`} fill="#fff" /></svg>
        </button>
      </div>
    </nav>
  );
}

export const naira = (n, dp = 0) => '₦' + Number(n || 0).toLocaleString('en-NG', { minimumFractionDigits: dp, maximumFractionDigits: dp });
