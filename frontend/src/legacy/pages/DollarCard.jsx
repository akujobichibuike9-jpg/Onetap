import { useState, useEffect } from 'react';
import { CreditCard, Plus, Snowflake, Flame, X, Loader, AlertTriangle } from 'lucide-react';
import api from '../../api';
import { formatNaira } from '../shared';

// Igbo & African themed card designs
const CARD_DESIGNS = {
  okuEgo: { name: 'Ọkụ Ego', subtitle: 'Crown of Wealth', gradient: 'linear-gradient(135deg, #8B5CF6 0%, #7C3AED 50%, #6D28D9 100%)' },
  ndiIchie: { name: 'Ndi Ichie', subtitle: 'Council of Elders', gradient: 'linear-gradient(135deg, #F59E0B 0%, #D97706 50%, #B45309 100%)' },
  obioma: { name: 'Obiọma', subtitle: 'Good Heart', gradient: 'linear-gradient(135deg, #008751 0%, #10B981 50%, #059669 100%)' },
  isiAgu: { name: 'Isi Agu', subtitle: 'Lion Head', gradient: 'linear-gradient(135deg, #1F2937 0%, #111827 50%, #0F172A 100%)' },
  mmiri: { name: 'Mmiri', subtitle: 'Water Spirit', gradient: 'linear-gradient(135deg, #0EA5E9 0%, #0284C7 50%, #0369A1 100%)' },
  adaEze: { name: 'Ada Eze', subtitle: 'King\'s Daughter', gradient: 'linear-gradient(135deg, #EC4899 0%, #DB2777 50%, #BE185D 100%)' },
  naija: { name: 'Naịjá', subtitle: 'Giant of Africa', gradient: 'linear-gradient(135deg, #008751 0%, #FFFFFF 50%, #008751 100%)' },
  ogene: { name: 'Ogene', subtitle: 'Traditional Bell', gradient: 'linear-gradient(135deg, #CD7F32 0%, #B8860B 50%, #DAA520 100%)' },
};

