import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../api';
import { C, formatNaira, useUser } from '../shared';
import { ArrowLeft, GraduationCap, Check, AlertCircle, Phone, Copy, CheckCircle } from 'lucide-react';

export default function Education() {
  const navigate = useNavigate();
  const { user, refreshUser } = useUser();
  const [providers, setProviders] = useState([]);
  const [provider, setProvider] = useState(null);
  const [pins, setPins] = useState([]);
  const [pin, setPin] = useState(null);
  const [phone, setPhone] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  // Load providers on mount
  useEffect(() => { 
    api.get('/education/providers').then(r => setProviders(r.data.providers || []));
  }, []);

  // Load pins when provider changes
  useEffect(() => {
    if (provider) {
      api.get(`/education/pins/${provider.id}`).then(r => {
        setPins(r.data.pins || []);
        setPin(null);
      });
    }
  }, [provider]);

  // Pre-fill phone from user profile
  useEffect(() => {
    if (user?.phone) {
      setPhone(user.phone);
    }
  }, [user]);

  const totalPrice = pin ? pin.price * quantity : 0;

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const purchase = async () => {
    if (!provider || !pin || phone.length !== 11) {
      setError('Please fill all fields correctly');
      return;
    }
    if (totalPrice > user.balance) {
      setError('Insufficient balance');
      return;
    }
    
    setError('');
    setLoading(true);
    
    try {
      const res = await api.post('/education/purchase', {
        providerId: provider.id,
        pinId: pin.id,
        phone,
        quantity
      });
      setSuccess(res.data);
      await refreshUser();
    } catch (e) {
      setError(e.response?.data?.error || 'Purchase failed');
    }
    setLoading(false);
  };

  // Success Screen
  if (success) {
    return (
      <div style={{ minHeight: '100vh', background: C.bg, padding: 20, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ width: 80, height: 80, borderRadius: 40, background: C.grad3, display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 24 }}>
          <Check size={40} color="#fff" />
        </div>
        <h2 style={{ fontSize: 24, fontWeight: 700, marginBottom: 8, color: C.text }}>Purchase Successful!</h2>
        <p style={{ color: C.textSec, marginBottom: 24, textAlign: 'center' }}>{success.product}</p>
        
        <div style={{ width: '100%', maxWidth: 380, background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 16, padding: 20, marginBottom: 24 }}>
          
          {/* PIN Display - Highlighted */}
          {success.pin && success.pin !== 'Check SMS for PIN' && (
            <div style={{ background: 'rgba(139,92,246,0.1)', border: '1px solid rgba(139,92,246,0.3)', borderRadius: 12, padding: 16, marginBottom: 16 }}>
              <p style={{ color: C.textMuted, fontSize: 12, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 1 }}>Your PIN</p>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <p style={{ color: C.primary, fontSize: 20, fontWeight: 700, letterSpacing: 2 }}>{success.pin}</p>
                <button 
                  onClick={() => copyToClipboard(success.pin)}
                  style={{ background: 'rgba(139,92,246,0.2)', border: 'none', borderRadius: 8, padding: '8px 12px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}
                >
                  {copied ? <CheckCircle size={16} color="#10B981" /> : <Copy size={16} color={C.primary} />}
                  <span style={{ color: C.primary, fontSize: 12 }}>{copied ? 'Copied!' : 'Copy'}</span>
                </button>
              </div>
            </div>
          )}
          
          {/* Serial Number if available */}
          {success.serial && (
            <div style={{ background: 'rgba(6,182,212,0.1)', border: '1px solid rgba(6,182,212,0.3)', borderRadius: 12, padding: 16, marginBottom: 16 }}>
              <p style={{ color: C.textMuted, fontSize: 12, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 1 }}>Serial Number</p>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <p style={{ color: '#06B6D4', fontSize: 16, fontWeight: 600 }}>{success.serial}</p>
                <button 
                  onClick={() => copyToClipboard(success.serial)}
                  style={{ background: 'rgba(6,182,212,0.2)', border: 'none', borderRadius: 8, padding: '8px 12px', cursor: 'pointer' }}
                >
                  <Copy size={16} color="#06B6D4" />
                </button>
              </div>
            </div>
          )}
          
          {/* Transaction Details */}
          {[
            ['Reference', success.reference],
            ['Product', success.product],
            ['Quantity', success.quantity],
            ['Amount', formatNaira(success.amount)],
            ['Phone', success.phone],
            ['New Balance', formatNaira(success.newBalance)]
          ].map(([k, v]) => (
            <div key={k} style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 0', borderBottom: `1px solid ${C.borderLight}` }}>
              <span style={{ color: C.textMuted, fontSize: 13 }}>{k}</span>
              <span style={{ color: C.text, fontSize: 13, fontWeight: 600 }}>{v}</span>
            </div>
          ))}
        </div>
        
        {/* Instructions */}
        <div style={{ width: '100%', maxWidth: 380, background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.3)', borderRadius: 12, padding: 16, marginBottom: 24 }}>
          <p style={{ color: '#F59E0B', fontSize: 13, lineHeight: 1.6 }}>
            💡 <strong>How to use:</strong> Visit the official website ({provider?.name}) and enter your PIN to access the service.
          </p>
        </div>
        
        <button 
          onClick={() => navigate('/dashboard')} 
          style={{ width: '100%', maxWidth: 380, padding: 16, borderRadius: 14, border: 'none', background: C.grad1, color: '#fff', fontSize: 15, fontWeight: 600, cursor: 'pointer' }}
        >
          Done
        </button>
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', background: C.bg, paddingBottom: 40 }}>
      <div style={{ maxWidth: 500, margin: '0 auto', padding: 20 }}>
        
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 28 }}>
          <button 
            onClick={() => navigate(-1)} 
            style={{ width: 44, height: 44, borderRadius: 14, background: C.bgCard, border: `1px solid ${C.border}`, color: C.textSec, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <ArrowLeft size={20} />
          </button>
          <div>
            <h1 style={{ fontSize: 22, fontWeight: 700, color: C.text }}>Education Pins</h1>
            <p style={{ color: C.textSec, fontSize: 13 }}>WAEC, JAMB, NECO & NABTEB</p>
          </div>
        </div>

        {/* Error Display */}
        {error && (
          <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 12, padding: 14, marginBottom: 20, color: C.error, fontSize: 13, display: 'flex', alignItems: 'center', gap: 10 }}>
            <AlertCircle size={18} /> {error}
          </div>
        )}

        {/* Provider Selection */}
        <label style={{ display: 'block', fontSize: 13, color: C.textSec, marginBottom: 12, fontWeight: 500 }}>Select Exam Body</label>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12, marginBottom: 24 }}>
          {providers.map(p => (
            <button 
              key={p.id} 
              onClick={() => setProvider(p)} 
              style={{ 
                padding: '18px 14px', 
                borderRadius: 16, 
                background: provider?.id === p.id ? 'rgba(139,92,246,0.15)' : C.bgCard, 
                border: provider?.id === p.id ? `2px solid ${C.primary}` : `1px solid ${C.border}`, 
                cursor: 'pointer', 
                textAlign: 'left',
                transition: 'all 0.2s'
              }}
            >
              <div style={{ fontSize: 24, marginBottom: 8 }}>{p.logo}</div>
              <div style={{ fontSize: 14, fontWeight: 600, color: provider?.id === p.id ? C.primary : C.text }}>{p.name}</div>
              <div style={{ fontSize: 11, color: C.textMuted, marginTop: 4 }}>{p.description}</div>
            </button>
          ))}
        </div>

        {/* Pin Type Selection */}
        {provider && pins.length > 0 && (
          <>
            <label style={{ display: 'block', fontSize: 13, color: C.textSec, marginBottom: 12, fontWeight: 500 }}>Select Product</label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 24 }}>
              {pins.map(p => (
                <button 
                  key={p.id} 
                  onClick={() => setPin(p)} 
                  style={{ 
                    padding: 16, 
                    borderRadius: 14, 
                    background: pin?.id === p.id ? 'rgba(139,92,246,0.1)' : C.bgCard, 
                    border: pin?.id === p.id ? `2px solid ${C.primary}` : `1px solid ${C.border}`, 
                    cursor: 'pointer', 
                    textAlign: 'left',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center'
                  }}
                >
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 600, color: pin?.id === p.id ? C.primary : C.text, marginBottom: 4 }}>{p.name}</div>
                    <div style={{ fontSize: 12, color: C.textMuted }}>{p.description}</div>
                  </div>
                  <div style={{ fontSize: 16, fontWeight: 700, color: C.primary }}>{formatNaira(p.price)}</div>
                </button>
              ))}
            </div>
          </>
        )}

        {/* Phone Number Input */}
        {pin && (
          <>
            <label style={{ display: 'block', fontSize: 13, color: C.textSec, marginBottom: 12, fontWeight: 500 }}>Phone Number (to receive PIN)</label>
            <div style={{ position: 'relative', marginBottom: 24 }}>
              <Phone size={18} color={C.textMuted} style={{ position: 'absolute', left: 18, top: '50%', transform: 'translateY(-50%)' }} />
              <input 
                value={phone} 
                onChange={e => setPhone(e.target.value.replace(/\D/g, '').slice(0, 11))} 
                placeholder="08012345678" 
                style={{ 
                  width: '100%', 
                  padding: '18px 18px 18px 52px', 
                  borderRadius: 14, 
                  background: C.bgCard, 
                  border: `1px solid ${C.border}`, 
                  color: C.text, 
                  fontSize: 15 
                }} 
              />
            </div>

            {/* Quantity Selection (for result checkers) */}
            {pin.id.includes('result') && (
              <>
                <label style={{ display: 'block', fontSize: 13, color: C.textSec, marginBottom: 12, fontWeight: 500 }}>Quantity</label>
                <div style={{ display: 'flex', gap: 10, marginBottom: 24 }}>
                  {[1, 2, 3, 4, 5].map(q => (
                    <button 
                      key={q} 
                      onClick={() => setQuantity(q)} 
                      style={{ 
                        flex: 1, 
                        padding: '14px 0', 
                        borderRadius: 12, 
                        background: quantity === q ? C.primary : C.bgCard, 
                        border: quantity === q ? 'none' : `1px solid ${C.border}`, 
                        color: quantity === q ? '#fff' : C.text, 
                        fontSize: 15, 
                        fontWeight: 600, 
                        cursor: 'pointer' 
                      }}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </>
            )}
          </>
        )}

        {/* Price Summary */}
        {pin && (
          <div style={{ background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 14, padding: 18, marginBottom: 24 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
              <span style={{ color: C.textMuted, fontSize: 13 }}>Product</span>
              <span style={{ color: C.text, fontSize: 13 }}>{pin.name}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
              <span style={{ color: C.textMuted, fontSize: 13 }}>Unit Price</span>
              <span style={{ color: C.textSec, fontSize: 13 }}>{formatNaira(pin.price)}</span>
            </div>
            {quantity > 1 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                <span style={{ color: C.textMuted, fontSize: 13 }}>Quantity</span>
                <span style={{ color: C.textSec, fontSize: 13 }}>× {quantity}</span>
              </div>
            )}
            <div style={{ borderTop: `1px solid ${C.borderLight}`, paddingTop: 12, display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: C.text, fontSize: 14, fontWeight: 600 }}>Total</span>
              <span style={{ color: C.primary, fontSize: 18, fontWeight: 700 }}>{formatNaira(totalPrice)}</span>
            </div>
          </div>
        )}

        {/* Balance Warning */}
        {pin && totalPrice > user?.balance && (
          <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 12, padding: 14, marginBottom: 20, color: C.error, fontSize: 13, display: 'flex', alignItems: 'center', gap: 10 }}>
            <AlertCircle size={18} /> Insufficient balance. Current: {formatNaira(user?.balance)}
          </div>
        )}

        {/* Buy Button */}
        <button 
          onClick={purchase} 
          disabled={!provider || !pin || phone.length !== 11 || totalPrice > user?.balance || loading} 
          style={{ 
            width: '100%', 
            padding: 18, 
            borderRadius: 14, 
            border: 'none', 
            background: C.grad1, 
            color: '#fff', 
            fontSize: 16, 
            fontWeight: 600, 
            cursor: 'pointer', 
            opacity: (!provider || !pin || phone.length !== 11 || totalPrice > user?.balance || loading) ? 0.5 : 1 
          }}
        >
          {loading ? 'Processing...' : `Buy ${pin?.name || 'PIN'} • ${formatNaira(totalPrice)}`}
        </button>

        {/* Info Note */}
        <div style={{ marginTop: 20, padding: 16, background: 'rgba(139,92,246,0.05)', borderRadius: 12, border: `1px solid rgba(139,92,246,0.1)` }}>
          <p style={{ color: C.textMuted, fontSize: 12, lineHeight: 1.6 }}>
            🎓 <strong>Note:</strong> PINs are delivered instantly via SMS and displayed on screen. Make sure to save your PIN immediately after purchase.
          </p>
        </div>
      </div>
    </div>
  );
}
