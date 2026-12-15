import { useEffect, useState } from 'react';
// Shared building blocks for every OneTap screen.
import { useNavigate, NavLink } from 'react-router-dom';
import { useLook, useShapes, shapeStyle } from '../lib/look';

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
export function Screen({ children, shapes = 5, salt = 0, nav = false, className = '' }) {
  return (
    <div className="screen">
      <Shapes count={shapes} salt={salt} />
      <main className={`col ${nav ? '' : 'nonav'} ${className}`}>{children}</main>
      {nav && <FloatingNav />}
    </div>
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
  send: <path d="M5 12h14M13 6l6 6-6 6" />
};

export function Icon({ name, size = 24, stroke = 1.9 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{PATHS[name]}</svg>
  );
}

// Bottom nav. Scrolling down tucks the pill left into a single Home button; scrolling up opens it again.
// The OneTap button on the right always opens PAY ENGINE.
export function FloatingNav() {
  const nav = useNavigate();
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
  const items = [['/home', 'home', 'Home'], ['/services', 'grid', 'Services'], ['/history', 'clock', 'History'], ['/profile', 'user', 'Profile']];
  const ease = 'cubic-bezier(.2,.9,.2,1)';
  return (
    <nav aria-label="Main" style={{ position: 'fixed', left: 0, right: 0, bottom: 'calc(20px + env(safe-area-inset-bottom))', zIndex: 20, pointerEvents: 'none' }}>
      <div style={{ maxWidth: 'var(--col)', margin: '0 auto', padding: '0 16px', display: 'flex', justifyContent: 'space-between', gap: 10 }}>
        <div className="g" style={{ pointerEvents: 'auto', position: 'relative', overflow: 'hidden', height: 64, borderRadius: 32, width: tucked ? 64 : 'calc(100% - 74px)', transition: `width .42s ${ease}`, padding: tucked ? 0 : 6 }}>
          <div aria-hidden={tucked} style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', height: '100%', width: '100%', opacity: tucked ? 0 : 1, transform: tucked ? 'translateX(-24px) scale(.9)' : 'none', transition: `opacity .25s, transform .42s ${ease}`, visibility: tucked ? 'hidden' : 'visible' }}>
            {items.map(([to, icon, label]) => (
              <NavLink key={to} to={to} aria-label={label} tabIndex={tucked ? -1 : 0} style={({ isActive }) => ({ borderRadius: 26, display: 'flex', alignItems: 'center', justifyContent: 'center', background: isActive ? 'rgba(17,17,17,.10)' : 'transparent' })}>
                {({ isActive }) => <Icon name={icon} stroke={isActive ? 2.4 : 1.9} />}
              </NavLink>
            ))}
          </div>
          <button type="button" aria-label="Open menu" tabIndex={tucked ? 0 : -1} onClick={() => setTucked(false)} style={{ position: 'absolute', inset: 0, border: 0, background: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: tucked ? 1 : 0, pointerEvents: tucked ? 'auto' : 'none', transition: 'opacity .25s .12s' }}>
            <Icon name="home" stroke={2.2} />
          </button>
        </div>
        <button type="button" className="tap" aria-label="Ask PAY ENGINE" onClick={() => nav('/chat')} style={{ pointerEvents: 'auto', flex: 'none', width: 64, height: 64, borderRadius: 32, border: 0, padding: 0, background: '#111', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 10px 30px rgba(20,20,20,.18)' }}>
          <svg viewBox="0 0 100 100" width={34} height={34} aria-hidden="true"><path d={`${TOP} ${BOT}`} fill="#fff" /></svg>
        </button>
      </div>
    </nav>
  );
}

export const naira = (n, dp = 0) => '₦' + Number(n || 0).toLocaleString('en-NG', { minimumFractionDigits: dp, maximumFractionDigits: dp });
