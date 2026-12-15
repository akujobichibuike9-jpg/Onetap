import { useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import api from '../../api';
import { C, formatNaira, OneTapLogo, useUser } from '../shared';

const PaymentCallback = () => {
  const [status, setStatus] = useState('verifying');
  const [balance, setBalance] = useState(0);
  const navigate = useNavigate();
  const location = useLocation();
  const { refreshUser } = useUser();

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const reference = params.get('reference');

    if (reference) {
      api.get(`/wallet/fund/verify/${reference}`)
        .then(r => {
          setStatus(r.data.status);
          if (r.data.balance) setBalance(r.data.balance);
          if (r.data.status === 'completed') refreshUser();
        })
        .catch(() => setStatus('failed'));
    }
  }, []);

  return (
    <div style={{ minHeight: '100vh', background: C.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <div style={{ textAlign: 'center', maxWidth: 360 }}>
        {status === 'verifying' && <p style={{ color: C.text }}>Verifying payment...</p>}
        {status === 'completed' && <p style={{ color: C.success }}>Payment successful — New Balance: {formatNaira(balance)}</p>}
        {status === 'pending' && <p style={{ color: C.gold }}>Payment pending...</p>}
        {status === 'failed' && <p style={{ color: C.error }}>Verification failed</p>}
        <button onClick={() => navigate('/dashboard')} style={{ marginTop: 20, padding: '14px 32px', borderRadius: 12, background: C.grad1, border: 'none', color: '#fff', fontWeight: 600 }}>
          Go to Dashboard
        </button>
      </div>
    </div>
  );
};

export default PaymentCallback;
