// Add money: your own account number, or a one-time ID check to get one.
import { useEffect, useState } from 'react';
import { Screen, TopBar, Icon, Btn, naira } from '../components/ui';
import { useUser } from '../lib/user';
import { useLook, ink } from '../lib/look';
import { when } from '../lib/data';
import api, { errMsg } from '../lib/api';

export default function Fund() {
  const look = useLook();
  const { user, refreshUser } = useUser();
  const [acct, setAcct] = useState(null);
  const [needsId, setNeedsId] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [idType, setIdType] = useState('bvn');
  const [idNum, setIdNum] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState('');
  const [deposits, setDeposits] = useState([]);

  const load = async () => {
    try {
      const { data } = await api.get('/wallet/virtual-account');
      if (data.hasAccount) setAcct(data); else if (data.requiresBvn) setNeedsId(true); else if (data.error) setError(data.error);
    } catch (e) { setError(errMsg(e, 'Couldn’t load your account details.')); }
    setLoading(false);
    api.get('/wallet/deposits').then((r) => setDeposits(r.data.deposits || [])).catch(() => {});
  };
  useEffect(() => { load(); refreshUser(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const create = async (e) => {
    e.preventDefault();
    if (!/^\d{11}$/.test(idNum)) return setError(`Your ${idType.toUpperCase()} is 11 digits.`);
    setBusy(true); setError('');
    try {
      const { data } = await api.post('/wallet/virtual-account', { [idType]: idNum });
      if (data.hasAccount) { setAcct(data); setNeedsId(false); } else setError(data.error || 'We couldn’t verify that number.');
    } catch (err) { setError(errMsg(err, `We couldn’t verify that ${idType.toUpperCase()}. Check it and try again.`)); }
    setBusy(false);
  };

  const copy = async (text, what) => { try { await navigator.clipboard.writeText(text); setCopied(what); setTimeout(() => setCopied(''), 1600); } catch { /* ignore */ } };
  const share = async () => {
    const text = `Send money to my OneTap wallet\n${acct.bankName}\n${acct.accountNumber}\n${acct.accountName}`;
    try { if (navigator.share) await navigator.share({ text }); else copy(text, 'details'); } catch { /* cancelled */ }
  };

  return (
    <Screen task salt={61}>
      <TopBar title="Add money" />
      <p className="num" style={{ marginTop: 14, fontSize: 15, fontWeight: 600 }}>Wallet balance <b>{naira(user?.balance)}</b></p>

      {loading && <div className="g" style={{ marginTop: 14, height: 230, borderRadius: 30, opacity: .7 }} aria-busy="true" />}

      {acct && (
        <div className="fund-grid">
          <section className="rise" style={{ position: 'relative', overflow: 'hidden', marginTop: 14, borderRadius: 30, padding: 24, background: look.c[1], color: ink(look.c[1]) }}>
            <span aria-hidden="true" style={{ position: 'absolute', right: -50, top: -40, width: 180, height: 180, borderRadius: '50%', background: look.c[0] }} />
            <p style={{ position: 'relative', fontSize: 14, fontWeight: 700 }}>Transfer to your own account number</p>
            <p className="num" style={{ position: 'relative', marginTop: 14, fontSize: 40, fontWeight: 800, letterSpacing: '0.02em', lineHeight: 1 }}>{acct.accountNumber.replace(/(\d{3})(\d{3})(\d{4})/, '$1 $2 $3')}</p>
            <p style={{ position: 'relative', marginTop: 10, fontSize: 16, fontWeight: 700 }}>{acct.bankName}</p>
            <p style={{ position: 'relative', marginTop: 2, fontSize: 14, fontWeight: 600, opacity: .9 }}>{acct.accountName}</p>
          </section>
          <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
            <button type="button" className="btn" style={{ flex: 1 }} onClick={() => copy(acct.accountNumber, 'number')}>{copied === 'number' ? 'Copied' : 'Copy number'}</button>
            <button type="button" className="btn ghost g" style={{ flex: 1 }} onClick={share}>{copied === 'details' ? 'Copied' : 'Share details'}</button>
          </div>
          <section className="g" style={{ marginTop: 18, borderRadius: 24, padding: '14px 18px' }}>
            {['Open your bank app and send to the number above.', 'Money lands in your OneTap wallet in seconds.', 'Works from any Nigerian bank, any time.'].map((t, i) => (
              <div key={t} style={{ display: 'flex', gap: 12, alignItems: 'center', minHeight: 40 }}><b style={{ fontSize: 22, color: look.c[i], width: 18 }}>{i + 1}</b><span style={{ fontSize: 14, fontWeight: 600 }}>{t}</span></div>
            ))}
          </section>
          {deposits.length > 0 && (
            <section className="g" style={{ marginTop: 14, borderRadius: 24, padding: '4px 18px' }}>
              <h2 className="h2" style={{ height: 40, display: 'flex', alignItems: 'center' }}>Recent deposits</h2>
              {deposits.slice(0, 4).map((d, i) => (
                <div key={d.id || d.reference || i} className="row" style={{ justifyContent: 'space-between' }}>
                  <span style={{ fontSize: 14, fontWeight: 600 }}>{when(d.created_at || d.createdAt)}</span>
                  <span className="num" style={{ fontSize: 15, fontWeight: 800, color: 'var(--ok)' }}>+{naira(d.amount)}</span>
                </div>
              ))}
            </section>
          )}
        </div>
      )}

      {needsId && !acct && (
        <form onSubmit={create} noValidate className="g rise" style={{ marginTop: 14, borderRadius: 30, padding: 22 }}>
          <h1 className="h1" style={{ fontSize: 30 }}>Get your account number.</h1>
          <p className="sub" style={{ marginTop: 8 }}>Banks need a BVN or NIN once before they give you an account number. We don’t store it.</p>
          <div role="tablist" style={{ display: 'flex', gap: 8, marginTop: 16 }}>
            {['bvn', 'nin'].map((t) => <button key={t} type="button" role="tab" aria-selected={idType === t} className={`chip g tap ${idType === t ? 'on' : ''}`} onClick={() => setIdType(t)}>{t.toUpperCase()}</button>)}
          </div>
          <label style={{ display: 'block', marginTop: 14 }}>
            <span className="lbl">Your {idType.toUpperCase()}</span>
            <span className={`fld g ${error ? 'err' : ''}`}><input inputMode="numeric" autoComplete="off" placeholder="11 digits" value={idNum} onChange={(e) => setIdNum(e.target.value.replace(/\D/g, '').slice(0, 11))} /><span style={{ paddingRight: 10, fontSize: 13, fontWeight: 700 }} className="num">{idNum.length}/11</span></span>
          </label>
          <p role="alert" className="msg err" style={{ marginTop: 10 }}>{error}</p>
          <Btn type="submit" className="block" loading={busy}>Create my account number</Btn>
        </form>
      )}

      {!loading && !acct && !needsId && (
        <section className="g" style={{ marginTop: 14, borderRadius: 26, padding: 20 }}>
          <p style={{ fontSize: 16, fontWeight: 700 }}>{error || 'Add money isn’t available right now.'}</p>
          <button type="button" className="btn small" style={{ marginTop: 14 }} onClick={() => { setLoading(true); setError(''); load(); }}><Icon name="send" size={16} />Try again</button>
        </section>
      )}
    </Screen>
  );
}
