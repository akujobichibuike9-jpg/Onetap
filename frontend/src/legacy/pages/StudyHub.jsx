import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../api';
import { formatNaira, useUser } from '../shared';
import { ArrowLeft, Loader, BookOpen, Brain, Sparkles, CheckCircle, Zap } from 'lucide-react';

export default function StudyHub() {
  const navigate = useNavigate();
  const { user, refreshUser } = useUser();
  const [loading, setLoading] = useState(true);
  const [hasAccess, setHasAccess] = useState(false);
  const [purchasing, setPurchasing] = useState(false);
  const [error, setError] = useState('');
  const [iframeLoaded, setIframeLoaded] = useState(false);

  useEffect(() => { checkAccess(); }, []);

  const checkAccess = async () => {
    try {
      setLoading(true);
      const res = await api.get('/services/studyhub/access');
      setHasAccess(!!res.data.hasAccess);
    } catch (err) {
      console.error('Access check failed:', err);
      setHasAccess(false);
    }
    setLoading(false);
  };

  const handlePurchase = async () => {
    setPurchasing(true);
    setError('');
    try {
      const res = await api.post('/services/studyhub/purchase');
      if (res.data.success) {
        setHasAccess(true);
        refreshUser();
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Purchase failed. Please try again.');
    }
    setPurchasing(false);
  };

  // Loading
  if (loading) return (
    <div style={{ minHeight: '100vh', background: '#0A0A0F', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <Loader size={32} style={{ color: '#14B8A6', animation: 'spin 1s linear infinite' }} />
      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
    </div>
  );

  // HAS ACCESS — seamless full-screen iframe
  if (hasAccess) return (
    <div style={{ position: 'fixed', inset: 0, background: '#0A0A0F', zIndex: 9999 }}>
      {/* Tiny back button - top left, fades in on hover */}
      <button
        onClick={() => navigate('/dashboard')}
        style={{ position: 'fixed', top: 10, left: 10, zIndex: 10000, width: 36, height: 36, borderRadius: 10, background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(8px)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', opacity: 0.3, transition: 'opacity 0.2s' }}
        onMouseEnter={e => e.currentTarget.style.opacity = '1'}
        onMouseLeave={e => e.currentTarget.style.opacity = '0.3'}
      >
        <ArrowLeft size={18} />
      </button>

      {/* Loading indicator while iframe loads */}
      {!iframeLoaded && (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
          <Loader size={28} style={{ color: '#14B8A6', animation: 'spin 1s linear infinite' }} />
          <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 14 }}>Loading Study Hub...</p>
          <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
        </div>
      )}

      {/* Seamless iframe */}
      <iframe
        src="https://buikecore.com"
        onLoad={() => setIframeLoaded(true)}
        style={{
          width: '100%',
          height: '100%',
          border: 'none',
          display: iframeLoaded ? 'block' : 'none',
        }}
        allow="clipboard-write; microphone; camera"
        title="AI Study Hub"
      />
    </div>
  );

  // NO ACCESS — purchase screen
  return (
    <div style={{ minHeight: '100vh', background: '#0A0A0F', color: '#fff' }}>
      {/* Header */}
      <div style={{ padding: '16px 20px', display: 'flex', alignItems: 'center', gap: 16, borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
        <button onClick={() => navigate('/dashboard')} style={{ width: 40, height: 40, borderRadius: 12, background: 'rgba(255,255,255,0.05)', border: 'none', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
          <ArrowLeft size={20} />
        </button>
        <h1 style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>AI Study Hub</h1>
      </div>

      <div style={{ padding: 20, maxWidth: 440, margin: '0 auto' }}>
        {/* Hero */}
        <div style={{ textAlign: 'center', padding: '40px 0 32px' }}>
          <div style={{ width: 80, height: 80, borderRadius: 24, background: 'linear-gradient(135deg, #14B8A6, #0D9488)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px', fontSize: 36 }}>🧠</div>
          <h2 style={{ fontSize: 26, fontWeight: 700, margin: '0 0 10px' }}>AI Study Hub</h2>
          <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 15, lineHeight: 1.5 }}>Your personal AI-powered study companion. One-time payment, lifetime access.</p>
        </div>

        {/* Features */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 28 }}>
          {[
            { icon: <Brain size={18} />, text: 'AI-powered note taking & summaries', color: '#14B8A6' },
            { icon: <Sparkles size={18} />, text: 'Smart flashcards & quizzes', color: '#F59E0B' },
            { icon: <BookOpen size={18} />, text: 'Exam preparation & practice', color: '#8B5CF6' },
            { icon: <Zap size={18} />, text: 'Lifetime access — pay once', color: '#10B981' },
          ].map((f, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: 14, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12 }}>
              <div style={{ width: 40, height: 40, borderRadius: 10, background: `${f.color}15`, display: 'flex', alignItems: 'center', justifyContent: 'center', color: f.color, flexShrink: 0 }}>{f.icon}</div>
              <p style={{ color: 'rgba(255,255,255,0.8)', fontSize: 14, margin: 0 }}>{f.text}</p>
            </div>
          ))}
        </div>

        {/* Price card */}
        <div style={{ background: 'linear-gradient(135deg, rgba(20,184,166,0.15), rgba(20,184,166,0.05))', border: '1px solid rgba(20,184,166,0.3)', borderRadius: 16, padding: 24, textAlign: 'center', marginBottom: 20 }}>
          <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 13, margin: '0 0 6px' }}>One-time payment</p>
          <p style={{ fontSize: 36, fontWeight: 700, color: '#14B8A6', margin: '0 0 4px' }}>₦1,000</p>
          <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: 12, margin: 0 }}>No subscriptions. No renewals. Ever.</p>
        </div>

        {/* Balance */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', background: 'rgba(255,255,255,0.03)', borderRadius: 10, marginBottom: 16, fontSize: 13 }}>
          <span style={{ color: 'rgba(255,255,255,0.5)' }}>Your balance</span>
          <span style={{ color: '#10B981', fontWeight: 700 }}>{formatNaira(user?.balance)}</span>
        </div>

        {/* Error */}
        {error && (
          <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 10, padding: 12, marginBottom: 16, color: '#EF4444', fontSize: 13 }}>{error}</div>
        )}

        {/* Buy button */}
        <button
          onClick={handlePurchase}
          disabled={purchasing}
          style={{ width: '100%', padding: 16, borderRadius: 14, background: 'linear-gradient(135deg, #14B8A6, #0D9488)', border: 'none', color: '#fff', fontSize: 16, fontWeight: 700, cursor: purchasing ? 'wait' : 'pointer', opacity: purchasing ? 0.7 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
        >
          {purchasing ? <><Loader size={18} style={{ animation: 'spin 1s linear infinite' }} /> Processing...</> : <><CheckCircle size={18} /> Get Lifetime Access</>}
        </button>
        <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
      </div>
    </div>
  );
}
