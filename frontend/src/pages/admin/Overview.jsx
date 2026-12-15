import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLook, shapeStyle } from '../../lib/look';
import { useAdmin, isSale, isDeposit, dayKey, naira, nshort, short, catName, fullName, num } from './data';
import { TrendChart, HBars, Ring, Delta } from './charts';
import { Card, Chips, Avatar, Confirm } from './kit';
import UserMap from './UserMap';

const hello = () => { const h = new Date().getHours(); return h < 12 ? 'Morning' : h < 17 ? 'Afternoon' : 'Evening'; };

function useNumbers(range) {
  const { txs, users } = useAdmin();
  return useMemo(() => {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const days = []; const idx = {};
    for (let k = range - 1; k >= 0; k--) {
      const d = new Date(today); d.setDate(d.getDate() - k);
      idx[dayKey(d)] = days.length;
      days.push({ date: d, label: d.toLocaleDateString('en-NG', { day: 'numeric', month: 'short' }), sales: 0, profit: 0, orders: 0, deposits: 0, signups: 0, active: 0, _a: new Set() });
    }
    const cats = {}; const people = {}; const status = { success: 0, failed: 0, pending: 0 };
    for (const t of txs) {
      const i = idx[dayKey(t.created_at)];
      if (i === undefined) continue;
      const d = days[i];
      if (t.category !== 'admin') {
        if (status[t.status] !== undefined) status[t.status] += 1;
        if (t.user_id) d._a.add(t.user_id);
      }
      if (isSale(t)) {
        const a = num(t.amount);
        d.sales += a; d.profit += num(t.profit); d.orders += 1;
        const c = (cats[t.category] ||= { key: t.category, label: catName(t.category), value: 0, n: 0 }); c.value += a; c.n += 1;
        const p = (people[t.user_id] ||= { id: t.user_id, first_name: t.first_name, last_name: t.last_name, email: t.email, value: 0, n: 0 }); p.value += a; p.n += 1;
      }
      if (isDeposit(t)) d.deposits += num(t.amount);
    }
    for (const u of users) { const i = idx[dayKey(u.created_at)]; if (i !== undefined) days[i].signups += 1; }
    const everyone = new Set();
    for (const d of days) { d.active = d._a.size; d._a.forEach((x) => everyone.add(x)); delete d._a; }
    const sum = (k) => days.reduce((a, d) => a + d[k], 0);
    const oldest = txs.length ? txs[txs.length - 1].created_at : null;
    return {
      days, status, everyone: everyone.size,
      cats: Object.values(cats).sort((a, b) => b.value - a.value).map((c) => ({ ...c, sub: `${c.n} orders` })),
      top: Object.values(people).sort((a, b) => b.value - a.value).slice(0, 5),
      total: { sales: sum('sales'), profit: sum('profit'), orders: sum('orders'), signups: sum('signups'), deposits: sum('deposits') },
      capped: txs.length >= 2000 && oldest && new Date(oldest) > days[0].date ? oldest : null,
    };
  }, [txs, users, range]);
}

