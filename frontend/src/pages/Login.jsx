import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import AuthShell from '../components/AuthShell';
import { Field, Btn, Icon } from '../components/ui';
import api, { errMsg } from '../lib/api';
import { useUser } from '../lib/user';
import { getDeviceFingerprint } from '../lib/device';

export default function Login() {
  const nav = useNavigate();
  const { signIn } = useUser();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    if (!email.trim() || !password) return setError('Enter your email and password.');
    setBusy(true); setError('');
    try {
      const deviceFingerprint = await getDeviceFingerprint();
      const { data } = await api.post('/auth/login', { email: email.trim().toLowerCase(), password, deviceFingerprint });
      signIn(data.token, data.user);
      nav('/home', { replace: true });
    } catch (err) {
      setError(errMsg(err, 'Log in failed. Check your details and try again.'));
    }
    setBusy(false);
  };

  return (
    <AuthShell right={<Link to="/signup" className="chip g tap">Sign up</Link>}>
      <form onSubmit={submit} noValidate>
        <h1 className="h1" style={{ fontSize: 40 }}>Welcome back.</h1>
        <p className="sub" style={{ marginTop: 10 }}>Log in and see today’s look.</p>
        <div style={{ display: 'grid', gap: 14, marginTop: 24 }}>
          <Field label="Email" type="email" autoComplete="email" inputMode="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} error={!!error && !email} />
          <Field
            label="Password" type={show ? 'text' : 'password'} autoComplete="current-password" placeholder="Your password" value={password} onChange={(e) => setPassword(e.target.value)} error={!!error && !password}
            right={<button type="button" className="icon-btn" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)} style={{ border: 0, background: 'none', opacity: show ? 1 : .6 }}><Icon name="eye" size={20} /></button>}
          />
        </div>
        <p role="alert" className="msg err" style={{ marginTop: 12 }}>{error}</p>
        <Btn type="submit" className="block" loading={busy} style={{ marginTop: 6 }}>Log in</Btn>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 16, fontSize: 14, fontWeight: 700 }}>
          <Link to="/forgot">Forgot password?</Link>
          <Link to="/signup">New here? <u>Create account</u></Link>
        </div>
      </form>
    </AuthShell>
  );
}
