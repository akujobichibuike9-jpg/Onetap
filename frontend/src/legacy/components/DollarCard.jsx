import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../api';
import { C, formatNaira, useUser } from '../shared';
import { BottomNav } from '../pages/Dashboard';
import { 
  ArrowLeft, Eye, EyeOff, Plus, Snowflake, Flame, 
  CreditCard, ChevronRight, Globe, Loader, Check, X,
  ArrowDownLeft, ArrowUpRight
} from 'lucide-react';

// Styles matching OneTap design system
const dollarCardStyles = `
  .dollar-card {
    position: relative;
    overflow: hidden;
    border-radius: 24px;
    padding: 24px;
    min-height: 220px;
  }
  .dollar-card::before {
    content: '';
    position: absolute;
    top: -50%;
    right: -50%;
    width: 100%;
    height: 100%;
    background: radial-gradient(circle, rgba(255,255,255,0.1) 0%, transparent 70%);
    pointer-events: none;
  }
  .pattern-overlay {
    position: absolute;
    inset: 0;
    opacity: 0.1;
    pointer-events: none;
  }
  .chuba-ego {
    position: absolute;
    bottom: 16px;
    right: 16px;
    padding: 6px 14px;
    border-radius: 20px;
    background: rgba(255,255,255,0.1);
    backdrop-filter: blur(10px);
    border: 1px solid rgba(255,255,255,0.2);
    font-size: 11px;
    color: rgba(255,255,255,0.7);
    letter-spacing: 1px;
  }
  .card-action-btn {
    flex: 1;
    padding: 14px 12px;
    border-radius: 14px;
    background: rgba(255,255,255,0.08);
    border: 1px solid rgba(255,255,255,0.1);
    color: #fff;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    font-size: 13px;
    font-weight: 500;
    transition: all 0.2s ease;
  }
  .card-action-btn:hover {
    background: rgba(255,255,255,0.12);
  }
  .design-btn {
    width: 48px;
    height: 32px;
    border-radius: 10px;
    border: 2px solid transparent;
    cursor: pointer;
    transition: all 0.2s ease;
  }
  .design-btn.active {
    border-color: #8B5CF6;
    transform: scale(1.05);
  }
  .tx-item-dollar {
    background: rgba(255, 255, 255, 0.03);
    border: 1px solid rgba(255, 255, 255, 0.06);
    border-radius: 14px;
    padding: 14px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    cursor: pointer;
    transition: all 0.2s ease;
  }
  .tx-item-dollar:hover {
    background: rgba(255, 255, 255, 0.06);
  }
  .frozen-overlay {
    position: absolute;
    inset: 0;
    background: rgba(0,0,0,0.6);
    backdrop-filter: blur(4px);
    border-radius: 24px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    z-index: 10;
  }
  .swipe-dots {
    display: flex;
    justify-content: center;
    gap: 8px;
    margin-bottom: 16px;
  }
  .swipe-dot {
    height: 6px;
    border-radius: 3px;
    transition: all 0.3s ease;
    cursor: pointer;
  }
  .fund-modal {
    position: fixed;
    inset: 0;
    background: rgba(0,0,0,0.8);
    backdrop-filter: blur(8px);
    z-index: 100;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
  }
  .fund-modal-content {
    background: #13131A;
    border-radius: 24px;
    width: 100%;
    max-width: 400px;
    border: 1px solid rgba(255,255,255,0.08);
    animation: slideUp 0.3s ease;
  }
  @keyframes slideUp {
    from { transform: translateY(20px); opacity: 0; }
    to { transform: translateY(0); opacity: 1; }
  }
  @keyframes pulse {
    0%, 100% { opacity: 0.5; }
    50% { opacity: 1; }
  }
  @keyframes spin {
    from { transform: rotate(0deg); }
    to { transform: rotate(360deg); }
  }
`;

