import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Search, User, CheckCircle, AlertCircle, Wallet } from 'lucide-react';
import api from '../../api';
import { C, formatNaira, useUser } from '../shared';

const BETTING_PROVIDERS = [
  { id: 'bet9ja', name: 'Bet9ja', logo: '🎰' },
  { id: 'sportybet', name: 'SportyBet', logo: '⚽' },
  { id: 'betking', name: 'BetKing', logo: '👑' },
  { id: '1xbet', name: '1XBet', logo: '🎲' },
  { id: 'nairabet', name: 'NairaBet', logo: '💰' },
  { id: 'betway', name: 'Betway', logo: '🏆' },
  { id: 'merrybet', name: 'MerryBet', logo: '🎯' },
  { id: 'bangbet', name: 'BangBet', logo: '💥' },
  { id: 'melbet', name: 'MelBet', logo: '🎮' },
  { id: 'naijabet', name: 'NaijaBet', logo: '🇳🇬' },
  { id: 'livescorebet', name: 'LiveScoreBet', logo: '📊' },
  { id: 'cloudbet', name: 'CloudBet', logo: '☁️' },
  { id: 'paripesa', name: 'PariPesa', logo: '🎪' },
  { id: 'msport', name: 'MSport', logo: '🏅' },
];

const QUICK_AMOUNTS = [500, 1000, 2000, 5000, 10000, 20000];

