import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLook, ink, shapeStyle } from '../../lib/look';
import { Btn, Icon, TopBar } from '../../components/ui';
import { useAdmin, ago, stamp, short, num, fullName } from './data';
import { Head, Card, Search, Confirm, Chips, Empty, Pill } from './kit';
import { HBars } from './charts';

export default function More() {
  const look = useLook();
  const { system, logs, anns, signOut } = useAdmin();
  const tiles = [
    ['/admin/more/settings', 'Settings', 'Prices, switches, bonuses', 'gear', 'square'],
    ['/admin/more/news', 'Announcements', `${anns.length} live`, 'megaphone', 'circle'],
    ['/admin/more/marketing', 'Marketing', 'Segments and contacts', 'chart', 'tri'],
    ['/admin/more/logs', 'Logs', `${short(logs.length)} entries`, 'list', 'blob'],
    ['/admin/more/providers', 'Providers', 'Are our APIs working?', 'bolt', 'circle'],
  ];
  return (
    <>
      <Head title="More" />
      {(system.maintenance_mode || system.payment_enabled === false) && (
        <Link to="/admin/more/settings" style={{ display: 'block', marginTop: 14, borderRadius: 22, padding: '14px 16px', background: '#B3261E', color: '#fff', fontWeight: 800 }}>
          {system.maintenance_mode ? 'Maintenance mode is on.' : ''} {system.payment_enabled === false ? 'Payments are off.' : ''} <span style={{ opacity: 0.85 }}>Change in Settings</span>
        </Link>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(46%, 240px), 1fr))', gap: 12, marginTop: 16 }}>
        {tiles.map(([to, t, sub, icon, kind], k) => {
          const c = look.c[k % 4];
          return (
            <Link key={to} to={to} className="tap rise" style={{ position: 'relative', overflow: 'hidden', minHeight: 150, borderRadius: 28, padding: 18, background: c, color: ink(c), display: 'flex', flexDirection: 'column', justifyContent: 'space-between', animationDelay: `${k * 60}ms` }}>
              <span aria-hidden="true" style={{ ...shapeStyle(kind, 72, look.c[(k + 1) % 4]), position: 'absolute', right: -26, top: -26, opacity: 0.9 }} />
              <Icon name={icon} size={26} stroke={2.2} />
              <span style={{ position: 'relative' }}><span style={{ display: 'block', fontSize: 'clamp(14px, 4.1vw, 20px)', fontWeight: 800, letterSpacing: '-0.03em' }}>{t}</span><span style={{ fontSize: 13, fontWeight: 700, opacity: 0.85 }}>{sub}</span></span>
            </Link>
          );
        })}
      </div>
      <button type="button" className="btn ghost g block" style={{ marginTop: 18 }} onClick={signOut}>Sign out of admin</button>
    </>
  );
}