// Card design configurations
const CARD_DESIGNS = {
  okuEgo: {
    name: 'Ọkpụ Ego',
    subtitle: 'Crown of Wealth',
    gradient: 'linear-gradient(135deg, #1a0533 0%, #4a1c6b 30%, #2d1f4f 60%, #8b5cf6 100%)',
    pattern: 'uli'
  },
  nsibidi: {
    name: 'Nsibidi',
    subtitle: 'Ancient Script',
    gradient: 'linear-gradient(135deg, #0f0f0f 0%, #1a1a2e 40%, #16213e 100%)',
    pattern: 'nsibidi'
  },
  afroGlow: {
    name: 'Afro Glow',
    subtitle: 'Modern Africa',
    gradient: 'linear-gradient(135deg, #ff006e 0%, #8338ec 50%, #3a86ff 100%)',
    pattern: 'kente'
  },
  naijaDark: {
    name: 'Naịjá Black',
    subtitle: 'Giant of Africa',
    gradient: 'linear-gradient(135deg, #0a0a0a 0%, #1a1a1a 50%, #008751 100%)',
    pattern: 'adire'
  }
};

// Pattern SVGs
const PatternOverlay = ({ type }) => {
  const patterns = {
    uli: (
      <svg className="pattern-overlay" viewBox="0 0 100 100" style={{ width: '100%', height: '100%' }}>
        <defs>
          <pattern id="uli" patternUnits="userSpaceOnUse" width="25" height="25">
            <circle cx="12.5" cy="12.5" r="8" fill="none" stroke="#ffd700" strokeWidth="0.5"/>
            <path d="M12.5 4.5 Q20 12.5 12.5 20.5 Q5 12.5 12.5 4.5" fill="none" stroke="#ffd700" strokeWidth="0.5"/>
            <circle cx="12.5" cy="12.5" r="2" fill="#ffd700" opacity="0.5"/>
          </pattern>
        </defs>
        <rect width="100" height="100" fill="url(#uli)"/>
      </svg>
    ),
    nsibidi: (
      <svg className="pattern-overlay" viewBox="0 0 100 100" style={{ width: '100%', height: '100%' }}>
        <defs>
          <pattern id="nsibidi" patternUnits="userSpaceOnUse" width="30" height="30">
            <path d="M15 5 L15 25 M10 10 L20 10 M10 20 L20 20" stroke="#00d4aa" strokeWidth="1" fill="none"/>
            <circle cx="15" cy="15" r="3" fill="none" stroke="#00d4aa" strokeWidth="0.5"/>
          </pattern>
        </defs>
        <rect width="100" height="100" fill="url(#nsibidi)"/>
      </svg>
    ),
    kente: (
      <svg className="pattern-overlay" viewBox="0 0 100 100" style={{ width: '100%', height: '100%' }}>
        <defs>
          <pattern id="kente" patternUnits="userSpaceOnUse" width="20" height="20">
            <rect x="0" y="0" width="10" height="10" fill="#ffd700" opacity="0.3"/>
            <rect x="10" y="10" width="10" height="10" fill="#ff006e" opacity="0.3"/>
          </pattern>
        </defs>
        <rect width="100" height="100" fill="url(#kente)"/>
      </svg>
    ),
    adire: (
      <svg className="pattern-overlay" viewBox="0 0 100 100" style={{ width: '100%', height: '100%' }}>
        <defs>
          <pattern id="adire" patternUnits="userSpaceOnUse" width="20" height="20">
            <circle cx="10" cy="10" r="4" fill="none" stroke="#008751" strokeWidth="1"/>
            <circle cx="10" cy="10" r="8" fill="none" stroke="#008751" strokeWidth="0.5"/>
          </pattern>
        </defs>
        <rect width="100" height="100" fill="url(#adire)"/>
      </svg>
    )
  };
  return patterns[type] || null;
};