export default function Betting() {
  const navigate = useNavigate();
  const { user, refreshUser } = useUser();
  
  const [step, setStep] = useState(1);
  const [selectedProvider, setSelectedProvider] = useState(null);
  const [userId, setUserId] = useState('');
  const [amount, setAmount] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  
  const [verifying, setVerifying] = useState(false);
  const [verifiedAccount, setVerifiedAccount] = useState(null);
  const [verifyError, setVerifyError] = useState('');
  
  const [funding, setFunding] = useState(false);
  const [fundingResult, setFundingResult] = useState(null);
  const [fundingError, setFundingError] = useState('');
  
  const [markup, setMarkup] = useState(0);

  const balance = parseFloat(user?.balance || 0);

  useEffect(() => {
    api.get('/settings/pricing')
      .then(res => setMarkup(res.data?.betting_markup || 0))
      .catch(err => console.log('Pricing error:', err));
  }, []);

  const filteredProviders = BETTING_PROVIDERS.filter(p =>
    p.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const calculateTotal = () => {
    const amt = parseFloat(amount) || 0;
    const fee = Math.ceil(amt * (markup / 100));
    return amt + fee;
  };

  const handleVerify = async () => {
    if (!userId.trim()) {
      setVerifyError('Please enter your User ID');
      return;
    }
    setVerifying(true);
    setVerifyError('');
    setVerifiedAccount(null);
    try {
      const res = await api.get('/betting/verify', {
        params: { service: selectedProvider.id, userid: userId.trim() }
      });
      if (res.data?.success) {
        setVerifiedAccount(res.data);
      } else {
        setVerifyError(res.data?.error || 'Verification failed');
      }
    } catch (e) {
      setVerifyError(e.response?.data?.error || 'Failed to verify account');
    }
    setVerifying(false);
  };

  const handleFund = async () => {
    setFunding(true);
    setFundingError('');
    try {
      const res = await api.post('/betting/fund', {
        service: selectedProvider.id,
        userid: userId.trim(),
        amount: parseFloat(amount)
      });
      if (res.data?.success) {
        setFundingResult(res.data);
        refreshUser();
        setStep(4);
      } else {
        setFundingError(res.data?.error || 'Funding failed');
      }
    } catch (e) {
      setFundingError(e.response?.data?.error || 'Funding failed');
    }
    setFunding(false);
  };

  const reset = () => {
    setStep(1);
    setSelectedProvider(null);
    setUserId('');
    setAmount('');
    setVerifiedAccount(null);
    setVerifyError('');
    setFundingResult(null);
    setFundingError('');
  };

  // STEP 1: Select Provider
  if (step === 1) {
    return (
      <div style={{ minHeight: '100vh', background: C.bg, color: C.text }}>
        <div style={{ background: C.bgCard, borderBottom: `1px solid ${C.border}`, padding: 16, display: 'flex', alignItems: 'center', gap: 16 }}>
          <button onClick={() => navigate('/dashboard')} style={{ background: 'none', border: 'none', color: C.text, cursor: 'pointer', padding: 8 }}>
            <ArrowLeft size={24} />
          </button>
          <div>
            <h1 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>Betting Wallet Funding</h1>
            <p style={{ color: C.textMuted, fontSize: 13, margin: 0 }}>Fund your betting accounts instantly</p>
          </div>
        </div>

        <div style={{ padding: 20, maxWidth: 500, margin: '0 auto' }}>
          <div style={{ background: C.grad3, borderRadius: 16, padding: 20, marginBottom: 24 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, opacity: 0.9, marginBottom: 8 }}>
              <Wallet size={16} />
              <span style={{ fontSize: 13 }}>Available Balance</span>
            </div>
            <p style={{ fontSize: 28, fontWeight: 800, margin: 0 }}>{formatNaira(balance)}</p>
          </div>

          <div style={{ position: 'relative', marginBottom: 20 }}>
            <Search style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: C.textMuted }} size={20} />
            <input
              type="text"
              placeholder="Search betting platform..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{ width: '100%', background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 12, padding: '14px 14px 14px 48px', color: C.text, fontSize: 14, boxSizing: 'border-box' }}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
            {filteredProviders.map((p) => (
              <button
                key={p.id}
                onClick={() => { setSelectedProvider(p); setStep(2); }}
                style={{ background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 14, padding: 16, textAlign: 'center', cursor: 'pointer' }}
              >
                <div style={{ fontSize: 28, marginBottom: 8 }}>{p.logo}</div>
                <p style={{ fontSize: 12, fontWeight: 500, color: C.text, margin: 0 }}>{p.name}</p>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // STEP 2: Enter Details
  if (step === 2 && selectedProvider) {
    return (
      <div style={{ minHeight: '100vh', background: C.bg, color: C.text }}>
        <div style={{ background: C.bgCard, borderBottom: `1px solid ${C.border}`, padding: 16, display: 'flex', alignItems: 'center', gap: 16 }}>
          <button onClick={() => setStep(1)} style={{ background: 'none', border: 'none', color: C.text, cursor: 'pointer', padding: 8 }}>
            <ArrowLeft size={24} />
          </button>
          <div>
            <h1 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>{selectedProvider.name}</h1>
            <p style={{ color: C.textMuted, fontSize: 13, margin: 0 }}>Enter account details</p>
          </div>
        </div>

        <div style={{ padding: 20, maxWidth: 500, margin: '0 auto' }}>
          <div style={{ background: C.bgCard, borderRadius: 14, padding: 16, display: 'flex', alignItems: 'center', gap: 14, marginBottom: 20 }}>
            <div style={{ fontSize: 32 }}>{selectedProvider.logo}</div>
            <div>
              <p style={{ fontWeight: 700, fontSize: 16, margin: 0 }}>{selectedProvider.name}</p>
              <p style={{ color: C.textMuted, fontSize: 13, margin: 0 }}>Betting Account Funding</p>
            </div>
          </div>

          <div style={{ marginBottom: 16 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, color: C.textMuted, fontSize: 13, marginBottom: 8 }}>
              <User size={16} /> User ID / Account ID
            </label>
            <div style={{ display: 'flex', gap: 10 }}>
              <input
                type="text"
                placeholder={`Enter your ${selectedProvider.name} User ID`}
                value={userId}
                onChange={(e) => { setUserId(e.target.value); setVerifiedAccount(null); setVerifyError(''); }}
                style={{ flex: 1, background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 12, padding: 14, color: C.text, fontSize: 14 }}
              />
              <button
                onClick={handleVerify}
                disabled={verifying || !userId.trim()}
                style={{ background: C.primary, border: 'none', borderRadius: 12, padding: '14px 20px', color: '#fff', fontWeight: 600, cursor: 'pointer', opacity: verifying || !userId.trim() ? 0.6 : 1 }}
              >
                {verifying ? '...' : 'Verify'}
              </button>
            </div>
          </div>

          {verifyError && (
            <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 12, padding: 14, marginBottom: 16, display: 'flex', alignItems: 'center', gap: 10 }}>
              <AlertCircle size={18} color="#ef4444" />
              <span style={{ color: '#ef4444', fontSize: 13 }}>{verifyError}</span>
            </div>
          )}

          {verifiedAccount && (
            <div style={{ background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.3)', borderRadius: 12, padding: 16, marginBottom: 20 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: C.success, marginBottom: 8 }}>
                <CheckCircle size={18} />
                <span style={{ fontWeight: 600 }}>Account Verified!</span>
              </div>
              <p style={{ color: C.text, fontWeight: 600, margin: 0 }}>{verifiedAccount.customer}</p>
              <p style={{ color: C.textMuted, fontSize: 13, margin: '4px 0 0' }}>ID: {verifiedAccount.userId}</p>
            </div>
          )}

          {verifiedAccount && (
            <>
              <div style={{ marginBottom: 16 }}>
                <label style={{ color: C.textMuted, fontSize: 13, marginBottom: 8, display: 'block' }}>Amount (min ₦100)</label>
                <input
                  type="number"
                  placeholder="Enter amount"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  style={{ width: '100%', background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 12, padding: 14, color: C.text, fontSize: 14, boxSizing: 'border-box' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginBottom: 20 }}>
                {QUICK_AMOUNTS.map((amt) => (
                  <button
                    key={amt}
                    onClick={() => setAmount(amt.toString())}
                    style={{ padding: 12, borderRadius: 10, fontWeight: 600, cursor: 'pointer', border: 'none', background: amount === amt.toString() ? C.primary : C.bgCard, color: amount === amt.toString() ? '#fff' : C.textSec }}
                  >
                    {formatNaira(amt)}
                  </button>
                ))}
              </div>

              {amount && parseFloat(amount) >= 100 && (
                <div style={{ background: C.bgCard, borderRadius: 14, padding: 16, marginBottom: 20 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                    <span style={{ color: C.textMuted }}>Amount</span>
                    <span>{formatNaira(parseFloat(amount))}</span>
                  </div>
                  {markup > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                      <span style={{ color: C.textMuted }}>Fee ({markup}%)</span>
                      <span>{formatNaira(Math.ceil(parseFloat(amount) * markup / 100))}</span>
                    </div>
                  )}
                  <div style={{ borderTop: `1px solid ${C.border}`, paddingTop: 12, display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                    <span>Total</span>
                    <span style={{ color: C.primary }}>{formatNaira(calculateTotal())}</span>
                  </div>
                </div>
              )}

              {fundingError && (
                <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 12, padding: 14, marginBottom: 16 }}>
                  <span style={{ color: '#ef4444', fontSize: 13 }}>{fundingError}</span>
                </div>
              )}

              <button
                onClick={() => setStep(3)}
                disabled={!amount || parseFloat(amount) < 100 || calculateTotal() > balance}
                style={{ width: '100%', background: C.grad1, border: 'none', borderRadius: 14, padding: 16, color: '#fff', fontWeight: 700, cursor: 'pointer', opacity: !amount || parseFloat(amount) < 100 ? 0.6 : 1 }}
              >
                {calculateTotal() > balance ? 'Insufficient Balance' : 'Continue'}
              </button>
            </>
          )}
        </div>
      </div>
    );
  }

  // STEP 3: Confirm
  if (step === 3) {
    return (
      <div style={{ minHeight: '100vh', background: C.bg, color: C.text }}>
        <div style={{ background: C.bgCard, borderBottom: `1px solid ${C.border}`, padding: 16, display: 'flex', alignItems: 'center', gap: 16 }}>
          <button onClick={() => setStep(2)} style={{ background: 'none', border: 'none', color: C.text, cursor: 'pointer', padding: 8 }}>
            <ArrowLeft size={24} />
          </button>
          <h1 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>Confirm Transaction</h1>
        </div>

        <div style={{ padding: 20, maxWidth: 500, margin: '0 auto' }}>
          <div style={{ background: C.bgCard, borderRadius: 16, padding: 24, textAlign: 'center', marginBottom: 20 }}>
            <div style={{ fontSize: 40, marginBottom: 12 }}>{selectedProvider.logo}</div>
            <h2 style={{ fontSize: 20, fontWeight: 700, margin: '0 0 6px' }}>Confirm Funding</h2>
            <p style={{ color: C.textMuted, fontSize: 13, margin: 0 }}>Review your transaction details</p>
          </div>

          <div style={{ background: C.bgCard, borderRadius: 14, padding: 16, marginBottom: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 0', borderBottom: `1px solid ${C.borderLight}` }}>
              <span style={{ color: C.textMuted }}>Platform</span>
              <span style={{ fontWeight: 500 }}>{selectedProvider.name}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 0', borderBottom: `1px solid ${C.borderLight}` }}>
              <span style={{ color: C.textMuted }}>Account</span>
              <span style={{ fontWeight: 500 }}>{verifiedAccount?.customer}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 0', borderBottom: `1px solid ${C.borderLight}` }}>
              <span style={{ color: C.textMuted }}>User ID</span>
              <span style={{ fontWeight: 500 }}>{userId}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 0', borderBottom: `1px solid ${C.borderLight}` }}>
              <span style={{ color: C.textMuted }}>Amount</span>
              <span style={{ fontWeight: 500 }}>{formatNaira(parseFloat(amount))}</span>
            </div>
            {markup > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 0', borderBottom: `1px solid ${C.borderLight}` }}>
                <span style={{ color: C.textMuted }}>Service Fee ({markup}%)</span>
                <span style={{ fontWeight: 500 }}>{formatNaira(Math.ceil(parseFloat(amount) * markup / 100))}</span>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 0', fontWeight: 700, fontSize: 18 }}>
              <span>Total</span>
              <span style={{ color: C.primary }}>{formatNaira(calculateTotal())}</span>
            </div>
          </div>

          {fundingError && (
            <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 12, padding: 14, marginBottom: 16 }}>
              <span style={{ color: '#ef4444', fontSize: 13 }}>{fundingError}</span>
            </div>
          )}

          <div style={{ display: 'flex', gap: 12 }}>
            <button onClick={() => setStep(2)} style={{ flex: 1, background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 14, padding: 16, color: C.text, fontWeight: 700, cursor: 'pointer' }}>
              Back
            </button>
            <button onClick={handleFund} disabled={funding} style={{ flex: 1, background: C.success, border: 'none', borderRadius: 14, padding: 16, color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
              {funding ? 'Processing...' : 'Confirm & Fund'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // STEP 4: Success
  if (step === 4 && fundingResult) {
    return (
      <div style={{ minHeight: '100vh', background: C.bg, color: C.text }}>
        <div style={{ padding: 20, maxWidth: 500, margin: '0 auto', paddingTop: 40 }}>
          <div style={{ background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.3)', borderRadius: 16, padding: 32, textAlign: 'center', marginBottom: 20 }}>
            <div style={{ width: 64, height: 64, background: C.success, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
              <CheckCircle size={32} color="#fff" />
            </div>
            <h2 style={{ fontSize: 22, fontWeight: 700, color: C.success, margin: '0 0 8px' }}>Funding Successful!</h2>
            <p style={{ color: C.textSec, margin: 0 }}>{fundingResult.message}</p>
          </div>

          <div style={{ background: C.bgCard, borderRadius: 14, padding: 16, marginBottom: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 0', borderBottom: `1px solid ${C.borderLight}` }}>
              <span style={{ color: C.textMuted }}>Reference</span>
              <span style={{ fontFamily: 'monospace', fontSize: 12 }}>{fundingResult.reference}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 0', borderBottom: `1px solid ${C.borderLight}` }}>
              <span style={{ color: C.textMuted }}>Platform</span>
              <span>{fundingResult.provider}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 0', borderBottom: `1px solid ${C.borderLight}` }}>
              <span style={{ color: C.textMuted }}>User ID</span>
              <span>{fundingResult.userid}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 0', borderBottom: `1px solid ${C.borderLight}` }}>
              <span style={{ color: C.textMuted }}>Amount Funded</span>
              <span style={{ color: C.success, fontWeight: 700 }}>{formatNaira(fundingResult.amount)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 0' }}>
              <span style={{ color: C.textMuted }}>New Balance</span>
              <span style={{ fontWeight: 700 }}>{formatNaira(fundingResult.newBalance)}</span>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 12 }}>
            <button onClick={reset} style={{ flex: 1, background: C.grad1, border: 'none', borderRadius: 14, padding: 16, color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
              Fund Another
            </button>
            <button onClick={() => navigate('/dashboard')} style={{ flex: 1, background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 14, padding: 16, color: C.text, fontWeight: 700, cursor: 'pointer' }}>
              Go Home
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Fallback
  return (
    <div style={{ minHeight: '100vh', background: C.bg, color: C.text, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <p>Loading...</p>
    </div>
  );
}