export default function Overview() {
  const look = useLook();
  const nav = useNavigate();
  const { stats, users, call, refresh, say } = useAdmin();
  const [range, setRange] = useState(30);
  const [reset, setReset] = useState(false);
  const N = useNumbers(range);
  const t = N.days[N.days.length - 1] || {}; const y = N.days[N.days.length - 2] || {};

  const buckets = useMemo(() => {
    const b = [['₦0', 0, 0], ['Under ₦1k', 0.01, 1000], ['₦1k – 10k', 1000, 10000], ['₦10k – 100k', 10000, 100000], ['Over ₦100k', 100000, Infinity]];
    return b.map(([label, lo, hi]) => ({ label, value: users.filter((u) => { const v = num(u.balance); return lo === 0 && hi === 0 ? v <= 0 : v >= lo && v < hi; }).length }));
  }, [users]);
  const holders = useMemo(() => [...users].sort((a, b) => num(b.balance) - num(a.balance)).slice(0, 3), [users]);

  return (
    <>
      <div className="rise" style={{ position: 'relative', marginTop: 18 }}>
        <span aria-hidden="true" style={{ ...shapeStyle('circle', 170, look.c[0]), position: 'absolute', right: -24, top: -34 }} />
        <span aria-hidden="true" style={{ ...shapeStyle('square', 96, look.c[1]), position: 'absolute', left: '38%', bottom: -26, transform: 'rotate(14deg)' }} />
        <span aria-hidden="true" style={{ ...shapeStyle('tri', 84, look.c[2]), position: 'absolute', left: -18, top: 30, transform: 'rotate(-12deg)' }} />
        <section className="g g-strong" style={{ position: 'relative', borderRadius: 32, padding: '22px 22px 20px' }}>
          <p style={{ fontSize: 15, fontWeight: 700 }}>{hello()}, boss.</p>
          <p style={{ marginTop: 14, fontSize: 13, fontWeight: 700, opacity: 0.7 }}>Sales today</p>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span className="num" style={{ fontSize: 46, fontWeight: 800, letterSpacing: '-0.05em', lineHeight: 1.05 }}>{naira(t.sales)}</span>
            <Delta now={t.sales || 0} before={y.sales || 0} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 10, marginTop: 16, maxWidth: 420 }}>
            {[['Profit', nshort(t.profit)], ['Orders', short(t.orders)], ['New users', short(t.signups)]].map(([l, v]) => (
              <div key={l} style={{ borderRadius: 18, padding: '10px 12px', background: 'rgba(255,255,255,.55)', border: '1px solid rgba(255,255,255,.8)' }}>
                <div style={{ fontSize: 12, fontWeight: 700, opacity: 0.7 }}>{l}</div>
                <div className="num" style={{ fontSize: 20, fontWeight: 800 }}>{v}</div>
              </div>
            ))}
          </div>
        </section>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 18 }}>
        <Chips value={range} onChange={setRange} options={[[7, '7 days'], [30, '30 days'], [90, '90 days']]} />
      </div>
      <div className="kpis" style={{ marginTop: 12 }}>
        {[['Sales', nshort(N.total.sales)], ['Profit', nshort(N.total.profit)], ['Deposits', nshort(N.total.deposits)], ['Orders', short(N.total.orders)], ['Signups', short(N.total.signups)], ['Active users', short(N.everyone)]].map(([l, v], k) => (
          <div key={l} className="g" style={{ borderRadius: 22, padding: '12px 14px', position: 'relative', overflow: 'hidden' }}>
            <span aria-hidden="true" style={{ ...shapeStyle(['circle', 'square', 'tri'][k % 3], 18, look.c[k % 4]), position: 'absolute', right: 12, top: 12 }} />
            <div style={{ fontSize: 12, fontWeight: 700, opacity: 0.75 }}>{l}</div>
            <div className="num" style={{ fontSize: 24, fontWeight: 800, letterSpacing: '-0.03em' }}>{v}</div>
          </div>
        ))}
      </div>
      {N.capped && <p style={{ marginTop: 10, fontSize: 13, fontWeight: 600, opacity: 0.75 }}>Charts go back to {new Date(N.capped).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' })}: the current backend sends the latest 2,000 transactions.</p>}

      <div className="agrid" style={{ marginTop: 14 }}>
        <Card title="Sales and profit">
          <TrendChart days={N.days} bar="sales" line="profit" barColor={look.c[1]} barLabel="Sales" lineLabel="Profit" fmtBar={nshort} fmtLine={nshort} />
        </Card>
        <Card title="Signups and active users">
          <TrendChart days={N.days} bar="signups" line="active" barColor={look.c[2]} barLabel="Signups" lineLabel="Active" />
        </Card>
        <UserMap />
        <Card title="Sales by service" right={<span style={{ fontSize: 13, fontWeight: 700, opacity: 0.7 }}>{range} days</span>}>
          {N.cats.length ? <HBars rows={N.cats.slice(0, 8)} fmt={nshort} onPick={(r) => nav(`/admin/money?cat=${encodeURIComponent(r.key)}`)} /> : <p className="sub">No sales in this period.</p>}
        </Card>
        <Card title="Success vs failed">
          <Ring center={`${Math.round((N.status.success / Math.max(1, N.status.success + N.status.failed + N.status.pending)) * 100)}%`} sub="went through"
            parts={[{ label: 'Success', value: N.status.success, color: '#12753F' }, { label: 'Failed', value: N.status.failed, color: '#E5243B' }, { label: 'Pending', value: N.status.pending, color: '#F2B705' }]} />
        </Card>
        <Card title="Top customers" right={<span style={{ fontSize: 13, fontWeight: 700, opacity: 0.7 }}>{range} days</span>}>
          {!N.top.length && <p className="sub">No purchases yet.</p>}
          {N.top.map((p, k) => (
            <button key={p.id} type="button" className="row tap" onClick={() => nav(`/admin/users/${p.id}`)} style={{ width: '100%', border: 0, borderBottom: k < N.top.length - 1 ? '1px solid var(--line)' : 0, background: 'none', textAlign: 'left', gap: 12 }}>
              <span aria-hidden="true" style={{ width: 26, fontSize: 18, fontWeight: 800, textAlign: 'center' }}>{k + 1}</span>
              <Avatar user={p} id={p.id} size={40} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 15, fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{fullName(p)}</span>
                <span style={{ fontSize: 13, fontWeight: 600, opacity: 0.7 }}>{p.n} orders</span>
              </span>
              <span className="num" style={{ fontSize: 16, fontWeight: 800 }}>{nshort(p.value)}</span>
            </button>
          ))}
        </Card>
        <Card title="Wallet float">
          <p style={{ fontSize: 13, fontWeight: 700, opacity: 0.75 }}>Money sitting in user wallets</p>
          <p className="num" style={{ fontSize: 38, fontWeight: 800, letterSpacing: '-0.05em' }}>{naira(stats?.totalBalance)}</p>
          <div style={{ marginTop: 12 }}><HBars rows={buckets.map((b) => ({ ...b, sub: '' }))} fmt={(v) => `${short(v)} users`} /></div>
          {holders.length > 0 && <p style={{ marginTop: 14, fontSize: 13, fontWeight: 700, opacity: 0.75 }}>Biggest wallets</p>}
          {holders.map((u) => (
            <button key={u.id} type="button" className="tap" onClick={() => nav(`/admin/users/${u.id}`)} style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', marginTop: 8, padding: 0, border: 0, background: 'none', textAlign: 'left', font: 'inherit', color: 'inherit', cursor: 'pointer' }}>
              <Avatar user={u} size={32} /><span style={{ flex: 1, fontSize: 14, fontWeight: 700 }}>{fullName(u)}</span><span className="num" style={{ fontSize: 14, fontWeight: 800 }}>{naira(u.balance)}</span>
            </button>
          ))}
        </Card>
        <Card title="All time" right={<button type="button" className="chip g tap" onClick={() => setReset(true)}>Reset stats</button>}>
          {stats?.lastReset && <p style={{ fontSize: 13, fontWeight: 600, opacity: 0.75, marginTop: -6, marginBottom: 10 }}>Counting since {new Date(stats.lastReset).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' })}</p>}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 10 }}>
            {[['Users', short(stats?.totalUsers)], ['Transactions', short(stats?.totalTransactions)], ['Volume', nshort(stats?.totalVolume)], ['Profit', nshort(stats?.totalProfit)], ['KYC checks', short(stats?.kycCount)], ['Today', `${short(stats?.todayTransactions)} · ${nshort(stats?.todayVolume)}`]].map(([l, v]) => (
              <div key={l} style={{ borderRadius: 18, padding: '10px 12px', background: 'rgba(255,255,255,.5)' }}>
                <div style={{ fontSize: 12, fontWeight: 700, opacity: 0.75 }}>{l}</div>
                <div className="num" style={{ fontSize: 19, fontWeight: 800 }}>{v}</div>
              </div>
            ))}
          </div>
        </Card>
      </div>
      <Confirm open={reset} onClose={() => setReset(false)} title="Reset the all-time stats?" body="Totals start counting again from now. No transactions are deleted." action="Reset stats"
        onConfirm={async () => { await call('/stats/reset', { method: 'POST' }); say('Stats reset.'); refresh(); }} />
    </>
  );
}
