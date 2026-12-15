// Notifications: OneTap announcements plus your latest money movements.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Screen, TopBar, naira } from '../components/ui';
import { useLook, shapeStyle } from '../lib/look';
import { useTransactions, txTitle, when, pref } from '../lib/data';
import api from '../lib/api';

const KINDS = ['circle', 'square', 'tri', 'half'];

export default function Notifications() {
  const look = useLook();
  const { txs } = useTransactions();
  const [anns, setAnns] = useState([]);
  const [seen] = useState(() => pref.get('notif_seen', 0));
  const [support, setSupport] = useState(0);
  useEffect(() => {
    api.get('/support/unread').then((r) => setSupport(r.data.count || 0)).catch(() => {});
    api.get('/announcements').then((r) => setAnns(r.data.announcements || [])).catch(() => {});
    pref.set('notif_seen', Date.now());
  }, []);
  const items = [
    ...anns.map((a, i) => ({ key: `a${a.id || i}`, title: a.title, body: a.message, at: a.created_at, link: null })),
    ...(txs || []).slice(0, 12).map((t) => ({
      key: `t${t.id || t.reference}`,
      title: t.type === 'credit' ? `${naira(t.amount)} landed` : t.status === 'failed' ? `${txTitle(t)} didn’t go through` : `${txTitle(t)} · ${naira(t.amount)}`,
      body: t.type === 'credit' ? (t.description || 'Into your wallet.') : t.status === 'failed' ? 'We refunded your wallet.' : 'Done. Tap for the receipt.',
      at: t.created_at, link: `/receipt/${t.reference || t.id}`
    }))
  ].sort((a, b) => new Date(b.at || 0) - new Date(a.at || 0));

  return (
    <Screen salt={171}>
      <TopBar />
      <h1 className="h1" style={{ marginTop: 16 }}>Notifications</h1>
      {support > 0 && (
        <Link to="/help" className="tap" style={{ display: 'block', marginTop: 18, borderRadius: 24, padding: '16px 18px', background: '#111', color: '#fff' }}>
          <div style={{ fontSize: 17, fontWeight: 800 }}>Support replied</div>
          <div style={{ fontSize: 14, fontWeight: 600, opacity: 0.8, marginTop: 2 }}>{support === 1 ? '1 new message' : `${support} new messages`}. Tap to read.</div>
        </Link>
      )}
      {!txs && <div className="g" style={{ marginTop: 18, height: 280, borderRadius: 24, opacity: .7 }} aria-busy="true" />}
      {txs && !items.length && <p className="sub" style={{ marginTop: 18 }}>You’re all caught up.</p>}
      {items.length > 0 && (
        <section className="g" style={{ marginTop: 18, borderRadius: 24, padding: '0 16px' }}>
          {items.map((n, i) => {
            const unread = n.at && new Date(n.at).getTime() > seen;
            const inner = (
              <>
                <span aria-hidden="true" style={{ ...shapeStyle(KINDS[i % 4], 36, look.c[i % 4]), height: KINDS[i % 4] === 'half' ? 20 : 36, flex: 'none', marginTop: 2 }} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><b style={{ fontSize: 15 }}>{n.title}</b><span style={{ flex: 'none', fontSize: 12, fontWeight: 600 }}>{n.at ? when(n.at).replace('Today, ', '') : ''}</span></span>
                  <span style={{ display: 'block', marginTop: 3, fontSize: 14, fontWeight: 500, lineHeight: 1.35 }}>{n.body}</span>
                </span>
                <span aria-label={unread ? 'Unread' : undefined} style={{ flex: 'none', width: 9, height: 9, marginTop: 7, borderRadius: '50%', background: unread ? '#111' : 'transparent' }} />
              </>
            );
            const st = { display: 'flex', gap: 12, padding: '14px 0', borderBottom: '1px solid var(--line)', alignItems: 'flex-start' };
            return n.link ? <Link key={n.key} to={n.link} style={st}>{inner}</Link> : <div key={n.key} style={st}>{inner}</div>;
          })}
        </section>
      )}
    </Screen>
  );
}
