import { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import api from '../../api';
import { C, formatNaira, useUser, OneTapLogo } from '../shared';
import { Home, Clock, User, Phone, Wifi, Zap, Tv, Shield, Sparkles, Send, X, Plus, ChevronRight, Bell, Info, AlertTriangle, GraduationCap, Globe, Copy, Check, Eye, EyeOff, ArrowUpRight, ArrowDownLeft, CreditCard, Settings, Search, UserCheck, Loader, ArrowRight, BookOpen, Brain, RefreshCw, MessageCircle, Snowflake, Flame } from 'lucide-react';
import { Gift } from 'lucide-react';

// Liquid Glass Card Designs - Portrait orientation
const CARD_DESIGNS = {
  obsidian: { name: 'Obsidian', code: 'OBS', bg: 'linear-gradient(180deg, #1a1a2e 0%, #16213e 50%, #0f0f23 100%)', glass: 'rgba(255,255,255,0.15)', accent: '#fff' },
  emerald: { name: 'Emerald', code: 'EMD', bg: 'linear-gradient(180deg, #064e3b 0%, #047857 50%, #065f46 100%)', glass: 'rgba(255,255,255,0.2)', accent: '#10B981' },
  ruby: { name: 'Ruby', code: 'RBY', bg: 'linear-gradient(180deg, #7f1d1d 0%, #b91c1c 50%, #991b1b 100%)', glass: 'rgba(255,255,255,0.18)', accent: '#EF4444' },
  sapphire: { name: 'Sapphire', code: 'SPH', bg: 'linear-gradient(180deg, #1e3a5f 0%, #1e40af 50%, #1e3a8a 100%)', glass: 'rgba(255,255,255,0.18)', accent: '#3B82F6' },
  gold: { name: 'Gold', code: 'GLD', bg: 'linear-gradient(180deg, #78350f 0%, #b45309 50%, #92400e 100%)', glass: 'rgba(255,255,255,0.22)', accent: '#F59E0B' },
  amethyst: { name: 'Amethyst', code: 'AMT', bg: 'linear-gradient(180deg, #4c1d95 0%, #7c3aed 50%, #6d28d9 100%)', glass: 'rgba(255,255,255,0.18)', accent: '#8B5CF6' },
  rose: { name: 'Rose', code: 'RSE', bg: 'linear-gradient(180deg, #831843 0%, #db2777 50%, #be185d 100%)', glass: 'rgba(255,255,255,0.18)', accent: '#EC4899' },
  platinum: { name: 'Platinum', code: 'PLT', bg: 'linear-gradient(180deg, #374151 0%, #6b7280 50%, #4b5563 100%)', glass: 'rgba(255,255,255,0.25)', accent: '#E5E7EB' },
};

// Dollar Card Component - Portrait Liquid Glass Design
const DollarCard = ({ user, refreshUser, formatNaira }) => {
  const [card, setCard] = useState(null);
  const [settings, setSettings] = useState({ card_creation_fee: 0, card_funding_min: 500 });
  const [selectedDesign, setSelectedDesign] = useState('obsidian');
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showFundModal, setShowFundModal] = useState(false);
  const [showDetailsModal, setShowDetailsModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [funding, setFunding] = useState(false);
  const [fundAmount, setFundAmount] = useState('');
  const [fundError, setFundError] = useState('');
  const [error, setError] = useState('');
  const [hidden, setHidden] = useState(false);

  useEffect(() => { loadCardData(); }, []);

  const loadCardData = async () => {
    try {
      const [cardRes, settingsRes] = await Promise.all([
        api.get('/cards').catch(() => null),
        api.get('/cards/settings').catch(() => null)
      ]);
      if (cardRes?.data?.card) {
        setCard(cardRes.data.card);
        if (cardRes.data.card.card_design) setSelectedDesign(cardRes.data.card.card_design);
      }
      if (settingsRes?.data) setSettings(prev => ({ ...prev, ...settingsRes.data }));
    } catch (e) {
      setHidden(true);
    }
    setLoading(false);
  };

  const createCard = async () => {
    setCreating(true);
    setError('');
    try {
      const res = await api.post('/cards/create', { design: selectedDesign });
      if (res.data?.card) {
        setCard(res.data.card);
        setShowCreateModal(false);
        if (refreshUser) refreshUser();
      }
    } catch (e) {
      setError(e.response?.data?.error || 'Failed to create card');
    }
    setCreating(false);
  };

  const fundCard = async () => {
    const amount = parseFloat(fundAmount);
    const minAmount = settings.card_funding_min || 500;
    if (!amount || amount < minAmount) { setFundError('Minimum funding is ' + formatNaira(minAmount)); return; }
    if (amount > (user?.balance || 0)) { setFundError('Insufficient balance'); return; }
    setFunding(true);
    setFundError('');
    try {
      const res = await api.post('/cards/' + card.id + '/fund', { amount_ngn: amount });
      if (res.data?.card) {
        setCard(res.data.card);
        setShowFundModal(false);
        setFundAmount('');
        if (refreshUser) refreshUser();
      }
    } catch (e) {
      setFundError(e.response?.data?.error || 'Funding failed');
    }
    setFunding(false);
  };

  const toggleFreeze = async () => {
    try {
      const res = await api.post('/cards/' + card.id + '/freeze', { freeze: !card.is_frozen });
      if (res.data?.card) setCard(res.data.card);
    } catch (e) {}
  };

  const design = CARD_DESIGNS[selectedDesign] || CARD_DESIGNS.obsidian;
  if (hidden || loading) return null;
  const cardNumber = card ? `5399  XXXX  XXXX  ${card.last_four || '0000'}` : '';
  const expDate = card?.expiry || '12/28';

  return (
    <div style={{ padding: '0 20px', marginBottom: 24 }}>
      <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 12, fontWeight: 600, marginBottom: 16, textTransform: 'uppercase', letterSpacing: '1px' }}>💳 DOLLAR CARD</p>
      
      {card ? (
        <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>
          {/* Portrait Card */}
          <div onClick={() => setShowDetailsModal(true)} style={{ width: 180, height: 280, borderRadius: 20, background: design.bg, position: 'relative', overflow: 'hidden', cursor: 'pointer', boxShadow: '0 20px 60px rgba(0,0,0,0.5)', opacity: card.is_frozen ? 0.6 : 1, flexShrink: 0 }}>
            {/* Liquid Glass Effects - Enhanced */}
            <div style={{ position: 'absolute', top: '-10%', left: '-30%', width: '160%', height: '70%', background: 'radial-gradient(ellipse at center, ' + design.glass + ' 0%, transparent 60%)', transform: 'rotate(-20deg)', pointerEvents: 'none' }} />
            <div style={{ position: 'absolute', bottom: '-20%', right: '-40%', width: '140%', height: '80%', background: 'radial-gradient(ellipse at center, ' + design.glass + ' 0%, transparent 55%)', transform: 'rotate(25deg)', pointerEvents: 'none' }} />
            <div style={{ position: 'absolute', top: '30%', left: '50%', width: '80%', height: '40%', background: 'radial-gradient(circle, rgba(255,255,255,0.08) 0%, transparent 70%)', transform: 'translateX(-50%)', pointerEvents: 'none' }} />
            {card.is_frozen && <div style={{ position: 'absolute', top: 12, right: 12, background: 'rgba(59,130,246,0.9)', padding: '3px 8px', borderRadius: 6, fontSize: 9, fontWeight: 700, color: '#fff', display: 'flex', alignItems: 'center', gap: 3 }}><Snowflake size={9} /> FROZEN</div>}
            <div style={{ padding: 16, height: '100%', display: 'flex', flexDirection: 'column', position: 'relative', zIndex: 1 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 'auto' }}>
                <div>
                  <p style={{ fontSize: 20, fontWeight: 800, color: design.accent, letterSpacing: 2 }}>{design.code}</p>
                  <p style={{ fontSize: 8, color: 'rgba(255,255,255,0.5)', marginTop: 2 }}>OneTap • {design.code} CARD</p>
                </div>
                <div style={{ width: 28, height: 20, background: 'linear-gradient(135deg, #FFD700, #FFA500)', borderRadius: 3 }} />
              </div>
              <div style={{ marginTop: 'auto', marginBottom: 16 }}>
                <p style={{ fontSize: 11, fontFamily: 'monospace', color: '#fff', letterSpacing: 1, lineHeight: 1.8 }}>{cardNumber.split('  ').map((g, i) => <span key={i} style={{ display: 'block' }}>{g}</span>)}</p>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
                <div><p style={{ fontSize: 8, color: 'rgba(255,255,255,0.5)', marginBottom: 1 }}>Holder</p><p style={{ fontSize: 9, fontWeight: 600, color: '#fff', textTransform: 'uppercase' }}>{user?.name?.split(' ')[0] || 'USER'}</p></div>
                <div style={{ textAlign: 'right' }}><p style={{ fontSize: 8, color: 'rgba(255,255,255,0.5)', marginBottom: 1 }}>Exp</p><p style={{ fontSize: 9, fontWeight: 600, color: '#fff' }}>{expDate}</p></div>
              </div>
            </div>
          </div>
          {/* Right Side */}
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ background: 'rgba(255,255,255,0.03)', borderRadius: 14, padding: 16, border: '1px solid rgba(255,255,255,0.06)' }}>
              <p style={{ fontSize: 10, color: 'rgba(255,255,255,0.5)', marginBottom: 4 }}>Available</p>
              <p style={{ fontSize: 24, fontWeight: 700, color: '#fff' }}>${parseFloat(card.balance_usd || 0).toFixed(2)}</p>
            </div>
            <button onClick={() => { setFundAmount(''); setFundError(''); setShowFundModal(true); }} disabled={card.is_frozen} style={{ padding: 12, borderRadius: 10, background: card.is_frozen ? 'rgba(255,255,255,0.05)' : 'linear-gradient(135deg, #10B981, #06B6D4)', border: 'none', color: '#fff', fontSize: 13, fontWeight: 600, cursor: card.is_frozen ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}><Plus size={16} /> Fund</button>
            <button onClick={toggleFreeze} style={{ padding: 12, borderRadius: 10, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', fontSize: 13, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>{card.is_frozen ? <><Flame size={16} /> Unfreeze</> : <><Snowflake size={16} /> Freeze</>}</button>
            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 4 }}>
              {Object.entries(CARD_DESIGNS).map(([key, d]) => (<button key={key} onClick={() => { setSelectedDesign(key); api.post('/cards/' + card.id + '/design', { design: key }).catch(() => {}); }} title={d.name} style={{ width: 22, height: 22, borderRadius: 5, background: d.bg, border: selectedDesign === key ? '2px solid #fff' : '2px solid transparent', cursor: 'pointer', transform: selectedDesign === key ? 'scale(1.15)' : 'scale(1)' }} />))}
            </div>
          </div>
        </div>
      ) : (
        <button onClick={() => setShowCreateModal(true)} style={{ width: '100%', padding: 28, borderRadius: 18, background: 'rgba(255,255,255,0.02)', border: '2px dashed rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.5)', fontSize: 14, cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
          <CreditCard size={36} style={{ opacity: 0.4 }} />
          <span>Create Virtual Dollar Card</span>
          <span style={{ fontSize: 11, opacity: 0.6 }}>{settings.card_creation_fee > 0 ? formatNaira(settings.card_creation_fee) : 'Free'}</span>
        </button>
      )}

      {/* CREATE MODAL */}
      {showCreateModal && (
        <div onClick={() => setShowCreateModal(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.9)', backdropFilter: 'blur(10px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20 }}>
          <div onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: 400, background: '#12121a', borderRadius: 20, overflow: 'hidden', border: '1px solid rgba(255,255,255,0.08)' }}>
            <div style={{ padding: 20, borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>Create New Card</h2>
              <button onClick={() => setShowCreateModal(false)} style={{ background: 'rgba(255,255,255,0.1)', border: 'none', borderRadius: 8, width: 32, height: 32, cursor: 'pointer', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><X size={16} /></button>
            </div>
            <div style={{ padding: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 20 }}>
                <div style={{ width: 120, height: 180, borderRadius: 14, background: CARD_DESIGNS[selectedDesign].bg, position: 'relative', overflow: 'hidden', boxShadow: '0 16px 32px rgba(0,0,0,0.4)' }}>
                  <div style={{ position: 'absolute', top: '15%', left: '-20%', width: '140%', height: '50%', background: 'radial-gradient(ellipse, ' + CARD_DESIGNS[selectedDesign].glass + ' 0%, transparent 70%)', transform: 'rotate(-15deg)' }} />
                  <div style={{ padding: 12, height: '100%', display: 'flex', flexDirection: 'column', position: 'relative', zIndex: 1 }}>
                    <p style={{ fontSize: 16, fontWeight: 800, color: CARD_DESIGNS[selectedDesign].accent, letterSpacing: 2 }}>{CARD_DESIGNS[selectedDesign].code}</p>
                    <p style={{ fontSize: 7, color: 'rgba(255,255,255,0.5)' }}>OneTap CARD</p>
                    <div style={{ marginTop: 'auto' }}><p style={{ fontSize: 8, fontFamily: 'monospace', color: '#fff', opacity: 0.6 }}>XXXX XXXX</p><p style={{ fontSize: 8, fontFamily: 'monospace', color: '#fff', opacity: 0.6 }}>XXXX XXXX</p></div>
                  </div>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, marginBottom: 20 }}>
                {Object.entries(CARD_DESIGNS).map(([key, d]) => (<button key={key} onClick={() => setSelectedDesign(key)} style={{ padding: 10, borderRadius: 10, background: d.bg, border: selectedDesign === key ? '2px solid #fff' : '2px solid transparent', cursor: 'pointer', aspectRatio: '1', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><p style={{ fontWeight: 800, fontSize: 10, color: d.accent }}>{d.code}</p></button>))}
              </div>
              {error && <p style={{ color: '#EF4444', fontSize: 12, marginBottom: 12, textAlign: 'center' }}>{error}</p>}
              <button onClick={createCard} disabled={creating} style={{ width: '100%', padding: 14, borderRadius: 12, background: creating ? 'rgba(255,255,255,0.05)' : 'linear-gradient(135deg, #8B5CF6, #6366F1)', border: 'none', color: '#fff', fontSize: 14, fontWeight: 600, cursor: creating ? 'not-allowed' : 'pointer' }}>{creating ? 'Creating...' : 'Create Card'}</button>
            </div>
          </div>
        </div>
      )}

      {/* FUND MODAL */}
      {showFundModal && (
        <div onClick={() => setShowFundModal(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.9)', backdropFilter: 'blur(10px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20 }}>
          <div onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: 360, background: '#12121a', borderRadius: 20, overflow: 'hidden', border: '1px solid rgba(255,255,255,0.08)' }}>
            <div style={{ padding: 20, borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>Fund Dollar Card</h2>
              <button onClick={() => setShowFundModal(false)} style={{ background: 'rgba(255,255,255,0.1)', border: 'none', borderRadius: 8, width: 32, height: 32, cursor: 'pointer', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><X size={16} /></button>
            </div>
            <div style={{ padding: 20 }}>
              <input type="number" value={fundAmount} onChange={e => { setFundAmount(e.target.value); setFundError(''); }} placeholder="Amount in Naira" style={{ width: '100%', padding: 16, borderRadius: 12, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', fontSize: 20, fontWeight: 600, textAlign: 'center', marginBottom: 10, boxSizing: 'border-box' }} />
              <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)', marginBottom: 16, textAlign: 'center' }}>Balance: {formatNaira(user?.balance || 0)} • Min: {formatNaira(settings.card_funding_min || 500)}</p>
              {fundError && <p style={{ color: '#EF4444', fontSize: 13, marginBottom: 12, textAlign: 'center' }}>{fundError}</p>}
              <button onClick={fundCard} disabled={funding || !fundAmount} style={{ width: '100%', padding: 14, borderRadius: 12, background: (funding || !fundAmount) ? 'rgba(255,255,255,0.05)' : 'linear-gradient(135deg, #10B981, #06B6D4)', border: 'none', color: '#fff', fontSize: 14, fontWeight: 600, cursor: (funding || !fundAmount) ? 'not-allowed' : 'pointer' }}>{funding ? 'Processing...' : 'Fund Card'}</button>
            </div>
          </div>
        </div>
      )}

      {/* DETAILS MODAL */}
      {showDetailsModal && card && (
        <div onClick={() => setShowDetailsModal(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.9)', backdropFilter: 'blur(10px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20 }}>
          <div onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: 320, background: '#12121a', borderRadius: 20, padding: 24, border: '1px solid rgba(255,255,255,0.08)', textAlign: 'center' }}>
            <p style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)', marginBottom: 16 }}>Card Details</p>
            <div style={{ background: 'rgba(255,255,255,0.03)', borderRadius: 12, padding: 16, marginBottom: 12 }}>
              <p style={{ fontSize: 10, color: 'rgba(255,255,255,0.4)', marginBottom: 6 }}>Card Number</p>
              <p style={{ fontSize: 16, fontFamily: 'monospace', color: '#fff', letterSpacing: 2 }}>5399 •••• •••• {card.last_four}</p>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div style={{ background: 'rgba(255,255,255,0.03)', borderRadius: 10, padding: 12 }}><p style={{ fontSize: 10, color: 'rgba(255,255,255,0.4)', marginBottom: 4 }}>Expiry</p><p style={{ fontSize: 14, fontWeight: 600, color: '#fff' }}>{expDate}</p></div>
              <div style={{ background: 'rgba(255,255,255,0.03)', borderRadius: 10, padding: 12 }}><p style={{ fontSize: 10, color: 'rgba(255,255,255,0.4)', marginBottom: 4 }}>CVV</p><p style={{ fontSize: 14, fontWeight: 600, color: '#fff' }}>•••</p></div>
            </div>
            <p style={{ fontSize: 10, color: 'rgba(255,255,255,0.3)', marginTop: 16 }}>Full details available when Sudo API is live</p>
          </div>
        </div>
      )}
    </div>
  );
};

const dashboardStyles = `
  .balance-card {
    background: linear-gradient(135deg, #8B5CF6 0%, #7C3AED 50%, #6D28D9 100%);
    position: relative;
    overflow: hidden;
  }
  .balance-card::before {
    content: '';
    position: absolute;
    top: -50%;
    right: -50%;
    width: 100%;
    height: 100%;
    background: radial-gradient(circle, rgba(255,255,255,0.15) 0%, transparent 70%);
    pointer-events: none;
  }
  .service-btn {
    background: rgba(255, 255, 255, 0.03);
    border: 1px solid rgba(255, 255, 255, 0.06);
    transition: all 0.2s ease;
  }
  .service-btn:hover {
    background: rgba(255, 255, 255, 0.08);
    transform: scale(1.02);
  }
  .action-btn-card {
    background: rgba(255, 255, 255, 0.12);
    backdrop-filter: blur(10px);
    border: 1px solid rgba(255, 255, 255, 0.15);
    transition: all 0.2s ease;
  }
  .action-btn-card:hover {
    background: rgba(255, 255, 255, 0.18);
  }
  .tx-item {
    background: rgba(255, 255, 255, 0.02);
    border: 1px solid rgba(255, 255, 255, 0.04);
    transition: all 0.2s ease;
  }
  .tx-item:hover {
    background: rgba(255, 255, 255, 0.05);
  }
  .nav-glass {
    background: rgba(15, 15, 20, 0.85);
    backdrop-filter: blur(20px);
    border: 1px solid rgba(255, 255, 255, 0.08);
  }
  .section-title {
    color: rgba(255, 255, 255, 0.5);
    font-size: 12px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    margin-bottom: 12px;
  }
  .glass-card {
    background: rgba(255, 255, 255, 0.03);
    border: 1px solid rgba(255, 255, 255, 0.06);
  }
  .transfer-input {
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 14px;
    padding: 16px;
    color: #fff;
    font-size: 15px;
    width: 100%;
    outline: none;
    transition: border-color 0.2s;
  }
  .transfer-input:focus {
    border-color: #8B5CF6;
  }
  .transfer-input::placeholder {
    color: rgba(255, 255, 255, 0.3);
  }
  .modal-overlay {
    position: fixed;
    inset: 0;
    background: rgba(0,0,0,0.8);
    backdrop-filter: blur(8px);
    z-index: 100;
    display: flex;
    align-items: flex-end;
    justify-content: center;
  }
  .modal-content {
    background: #13131A;
    border-radius: 24px 24px 0 0;
    width: 100%;
    max-width: 500px;
    max-height: 90vh;
    overflow-y: auto;
    border: 1px solid rgba(255,255,255,0.08);
    border-bottom: none;
  }
  @keyframes slideUp {
    from { transform: translateY(100%); }
    to { transform: translateY(0); }
  }
  .modal-content {
    animation: slideUp 0.3s ease;
  }
  @keyframes spin {
    from { transform: rotate(0deg); }
    to { transform: rotate(360deg); }
  }
  .ai-typing {
    display: flex;
    gap: 4px;
    padding: 14px 18px;
  }
  .ai-typing span {
    width: 8px;
    height: 8px;
    background: rgba(255,255,255,0.4);
    border-radius: 50%;
    animation: bounce 1.4s ease-in-out infinite;
  }
  .ai-typing span:nth-child(1) { animation-delay: 0s; }
  .ai-typing span:nth-child(2) { animation-delay: 0.2s; }
  .ai-typing span:nth-child(3) { animation-delay: 0.4s; }
  @keyframes bounce {
    0%, 60%, 100% { transform: translateY(0); }
    30% { transform: translateY(-8px); }
  }
`;

const injectStyles = () => {
  const styleId = 'dashboard-modern-styles';
  if (!document.getElementById(styleId)) {
    const styleSheet = document.createElement('style');
    styleSheet.id = styleId;
    styleSheet.textContent = dashboardStyles;
    document.head.appendChild(styleSheet);
  }
};

// Bottom Nav
export const BottomNav = ({ active, onAIClick }) => {
  const navigate = useNavigate();
  const location = useLocation();
  useEffect(() => { injectStyles(); }, []);
  
  const navItems = [
    { id: 'dashboard', icon: Home, label: 'Home', path: '/dashboard' },
    { id: 'history', icon: Clock, label: 'History', path: '/history' },
    { id: 'profile', icon: User, label: 'Profile', path: '/profile' },
  ];
  
  const NavItem = ({ item }) => {
    const isActive = active === item.id || location.pathname === item.path;
    return (
      <button onClick={() => navigate(item.path)} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, background: 'none', border: 'none', color: isActive ? '#8B5CF6' : 'rgba(255,255,255,0.4)', cursor: 'pointer', padding: '8px 20px', flex: 1 }}>
        <item.icon size={22} strokeWidth={isActive ? 2.5 : 2} />
        <span style={{ fontSize: 11, fontWeight: isActive ? 600 : 500 }}>{item.label}</span>
      </button>
    );
  };
  
  return (
    <div style={{ position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 40, padding: '0 16px 16px' }}>
      <div className="nav-glass" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-around', padding: '8px', borderRadius: 24, boxShadow: '0 8px 32px rgba(0,0,0,0.4)' }}>
        <NavItem item={navItems[0]} />
        <button onClick={onAIClick} style={{ width: 56, height: 56, borderRadius: 18, background: 'linear-gradient(135deg, #8B5CF6, #D946EF)', border: 'none', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 4px 20px rgba(139,92,246,0.5)', flexShrink: 0, margin: '0 8px', position: 'relative', overflow: 'hidden' }}>
          <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '50%', background: 'linear-gradient(180deg, rgba(255,255,255,0.3), transparent)', borderRadius: '18px 18px 0 0' }} />
          <Sparkles size={24} />
        </button>
        <NavItem item={navItems[1]} />
        <NavItem item={navItems[2]} />
      </div>
    </div>
  );
};

