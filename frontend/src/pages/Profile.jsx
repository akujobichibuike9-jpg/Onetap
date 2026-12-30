import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Screen, Icon, Btn } from '../components/ui';
import { useUser } from '../lib/user';
import { useLook, ink } from '../lib/look';
import { usePref } from '../lib/data';
import api, { errMsg } from '../lib/api';

function Switch({ on, onChange, label }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
      style={{ flex: 'none', width: 56, height: 34, borderRadius: 17, border: 0, padding: 3, display: 'flex', justifyContent: on ? 'flex-end' : 'flex-start', background: on ? '#111' : 'rgba(17,17,17,.18)', transition: 'background .2s' }}>
      <span style={{ width: 28, height: 28, borderRadius: 14, background: '#fff' }} />
    </button>
  );
}

const Row = ({ to, href, onClick, title, sub, right }) => {
  const inner = (<><span style={{ flex: 1, minWidth: 0 }}><span style={{ display: 'block', fontSize: 15, fontWeight: 700 }}>{title}</span>{sub && <span style={{ display: 'block', fontSize: 12, fontWeight: 500, marginTop: 1 }}>{sub}</span>}</span>{right ?? <Icon name="chev" size={16} stroke={2.4} />}</>);
  if (to) return <Link to={to} className="row">{inner}</Link>;
  if (href) return <a href={href} className="row">{inner}</a>;
  if (onClick) return <button type="button" onClick={onClick} className="row" style={{ width: '100%', border: 0, borderBottom: '1px solid var(--line)', background: 'none', textAlign: 'left' }}>{inner}</button>;
  return <div className="row">{inner}</div>;
};

export default function Profile() {
  const nav = useNavigate();
  const look = useLook();
  const { user, signOut } = useUser();
  const [hide, setHide] = usePref('hide_balance', false);
  const [fresh, setFresh] = usePref('fresh_look', true);
  const [style] = usePref('home_style', 'hello');
  const [del, setDel] = useState(false);
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const initials = (user?.name || 'O T').split(' ').map((s) => s[0]).slice(0, 2).join('').toUpperCase();

  const logout = () => { signOut(); nav('/login', { replace: true }); };
  const remove = async () => {
    if (!pw) return setError('Enter your password to confirm.');
    setBusy(true); setError('');
    try { await api.delete('/auth/delete-account', { data: { password: pw } }); signOut(); nav('/', { replace: true }); }
    catch (e) { setError(errMsg(e, 'Couldn’t delete the account.')); setBusy(false); }
  };

  return (
    <Screen nav hub salt={81}>
      <section style={{ display: 'flex', alignItems: 'center', gap: 16, marginTop: 6 }}>
        <span aria-hidden="true" style={{ width: 72, height: 72, borderRadius: '58% 42% 55% 45% / 46% 56% 44% 54%', background: look.c[0], color: ink(look.c[0]), display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 24, fontWeight: 800 }}>{initials}</span>
        <div style={{ minWidth: 0 }}>
          <h1 className="h1" style={{ fontSize: 28 }}>{user?.name || 'Your profile'}</h1>
          <p style={{ fontSize: 14, fontWeight: 600, marginTop: 4, overflow: 'hidden', textOverflow: 'ellipsis' }}>{user?.email}{user?.phone ? ` · ${user.phone}` : ''}</p>
        </div>
      </section>

      <div className="pf-grid">
      <div>
      <h2 style={{ fontSize: 13, fontWeight: 700, margin: '22px 0 8px' }}>Your look</h2>
      <section className="g" style={{ borderRadius: 24, padding: '0 16px' }}>
        <Row to="/home-style" title="Home style" sub={{ hello: 'Hello', play: 'Playground', daily: 'Daily', surprise: 'Surprise me' }[style]} />
        <Row title="New colours every login" sub="Fresh palette and shapes each time" right={<Switch on={fresh} onChange={setFresh} label="New colours every login" />} />
      </section>

      </div>
      <div>
      <h2 style={{ fontSize: 13, fontWeight: 700, margin: '22px 0 8px' }}>Security</h2>
      <section className="g" style={{ borderRadius: 24, padding: '0 16px' }}>
        <Row title="Hide balance on open" sub="Tap the eye to show it" right={<Switch on={hide} onChange={setHide} label="Hide balance on open" />} />
        <Row to="/forgot" title="Change password" sub="We’ll email you a code" />
        <Row to="/kyc" title="Verify your identity" sub="Raises your limits" />
      </section>

      </div>
      <div>
      <h2 style={{ fontSize: 13, fontWeight: 700, margin: '22px 0 8px' }}>Documents</h2>
      <section className="g" style={{ borderRadius: 24, padding: '0 16px' }}>
        <Row to="/statement" title="Statement of account" sub="30 days, 90 days, a year or any dates · PDF" />
      </section>

      </div>
      <div>
      <h2 style={{ fontSize: 13, fontWeight: 700, margin: '22px 0 8px' }}>Help</h2>
      <section className="g" style={{ borderRadius: 24, padding: '0 16px' }}>
        <Row to="/help" title="Chat with support" sub="A real person replies" />
        <Row href="mailto:support@onetapng.com" title="Email us" sub="support@onetapng.com" />
        <Row to="/privacy" title="Privacy policy" />
        <Row onClick={logout} title="Log out" right={<span />} />
      </section>
      </div>
      </div>

      {!del ? (
        <button type="button" onClick={() => setDel(true)} style={{ display: 'block', margin: '20px auto 0', border: 0, background: 'none', fontSize: 14, fontWeight: 700, color: 'var(--bad)' }}>Delete my account</button>
      ) : (
        <section className="g rise" style={{ marginTop: 18, borderRadius: 24, padding: 18 }}>
          <p style={{ fontSize: 16, fontWeight: 800 }}>Delete your account?</p>
          <p className="sub" style={{ marginTop: 6, fontSize: 14 }}>This can’t be undone. Withdraw any balance first.</p>
          <label style={{ display: 'block', marginTop: 12 }}><span className="fld g"><input type="password" autoComplete="current-password" placeholder="Your password" value={pw} onChange={(e) => setPw(e.target.value)} aria-label="Password" /></span></label>
          <p role="alert" className="msg err" style={{ marginTop: 8 }}>{error}</p>
          <div style={{ display: 'flex', gap: 10, marginTop: 6 }}>
            <Btn loading={busy} onClick={remove} style={{ flex: 1, background: 'var(--bad)' }}>Delete</Btn>
            <button type="button" className="btn ghost g" style={{ flex: 1 }} onClick={() => { setDel(false); setPw(''); setError(''); }}>Keep it</button>
          </div>
        </section>
      )}
    </Screen>
  );
}