export default function DollarCard({ user, refreshUser }) {
  const [card, setCard] = useState(null);
  const [settings, setSettings] = useState({ card_creation_fee: 0, card_requires_kyc: false, card_funding_fee_percent: 2 });
  const [selectedDesign, setSelectedDesign] = useState('okuEgo');
  const [userKycVerified, setUserKycVerified] = useState(false);
  const [loading, setLoading] = useState(true);
  
  // Modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showFundModal, setShowFundModal] = useState(false);
  
  // Actions
  const [creating, setCreating] = useState(false);
  const [funding, setFunding] = useState(false);
  const [fundAmount, setFundAmount] = useState('');
  const [fundError, setFundError] = useState('');

  // Load card data
  useEffect(() => {
    loadCardData();
  }, []);

  const loadCardData = async () => {
    setLoading(true);
    try {
      const [cardRes, settingsRes, kycRes] = await Promise.all([
        api.get('/cards').catch(() => ({ data: { card: null } })),
        api.get('/cards/settings').catch(() => ({ data: {} })),
        api.get('/kyc/status').catch(() => ({ data: { verified: false } }))
      ]);
      setCard(cardRes.data.card);
      if (settingsRes.data) setSettings(prev => ({ ...prev, ...settingsRes.data }));
      setUserKycVerified(kycRes.data.verified);
      if (cardRes.data.card?.card_design) setSelectedDesign(cardRes.data.card.card_design);
    } catch (e) {
      console.error('Load card error:', e);
    }
    setLoading(false);
  };

  const createCard = async () => {
    setCreating(true);
    try {
      const res = await api.post('/cards/create', { design: selectedDesign });
      if (res.data.card) {
        setCard(res.data.card);
        setShowCreateModal(false);
        if (refreshUser) refreshUser();
      }
    } catch (e) {
      alert(e.response?.data?.error || 'Failed to create card');
    }
    setCreating(false);
  };

  const fundCard = async () => {
    const amount = parseFloat(fundAmount);
    if (!amount || amount < 100) {
      setFundError('Minimum funding is ₦100');
      return;
    }
    if (amount > (user?.balance || 0)) {
      setFundError('Insufficient balance');
      return;
    }
    setFunding(true);
    setFundError('');
    try {
      const res = await api.post(`/cards/${card.id}/fund`, { amount_ngn: amount });
      if (res.data.card) {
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
      const res = await api.post(`/cards/${card.id}/freeze`, { freeze: !card.is_frozen });
      if (res.data.card) setCard(res.data.card);
    } catch (e) {
      alert(e.response?.data?.error || 'Failed to update card');
    }
  };

  const changeDesign = async (design) => {
    setSelectedDesign(design);
    if (card) {
      try {
        await api.post(`/cards/${card.id}/design`, { design });
      } catch (e) {
        console.error('Change design error:', e);
      }
    }
  };

  if (loading) {
    return (
      <div style={{ padding: '0 20px', marginBottom: 24 }}>
        <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 13, fontWeight: 600, marginBottom: 12 }}>💳 Dollar Card</p>
        <div style={{ background: 'rgba(255,255,255,0.03)', borderRadius: 20, padding: 40, textAlign: 'center' }}>
          <Loader size={24} style={{ animation: 'spin 1s linear infinite', color: 'rgba(255,255,255,0.3)' }} />
        </div>
      </div>
    );
  }

  return (
    <div style={{ padding: '0 20px', marginBottom: 24 }}>
      <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 13, fontWeight: 600, marginBottom: 12 }}>💳 Dollar Card</p>
      
      {card ? (
        <>
          {/* Card Display */}
          <div style={{
            background: CARD_DESIGNS[selectedDesign]?.gradient || CARD_DESIGNS.purple.gradient,
            borderRadius: 20,
            padding: 24,
            position: 'relative',
            overflow: 'hidden',
            opacity: card.is_frozen ? 0.6 : 1,
            transition: 'opacity 0.3s'
          }}>
            {/* Frozen Badge */}
            {card.is_frozen && (
              <div style={{
                position: 'absolute',
                top: 12,
                right: 12,
                background: '#3B82F6',
                padding: '4px 10px',
                borderRadius: 12,
                fontSize: 11,
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                color: '#fff'
              }}>
                <Snowflake size={12} /> Frozen
              </div>
            )}

            {/* Card Content */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24 }}>
              <div>
                <p style={{ fontSize: 12, opacity: 0.8, marginBottom: 4, color: '#fff' }}>Dollar Balance</p>
                <p style={{ fontSize: 32, fontWeight: 700, color: '#fff' }}>${card.balance_usd?.toFixed(2) || '0.00'}</p>
              </div>
              <span style={{ fontSize: 20, fontWeight: 700, opacity: 0.9, color: '#fff' }}>VISA</span>
            </div>

            <p style={{ fontSize: 18, letterSpacing: 3, fontFamily: 'monospace', color: '#fff', marginBottom: 8 }}>
              •••• •••• •••• {card.last_four}
            </p>
            <p style={{ fontSize: 12, opacity: 0.7, color: '#fff' }}>{user?.name || 'CARD HOLDER'}</p>
          </div>

          {/* Action Buttons */}
          <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
            <button
              onClick={() => setShowFundModal(true)}
              disabled={card.is_frozen}
              style={{
                flex: 1,
                padding: 14,
                borderRadius: 14,
                background: card.is_frozen ? 'rgba(255,255,255,0.05)' : 'linear-gradient(135deg, #10B981, #06B6D4)',
                border: 'none',
                color: '#fff',
                fontSize: 14,
                fontWeight: 600,
                cursor: card.is_frozen ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6
              }}
            >
              <Plus size={16} /> Fund Card
            </button>
            <button
              onClick={toggleFreeze}
              style={{
                flex: 1,
                padding: 14,
                borderRadius: 14,
                background: 'rgba(255,255,255,0.08)',
                border: '1px solid rgba(255,255,255,0.1)',
                color: '#fff',
                fontSize: 14,
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6
              }}
            >
              {card.is_frozen ? <><Flame size={16} /> Unfreeze</> : <><Snowflake size={16} /> Freeze</>}
            </button>
          </div>

          {/* Design Selector */}
          <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
            {Object.entries(CARD_DESIGNS).map(([key, design]) => (
              <button
                key={key}
                onClick={() => changeDesign(key)}
                title={design.name}
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  background: design.gradient,
                  border: selectedDesign === key ? '2px solid #fff' : '2px solid transparent',
                  cursor: 'pointer',
                  transition: 'transform 0.2s',
                  transform: selectedDesign === key ? 'scale(1.1)' : 'scale(1)'
                }}
              />
            ))}
          </div>
        </>
      ) : (
        /* Create Card Button */
        <button
          onClick={() => setShowCreateModal(true)}
          style={{
            width: '100%',
            padding: 24,
            borderRadius: 20,
            background: 'rgba(255,255,255,0.03)',
            border: '2px dashed rgba(255,255,255,0.1)',
            color: 'rgba(255,255,255,0.6)',
            fontSize: 15,
            cursor: 'pointer',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 10
          }}
        >
          <CreditCard size={36} style={{ opacity: 0.5 }} />
          <span>Create Dollar Card {settings.card_creation_fee > 0 ? `— ${formatNaira(settings.card_creation_fee)}` : '— Free'}</span>
        </button>
      )}

      {/* CREATE CARD MODAL */}
      {showCreateModal && (
        <div 
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20 }}
          onClick={() => setShowCreateModal(false)}
        >
          <div 
            style={{ width: '100%', maxWidth: 400, background: '#1a1a2e', borderRadius: 20, overflow: 'hidden' }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{ padding: 20, borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ fontSize: 18, fontWeight: 700, color: '#fff', margin: 0 }}>Create Dollar Card</h2>
              <button onClick={() => setShowCreateModal(false)} style={{ background: 'rgba(255,255,255,0.05)', border: 'none', borderRadius: 10, width: 36, height: 36, cursor: 'pointer', color: 'rgba(255,255,255,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: 20 }}>
              <p style={{ color: 'rgba(255,255,255,0.6)', fontSize: 14, marginBottom: 20 }}>Choose your card design:</p>
              
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12, marginBottom: 24 }}>
                {Object.entries(CARD_DESIGNS).map(([key, design]) => (
                  <button
                    key={key}
                    onClick={() => setSelectedDesign(key)}
                    style={{
                      padding: 16,
                      borderRadius: 14,
                      background: design.gradient,
                      border: selectedDesign === key ? '3px solid #fff' : '3px solid transparent',
                      cursor: 'pointer',
                      textAlign: 'left',
                      transition: 'transform 0.2s',
                      transform: selectedDesign === key ? 'scale(1.02)' : 'scale(1)'
                    }}
                  >
                    <p style={{ fontWeight: 700, fontSize: 14, color: '#fff', margin: 0 }}>{design.name}</p>
                    <p style={{ fontSize: 11, color: 'rgba(255,255,255,0.7)', margin: '4px 0 0' }}>{design.subtitle}</p>
                  </button>
                ))}
              </div>

              {settings.card_requires_kyc && !userKycVerified && (
                <div style={{ background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.3)', borderRadius: 12, padding: 14, marginBottom: 16, display: 'flex', alignItems: 'center', gap: 10 }}>
                  <AlertTriangle size={18} color="#F59E0B" />
                  <p style={{ fontSize: 13, color: '#F59E0B', margin: 0 }}>KYC verification required. Complete in Profile.</p>
                </div>
              )}

              <button
                onClick={createCard}
                disabled={creating || (settings.card_requires_kyc && !userKycVerified)}
                style={{
                  width: '100%',
                  padding: 16,
                  borderRadius: 14,
                  background: (creating || (settings.card_requires_kyc && !userKycVerified)) ? 'rgba(255,255,255,0.05)' : 'linear-gradient(135deg, #8B5CF6, #6366F1)',
                  border: 'none',
                  color: '#fff',
                  fontSize: 15,
                  fontWeight: 600,
                  cursor: (creating || (settings.card_requires_kyc && !userKycVerified)) ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8
                }}
              >
                {creating ? <><Loader size={18} style={{ animation: 'spin 1s linear infinite' }} /> Creating...</> : `Create Card ${settings.card_creation_fee > 0 ? `— ${formatNaira(settings.card_creation_fee)}` : '— Free'}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FUND CARD MODAL */}
      {showFundModal && (
        <div 
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20 }}
          onClick={() => setShowFundModal(false)}
        >
          <div 
            style={{ width: '100%', maxWidth: 400, background: '#1a1a2e', borderRadius: 20, overflow: 'hidden' }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{ padding: 20, borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ fontSize: 18, fontWeight: 700, color: '#fff', margin: 0 }}>Fund Dollar Card</h2>
              <button onClick={() => setShowFundModal(false)} style={{ background: 'rgba(255,255,255,0.05)', border: 'none', borderRadius: 10, width: 36, height: 36, cursor: 'pointer', color: 'rgba(255,255,255,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: 20 }}>
              <div style={{ marginBottom: 20 }}>
                <label style={{ fontSize: 13, color: 'rgba(255,255,255,0.5)', marginBottom: 8, display: 'block' }}>Amount (NGN)</label>
                <input
                  type="number"
                  value={fundAmount}
                  onChange={e => { setFundAmount(e.target.value); setFundError(''); }}
                  placeholder="Enter amount in Naira"
                  style={{
                    width: '100%',
                    padding: 16,
                    borderRadius: 12,
                    background: 'rgba(255,255,255,0.05)',
                    border: '1px solid rgba(255,255,255,0.1)',
                    color: '#fff',
                    fontSize: 20,
                    fontWeight: 600,
                    boxSizing: 'border-box'
                  }}
                />
                <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)', marginTop: 8 }}>
                  Balance: {formatNaira(user?.balance || 0)} • Fee: {settings.card_funding_fee_percent}%
                </p>
              </div>

              {fundError && (
                <p style={{ color: '#EF4444', fontSize: 13, marginBottom: 16 }}>{fundError}</p>
              )}

              <button
                onClick={fundCard}
                disabled={funding || !fundAmount}
                style={{
                  width: '100%',
                  padding: 16,
                  borderRadius: 14,
                  background: (funding || !fundAmount) ? 'rgba(255,255,255,0.05)' : 'linear-gradient(135deg, #10B981, #06B6D4)',
                  border: 'none',
                  color: '#fff',
                  fontSize: 15,
                  fontWeight: 600,
                  cursor: (funding || !fundAmount) ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8
                }}
              >
                {funding ? <><Loader size={18} style={{ animation: 'spin 1s linear infinite' }} /> Processing...</> : 'Fund Card'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
