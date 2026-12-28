// OneTap admin: same look as the app (new palette each sign-in), built for phones first.
import { useState } from 'react';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import AuthShell from '../../components/AuthShell';
import { Shapes, Logo, FloatingNav, Btn } from '../../components/ui';
import { rollLook } from '../../lib/look';
import { AdminProvider, useAdmin } from './data';
import Overview from './Overview';
import Users from './Users';
import UserDetail from './UserDetail';
import Money from './Money';
import Inbox, { Conversation } from './Inbox';
import More, { Logs, Marketing, News } from './More';
import Settings from './Settings';
import SupportUser from './SupportUser';
import Providers from './Providers';

export default function AdminApp({ role = 'admin' }) {
  return <AdminProvider role={role}><Gate /></AdminProvider>;
}

function Gate() {
  const { key } = useAdmin();
  return key ? <Shell /> : <SignIn />;
}

function SignIn() {
  const { signIn, isAdmin } = useAdmin();
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const go = async (e) => {
    e.preventDefault();
    if (!pw) return setErr(isAdmin ? 'Enter the admin password.' : 'Enter the support password.');
    setBusy(true); setErr('');
    try { await signIn(pw); rollLook(); }
    catch (x) { setErr(x.status === 401 || x.status === 403 ? 'That password isn’t right.' : 'Can’t reach the server. Try again.'); }
    setBusy(false);
  };
  return (
    <AuthShell salt={301}>
      <h1 className="h1">{isAdmin ? 'Admin' : 'Support'}</h1>
      <p className="sub" style={{ marginTop: 6 }}>{isAdmin ? 'Run OneTap from your phone.' : 'Help OneTap customers.'}</p>
      <form onSubmit={go} style={{ marginTop: 20 }}>
        <label style={{ display: 'block' }}><span className="lbl">{isAdmin ? 'Admin' : 'Support'} password</span><span className={`fld g ${err ? 'err' : ''}`}><input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" autoFocus aria-invalid={!!err} /></span></label>
        <p role="alert" className="msg err" style={{ marginTop: 8 }}>{err}</p>
        <Btn type="submit" className="block" loading={busy} style={{ marginTop: 8 }}>Sign in</Btn>
      </form>
    </AuthShell>
  );
}

function Shell() {
  const { counts, refresh, loading, system, toast } = useAdmin();
  const chat = /^\/(admin|support)\/inbox\/[^/]+/.test(useLocation().pathname);
  const { isAdmin, root } = useAdmin();
  const items = isAdmin
    ? [['/admin', 'chart', 'Overview'], ['/admin/users', 'user', 'Users'], ['/admin/money', 'card', 'Money'], ['/admin/inbox', 'inbox', 'Inbox', counts.unread + counts.pending], ['/admin/more', 'more', 'More']]
    : [['/support', 'inbox', 'Inbox', counts.unread], ['/support/users', 'user', 'Users'], ['/support/money', 'card', 'Transactions'], ['/support/logs', 'list', 'Logs']];
  return (
    <div className="screen" style={{ '--nav-col': '720px' }}>
      <Shapes count={4} salt={311} />
      <main className="col wide">
        <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, height: 44 }}>
          <Link to={root} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 22, fontWeight: 800, letterSpacing: '-0.04em' }}>
            <Logo size={30} />onetap<span style={{ height: 24, padding: '0 9px', borderRadius: 12, background: '#111', color: '#fff', fontSize: 12, fontWeight: 800, display: 'inline-flex', alignItems: 'center', letterSpacing: 0 }}>{isAdmin ? 'admin' : 'support'}</span>
          </Link>
          <div style={{ display: 'flex', gap: 6 }}>
            {system.maintenance_mode && <Link to="/admin/more/settings" className="chip" style={{ height: 30, fontSize: 12, background: '#B3261E', color: '#fff' }}>Maintenance</Link>}
            {system.payment_enabled === false && <Link to="/admin/more/settings" className="chip" style={{ height: 30, fontSize: 12, background: '#8A5300', color: '#fff' }}>Payments off</Link>}
          </div>
        </header>
        {isAdmin ? (
          <Routes>
            <Route index element={<Overview />} />
            <Route path="users" element={<Users />} />
            <Route path="users/:id" element={<UserDetail />} />
            <Route path="money" element={<Money />} />
            <Route path="inbox" element={<Inbox />} />
            <Route path="inbox/:userId" element={<Conversation />} />
            <Route path="more" element={<More />} />
            <Route path="more/settings" element={<Settings />} />
            <Route path="more/logs" element={<Logs />} />
            <Route path="more/marketing" element={<Marketing />} />
            <Route path="more/news" element={<News />} />
            <Route path="more/providers" element={<Providers />} />
            <Route path="*" element={<Navigate to="/admin" replace />} />
          </Routes>
        ) : (
          <Routes>
            <Route index element={<Inbox />} />
            <Route path="users" element={<Users />} />
            <Route path="users/:id" element={<SupportUser />} />
            <Route path="money" element={<Money />} />
            <Route path="inbox" element={<Navigate to="/support" replace />} />
            <Route path="inbox/:userId" element={<Conversation />} />
            <Route path="logs" element={<Logs />} />
            <Route path="*" element={<Navigate to="/support" replace />} />
          </Routes>
        )}
      </main>
      {!chat && <FloatingNav items={items} tuckIcon="chart" action={{ label: loading ? 'Refreshing' : 'Refresh data', onClick: refresh, spin: loading }} />}
      {toast && (
        <div style={{ position: 'fixed', top: 'calc(14px + env(safe-area-inset-top))', left: 16, right: 16, zIndex: 60, display: 'flex', justifyContent: 'center', pointerEvents: 'none' }}>
          <div key={toast.id} role="status" className="rise" style={{ padding: '12px 18px', borderRadius: 22, background: toast.bad ? '#B3261E' : '#111', color: '#fff', fontSize: 14, fontWeight: 800, boxShadow: '0 10px 30px rgba(0,0,0,.2)' }}>{toast.text}</div>
        </div>
      )}
    </div>
  );
}