// P2P Transfer Modal
const TransferModal = ({ onClose, onSuccess }) => {
  const { user, refreshUser } = useUser();
  const [step, setStep] = useState(1);
  const [recipient, setRecipient] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(false);
  const [searching, setSearching] = useState(false);
  const [foundUser, setFoundUser] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const searchUser = async () => {
    if (!recipient.trim()) return;
    setSearching(true);
    setError('');
    setFoundUser(null);
    try {
      const res = await api.post('/wallet/find-user', { query: recipient.trim() });
      if (res.data.user) {
        setFoundUser(res.data.user);
        setStep(2);
      } else {
        setError('No OneTap user found with this phone/email');
      }
    } catch (e) {
      setError(e.response?.data?.error || 'User not found');
    }
    setSearching(false);
  };

  const sendMoney = async () => {
    if (!amount || parseFloat(amount) < 100) {
      setError('Minimum transfer is ₦100');
      return;
    }
    if (parseFloat(amount) > user?.balance) {
      setError('Insufficient balance');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await api.post('/wallet/transfer', {
        recipientId: foundUser.id,
        amount: parseFloat(amount),
        note: note.trim()
      });
      if (res.data.success) {
        setSuccess(true);
        await refreshUser();
        setTimeout(() => {
          onSuccess?.();
          onClose();
        }, 2000);
      }
    } catch (e) {
      setError(e.response?.data?.error || 'Transfer failed');
    }
    setLoading(false);
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={e => e.stopPropagation()}>
        <div style={{ padding: 20, borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ fontSize: 18, fontWeight: 700 }}>Send Money</h2>
            <button onClick={onClose} style={{ background: 'rgba(255,255,255,0.05)', border: 'none', borderRadius: 10, width: 36, height: 36, cursor: 'pointer', color: 'rgba(255,255,255,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><X size={18} /></button>
          </div>
        </div>

        <div style={{ padding: 20 }}>
          {success ? (
            <div style={{ textAlign: 'center', padding: '40px 20px' }}>
              <div style={{ width: 80, height: 80, borderRadius: '50%', background: 'rgba(16,185,129,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px' }}>
                <Check size={40} color="#10B981" />
              </div>
              <h3 style={{ fontSize: 20, fontWeight: 700, marginBottom: 8 }}>Transfer Successful!</h3>
              <p style={{ color: 'rgba(255,255,255,0.6)' }}>{formatNaira(amount)} sent to {foundUser?.name}</p>
            </div>
          ) : step === 1 ? (
            <>
              <p style={{ color: 'rgba(255,255,255,0.6)', fontSize: 14, marginBottom: 20 }}>Enter the phone number or email of the OneTap user you want to send money to.</p>
              
              <div style={{ marginBottom: 16 }}>
                <label style={{ fontSize: 13, color: 'rgba(255,255,255,0.5)', marginBottom: 8, display: 'block' }}>Phone or Email</label>
                <div style={{ position: 'relative' }}>
                  <input
                    type="text"
                    value={recipient}
                    onChange={e => { setRecipient(e.target.value); setError(''); }}
                    placeholder="e.g. 08012345678 or user@email.com"
                    className="transfer-input"
                    style={{ paddingRight: 50 }}
                  />
                  <Search size={18} style={{ position: 'absolute', right: 16, top: '50%', transform: 'translateY(-50%)', color: 'rgba(255,255,255,0.3)' }} />
                </div>
              </div>

              {error && <p style={{ color: '#EF4444', fontSize: 13, marginBottom: 16 }}>{error}</p>}

              <button
                onClick={searchUser}
                disabled={!recipient.trim() || searching}
                style={{
                  width: '100%', padding: 16, borderRadius: 14,
                  background: recipient.trim() ? 'linear-gradient(135deg, #8B5CF6, #6366F1)' : 'rgba(255,255,255,0.05)',
                  border: 'none', color: '#fff', fontSize: 15, fontWeight: 600, cursor: 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8
                }}
              >
                {searching ? <><Loader size={18} style={{ animation: 'spin 1s linear infinite' }} /> Searching...</> : <>Find User <ArrowRight size={18} /></>}
              </button>
            </>
          ) : (
            <>
              <div style={{ background: 'rgba(139,92,246,0.1)', border: '1px solid rgba(139,92,246,0.2)', borderRadius: 14, padding: 16, marginBottom: 20, display: 'flex', alignItems: 'center', gap: 14 }}>
                <div style={{ width: 48, height: 48, borderRadius: '50%', background: 'linear-gradient(135deg, #8B5CF6, #6366F1)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, fontWeight: 700 }}>
                  {foundUser?.name?.charAt(0)?.toUpperCase()}
                </div>
                <div style={{ flex: 1 }}>
                  <p style={{ fontWeight: 600, fontSize: 15, marginBottom: 2 }}>{foundUser?.name}</p>
                  <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 13 }}>{foundUser?.phone || foundUser?.email}</p>
                </div>
                <UserCheck size={20} color="#10B981" />
              </div>

              <div style={{ marginBottom: 16 }}>
                <label style={{ fontSize: 13, color: 'rgba(255,255,255,0.5)', marginBottom: 8, display: 'block' }}>Amount</label>
                <div style={{ position: 'relative' }}>
                  <span style={{ position: 'absolute', left: 16, top: '50%', transform: 'translateY(-50%)', color: 'rgba(255,255,255,0.5)', fontSize: 18, fontWeight: 600 }}>₦</span>
                  <input
                    type="number"
                    value={amount}
                    onChange={e => { setAmount(e.target.value); setError(''); }}
                    placeholder="0.00"
                    className="transfer-input"
                    style={{ paddingLeft: 40, fontSize: 24, fontWeight: 700 }}
                  />
                </div>
                <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)', marginTop: 8 }}>Balance: {formatNaira(user?.balance)}</p>
              </div>

              <div style={{ marginBottom: 20 }}>
                <label style={{ fontSize: 13, color: 'rgba(255,255,255,0.5)', marginBottom: 8, display: 'block' }}>Note (optional)</label>
                <input
                  type="text"
                  value={note}
                  onChange={e => setNote(e.target.value)}
                  placeholder="What's this for?"
                  className="transfer-input"
                />
              </div>

              {error && <p style={{ color: '#EF4444', fontSize: 13, marginBottom: 16 }}>{error}</p>}

              <div style={{ display: 'flex', gap: 12 }}>
                <button onClick={() => setStep(1)} style={{ flex: 1, padding: 16, borderRadius: 14, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', fontSize: 15, fontWeight: 600, cursor: 'pointer' }}>Back</button>
                <button
                  onClick={sendMoney}
                  disabled={!amount || loading}
                  style={{
                    flex: 2, padding: 16, borderRadius: 14,
                    background: amount ? 'linear-gradient(135deg, #8B5CF6, #6366F1)' : 'rgba(255,255,255,0.05)',
                    border: 'none', color: '#fff', fontSize: 15, fontWeight: 600, cursor: 'pointer',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8
                  }}
                >
                  {loading ? <><Loader size={18} style={{ animation: 'spin 1s linear infinite' }} /> Sending...</> : <>Send {amount ? formatNaira(amount) : ''}</>}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

// Support Chat Component
const SupportChat = ({ onClose }) => {
  const { user } = useUser();
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const messagesEndRef = useRef(null);

  useEffect(() => {
    loadMessages();
    markAsRead();
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const loadMessages = async () => {
    setLoading(true);
    try {
      const res = await api.get('/support/messages');
      setMessages(res.data.messages || []);
    } catch (e) {
      console.error('Load messages error:', e);
    }
    setLoading(false);
  };

  const markAsRead = async () => {
    try {
      await api.put('/support/read');
    } catch (e) {
      console.error('Mark read error:', e);
    }
  };

  const sendMessage = async () => {
    if (!input.trim() || sending) return;
    
    const msg = input.trim();
    setInput('');
    setSending(true);
    
    // Optimistically add message
    setMessages(prev => [...prev, { id: Date.now(), sender: 'user', message: msg, created_at: new Date().toISOString() }]);
    
    try {
      await api.post('/support/send', { message: msg });
    } catch (e) {
      console.error('Send message error:', e);
    }
    setSending(false);
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxHeight: '85vh' }}>
        {/* Header */}
        <div style={{ padding: 20, borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ width: 44, height: 44, borderRadius: 14, background: 'linear-gradient(135deg, #10B981, #06B6D4)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <MessageCircle size={22} color="#fff" />
            </div>
            <div>
              <h3 style={{ fontWeight: 700, fontSize: 16, color: '#fff' }}>Support</h3>
              <span style={{ color: '#10B981', fontSize: 12 }}>● Online</span>
            </div>
          </div>
          <button onClick={onClose} style={{ width: 36, height: 36, borderRadius: 10, background: 'rgba(255,255,255,0.05)', border: 'none', color: 'rgba(255,255,255,0.6)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <X size={18} />
          </button>
        </div>

        {/* Messages */}
        <div style={{ flex: 1, overflowY: 'auto', padding: 16, minHeight: 300, maxHeight: 400 }}>
          {loading ? (
            <div style={{ textAlign: 'center', padding: 40, color: 'rgba(255,255,255,0.4)' }}>
              <Loader size={24} style={{ animation: 'spin 1s linear infinite' }} />
            </div>
          ) : messages.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 40 }}>
              <MessageCircle size={48} style={{ opacity: 0.2, marginBottom: 12 }} />
              <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 14 }}>No messages yet</p>
              <p style={{ color: 'rgba(255,255,255,0.3)', fontSize: 12, marginTop: 4 }}>Send us a message and we'll reply shortly</p>
            </div>
          ) : (
            messages.map((msg, i) => (
              <div key={msg.id || i} style={{ display: 'flex', justifyContent: msg.sender === 'user' ? 'flex-end' : 'flex-start', marginBottom: 12 }}>
                <div style={{
                  maxWidth: '80%',
                  padding: '12px 16px',
                  borderRadius: 16,
                  fontSize: 14,
                  lineHeight: 1.5,
                  background: msg.sender === 'user' ? 'linear-gradient(135deg, #8B5CF6, #6366F1)' : 'rgba(255,255,255,0.08)',
                  border: msg.sender === 'admin' ? '1px solid rgba(255,255,255,0.1)' : 'none',
                  color: '#fff'
                }}>
                  {msg.message}
                  <p style={{ fontSize: 10, opacity: 0.6, marginTop: 6 }}>
                    {new Date(msg.created_at).toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit' })}
                  </p>
                </div>
              </div>
            ))
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input */}
        <div style={{ padding: 16, borderTop: '1px solid rgba(255,255,255,0.06)', display: 'flex', gap: 12 }}>
          <input
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && sendMessage()}
            placeholder="Type your message..."
            disabled={sending}
            style={{
              flex: 1,
              padding: 14,
              borderRadius: 12,
              background: 'rgba(255,255,255,0.05)',
              border: '1px solid rgba(255,255,255,0.08)',
              color: '#fff',
              fontSize: 14,
              outline: 'none'
            }}
          />
          <button
            onClick={sendMessage}
            disabled={!input.trim() || sending}
            style={{
              padding: '0 18px',
              borderRadius: 12,
              background: input.trim() && !sending ? 'linear-gradient(135deg, #10B981, #06B6D4)' : 'rgba(255,255,255,0.05)',
              border: 'none',
              color: input.trim() && !sending ? '#fff' : 'rgba(255,255,255,0.3)',
              cursor: 'pointer'
            }}
          >
            <Send size={18} />
          </button>
        </div>
      </div>
    </div>
  );
};

// AI Chat Component - UPDATED with full action execution
const AIChat = ({ onClose }) => {
  const { user, refreshUser } = useUser();
  const navigate = useNavigate();
  const [msgs, setMsgs] = useState([{ role: 'ai', text: `How far ${user?.name?.split(' ')[0] || 'there'}! 👋 I'm PAY ENGINE. I can send money, buy airtime, data, pay bills — just tell me what you need!` }]);
  const [inp, setInp] = useState('');
  const [loading, setLoading] = useState(false);
  const [executing, setExecuting] = useState(false);
  const ref = useRef(null);
  
  useEffect(() => { ref.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs]);

  // Parse action from AI response
  const parseAction = (reply) => {
    if (!reply.includes('###ACTION###')) return { cleanReply: reply, action: null };
    
    const actionMatch = reply.match(/###ACTION###(.+?)###/s);
    if (actionMatch) {
      try {
        const action = JSON.parse(actionMatch[1]);
        const cleanReply = reply.replace(/###ACTION###.+?###/gs, '').trim();
        return { cleanReply, action };
      } catch (e) {
        console.error('Failed to parse action:', e);
        return { cleanReply: reply.replace(/###ACTION###.+?###/gs, '').trim(), action: null };
      }
    }
    return { cleanReply: reply, action: null };
  };

  // Execute action
  const executeAction = async (action) => {
    if (!action || !action.type) return;
    
    setExecuting(true);
    
    try {
      const res = await api.post('/ai/execute', { action });
      
      if (res.data.success) {
        setMsgs(p => [...p, { role: 'ai', text: `✅ ${res.data.message}`, isSuccess: true }]);
        await refreshUser();
      } else {
        setMsgs(p => [...p, { role: 'ai', text: `❌ ${res.data.message}`, isError: true }]);
      }
    } catch (e) {
      console.error('Execute error:', e);
      setMsgs(p => [...p, { role: 'ai', text: `❌ ${e.response?.data?.message || e.response?.data?.error || 'Something went wrong. Please try again.'}`, isError: true }]);
    }
    
    setExecuting(false);
  };

  const send = async () => {
    if (!inp.trim() || loading || executing) return;
    const m = inp.trim();
    setInp('');
    setMsgs(p => [...p, { role: 'user', text: m }]);
    setLoading(true);
    
    try {
      // Build history for context
      const history = msgs.slice(-10).map(msg => ({ role: msg.role === 'ai' ? 'assistant' : 'user', text: msg.text }));
      
      const res = await api.post('/ai/chat', { message: m, history });
      
      let reply = res.data.reply || "I'm not sure how to help with that.";
      let action = res.data.action;
      
      // If action wasn't parsed by backend, try to parse from reply
      if (!action) {
        const parsed = parseAction(reply);
        reply = parsed.cleanReply;
        action = parsed.action;
      }
      
      // Add the AI reply
      setMsgs(p => [...p, { role: 'ai', text: reply }]);
      setLoading(false);
      
      // Execute action if present
      if (action) {
        // Handle navigation actions
        if (action.type === 'navigate') {
          setTimeout(() => {
            onClose();
            navigate(`/${action.to}`);
          }, 1000);
        } else {
          // Execute transaction actions
          await executeAction(action);
        }
      }
      
    } catch (e) {
      console.error('AI Chat error:', e);
      setMsgs(p => [...p, { role: 'ai', text: 'Oops, something went wrong. Try again?' }]);
      setLoading(false);
    }
  };

  const quickActions = [
    { label: '💰 My Balance', msg: 'What is my balance?' },
    { label: '📱 Buy Airtime', msg: 'Buy ₦500 MTN airtime for my number' },
    { label: '📶 Buy Data', msg: 'I want to buy 1GB MTN data' },
    { label: '💸 Send Money', msg: 'Send ₦1000 to' },
  ];

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 50, background: '#0A0A0F', display: 'flex', flexDirection: 'column' }}>
      {/* Header */}
      <div style={{ padding: 16, borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 44, height: 44, borderRadius: 14, background: 'linear-gradient(135deg, #8B5CF6, #D946EF)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff' }}>
            <Sparkles size={22} />
          </div>
          <div>
            <h3 style={{ fontWeight: 700, fontSize: 16, color: '#fff' }}>PAY ENGINE</h3>
            <span style={{ color: '#10B981', fontSize: 12 }}>● Online</span>
          </div>
        </div>
        <button onClick={onClose} style={{ width: 40, height: 40, borderRadius: 12, background: 'rgba(255,255,255,0.05)', border: 'none', color: 'rgba(255,255,255,0.6)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <X size={20} />
        </button>
      </div>
      
      {/* Messages */}
      <div style={{ flex: 1, overflowY: 'auto', padding: 16 }}>
        {msgs.map((m, i) => (
          <div key={i} style={{ display: 'flex', justifyContent: m.role === 'user' ? 'flex-end' : 'flex-start', marginBottom: 14 }}>
            <div style={{ 
              maxWidth: '85%', 
              padding: '14px 18px', 
              borderRadius: 18, 
              fontSize: 14, 
              lineHeight: 1.6, 
              background: m.role === 'user' 
                ? 'linear-gradient(135deg, #8B5CF6, #6366F1)' 
                : m.isSuccess 
                  ? 'rgba(16,185,129,0.15)' 
                  : m.isError 
                    ? 'rgba(239,68,68,0.15)' 
                    : 'rgba(255,255,255,0.05)', 
              border: m.role === 'ai' 
                ? m.isSuccess 
                  ? '1px solid rgba(16,185,129,0.3)' 
                  : m.isError 
                    ? '1px solid rgba(239,68,68,0.3)' 
                    : '1px solid rgba(255,255,255,0.08)' 
                : 'none', 
              color: '#fff' 
            }}>
              {m.text}
            </div>
          </div>
        ))}
        
        {/* Loading indicator */}
        {loading && (
          <div style={{ display: 'flex' }}>
            <div className="ai-typing" style={{ background: 'rgba(255,255,255,0.05)', borderRadius: 18, border: '1px solid rgba(255,255,255,0.08)' }}>
              <span></span>
              <span></span>
              <span></span>
            </div>
          </div>
        )}
        
        {/* Executing indicator */}
        {executing && (
          <div style={{ display: 'flex' }}>
            <div style={{ padding: '14px 18px', borderRadius: 18, background: 'rgba(139,92,246,0.15)', border: '1px solid rgba(139,92,246,0.3)', color: '#8B5CF6', display: 'flex', alignItems: 'center', gap: 10, fontSize: 14 }}>
              <Loader size={16} style={{ animation: 'spin 1s linear infinite' }} />
              Processing transaction...
            </div>
          </div>
        )}
        
        <div ref={ref} />
      </div>
      
      {/* Quick Actions */}
      {msgs.length <= 2 && (
        <div style={{ padding: '0 16px 12px', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {quickActions.map((a, i) => (
            <button 
              key={i} 
              onClick={() => setInp(a.msg)} 
              style={{ 
                padding: '10px 16px', 
                borderRadius: 20, 
                background: 'rgba(255,255,255,0.05)', 
                border: '1px solid rgba(255,255,255,0.08)', 
                color: 'rgba(255,255,255,0.7)', 
                fontSize: 13, 
                cursor: 'pointer',
                transition: 'all 0.2s'
              }}
            >
              {a.label}
            </button>
          ))}
        </div>
      )}
      
      {/* Input */}
      <div style={{ padding: 16, borderTop: '1px solid rgba(255,255,255,0.06)', display: 'flex', gap: 12 }}>
        <input 
          value={inp} 
          onChange={e => setInp(e.target.value)} 
          onKeyDown={e => e.key === 'Enter' && send()} 
          placeholder="Type your message..." 
          disabled={loading || executing}
          style={{ 
            flex: 1, 
            padding: 16, 
            borderRadius: 14, 
            background: 'rgba(255,255,255,0.05)', 
            border: '1px solid rgba(255,255,255,0.08)', 
            color: '#fff', 
            fontSize: 14, 
            outline: 'none',
            opacity: (loading || executing) ? 0.5 : 1
          }} 
        />
        <button 
          onClick={send} 
          disabled={!inp.trim() || loading || executing} 
          style={{ 
            padding: '0 20px', 
            borderRadius: 14, 
            background: inp.trim() && !loading && !executing ? 'linear-gradient(135deg, #8B5CF6, #6366F1)' : 'rgba(255,255,255,0.05)', 
            border: 'none', 
            color: inp.trim() && !loading && !executing ? '#fff' : 'rgba(255,255,255,0.3)', 
            cursor: 'pointer' 
          }}
        >
          <Send size={20} />
        </button>
      </div>
    </div>
  );
};

const AnnouncementBanner = ({ announcements }) => {
  if (!announcements || announcements.length === 0) return null;
  const ann = announcements[0];
  const colors = { info: '#8B5CF6', warning: '#F59E0B', success: '#10B981', error: '#EF4444' };
  const Icon = { info: Info, warning: AlertTriangle, success: Bell, error: AlertTriangle }[ann.type] || Info;
  const color = colors[ann.type] || '#8B5CF6';
  return (
    <div style={{ margin: '0 20px 16px', padding: 14, borderRadius: 14, background: `${color}15`, border: `1px solid ${color}30`, display: 'flex', alignItems: 'flex-start', gap: 12 }}>
      <Icon size={18} color={color} style={{ marginTop: 2, flexShrink: 0 }} />
      <div>
        <p style={{ fontWeight: 600, fontSize: 13, color: '#fff', marginBottom: 2 }}>{ann.title}</p>
        <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.6)', lineHeight: 1.4 }}>{ann.message}</p>
      </div>
    </div>
  );
};

const SERVICE_CATEGORIES = {
  recharge: { name: 'Recharge', services: [
    { id: 'airtime', name: 'Airtime', icon: Phone, color: '#8B5CF6', path: '/airtime' },
    { id: 'data', name: 'Data', icon: Wifi, color: '#06B6D4', path: '/data' },
    { id: 'international', name: "Int'l Topup", icon: Globe, color: '#3B82F6', path: '/international' },
  ]},
  bills: { name: 'Bills', services: [
    { id: 'electricity', name: 'Electricity', icon: Zap, color: '#F59E0B', path: '/electricity' },
    { id: 'cable', name: 'Cable TV', icon: Tv, color: '#EC4899', path: '/cable' },
    { id: 'betting', name: 'Betting', icon: null, emoji: '⚽', color: '#22C55E', path: '/betting' },
  ]},
  education: { name: 'Education', services: [
    { id: 'education', name: 'Exam Pins', icon: GraduationCap, color: '#3B82F6', path: '/education' },
    { id: 'cbt', name: 'JAMB CBT', icon: null, emoji: '📝', color: '#8B5CF6', path: '/cbt' },
    { id: 'studyhub', name: 'AI Study Hub', icon: Brain, color: '#10B981', path: '/studyhub', special: 'studyhub' },
  ]},
  others: { name: 'Others', services: [
    { id: 'sms', name: 'Virtual Numbers', icon: null, emoji: '📱', color: '#8B5CF6', path: '/virtual-numbers' },
    { id: 'sms-pro', name: 'Numbers Pro', icon: null, emoji: '⚡', color: '#F59E0B', path: '/virtual-numbers-pro' },
    { id: 'giftcards', name: 'Gift Cards', icon: Gift, color: '#EC4899', path: '/giftcards' },
    { id: 'kyc', name: 'KYC Verification', icon: Shield, color: '#10B981', path: '/kyc' },
  ]}
};

export default function Dashboard() {
  const { user, refreshUser } = useUser();
  const navigate = useNavigate();
  const [txs, setTxs] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showAI, setShowAI] = useState(false);
  const [showBalance, setShowBalance] = useState(true);
  const [copiedAccount, setCopiedAccount] = useState(false);
  const [showTransfer, setShowTransfer] = useState(false);
  const [showSupport, setShowSupport] = useState(false);
  const [unreadSupport, setUnreadSupport] = useState(0);

  useEffect(() => {
    injectStyles();
    loadData();
    loadUnreadCount();
  }, []);

  useEffect(() => {
    // Refresh transactions when balance changes
    if (user?.balance !== undefined) {
      api.get('/wallet/transactions').then(r => setTxs(r.data.transactions || []));
    }
  }, [user?.balance]);

  const loadUnreadCount = async () => {
    try {
      const res = await api.get('/support/unread');
      setUnreadSupport(res.data.count || 0);
    } catch (e) {
      console.error('Load unread error:', e);
    }
  };

  const loadData = async () => {
    try {
      const [txRes, annRes] = await Promise.all([
        api.get('/wallet/transactions'),
        api.get('/announcements')
      ]);
      setTxs(txRes.data.transactions || []);
      setAnnouncements(annRes.data.announcements || []);
    } catch (e) {
      console.error('Load data error:', e);
    }
    setLoading(false);
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        refreshUser(),
        loadData()
      ]);
    } catch (e) {
      console.error('Refresh error:', e);
    }
    setRefreshing(false);
  };

  const copyAccountNumber = () => {
    if (user?.virtualAccount) {
      navigator.clipboard.writeText(user.virtualAccount);
      setCopiedAccount(true);
      setTimeout(() => setCopiedAccount(false), 2000);
    }
  };

  const handleServiceClick = (service) => {
    if (service.path) {
      navigate(service.path);
    }
  };

  const quickActions = [
    { icon: Plus, label: 'Add Money', action: () => navigate('/fund-wallet') },
    { icon: Send, label: 'Transfer', action: () => setShowTransfer(true) },
    { icon: Settings, label: 'Settings', action: () => navigate('/profile') },
  ];

  return (
    <div style={{ minHeight: '100vh', background: '#0A0A0F', color: '#fff', paddingBottom: 120 }}>
      <div style={{ maxWidth: 500, margin: '0 auto' }}>
        
        {/* Header */}
        <div style={{ padding: '20px 20px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div style={{ width: 48, height: 48, borderRadius: '50%', background: 'linear-gradient(135deg, #8B5CF6, #6366F1)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, fontWeight: 700, border: '2px solid rgba(139,92,246,0.3)' }}>
              {user?.name?.charAt(0)?.toUpperCase() || 'U'}
            </div>
            <div>
              <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 13, marginBottom: 2 }}>Hello,</p>
              <h1 style={{ fontSize: 20, fontWeight: 700 }}>{user?.name?.split(' ')[0] || 'User'}</h1>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button 
              onClick={handleRefresh} 
              disabled={refreshing}
              style={{ 
                width: 44, 
                height: 44, 
                borderRadius: 14, 
                background: 'rgba(255,255,255,0.05)', 
                border: '1px solid rgba(255,255,255,0.08)', 
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center', 
                cursor: refreshing ? 'not-allowed' : 'pointer', 
                color: refreshing ? '#8B5CF6' : 'rgba(255,255,255,0.6)' 
              }}
            >
              <RefreshCw size={20} style={{ animation: refreshing ? 'spin 1s linear infinite' : 'none' }} />
            </button>
            <button onClick={() => navigate('/notifications')} style={{ width: 44, height: 44, borderRadius: 14, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: 'rgba(255,255,255,0.6)' }}>
            <Bell size={20} />
          </button>
          </div>
        </div>

        <AnnouncementBanner announcements={announcements} />

        {/* Balance Card */}
        <div style={{ padding: '0 20px', marginBottom: 24 }}>
          <div className="balance-card" style={{ borderRadius: 24, padding: 24, boxShadow: '0 8px 40px rgba(139,92,246,0.25)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8, position: 'relative', zIndex: 1 }}>
              <p style={{ color: 'rgba(255,255,255,0.8)', fontSize: 14, fontWeight: 500 }}>Total Balance</p>
              <button onClick={() => setShowBalance(!showBalance)} style={{ background: 'rgba(255,255,255,0.15)', border: 'none', borderRadius: 8, padding: '6px 10px', cursor: 'pointer', color: '#fff', display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                {showBalance ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
            
            <h1 style={{ fontSize: 36, fontWeight: 800, marginBottom: 20, position: 'relative', zIndex: 1, letterSpacing: '-1px' }}>
              {showBalance ? formatNaira(user?.balance) : '₦••••••'}
            </h1>
            
            {user?.virtualAccount && (
              <div onClick={copyAccountNumber} style={{ background: 'rgba(255,255,255,0.1)', borderRadius: 14, padding: '14px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer', position: 'relative', zIndex: 1, marginBottom: 20, border: '1px solid rgba(255,255,255,0.12)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{ width: 36, height: 36, borderRadius: 10, background: 'rgba(255,255,255,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <CreditCard size={18} />
                  </div>
                  <div>
                    <p style={{ fontSize: 11, opacity: 0.7, marginBottom: 2 }}>{user?.virtualBank || 'Bank Account'}</p>
                    <p style={{ fontSize: 15, fontWeight: 600, letterSpacing: '0.5px' }}>{user?.virtualAccount}</p>
                  </div>
                </div>
                {copiedAccount ? <Check size={18} color="#10B981" /> : <Copy size={16} style={{ opacity: 0.6 }} />}
              </div>
            )}
            
            <div style={{ display: 'flex', gap: 10, position: 'relative', zIndex: 1 }}>
              {quickActions.map((action, i) => (
                <button key={i} onClick={action.action} className="action-btn-card" style={{ flex: 1, padding: '14px 12px', borderRadius: 14, color: '#fff', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                  <action.icon size={20} />
                  <span style={{ fontSize: 11, fontWeight: 500 }}>{action.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Dollar Card */}
        <DollarCard user={user} refreshUser={refreshUser} formatNaira={formatNaira} />

        {/* Services by Category */}
        <div style={{ padding: '0 20px' }}>
          {Object.entries(SERVICE_CATEGORIES).map(([key, category]) => (
            <div key={key} style={{ marginBottom: 24 }}>
              <p className="section-title">{category.name}</p>
              <div style={{ display: 'grid', gridTemplateColumns: category.services.length === 2 ? 'repeat(2, 1fr)' : 'repeat(3, 1fr)', gap: 10 }}>
                {category.services.map(service => (
                  <button 
                    key={service.id} 
                    onClick={() => handleServiceClick(service)} 
                    className="service-btn" 
                    style={{ padding: '18px 12px', borderRadius: 16, cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, position: 'relative' }}
                  >
                    {service.special === 'studyhub' && (
                      <span style={{ position: 'absolute', top: 8, right: 8, background: '#10B981', color: '#fff', fontSize: 9, fontWeight: 700, padding: '2px 6px', borderRadius: 6 }}>NEW</span>
                    )}
                    <div style={{ width: 48, height: 48, borderRadius: 14, background: `${service.color}15`, display: 'flex', alignItems: 'center', justifyContent: 'center', color: service.color, fontSize: service.emoji ? 22 : 'inherit' }}>
                      {service.emoji ? service.emoji : <service.icon size={22} />}
                    </div>
                    <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.7)', fontWeight: 500 }}>{service.name}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Recent Transactions */}
        <div style={{ padding: '0 20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <p className="section-title" style={{ marginBottom: 0 }}>Last Transactions</p>
            <button onClick={() => navigate('/history')} style={{ background: 'none', border: 'none', color: '#8B5CF6', fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}>
              See all <ChevronRight size={16} />
            </button>
          </div>
          
          {loading ? (
            <div style={{ textAlign: 'center', padding: 40, color: 'rgba(255,255,255,0.4)' }}>Loading...</div>
          ) : txs.length === 0 ? (
            <div className="glass-card" style={{ textAlign: 'center', padding: 40, borderRadius: 16 }}>
              <Clock size={36} style={{ marginBottom: 12, opacity: 0.3 }} />
              <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 14 }}>No transactions yet</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {txs.slice(0, 5).map(tx => (
                <div key={tx.id} onClick={() => navigate(`/history?receipt=${tx.id}`)} className="tx-item" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 14, borderRadius: 14, cursor: 'pointer' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div style={{ width: 42, height: 42, borderRadius: 12, background: tx.type === 'credit' ? 'rgba(16,185,129,0.12)' : 'rgba(139,92,246,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: tx.type === 'credit' ? '#10B981' : '#8B5CF6' }}>
                      {tx.type === 'credit' ? <ArrowDownLeft size={18} /> : <ArrowUpRight size={18} />}
                    </div>
                    <div>
                      <p style={{ fontWeight: 500, fontSize: 14, color: '#fff', marginBottom: 3 }}>{tx.description?.slice(0, 22)}{tx.description?.length > 22 ? '...' : ''}</p>
                      <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: 12 }}>{new Date(tx.created_at).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</p>
                    </div>
                  </div>
                  <span style={{ fontWeight: 700, fontSize: 14, color: tx.type === 'credit' ? '#10B981' : '#fff' }}>{tx.type === 'credit' ? '+' : '-'}{formatNaira(tx.amount)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <BottomNav active="dashboard" onAIClick={() => setShowAI(true)} />
      
      {/* Floating Support Button */}
      <button
        onClick={() => { setShowSupport(true); setUnreadSupport(0); }}
        style={{
          position: 'fixed',
          bottom: 90,
          right: 20,
          width: 56,
          height: 56,
          borderRadius: '50%',
          background: 'linear-gradient(135deg, #10B981, #06B6D4)',
          border: 'none',
          boxShadow: '0 4px 20px rgba(16, 185, 129, 0.4)',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 100
        }}
      >
        <MessageCircle size={24} color="#fff" />
        {unreadSupport > 0 && (
          <span style={{
            position: 'absolute',
            top: -4,
            right: -4,
            width: 22,
            height: 22,
            borderRadius: '50%',
            background: '#EF4444',
            color: '#fff',
            fontSize: 11,
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            border: '2px solid #0F0F1A'
          }}>
            {unreadSupport > 9 ? '9+' : unreadSupport}
          </span>
        )}
      </button>

      {showAI && <AIChat onClose={() => setShowAI(false)} />}
      {showTransfer && <TransferModal onClose={() => setShowTransfer(false)} onSuccess={loadData} />}
      {showSupport && <SupportChat onClose={() => { setShowSupport(false); loadUnreadCount(); }} />}
    </div>
  );
}