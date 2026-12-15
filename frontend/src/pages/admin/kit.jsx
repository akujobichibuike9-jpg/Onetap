// Small admin building blocks: sheets, confirmations, switches, avatars, list rows.
import { useEffect, useRef, useState } from 'react';
import { useLook, ink, shapeStyle } from '../../lib/look';
import { Icon, Btn } from '../../components/ui';
import { initials } from './data';

export function Sheet({ open, onClose, title, children }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const prev = document.activeElement;
    const t = setTimeout(() => ref.current?.querySelector('input, textarea, button')?.focus(), 60);
    const esc = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    document.body.style.overflow = 'hidden';
    return () => { clearTimeout(t); window.removeEventListener('keydown', esc); document.body.style.overflow = ''; prev?.focus?.(); };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 50, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <div onClick={onClose} style={{ position: 'absolute', inset: 0, background: 'rgba(17,17,17,.32)', animation: 'fadeIn .2s' }} />
      <section ref={ref} role="dialog" aria-modal="true" aria-label={title} className="g g-strong rise" style={{ position: 'relative', width: '100%', maxWidth: 520, maxHeight: '88dvh', overflowY: 'auto', borderRadius: '32px 32px 0 0', padding: '22px 20px calc(24px + env(safe-area-inset-bottom))', background: 'rgba(255,255,255,.92)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 14 }}>
          <h2 style={{ fontSize: 22, fontWeight: 800, letterSpacing: '-0.03em' }}>{title}</h2>
          <button type="button" className="icon-btn g tap" aria-label="Close" onClick={onClose}><Icon name="x" size={18} stroke={2.2} /></button>
        </div>
        {children}
      </section>
    </div>
  );
}

// Confirmation for anything that can't be undone. Optionally asks to type a word or the admin password.
export function Confirm({ open, onClose, title, body, action = 'Confirm', danger, word, password, onConfirm }) {
  const [v, setV] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { if (open) { setV(''); setErr(''); setBusy(false); } }, [open]);
  const ready = word ? v.trim().toUpperCase() === word : password ? v.length > 0 : true;
  const go = async () => {
    setBusy(true); setErr('');
    try { await onConfirm(v); onClose(); } catch (e) { setErr(e.message || 'That didn’t work.'); }
    setBusy(false);
  };
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      {body && <p style={{ fontSize: 15, fontWeight: 600, lineHeight: 1.45 }}>{body}</p>}
      {(word || password) && (
        <label style={{ display: 'block', marginTop: 14 }}>
          <span className="lbl">{word ? `Type ${word} to confirm` : 'Admin password'}</span>
          <span className="fld g"><input type={password ? 'password' : 'text'} value={v} onChange={(e) => setV(e.target.value)} autoComplete="off" onKeyDown={(e) => e.key === 'Enter' && ready && go()} /></span>
        </label>
      )}
      <p role="alert" className="msg err" style={{ marginTop: 8 }}>{err}</p>
      <Btn className="block" loading={busy} disabled={!ready} onClick={go} style={{ marginTop: 8, background: danger ? '#C62828' : undefined }}>{action}</Btn>
    </Sheet>
  );
}

export function Switch({ on, onChange, label, disabled }) {
  return <button type="button" role="switch" aria-checked={!!on} aria-label={label} className="sw" disabled={disabled} onClick={() => onChange(!on)} style={{ opacity: disabled ? 0.5 : 1 }} />;
}

export function SwitchRow({ title, sub, on, onChange, last }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '14px 0', borderBottom: last ? 0 : '1px solid var(--line)' }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 15, fontWeight: 700 }}>{title}</div>
        {sub && <div style={{ fontSize: 13, fontWeight: 500, opacity: 0.7, marginTop: 2 }}>{sub}</div>}
      </div>
      <Switch on={on} onChange={onChange} label={title} />
    </div>
  );
}

export function Seg({ value, onChange, options }) {
  return (
    <div className="g" role="tablist" style={{ display: 'grid', gridTemplateColumns: `repeat(${options.length}, 1fr)`, borderRadius: 24, padding: 4, gap: 4 }}>
      {options.map(([v, label]) => (
        <button key={v} type="button" role="tab" aria-selected={value === v} onClick={() => onChange(v)} style={{ height: 40, border: 0, borderRadius: 20, fontWeight: 800, fontSize: 14, background: value === v ? '#111' : 'transparent', color: value === v ? '#fff' : '#111', cursor: 'pointer' }}>{label}</button>
      ))}
    </div>
  );
}

export function Chips({ value, onChange, options }) {
  return (
    <div className="scrollx" role="group">
      {options.map(([v, label]) => <button key={v} type="button" className={`chip g tap ${value === v ? 'on' : ''}`} aria-pressed={value === v} onClick={() => onChange(v)}>{label}</button>)}
    </div>
  );
}

const hash = (s) => String(s).split('').reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
export function Avatar({ user, id, size = 44 }) {
  const look = useLook();
  const h = hash(id ?? user?.id ?? user?.email ?? 'x');
  const c = look.c[h % 4];
  const kind = ['circle', 'square', 'blob'][h % 3];
  const base = shapeStyle(kind === 'blob' ? 'circle' : kind, size, c);
  return (
    <span aria-hidden="true" style={{ ...base, borderRadius: kind === 'blob' ? '50% 50% 50% 14%' : base.borderRadius, flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', color: ink(c), fontSize: size * 0.36, fontWeight: 800 }}>{initials(user)}</span>
  );
}

const PILL = { active: ['#12753F', 'rgba(18,117,63,.12)'], success: ['#12753F', 'rgba(18,117,63,.12)'], approved: ['#12753F', 'rgba(18,117,63,.12)'], blocked: ['#B3261E', 'rgba(179,38,30,.12)'], failed: ['#B3261E', 'rgba(179,38,30,.12)'], rejected: ['#B3261E', 'rgba(179,38,30,.12)'], pending: ['#8A5300', 'rgba(178,106,0,.14)'] };
export function Pill({ status, children }) {
  const [fg, bg] = PILL[status] || ['#111', 'rgba(17,17,17,.08)'];
  return <span style={{ display: 'inline-flex', alignItems: 'center', height: 24, padding: '0 10px', borderRadius: 12, fontSize: 12, fontWeight: 800, color: fg, background: bg, textTransform: 'capitalize', whiteSpace: 'nowrap' }}>{children || status}</span>;
}

export function Head({ title, sub, right }) {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, marginTop: 18 }}>
      <div style={{ minWidth: 0 }}>
        <h1 className="h1">{title}</h1>
        {sub && <p className="sub" style={{ marginTop: 6 }}>{sub}</p>}
      </div>
      {right}
    </div>
  );
}

export function Card({ title, right, children, style, className = '' }) {
  return (
    <section className={`g card ${className}`} style={style}>
      {(title || right) && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 12 }}>
          <h2 style={{ fontSize: 17, fontWeight: 800, letterSpacing: '-0.02em' }}>{title}</h2>
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

export function Search({ value, onChange, placeholder }) {
  return <label style={{ display: 'block' }}><span className="fld g"><Icon name="search" size={20} /><input placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} aria-label={placeholder} /></span></label>;
}

export function Empty({ children }) {
  return <p style={{ padding: '22px 4px', fontSize: 15, fontWeight: 700, opacity: 0.7, textAlign: 'center' }}>{children}</p>;
}
