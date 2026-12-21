import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAdmin, naira, num, fullName, ago, isSale } from './data';
import { Head, Search, Chips, Avatar, Pill, Empty } from './kit';

const SORTS = [['newest', 'Newest'], ['balance', 'Biggest wallet'], ['spend', 'Top spenders'], ['oldest', 'Oldest'], ['name', 'A–Z']];
const SUPPORT_SORTS = SORTS.filter(([v]) => v !== 'balance');

export default function Users() {
  const nav = useNavigate();
  const { users, usersTotal, txs, root, isAdmin } = useAdmin();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState('newest');
  const [shown, setShown] = useState(60);

  const spend = useMemo(() => { const m = {}; for (const t of txs) if (isSale(t)) m[t.user_id] = (m[t.user_id] || 0) + num(t.amount); return m; }, [txs]);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return users
      .filter((u) => !s || [u.email, u.phone, u.first_name, u.last_name, `${u.first_name} ${u.last_name}`].some((v) => v?.toLowerCase().includes(s)))
      .filter((u) => filter === 'all' || (filter === 'money' ? num(u.balance) > 0 : filter === 'never' ? !spend[u.id] : u.status === filter))
      .sort((a, b) => ({
        oldest: () => new Date(a.created_at) - new Date(b.created_at),
        balance: () => num(b.balance) - num(a.balance),
        spend: () => (spend[b.id] || 0) - (spend[a.id] || 0),
        name: () => fullName(a).localeCompare(fullName(b)),
      }[sort] || (() => new Date(b.created_at) - new Date(a.created_at)))());
  }, [users, q, filter, sort, spend]);

  return (
    <>
      <Head title="Users" sub={`${usersTotal.toLocaleString()} people${users.length < usersTotal ? ` · newest ${users.length.toLocaleString()} loaded` : ''}`} />
      <div style={{ marginTop: 16 }}><Search value={q} onChange={(v) => { setQ(v); setShown(60); }} placeholder="Search name, email or phone" /></div>
      <div style={{ marginTop: 12 }}><Chips value={filter} onChange={setFilter} options={[['all', 'Everyone'], ['active', 'Active'], ['blocked', 'Blocked'], ...(isAdmin ? [['money', 'Has money']] : []), ['never', 'Never bought']]} /></div>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12, fontSize: 14, fontWeight: 700 }}>
        Sort
        <select value={sort} onChange={(e) => setSort(e.target.value)} className="g" style={{ height: 38, borderRadius: 19, padding: '0 14px', font: 'inherit', fontWeight: 700, border: 0, color: '#111' }}>
          {(isAdmin ? SORTS : SUPPORT_SORTS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <span style={{ marginLeft: 'auto', opacity: 0.7 }}>{list.length.toLocaleString()} shown</span>
      </label>
      <section className="g" style={{ marginTop: 12, borderRadius: 26, padding: '0 14px' }}>
        {!list.length && <Empty>No one matches that.</Empty>}
        {list.slice(0, shown).map((u, k) => (
          <button key={u.id} type="button" className="row tap" onClick={() => nav(`${root}/users/${u.id}`)} style={{ width: '100%', gap: 12, border: 0, borderBottom: k < Math.min(shown, list.length) - 1 ? '1px solid var(--line)' : 0, background: 'none', textAlign: 'left' }}>
            <Avatar user={u} />
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ fontSize: 15, fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{fullName(u)}</span>
                {u.status === 'blocked' && <Pill status="blocked" />}
              </span>
              <span style={{ display: 'block', fontSize: 13, fontWeight: 600, opacity: 0.7, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{u.email || u.phone} · joined {ago(u.created_at)}</span>
            </span>
            <span style={{ textAlign: 'right' }}>
              {isAdmin && <span className="num" style={{ display: 'block', fontSize: 15, fontWeight: 800 }}>{naira(u.balance)}</span>}
              {spend[u.id] > 0 && <span style={{ fontSize: 12, fontWeight: 700, opacity: 0.7 }}>spent {naira(spend[u.id])}</span>}
            </span>
          </button>
        ))}
      </section>
      {list.length > shown && <button type="button" className="btn ghost g block" style={{ marginTop: 12 }} onClick={() => setShown(shown + 100)}>Show more</button>}
    </>
  );
}
