// Admin → More → Providers: is each provider up, does our key work, how much balance is left.
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { TopBar, Btn } from '../../components/ui';
import { useAdmin, ago } from './data';
import { Card, Empty } from './kit';

const LOOK = {
  ok: ['Working', '#12753F', 'rgba(18,117,63,.12)'],
  reachable: ['Answering', '#8A5300', 'rgba(178,106,0,.14)'],
  auth_failed: ['Key rejected', '#B3261E', 'rgba(179,38,30,.12)'],
  down: ['Not answering', '#B3261E', 'rgba(179,38,30,.12)'],
  error: ['Problem', '#B3261E', 'rgba(179,38,30,.12)'],
  not_configured: ['No key', '#555', 'rgba(17,17,17,.08)'],
};
const HELP = {
  auth_failed: 'The provider answered but refused our key. It may be wrong, expired, or the account may be suspended. Check their dashboard.',
  down: 'No answer at all. The service may be offline or shut down. Purchases through it will fail.',
  not_configured: 'No key is set on the server (Railway variables), so this service can’t work.',
  reachable: 'The service answers, but there’s no safe way to test the key without buying something.',
  error: 'The provider answered with something unexpected.',
};
const fmtMoney = (b) => (b ? `${b.currency === 'NGN' ? '₦' : b.currency === 'USD' ? '$' : `${b.currency} `}${Number(b.amount).toLocaleString('en-NG', { maximumFractionDigits: 2 })}` : null);

export default function Providers() {
  const nav = useNavigate();
  const { call } = useAdmin();
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const load = useCallback(async (fresh) => {
    setBusy(true); setErr('');
    try { setD(await call(`/v2/admin/providers/health${fresh ? '?fresh=1' : ''}`)); } catch (e) { setErr(e.status === 404 ? 'The server hasn’t got this check yet. It appears after the next backend deploy.' : e.message); }
    setBusy(false);
  }, [call]);
  useEffect(() => { load(false); }, [load]);
  const problems = d?.results.filter((r) => ['down', 'auth_failed', 'error', 'not_configured'].includes(r.status)) || [];

  return (
    <>
      <TopBar title="Providers" onBack={() => nav('/admin/more')} />
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 18 }}>
        <div>
          <h1 className="h1">{!d ? 'Checking…' : problems.length ? `${problems.length} need${problems.length === 1 ? 's' : ''} attention` : 'All working'}</h1>
          <p className="sub" style={{ marginTop: 6 }}>{d ? `Checked ${ago(d.checkedAt)}. Read-only: nothing is bought.` : 'Calling each provider once.'}</p>
        </div>
        <Btn className="small" loading={busy} onClick={() => load(true)}>Check again</Btn>
      </div>
      {err && <p className="msg err" role="alert" style={{ marginTop: 12 }}>{err}</p>}
      <div className="agrid" style={{ marginTop: 16 }}>
        {!d && !err && <Card><Empty>Checking providers… this takes up to 15 seconds.</Empty></Card>}
        {d?.results.slice().sort((a, b) => (a.status === 'ok') - (b.status === 'ok')).map((r) => {
          const [label, fg, bg] = LOOK[r.status] || LOOK.error;
          const balance = fmtMoney(r.balance);
          return (
            <section key={r.id} className="g card" style={{ borderLeft: `6px solid ${fg}` }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                <div style={{ minWidth: 0 }}>
                  <h2 style={{ fontSize: 18, fontWeight: 800, letterSpacing: '-0.02em' }}>{r.name}</h2>
                  <p style={{ fontSize: 13, fontWeight: 600, opacity: 0.7, marginTop: 2 }}>{r.uses}</p>
                </div>
                <span style={{ flex: 'none', display: 'inline-flex', alignItems: 'center', height: 26, padding: '0 10px', borderRadius: 13, fontSize: 12, fontWeight: 800, color: fg, background: bg }}>{label}</span>
              </div>
              <div style={{ display: 'flex', gap: 16, marginTop: 12, flexWrap: 'wrap' }}>
                {balance && <div><div style={{ fontSize: 11, fontWeight: 700, opacity: 0.65 }}>Balance with them</div><div className="num" style={{ fontSize: 20, fontWeight: 800 }}>{balance}</div></div>}
                {r.ms != null && <div><div style={{ fontSize: 11, fontWeight: 700, opacity: 0.65 }}>Answered in</div><div className="num" style={{ fontSize: 20, fontWeight: 800 }}>{r.ms < 1000 ? `${r.ms}ms` : `${(r.ms / 1000).toFixed(1)}s`}</div></div>}
                {r.http && <div><div style={{ fontSize: 11, fontWeight: 700, opacity: 0.65 }}>Reply code</div><div className="num" style={{ fontSize: 20, fontWeight: 800 }}>{r.http}</div></div>}
              </div>
              {HELP[r.status] && <p style={{ marginTop: 10, fontSize: 14, fontWeight: 600, lineHeight: 1.4 }}>{HELP[r.status]}</p>}
              {r.note && <p style={{ marginTop: 8, padding: '8px 10px', borderRadius: 12, background: 'rgba(17,17,17,.05)', fontSize: 12, fontWeight: 600, wordBreak: 'break-word' }}>{r.note}</p>}
            </section>
          );
        })}
      </div>
    </>
  );
}
