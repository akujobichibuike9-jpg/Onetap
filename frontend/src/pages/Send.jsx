// Send money to another OneTap user by phone or email.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Screen, TopBar, Icon, Btn, naira } from '../components/ui';
import { useUser } from '../lib/user';
import { useLook, ink } from '../lib/look';
import api, { errMsg } from '../lib/api';

export default function Send() {
  const nav = useNavigate();
  const look = useLook();
  const { user } = useUser();
  const [q, setQ] = useState('');
  const [to, setTo] = useState(null);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const find = async (e) => {
    e?.preventDefault();
    if (!q.trim()) return setError('Enter their phone number or email.');
    setBusy(true); setError(''); setTo(null);
    try { const r = await api.post('/wallet/find-user', { query: q.trim() }); if (r.data.user) setTo(r.data.user); else setError('No OneTap user with that phone or email.'); }
    catch (err) { setError(errMsg(err, 'No OneTap user with that phone or email.')); }
    setBusy(false);
  };
  const amt = Number(amount || 0);
  const go = () => {
    if (amt < 100) return setError('Minimum is ₦100.');
    if (amt > Number(user?.balance || 0)) return setError(`Not enough in your wallet. You have ${naira(user?.balance)}.`);
    nav('/paying', { state: { req: { url: '/v2/wallet/transfer', fallbackUrl: '/wallet/transfer', body: { recipientId: to.id, amount: amt, note: note.trim() } }, amount: amt, title: 'Transfer', to: to.name || q, again: { path: '/send' } } });
  };
  const initials = (to?.name || '?').split(' ').map((s) => s[0]).slice(0, 2).join('').toUpperCase();

  return (
    <Screen salt={161}>
      <TopBar title="Send money" />
      <h1 className="h1" style={{ marginTop: 16 }}>Send to anyone on OneTap</h1>
      <p className="sub" style={{ marginTop: 6 }}>Free and instant.</p>
      <form onSubmit={find} style={{ marginTop: 16 }}>
        <span className="fld g"><Icon name="search" size={20} /><input placeholder="Phone number or email" value={q} onChange={(e) => { setQ(e.target.value); setTo(null); }} aria-label="Phone number or email" /><Btn type="submit" className="small" loading={busy} style={{ height: 42 }}>Find</Btn></span>
      </form>
      {to && (
        <>
          <section className="g rise" style={{ marginTop: 14, borderRadius: 22, padding: '14px 16px', display: 'flex', alignItems: 'center', gap: 12 }}>
            <span aria-hidden="true" style={{ width: 48, height: 48, borderRadius: 24, background: look.c[1], color: ink(look.c[1]), display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800 }}>{initials}</span>
            <div><p style={{ fontSize: 16, fontWeight: 800 }}>{to.name}</p><p style={{ fontSize: 13, fontWeight: 600 }}>OneTap user</p></div>
          </section>
          <section className="g" style={{ marginTop: 14, borderRadius: 26, padding: 18 }}>
            <span className="lbl">Amount</span>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}><span style={{ fontSize: 40, fontWeight: 800 }}>₦</span><input autoFocus aria-label="Amount in naira" inputMode="numeric" placeholder="0" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 8))} className="num" style={{ border: 0, background: 'transparent', outline: 'none', fontSize: 48, fontWeight: 800, letterSpacing: '-0.05em', width: '100%' }} /></div>
            <input placeholder="Add a note (optional)" value={note} onChange={(e) => setNote(e.target.value.slice(0, 80))} aria-label="Note" style={{ marginTop: 8, width: '100%', border: 0, borderTop: '1px solid var(--line)', background: 'transparent', padding: '12px 0 0', fontSize: 15, fontWeight: 600, outline: 'none' }} />
          </section>
        </>
      )}
      <p role="alert" className="msg err" style={{ marginTop: 12 }}>{error}</p>
      <p className="num" style={{ fontSize: 13, fontWeight: 600 }}>Wallet balance {naira(user?.balance)}</p>
      {to && (
        <div className="dock" style={{ position: 'fixed', left: 0, right: 0, bottom: 'calc(24px + env(safe-area-inset-bottom))', zIndex: 10 }}>
          <div style={{ maxWidth: 'var(--col)', margin: '0 auto', padding: '0 20px' }}>
            <button type="button" className="btn block" disabled={!amt} onClick={go} style={{ height: 60, borderRadius: 30 }}><span className="num">{amt ? `Send ${naira(amt)}` : 'Send'}</span></button>
          </div>
        </div>
      )}
    </Screen>
  );
}
