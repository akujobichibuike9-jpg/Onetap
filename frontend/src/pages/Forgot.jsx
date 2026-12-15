import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import AuthShell from '../components/AuthShell';
import CodeInput from '../components/CodeInput';
import { Field, Btn, Icon } from '../components/ui';
import api, { errMsg } from '../lib/api';
import { useLook } from '../lib/look';

function Envelope() {
  const look = useLook();
  return (
    <div aria-hidden="true" className="pop" style={{ position: 'relative', width: 150, height: 104, margin: '0 auto 18px' }}>
      <div style={{ position: 'absolute', inset: 0, borderRadius: 18, background: look.c[0] }} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 62, background: look.c[1], clipPath: 'polygon(0 0, 100% 0, 50% 100%)', borderRadius: '18px 18px 0 0' }} />
      <div style={{ position: 'absolute', left: 60, top: 44, width: 30, height: 30, borderRadius: '50%', background: look.c[2], border: '3px solid #fff' }} />
    </div>
  );
}

export default function Forgot() {
  const nav = useNavigate();
  const [step, setStep] = useState('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [pw, setPw] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [left, setLeft] = useState(0);
  const clean = email.trim().toLowerCase();

  useEffect(() => {
    if (left <= 0) return undefined;
    const t = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);

  const send = async (e) => {
    e?.preventDefault();
    if (!clean) return setError('Enter the email you signed up with.');
    setBusy(true); setError('');
    try { await api.post('/auth/forgot-password', { email: clean }); setStep('code'); setCode(''); setLeft(59); }
    catch (err) { setError(errMsg(err, 'Couldn’t send the code. Try again.')); }
    setBusy(false);
  };

  const verify = async (c = code) => {
    if (c.length !== 6) return setError('Enter the 6-digit code.');
    setBusy(true); setError('');
    try { await api.post('/auth/verify-reset-otp', { email: clean, otp: c }); setStep('reset'); }
    catch (err) { setError(errMsg(err, 'That code didn’t work.')); }
    setBusy(false);
  };

  const reset = async (e) => {
    e.preventDefault();
    if (pw.length < 6) return setError('Password needs at least 6 characters.');
    setBusy(true); setError('');
    try { await api.post('/auth/reset-password', { email: clean, otp: code, newPassword: pw }); setStep('done'); }
    catch (err) { setError(errMsg(err, 'Reset failed. Try again.')); }
    setBusy(false);
  };

  const right = <Link to="/login" className="chip g tap">Log in</Link>;

  if (step === 'code') return (
    <AuthShell salt={5} right={right}>
      <Envelope />
      <h1 className="h1" style={{ fontSize: 38 }}>Check your inbox.</h1>
      <p className="sub" style={{ marginTop: 10 }}>We sent a code to <b>{clean}</b>. It works for 10 minutes.</p>
      <div style={{ marginTop: 22 }}><CodeInput value={code} onChange={(v) => { setCode(v); setError(''); }} error={!!error} onComplete={verify} /></div>
      <p role="alert" className="msg err" style={{ marginTop: 12 }}>{error}</p>
      <Btn className="block" loading={busy} onClick={() => verify()} style={{ marginTop: 6 }}>Continue</Btn>
      <button type="button" className="btn ghost block g" disabled={left > 0 || busy} onClick={send} style={{ marginTop: 10, height: 50 }}>
        <span className="num">{left > 0 ? `Resend in 0:${String(left).padStart(2, '0')}` : 'Resend code'}</span>
      </button>
    </AuthShell>
  );

  if (step === 'reset') return (
    <AuthShell salt={6} right={right}>
      <form onSubmit={reset} noValidate>
        <h1 className="h1" style={{ fontSize: 38 }}>New password.</h1>
        <p className="sub" style={{ marginTop: 10 }}>Make it one you’ll remember.</p>
        <div style={{ marginTop: 22 }}>
          <Field label="New password" type={show ? 'text' : 'password'} autoComplete="new-password" placeholder="At least 6 characters" value={pw} onChange={(e) => setPw(e.target.value)} error={!!error}
            right={<button type="button" className="icon-btn" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)} style={{ border: 0, background: 'none', opacity: show ? 1 : .6 }}><Icon name="eye" size={20} /></button>} />
        </div>
        <p role="alert" className="msg err" style={{ marginTop: 12 }}>{error}</p>
        <Btn type="submit" className="block" loading={busy} style={{ marginTop: 6 }}>Save password</Btn>
      </form>
    </AuthShell>
  );

  if (step === 'done') return (
    <AuthShell salt={7}>
      <div className="pop" aria-hidden="true" style={{ width: 72, height: 72, borderRadius: '50%', background: '#111', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 18 }}><Icon name="check" size={34} stroke={3} /></div>
      <h1 className="h1" style={{ fontSize: 38 }}>You’re back in.</h1>
      <p className="sub" style={{ marginTop: 10 }}>Your password is updated. Log in with the new one.</p>
      <Btn className="block" onClick={() => nav('/login', { replace: true })} style={{ marginTop: 22 }}>Log in</Btn>
    </AuthShell>
  );

  return (
    <AuthShell salt={4} right={right}>
      <form onSubmit={send} noValidate>
        <h1 className="h1" style={{ fontSize: 38 }}>Forgot your password?</h1>
        <p className="sub" style={{ marginTop: 10 }}>It happens. Tell us your email and we’ll send a code.</p>
        <div style={{ marginTop: 22 }}>
          <Field label="Email" type="email" inputMode="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} error={!!error} />
        </div>
        <p role="alert" className="msg err" style={{ marginTop: 12 }}>{error}</p>
        <Btn type="submit" className="block" loading={busy} style={{ marginTop: 6 }}>Send code</Btn>
        <p style={{ marginTop: 14, fontSize: 14, fontWeight: 700, textAlign: 'center' }}>Remembered it? <Link to="/login"><u>Log in</u></Link></p>
      </form>
    </AuthShell>
  );
}
