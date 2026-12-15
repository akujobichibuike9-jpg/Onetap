import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import AuthShell from '../components/AuthShell';
import CodeInput from '../components/CodeInput';
import { Field, Btn, Icon } from '../components/ui';
import api, { errMsg } from '../lib/api';
import { useUser } from '../lib/user';
import { getDeviceFingerprint } from '../lib/device';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function Signup() {
  const nav = useNavigate();
  const { signIn } = useUser();
  const [step, setStep] = useState('details');
  const [f, setF] = useState({ firstName: '', lastName: '', email: '', phone: '', password: '' });
  const [show, setShow] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [bad, setBad] = useState({});
  const [left, setLeft] = useState(0);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  useEffect(() => {
    if (left <= 0) return undefined;
    const t = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);

  const validate = () => {
    const b = {};
    if (!f.firstName.trim()) b.firstName = 1;
    if (!f.lastName.trim()) b.lastName = 1;
    if (!EMAIL.test(f.email.trim())) b.email = 1;
    if (f.phone.replace(/\D/g, '').length !== 11) b.phone = 1;
    if (f.password.length < 6) b.password = 1;
    setBad(b);
    if (b.email) return 'That email doesn’t look right.';
    if (b.phone) return 'Phone number should be 11 digits, like 0806 412 9461.';
    if (b.password) return 'Password needs at least 6 characters.';
    if (Object.keys(b).length) return 'Fill in your first and last name.';
    return '';
  };

  const sendCode = async (e) => {
    e?.preventDefault();
    const v = validate();
    if (v) return setError(v);
    setBusy(true); setError('');
    try {
      await api.post('/auth/send-otp', { email: f.email.trim().toLowerCase() });
      setStep('code'); setCode(''); setLeft(59);
    } catch (err) { setError(errMsg(err, 'Couldn’t send the code. Try again.')); }
    setBusy(false);
  };

  const create = async (c = code) => {
    if (c.length !== 6) return setError('Enter the 6-digit code from your email.');
    setBusy(true); setError('');
    try {
      const email = f.email.trim().toLowerCase();
      await api.post('/auth/verify-otp', { email, otp: c });
      const deviceFingerprint = await getDeviceFingerprint();
      const { data } = await api.post('/auth/register', {
        firstName: f.firstName.trim(), lastName: f.lastName.trim(), email, phone: f.phone.replace(/\D/g, ''), password: f.password, deviceFingerprint
      });
      signIn(data.token, data.user);
      nav('/home', { replace: true });
    } catch (err) { setError(errMsg(err, 'That code didn’t work. Check it and try again.')); setBusy(false); }
  };

  if (step === 'code') {
    return (
      <AuthShell salt={3} right={<button type="button" className="chip g tap" onClick={() => { setStep('details'); setError(''); }}>Edit details</button>}>
        <h1 className="h1" style={{ fontSize: 38 }}>Check your email.</h1>
        <p className="sub" style={{ marginTop: 10 }}>We sent a 6-digit code to <b>{f.email.trim()}</b>.</p>
        <div style={{ marginTop: 24 }}><CodeInput value={code} onChange={(v) => { setCode(v); setError(''); }} error={!!error} onComplete={create} /></div>
        <p role="alert" className="msg err" style={{ marginTop: 12 }}>{error}</p>
        <Btn className="block" loading={busy} onClick={() => create()} style={{ marginTop: 6 }}>Create my account</Btn>
        <button type="button" className="btn ghost block g" disabled={left > 0 || busy} onClick={sendCode} style={{ marginTop: 10, height: 50 }}>
          <span className="num">{left > 0 ? `Resend in 0:${String(left).padStart(2, '0')}` : 'Resend code'}</span>
        </button>
      </AuthShell>
    );
  }

  return (
    <AuthShell salt={2} right={<Link to="/login" className="chip g tap">Log in</Link>}>
      <form onSubmit={sendCode} noValidate>
        <h1 className="h1" style={{ fontSize: 38 }}>Join OneTap.</h1>
        <p className="sub" style={{ marginTop: 10 }}>Bills, eSIMs and dollars. One minute to set up.</p>
        <div style={{ display: 'grid', gap: 12, marginTop: 22 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 10 }}>
            <Field label="First name" autoComplete="given-name" value={f.firstName} onChange={set('firstName')} error={bad.firstName} />
            <Field label="Last name" autoComplete="family-name" value={f.lastName} onChange={set('lastName')} error={bad.lastName} />
          </div>
          <Field label="Email" type="email" inputMode="email" autoComplete="email" placeholder="you@example.com" value={f.email} onChange={set('email')} error={bad.email} />
          <Field label="Phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="0806 412 9461" value={f.phone} onChange={set('phone')} error={bad.phone} />
          <Field
            label="Password" type={show ? 'text' : 'password'} autoComplete="new-password" placeholder="At least 6 characters" value={f.password} onChange={set('password')} error={bad.password}
            right={<button type="button" className="icon-btn" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)} style={{ border: 0, background: 'none', opacity: show ? 1 : .6 }}><Icon name="eye" size={20} /></button>}
          />
        </div>
        <p role="alert" className="msg err" style={{ marginTop: 12 }}>{error}</p>
        <Btn type="submit" className="block" loading={busy} style={{ marginTop: 6 }}>Send my code</Btn>
        <p style={{ marginTop: 14, fontSize: 12, fontWeight: 600, textAlign: 'center' }}>By continuing you agree to our <Link to="/privacy"><u>privacy policy</u></Link>.</p>
      </form>
    </AuthShell>
  );
}
