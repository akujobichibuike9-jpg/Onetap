import { Link } from 'react-router-dom';
import { Screen, Logo, Icon } from '../components/ui';
import { useLook, shapeStyle } from '../lib/look';

const GROUPS = [
  ['Everyday', [['Airtime', '/airtime'], ['Data', '/data'], ['Electricity', '/electricity'], ['Cable TV', '/cable'], ['Betting', '/betting'], ['Exam PINs', '/education']]],
  ['Travel & dollars', [['Travel eSIMs', '/esim'], ['Dollar card', '/dollar-card'], ['Wallets', '/wallets'], ['Send abroad', '/send-abroad'], ['Gift cards', '/giftcards'], ['Intl top-up', '/international']]],
  ['More', [['Virtual numbers', '/virtual-numbers'], ['ID check', '/kyc'], ['JAMB CBT', '/cbt'], ['StudyHub', '/studyhub'], ['PAY ENGINE', '/chat']]]
];
const KINDS = ['circle', 'square', 'tri', 'half', 'blob', 'pill'];

export default function Services() {
  const look = useLook();
  let n = 0;
  return (
    <Screen nav salt={11}>
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 44 }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 24, fontWeight: 800, letterSpacing: '-0.04em' }}><Logo size={32} />onetap</span>
        <Link to="/chat" className="chip g tap"><Icon name="search" size={16} />Ask PAY ENGINE</Link>
      </header>
      <h1 className="h1" style={{ marginTop: 16 }}>Services</h1>
      {GROUPS.map(([title, items]) => (
        <section key={title} style={{ marginTop: 20 }}>
          <h2 className="h2" style={{ fontSize: 13, marginBottom: 10 }}>{title}</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
            {items.map(([label, to]) => {
              const i = n++; const k = KINDS[i % KINDS.length];
              return (
                <Link key={to} to={to} className="g tap" style={{ height: 100, borderRadius: 24, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, fontSize: 13, fontWeight: 700, textAlign: 'center', padding: '0 6px' }}>
                  <span aria-hidden="true" style={shapeStyle(k, k === 'pill' ? 40 : 30, look.c[i % 4])} />{label}
                </Link>
              );
            })}
          </div>
        </section>
      ))}
    </Screen>
  );
}
