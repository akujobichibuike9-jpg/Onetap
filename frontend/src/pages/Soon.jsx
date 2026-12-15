// Placeholder for features designed but not live yet.
import { useParams, Link } from 'react-router-dom';
import { Screen, TopBar } from '../components/ui';
import { useLook, shapeStyle } from '../lib/look';

const NAMES = { esim: 'Travel eSIMs', 'dollar-card': 'Dollar card', wallets: 'Wallets', 'send-abroad': 'Send abroad', chat: 'PAY ENGINE', notifications: 'Notifications', send: 'Send money', kyc: 'Identity verification' };

export default function Soon({ name }) {
  const p = useParams();
  const look = useLook();
  const title = NAMES[name || p.name] || 'This feature';
  return (
    <Screen salt={51}>
      <TopBar />
      <div style={{ minHeight: '70dvh', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
        <div aria-hidden="true" className="pop" style={{ display: 'flex', gap: 10, marginBottom: 24 }}>
          {['circle', 'square', 'tri'].map((k, i) => <span key={k} style={shapeStyle(k, 56, look.c[i])} />)}
        </div>
        <h1 className="h1" style={{ fontSize: 42 }}>{title} is on the way.</h1>
        <p className="sub" style={{ marginTop: 12, fontSize: 17 }}>We’re putting the finishing touches on it. It lands with the relaunch.</p>
        <Link to="/home" className="btn" style={{ marginTop: 26, alignSelf: 'flex-start' }}>Back home</Link>
      </div>
    </Screen>
  );
}