// Fund Modal Component
const FundModal = ({ onClose, card, userBalance, exchangeRate, onSuccess }) => {
  const [amount, setAmount] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const amountUSD = parseFloat(amount) || 0;
  const amountNGN = Math.round(amountUSD * exchangeRate * 1.025);
  const feeNGN = Math.round(amountNGN * 0.01);
  const totalNGN = amountNGN + feeNGN;

  const handleFund = async () => {
    if (!amount || amountUSD <= 0) {
      setError('Enter a valid amount');
      return;
    }
    if (totalNGN > userBalance) {
      setError('Insufficient wallet balance');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const res = await api.post(`/cards/${card.id}/fund`, { amountUSD });
      if (res.data.success) {
        onSuccess(res.data);
        onClose();
      }
    } catch (e) {
      setError(e.response?.data?.error || 'Funding failed');
    }
    setLoading(false);
  };

  return (
    <div className="fund-modal" onClick={onClose}>
      <div className="fund-modal-content" onClick={e => e.stopPropagation()}>
        <div style={{ padding: 20, borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>Fund Dollar Card</h2>
            <button onClick={onClose} style={{ background: 'rgba(255,255,255,0.05)', border: 'none', borderRadius: 10, width: 36, height: 36, cursor: 'pointer', color: 'rgba(255,255,255,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <X size={18} />
            </button>
          </div>
        </div>

        <div style={{ padding: 20 }}>
          <p style={{ color: 'rgba(255,255,255,0.6)', fontSize: 14, marginBottom: 20 }}>
            Convert Naira to USD at live rate
          </p>

          <div style={{ marginBottom: 16 }}>
            <label style={{ fontSize: 13, color: 'rgba(255,255,255,0.5)', marginBottom: 8, display: 'block' }}>
              Amount (USD)
            </label>
            <div style={{ position: 'relative' }}>
              <span style={{ position: 'absolute', left: 16, top: '50%', transform: 'translateY(-50%)', color: 'rgba(255,255,255,0.5)', fontSize: 24, fontWeight: 600 }}>$</span>
              <input
                type="number"
                value={amount}
                onChange={e => { setAmount(e.target.value); setError(''); }}
                placeholder="0.00"
                style={{
                  width: '100%',
                  padding: '16px 16px 16px 44px',
                  borderRadius: 14,
                  background: 'rgba(255,255,255,0.05)',
                  border: '1px solid rgba(255,255,255,0.1)',
                  color: '#fff',
                  fontSize: 24,
                  fontWeight: 700,
                  outline: 'none',
                  boxSizing: 'border-box'
                }}
              />
            </div>
          </div>

          <div style={{ background: 'rgba(255,255,255,0.03)', borderRadius: 14, padding: 16, marginBottom: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
              <span style={{ color: 'rgba(255,255,255,0.5)', fontSize: 13 }}>Exchange Rate</span>
              <span style={{ color: '#fff', fontSize: 13 }}>$1 = ₦{exchangeRate.toLocaleString()}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
              <span style={{ color: 'rgba(255,255,255,0.5)', fontSize: 13 }}>Amount</span>
              <span style={{ color: '#fff', fontSize: 13 }}>₦{amountNGN.toLocaleString()}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
              <span style={{ color: 'rgba(255,255,255,0.5)', fontSize: 13 }}>Fee (1%)</span>
              <span style={{ color: '#fff', fontSize: 13 }}>₦{feeNGN.toLocaleString()}</span>
            </div>
            <div style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: 10, display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: '#fff', fontSize: 14, fontWeight: 600 }}>Total</span>
              <span style={{ color: totalNGN > userBalance ? '#EF4444' : '#10B981', fontSize: 14, fontWeight: 700 }}>
                ₦{totalNGN.toLocaleString()}
              </span>
            </div>
          </div>

          <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)', marginBottom: 16 }}>
            Wallet Balance: {formatNaira(userBalance)}
          </p>

          {error && <p style={{ color: '#EF4444', fontSize: 13, marginBottom: 16 }}>{error}</p>}

          <div style={{ display: 'flex', gap: 12 }}>
            <button
              onClick={onClose}
              style={{
                flex: 1,
                padding: 16,
                borderRadius: 14,
                background: 'rgba(255,255,255,0.05)',
                border: '1px solid rgba(255,255,255,0.1)',
                color: '#fff',
                fontSize: 15,
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              Cancel
            </button>
            <button
              onClick={handleFund}
              disabled={loading || totalNGN > userBalance || !amount}
              style={{
                flex: 2,
                padding: 16,
                borderRadius: 14,
                background: (amount && totalNGN <= userBalance) ? 'linear-gradient(135deg, #8B5CF6, #6366F1)' : 'rgba(255,255,255,0.05)',
                border: 'none',
                color: '#fff',
                fontSize: 15,
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                opacity: loading ? 0.7 : 1
              }}
            >
              {loading ? <><Loader size={18} style={{ animation: 'spin 1s linear infinite' }} /> Processing...</> : 'Fund Card'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// Main DollarCard Component
export default function DollarCard() {
  const { user, refreshUser } = useUser();
  const navigate = useNavigate();

  const [activeView, setActiveView] = useState('naira');
  const [card, setCard] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showDetails, setShowDetails] = useState(false);
  const [selectedDesign, setSelectedDesign] = useState('okuEgo');
  const [showFundModal, setShowFundModal] = useState(false);
  const [exchangeRate, setExchangeRate] = useState(1600);
  const [creatingCard, setCreatingCard] = useState(false);

  const touchStartX = useRef(0);

  // Inject styles
  useEffect(() => {
    const styleId = 'dollar-card-styles';
    if (!document.getElementById(styleId)) {
      const styleSheet = document.createElement('style');
      styleSheet.id = styleId;
      styleSheet.textContent = dollarCardStyles;
      document.head.appendChild(styleSheet);
    }
  }, []);

  // Load data
  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const [cardsRes, rateRes] = await Promise.all([
        api.get('/cards'),
        api.get('/cards/fx-rate')
      ]);

      if (cardsRes.data.cards?.length > 0) {
        const userCard = cardsRes.data.cards[0];
        setCard(userCard);
        setSelectedDesign(userCard.card_design || 'okuEgo');

        const txRes = await api.get(`/cards/${userCard.id}/transactions`);
        setTransactions(txRes.data.transactions || []);
      }

      setExchangeRate(rateRes.data.rate || 1600);
    } catch (e) {
      console.error('Load error:', e);
    }
    setLoading(false);
  };

  const createCard = async () => {
    setCreatingCard(true);
    try {
      const res = await api.post('/cards/create', { design: selectedDesign });
      if (res.data.success) {
        await loadData();
        await refreshUser();
        setActiveView('dollar');
      }
    } catch (e) {
      alert(e.response?.data?.error || 'Failed to create card');
    }
    setCreatingCard(false);
  };

  const toggleFreeze = async () => {
    if (!card) return;
    try {
      const res = await api.post(`/cards/${card.id}/freeze`);
      setCard(prev => ({ ...prev, is_frozen: res.data.isFrozen }));
    } catch (e) {
      alert('Failed to update card');
    }
  };

  const updateDesign = async (design) => {
    setSelectedDesign(design);
    if (card) {
      try {
        await api.post(`/cards/${card.id}/design`, { design });
      } catch (e) {
        console.error('Design update error:', e);
      }
    }
  };

  const handleTouchStart = (e) => {
    touchStartX.current = e.touches[0].clientX;
  };

  const handleTouchEnd = (e) => {
    const diff = touchStartX.current - e.changedTouches[0].clientX;
    if (Math.abs(diff) > 50) {
      if (diff > 0 && activeView === 'naira') setActiveView('dollar');
      else if (diff < 0 && activeView === 'dollar') setActiveView('naira');
    }
  };

  const currentDesign = CARD_DESIGNS[selectedDesign];

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', background: '#0A0A0F', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Loader size={32} color="#8B5CF6" style={{ animation: 'spin 1s linear infinite' }} />
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', background: '#0A0A0F', color: '#fff', paddingBottom: 100 }}>
      <div style={{ maxWidth: 500, margin: '0 auto' }}>

        {/* Header */}
        <div style={{ padding: '20px 20px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 4 }}>Wallet</h1>
            <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 13 }}>
              {activeView === 'naira' ? 'Nigerian Naira' : 'US Dollar'}
            </p>
          </div>
          <div style={{ 
            width: 44, height: 44, borderRadius: '50%', 
            background: 'linear-gradient(135deg, #8B5CF6, #6366F1)', 
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 14, fontWeight: 700, border: '2px solid rgba(139,92,246,0.3)'
          }}>
            {user?.name?.charAt(0)?.toUpperCase() || 'U'}
          </div>
        </div>

        {/* Swipe Dots */}
        <div className="swipe-dots">
          <div 
            className="swipe-dot" 
            style={{ width: activeView === 'naira' ? 24 : 8, background: activeView === 'naira' ? '#8B5CF6' : '#444' }}
            onClick={() => setActiveView('naira')}
          />
          <div 
            className="swipe-dot" 
            style={{ width: activeView === 'dollar' ? 24 : 8, background: activeView === 'dollar' ? '#10B981' : '#444' }}
            onClick={() => setActiveView('dollar')}
          />
        </div>

        {/* Swipeable Container */}
        <div onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd} style={{ overflow: 'hidden' }}>
          <div style={{ 
            display: 'flex', 
            transition: 'transform 0.4s ease-out',
            transform: `translateX(${activeView === 'naira' ? '0' : '-100'}%)`
          }}>
            
            {/* NGN Wallet View */}
            <div style={{ minWidth: '100%', padding: '0 20px', boxSizing: 'border-box' }}>
              <div style={{ 
                background: 'linear-gradient(135deg, #8B5CF6 0%, #7C3AED 50%, #6D28D9 100%)',
                borderRadius: 24, padding: 24,
                boxShadow: '0 8px 40px rgba(139,92,246,0.25)',
                position: 'relative', overflow: 'hidden'
              }}>
                <div style={{ content: '', position: 'absolute', top: '-50%', right: '-50%', width: '100%', height: '100%', background: 'radial-gradient(circle, rgba(255,255,255,0.15) 0%, transparent 70%)', pointerEvents: 'none' }} />
                <p style={{ color: 'rgba(255,255,255,0.8)', fontSize: 14, marginBottom: 8, position: 'relative', zIndex: 1 }}>Total Balance</p>
                <h1 style={{ fontSize: 36, fontWeight: 800, marginBottom: 24, letterSpacing: '-1px', position: 'relative', zIndex: 1 }}>
                  {formatNaira(user?.balance)}
                </h1>

                <div style={{ display: 'flex', gap: 10, position: 'relative', zIndex: 1 }}>
                  <button onClick={() => navigate('/fund-wallet')} style={{
                    flex: 1, padding: '14px 12px', borderRadius: 14,
                    background: 'rgba(255,255,255,0.15)', backdropFilter: 'blur(10px)',
                    border: '1px solid rgba(255,255,255,0.2)', color: '#fff', cursor: 'pointer',
                    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6
                  }}>
                    <Plus size={20} />
                    <span style={{ fontSize: 11, fontWeight: 500 }}>Add Money</span>
                  </button>
                  <button onClick={() => navigate('/dashboard')} style={{
                    flex: 1, padding: '14px 12px', borderRadius: 14,
                    background: 'rgba(255,255,255,0.15)', backdropFilter: 'blur(10px)',
                    border: '1px solid rgba(255,255,255,0.2)', color: '#fff', cursor: 'pointer',
                    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6
                  }}>
                    <ArrowUpRight size={20} />
                    <span style={{ fontSize: 11, fontWeight: 500 }}>Transfer</span>
                  </button>
                </div>
              </div>
              <p style={{ textAlign: 'center', color: 'rgba(255,255,255,0.4)', fontSize: 13, marginTop: 16, animation: 'pulse 2s infinite' }}>
                ← Swipe for Dollar Card →
              </p>
            </div>

            {/* USD Card View */}
            <div style={{ minWidth: '100%', padding: '0 20px', boxSizing: 'border-box' }}>
              
              {!card ? (
                <div style={{ 
                  background: 'rgba(255,255,255,0.03)', 
                  border: '2px dashed rgba(139,92,246,0.3)',
                  borderRadius: 24, padding: 32, textAlign: 'center'
                }}>
                  <div style={{ width: 80, height: 80, borderRadius: '50%', background: 'rgba(139,92,246,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px' }}>
                    <CreditCard size={36} color="#8B5CF6" />
                  </div>
                  <h3 style={{ fontSize: 20, fontWeight: 700, marginBottom: 8 }}>Get Your Dollar Card</h3>
                  <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 14, marginBottom: 24, lineHeight: 1.5 }}>
                    Create a virtual USD card to pay for Netflix, Spotify, Amazon and more. Card creation costs ₦500.
                  </p>
                  <button onClick={createCard} disabled={creatingCard || (user?.balance || 0) < 500} style={{
                    width: '100%', padding: 16, borderRadius: 14,
                    background: (user?.balance || 0) >= 500 ? 'linear-gradient(135deg, #8B5CF6, #6366F1)' : 'rgba(255,255,255,0.05)',
                    border: 'none', color: '#fff', fontSize: 15, fontWeight: 600, cursor: 'pointer',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8
                  }}>
                    {creatingCard ? <><Loader size={18} style={{ animation: 'spin 1s linear infinite' }} /> Creating...</> : <><CreditCard size={18} /> Create Dollar Card — ₦500</>}
                  </button>
                  {(user?.balance || 0) < 500 && (
                    <p style={{ color: '#EF4444', fontSize: 12, marginTop: 12 }}>
                      Insufficient balance. Add ₦{500 - (user?.balance || 0)} to create card.
                    </p>
                  )}
                </div>
              ) : (
                <>
                  <div className="dollar-card" style={{ background: currentDesign.gradient, position: 'relative' }}>
                    <PatternOverlay type={currentDesign.pattern} />
                    {card.is_frozen && (
                      <div className="frozen-overlay">
                        <Snowflake size={48} color="#3B82F6" style={{ marginBottom: 12 }} />
                        <p style={{ fontWeight: 600, fontSize: 16 }}>Card Frozen</p>
                      </div>
                    )}
                    <div style={{ position: 'relative', zIndex: 1 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <div style={{ width: 32, height: 32, borderRadius: '50%', background: 'rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <Globe size={16} />
                          </div>
                          <span style={{ color: 'rgba(255,255,255,0.8)', fontSize: 13 }}>USD</span>
                        </div>
                        <span style={{ fontSize: 16, fontWeight: 700, letterSpacing: 2 }}>VISA</span>
                      </div>
                      <p style={{ color: 'rgba(255,255,255,0.6)', fontSize: 12, marginBottom: 4 }}>Dollar Balance</p>
                      <h2 style={{ fontSize: 32, fontWeight: 800, marginBottom: 16, textShadow: '0 2px 8px rgba(0,0,0,0.3)' }}>
                        ${parseFloat(card.balance_usd || 0).toFixed(2)}
                      </h2>
                      <p style={{ fontSize: 16, letterSpacing: 3, fontFamily: 'monospace', marginBottom: 16, color: 'rgba(255,255,255,0.9)' }}>
                        {showDetails ? `4242 8534 9012 ${card.last_four}` : `•••• •••• •••• ${card.last_four}`}
                      </p>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <div>
                          <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 10 }}>CARDHOLDER</p>
                          <p style={{ fontSize: 12, fontWeight: 500 }}>{user?.name?.toUpperCase() || 'CARD HOLDER'}</p>
                        </div>
                        <div>
                          <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 10 }}>EXPIRES</p>
                          <p style={{ fontSize: 12, fontWeight: 500 }}>{showDetails ? `${card.expiry_month}/${card.expiry_year}` : '••/••'}</p>
                        </div>
                        <div>
                          <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 10 }}>CVV</p>
                          <p style={{ fontSize: 12, fontWeight: 500 }}>{showDetails ? '847' : '•••'}</p>
                        </div>
                      </div>
                    </div>
                    <div className="chuba-ego">✨ Chuba Ego ✨</div>
                  </div>

                  <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
                    <button className="card-action-btn" onClick={() => setShowDetails(!showDetails)}>
                      {showDetails ? <EyeOff size={16} /> : <Eye size={16} />}
                      <span>Details</span>
                    </button>
                    <button className="card-action-btn" onClick={() => setShowFundModal(true)} style={{ background: 'linear-gradient(135deg, #8B5CF6, #6366F1)', border: 'none' }}>
                      <Plus size={16} />
                      <span>Fund</span>
                    </button>
                    <button className="card-action-btn" onClick={toggleFreeze}>
                      {card.is_frozen ? <Flame size={16} color="#F59E0B" /> : <Snowflake size={16} color="#3B82F6" />}
                      <span>{card.is_frozen ? 'Unfreeze' : 'Freeze'}</span>
                    </button>
                  </div>

                  <div style={{ marginTop: 24 }}>
                    <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 12, marginBottom: 10 }}>Card Design</p>
                    <div style={{ display: 'flex', gap: 10 }}>
                      {Object.entries(CARD_DESIGNS).map(([key, design]) => (
                        <button key={key} className={`design-btn ${selectedDesign === key ? 'active' : ''}`} style={{ background: design.gradient }} onClick={() => updateDesign(key)} />
                      ))}
                    </div>
                    <p style={{ color: '#fff', fontSize: 13, marginTop: 10 }}>
                      {currentDesign.name} <span style={{ color: 'rgba(255,255,255,0.4)' }}>• {currentDesign.subtitle}</span>
                    </p>
                  </div>

                  <div style={{ marginTop: 24 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                      <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.5 }}>Transactions</p>
                      <button style={{ background: 'none', border: 'none', color: '#8B5CF6', fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}>
                        See all <ChevronRight size={16} />
                      </button>
                    </div>
                    {transactions.length === 0 ? (
                      <div style={{ textAlign: 'center', padding: 32, background: 'rgba(255,255,255,0.02)', borderRadius: 16 }}>
                        <CreditCard size={32} style={{ opacity: 0.3, marginBottom: 12 }} />
                        <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: 14 }}>No transactions yet</p>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {transactions.slice(0, 5).map(tx => (
                          <div key={tx.id} className="tx-item-dollar">
                            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                              <div style={{ width: 42, height: 42, borderRadius: 12, background: tx.type === 'funding' ? 'rgba(16,185,129,0.12)' : 'rgba(139,92,246,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: tx.type === 'funding' ? '#10B981' : '#8B5CF6' }}>
                                {tx.type === 'funding' ? <ArrowDownLeft size={18} /> : <ArrowUpRight size={18} />}
                              </div>
                              <div>
                                <p style={{ fontWeight: 500, fontSize: 14, marginBottom: 2 }}>{tx.merchant_name || tx.description?.slice(0, 20) || 'Transaction'}</p>
                                <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: 12 }}>{new Date(tx.created_at).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' })}</p>
                              </div>
                            </div>
                            <span style={{ fontWeight: 700, fontSize: 14, color: tx.type === 'funding' ? '#10B981' : '#fff' }}>
                              {tx.type === 'funding' ? '+' : '-'}${Math.abs(tx.amount_usd).toFixed(2)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Bottom Toggle */}
        <div style={{ position: 'fixed', bottom: 80, left: '50%', transform: 'translateX(-50%)', display: 'flex', gap: 12, padding: 6, background: 'rgba(15,15,20,0.9)', borderRadius: 30, border: '1px solid rgba(255,255,255,0.08)', backdropFilter: 'blur(20px)' }}>
          <button onClick={() => setActiveView('naira')} style={{ padding: '12px 20px', borderRadius: 20, border: 'none', background: activeView === 'naira' ? '#8B5CF6' : 'transparent', color: activeView === 'naira' ? '#fff' : 'rgba(255,255,255,0.5)', fontSize: 13, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}>
            🇳🇬 Naira
          </button>
          <button onClick={() => setActiveView('dollar')} style={{ padding: '12px 20px', borderRadius: 20, border: 'none', background: activeView === 'dollar' ? '#10B981' : 'transparent', color: activeView === 'dollar' ? '#fff' : 'rgba(255,255,255,0.5)', fontSize: 13, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}>
            🇺🇸 Dollar
          </button>
        </div>
      </div>

      <BottomNav active="wallet" />

      {showFundModal && card && (
        <FundModal card={card} userBalance={user?.balance || 0} exchangeRate={exchangeRate} onClose={() => setShowFundModal(false)} onSuccess={async () => { await loadData(); await refreshUser(); }} />
      )}
    </div>
  );
}