export function Logs() {
  const nav = useNavigate();
  const { logs, call, patch, say, root, isAdmin } = useAdmin();
  const [q, setQ] = useState('');
  const [clear, setClear] = useState(false);
  const [shown, setShown] = useState(80);
  const list = useMemo(() => { const s = q.toLowerCase(); return logs.filter((l) => !s || [l.action, l.email, l.ip_address, l.device_type].some((v) => v?.toLowerCase().includes(s))); }, [logs, q]);
  const del = async (id) => { try { await call(`/logs/${id}`, { method: 'DELETE' }); patch({ logs: logs.filter((l) => l.id !== id) }); } catch (e) { say(e.message, true); } };
  return (
    <>
      <TopBar title="Logs" back={isAdmin} onBack={() => nav('/admin/more')} right={isAdmin && <button type="button" className="chip g tap" onClick={() => setClear(true)} style={{ color: '#B3261E' }}>Clear all</button>} />
      <div style={{ marginTop: 16 }}><Search value={q} onChange={setQ} placeholder="Search action, email, IP, device" /></div>
      <section className="g" style={{ marginTop: 12, borderRadius: 26, padding: '0 14px' }}>
        {!list.length && <Empty>No logs.</Empty>}
        {list.slice(0, shown).map((l, k) => (
          <div key={l.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 0', borderBottom: k < Math.min(shown, list.length) - 1 ? '1px solid var(--line)' : 0 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 15, fontWeight: 800 }}>{l.action}</div>
              <div style={{ fontSize: 13, fontWeight: 600, opacity: 0.7, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.email || `User ${l.user_id}`} · {l.device_type} · {l.ip_address}</div>
              <div style={{ fontSize: 12, fontWeight: 700, opacity: 0.6 }}>{stamp(l.created_at)}</div>
            </div>
            {l.user_id && <button type="button" className="chip g" onClick={() => nav(`${root}/users/${l.user_id}`)}>User</button>}
            {isAdmin && <button type="button" className="icon-btn g" aria-label="Delete log" onClick={() => del(l.id)}><Icon name="trash" size={16} /></button>}
          </div>
        ))}
      </section>
      {list.length > shown && <button type="button" className="btn ghost g block" style={{ marginTop: 12 }} onClick={() => setShown(shown + 150)}>Show more</button>}
      <Confirm open={clear} onClose={() => setClear(false)} danger word="DELETE" title="Clear all logs?" body="Removes every activity log. It can’t be undone." action="Clear logs"
        onConfirm={async () => { await call('/logs', { method: 'DELETE' }); patch({ logs: [] }); say('Logs cleared.'); }} />
    </>
  );
}

const SEGS = [['all', 'Everyone'], ['active', 'Have bought'], ['inactive', 'Never bought'], ['has_balance', 'Has money'], ['zero_balance', 'Empty wallet']];
export function Marketing() {
  const nav = useNavigate();
  const { call, say } = useAdmin();
  const [st, setSt] = useState(null);
  const [seg, setSeg] = useState('all');
  const [ex, setEx] = useState(null);
  useEffect(() => { call('/marketing/stats').then((r) => setSt(r.stats)).catch(() => setSt({})); }, [call]);
  useEffect(() => { setEx(null); call(`/export/contacts?filter=${seg}`).then(setEx).catch((e) => setEx({ error: e.message })); }, [call, seg]);
  const listOf = (v) => (Array.isArray(v) ? v.filter(Boolean).join(', ') : v || '');
  const copy = async (text, what) => { try { await navigator.clipboard.writeText(text); say(`${what} copied.`); } catch { say('Couldn’t copy.', true); } };
  const download = () => {
    const blob = new Blob([ex?.exports?.csv || ''], { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `onetap-${seg}-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };
  const rows = st ? [
    { label: 'Have bought something', value: num(st.active_users) }, { label: 'Signed up, never bought', value: num(st.inactive_users) },
    { label: 'Funded but never bought', value: num(st.funded_but_inactive) }, { label: 'Empty wallet', value: num(st.zero_balance_users) },
  ] : [];
  const conv = st && num(st.total_users) ? Math.round((num(st.active_users) / num(st.total_users)) * 100) : 0;
  return (
    <>
      <TopBar title="Marketing" onBack={() => nav('/admin/more')} />
      <div className="agrid" style={{ marginTop: 16 }}>
        <Card title="Who’s buying">
          <p className="num" style={{ fontSize: 44, fontWeight: 800, letterSpacing: '-0.05em' }}>{conv}%</p>
          <p style={{ fontSize: 13, fontWeight: 700, opacity: 0.75, marginBottom: 14 }}>of {short(st?.total_users)} active accounts have bought something</p>
          {st ? <HBars rows={rows} fmt={(v) => `${short(v)}`} /> : <Empty>Loading…</Empty>}
          {num(st?.funded_but_inactive) > 0 && <p style={{ marginTop: 12, fontSize: 14, fontWeight: 700 }}>{short(st.funded_but_inactive)} people have money in their wallet but never bought. They’re your easiest win.</p>}
        </Card>
        <Card title="Export contacts">
          <Chips value={seg} onChange={setSeg} options={SEGS} />
          {ex?.error && <p className="msg err" style={{ marginTop: 10 }}>{ex.error}</p>}
          {ex && !ex.error && (
            <>
              <div className="kpis" style={{ marginTop: 12, gridTemplateColumns: 'repeat(3, minmax(0,1fr))' }}>
                {[['People', ex.count], ['With email', ex.summary?.withEmail], ['With phone', ex.summary?.withPhone]].map(([l, v]) => (
                  <div key={l} style={{ borderRadius: 16, padding: '8px 10px', background: 'rgba(255,255,255,.5)' }}><div style={{ fontSize: 11, fontWeight: 700, opacity: 0.75 }}>{l}</div><div className="num" style={{ fontSize: 18, fontWeight: 800 }}>{short(v)}</div></div>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
                <button type="button" className="btn small" onClick={download}>Download CSV</button>
                <button type="button" className="btn small ghost g" onClick={() => copy(listOf(ex.exports?.emails), 'Emails')}>Copy emails</button>
                <button type="button" className="btn small ghost g" onClick={() => copy(listOf(ex.exports?.phones), 'Phone numbers')}>Copy phones</button>
              </div>
              <div style={{ marginTop: 12 }}>
                {(ex.contacts || []).slice(0, 8).map((c, k) => (
                  <div key={c.id || k} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '8px 0', borderBottom: '1px solid var(--line)', fontSize: 13 }}>
                    <span style={{ fontWeight: 800, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name || fullName(c)}</span><span style={{ fontWeight: 600, opacity: 0.7, flex: 'none' }}>{c.phone || c.email}</span>
                  </div>
                ))}
                {ex.count > 8 && <p style={{ marginTop: 8, fontSize: 12, fontWeight: 700, opacity: 0.65 }}>…and {(ex.count - 8).toLocaleString()} more in the CSV</p>}
              </div>
            </>
          )}
        </Card>
      </div>
    </>
  );
}

const TYPES = [['info', 'Info'], ['success', 'Good news'], ['warning', 'Heads up']];
export function News() {
  const nav = useNavigate();
  const look = useLook();
  const { anns, call, patch, say, refresh } = useAdmin();
  const [f, setF] = useState({ title: '', message: '', type: 'info' });
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState(null);
  const post = async () => {
    setBusy(true);
    try { await call('/announcements', { method: 'POST', body: f }); setF({ title: '', message: '', type: 'info' }); say('Posted. Users see it in Notifications.'); refresh(); } catch (e) { say(e.message, true); }
    setBusy(false);
  };
  const c = f.type === 'warning' ? '#F2B705' : f.type === 'success' ? look.c[2] : look.c[1];
  return (
    <>
      <TopBar title="Announcements" onBack={() => nav('/admin/more')} />
      <div className="agrid" style={{ marginTop: 16 }}>
        <Card title="New announcement">
          <Chips value={f.type} onChange={(type) => setF({ ...f, type })} options={TYPES} />
          <label style={{ display: 'block', marginTop: 12 }}><span className="lbl">Title</span><span className="fld g"><input value={f.title} maxLength={80} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Data prices just dropped" /></span></label>
          <label style={{ display: 'block', marginTop: 12 }}><span className="lbl">Message</span><textarea className="g" value={f.message} maxLength={400} rows={4} onChange={(e) => setF({ ...f, message: e.target.value })} style={{ width: '100%', boxSizing: 'border-box', borderRadius: 20, padding: 16, font: "600 15px 'Bricolage Grotesque Variable', sans-serif", resize: 'vertical', border: 0, color: '#111' }} /></label>
          {(f.title || f.message) && (
            <div style={{ marginTop: 12 }}>
              <p className="lbl">How users see it</p>
              <div style={{ display: 'flex', gap: 12, padding: 14, borderRadius: 20, background: 'rgba(255,255,255,.6)' }}>
                <span aria-hidden="true" style={{ ...shapeStyle('circle', 14, c), marginTop: 4, flex: 'none' }} />
                <div><div style={{ fontSize: 15, fontWeight: 800 }}>{f.title}</div><div style={{ fontSize: 14, fontWeight: 500, marginTop: 2 }}>{f.message}</div></div>
              </div>
            </div>
          )}
          <Btn className="block" loading={busy} disabled={!f.title.trim() || !f.message.trim()} onClick={post} style={{ marginTop: 14 }}>Post to everyone</Btn>
        </Card>
        <Card title={`Live (${anns.length})`}>
          {!anns.length && <Empty>Nothing posted.</Empty>}
          {anns.map((a, k) => (
            <div key={a.id} style={{ display: 'flex', gap: 10, padding: '12px 0', borderBottom: k < anns.length - 1 ? '1px solid var(--line)' : 0 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span style={{ fontSize: 15, fontWeight: 800 }}>{a.title}</span>{a.type && a.type !== 'info' && <Pill status={a.type === 'warning' ? 'pending' : 'success'}>{a.type === 'warning' ? 'Heads up' : 'Good news'}</Pill>}</div>
                <div style={{ fontSize: 14, fontWeight: 500, marginTop: 2 }}>{a.message}</div>
                <div style={{ fontSize: 12, fontWeight: 700, opacity: 0.6, marginTop: 4 }}>{ago(a.created_at)}</div>
              </div>
              <button type="button" className="icon-btn g" aria-label={`Delete ${a.title}`} onClick={() => setDel(a)}><Icon name="trash" size={16} /></button>
            </div>
          ))}
        </Card>
      </div>
      <Confirm open={!!del} onClose={() => setDel(null)} danger title="Delete this announcement?" body={del?.title} action="Delete"
        onConfirm={async () => { await call(`/announcements/${del.id}`, { method: 'DELETE' }); patch({ anns: anns.filter((x) => x.id !== del.id) }); say('Deleted.'); }} />
    </>
  );
}
