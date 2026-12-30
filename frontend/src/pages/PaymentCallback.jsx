import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import api from '../lib/api';
import { useUser } from '../lib/user';
import { useLook, shapeStyle } from '../lib/look';
import { Screen, naira } from '../components/ui';

const COPY = {
  verifying: ['Checking your payment…', 'This takes a few seconds.'],
  completed: ['Money landed.', null],
  pending: ['Still on its way.', 'Your bank hasn’t confirmed yet. It usually lands within minutes, and we’ll add it as soon as it does.'],
  failed: ['We couldn’t confirm that payment.', 'If you were charged, chat with support and include the reference below.'],
};

export default function PaymentCallback() {
  const look = useLook();
  const nav = useNavigate();
  const { search } = useLocation();
  const { refreshUser } = useUser();
  const ref = new URLSearchParams(search).get('reference');
  const [status, setStatus] = useState(ref ? 'verifying' : 'failed');
  const [balance, setBalance] = useState(null);

  useEffect(() => {
    if (!ref) return;
    api.get(`/wallet/fund/verify/${encodeURIComponent(ref)}`)
      .then((r) => { setStatus(COPY[r.data.status] ? r.data.status : 'pending'); if (r.data.balance != null) setBalance(r.data.balance); if (r.data.status === 'completed') refreshUser?.(); })
      .catch(() => setStatus('failed'));
  }, [ref]);

  const [title, sub] = COPY[status];
  return (
    <Screen bare salt={251}>
      <div style={{ minHeight: '80dvh', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
        <div aria-hidden="true" style={{ display: 'flex', gap: 10 }}>
          {['circle', 'square', 'tri'].map((k, i) => <span key={k} style={{ ...shapeStyle(k, 48, look.c[i]), animation: status === 'verifying' ? `bob .5s ease-in-out ${i * 0.12}s infinite alternate` : undefined }} />)}
        </div>
        <h1 className="h1" role="status" style={{ marginTop: 24, fontSize: 40 }}>{title}</h1>
        {status === 'completed' && balance != null && <p style={{ marginTop: 10, fontSize: 17, fontWeight: 700 }}>New balance <span className="num">{naira(balance)}</span></p>}
        {sub && <p className="sub" style={{ marginTop: 10, fontSize: 16 }}>{sub}</p>}
        {ref && status !== 'completed' && <p className="num" style={{ marginTop: 10, fontSize: 13, fontWeight: 700, opacity: 0.7, wordBreak: 'break-all' }}>Ref {ref}</p>}
        <div style={{ display: 'flex', gap: 10, marginTop: 26, flexWrap: 'wrap' }}>
          <button type="button" className="btn" onClick={() => nav('/home', { replace: true })}>Go home</button>
          {status === 'failed' && <button type="button" className="btn ghost" onClick={() => nav('/help')}>Chat with support</button>}
        </div>
      </div>
    </Screen>
  );
}
