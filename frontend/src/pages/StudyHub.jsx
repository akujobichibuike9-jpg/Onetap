import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api';
import { formatNaira, useUser } from '../App';
import { ArrowLeft, Brain, Loader, Lock, Rocket, X, ExternalLink, Maximize2, Minimize2 } from 'lucide-react';

const studyHubStyles = `
  .studyhub-container {
    min-height: 100vh;
    background: #0A0A0F;
    color: #fff;
  }
  .studyhub-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 16px 20px;
    background: rgba(15, 15, 20, 0.95);
    border-bottom: 1px solid rgba(255,255,255,0.06);
    position: sticky;
    top: 0;
    z-index: 50;
    backdrop-filter: blur(20px);
  }
  .studyhub-iframe-container {
    width: 100%;
    height: calc(100vh - 60px);
    position: relative;
  }
  .studyhub-iframe {
    width: 100%;
    height: 100%;
    border: none;
    background: #fff;
  }
  .studyhub-loading {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    background: #0A0A0F;
    gap: 16px;
  }
  .purchase-modal {
    position: fixed;
    inset: 0;
    background: rgba(0,0,0,0.85);
    backdrop-filter: blur(10px);
    display: flex;
    align-items: flex-start;
    justify-content: center;
    z-index: 100;
    padding: 20px;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
  }
  .purchase-card {
    background: #13131A;
    border-radius: 24px;
    max-width: 400px;
    width: 100%;
    border: 1px solid rgba(255,255,255,0.08);
    overflow: hidden;
    margin: auto;
  }
  .hero-gradient {
    background: linear-gradient(135deg, #059669 0%, #10B981 50%, #34D399 100%);
    padding: 32px 24px;
    text-align: center;
    position: relative;
    overflow: hidden;
  }
  .hero-gradient::before {
    content: '';
    position: absolute;
    top: -50%;
    right: -50%;
    width: 100%;
    height: 100%;
    background: radial-gradient(circle, rgba(255,255,255,0.2) 0%, transparent 70%);
  }
  .feature-item {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 16px;
    background: rgba(255,255,255,0.03);
    border-radius: 12px;
    margin-bottom: 10px;
  }
  .price-box {
    background: rgba(16,185,129,0.15);
    border: 1px solid rgba(16,185,129,0.3);
    border-radius: 16px;
    padding: 20px;
    text-align: center;
    margin: 20px 0;
  }
  .unlock-btn {
    width: 100%;
    padding: 18px;
    border-radius: 14px;
    background: linear-gradient(135deg, #059669, #10B981);
    border: none;
    color: #fff;
    font-size: 16px;
    font-weight: 700;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    box-shadow: 0 4px 20px rgba(16,185,129,0.3);
    transition: transform 0.2s, box-shadow 0.2s;
  }
  .unlock-btn:hover {
    transform: translateY(-2px);
    box-shadow: 0 6px 25px rgba(16,185,129,0.4);
  }
  .unlock-btn:disabled {
    opacity: 0.6;
    cursor: not-allowed;
    transform: none;
  }
  @keyframes spin {
    to { transform: rotate(360deg); }
  }
  .spin {
    animation: spin 1s linear infinite;
  }
`;

export default function StudyHub() {
  const navigate = useNavigate();
  const { user, refreshUser } = useUser();
  const [hasAccess, setHasAccess] = useState(null); // null = loading, false = no access, true = has access
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [purchasing, setPurchasing] = useState(false);
  const [error, setError] = useState('');
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    // Inject styles
    const styleId = 'studyhub-styles';
    if (!document.getElementById(styleId)) {
      const style = document.createElement('style');
      style.id = styleId;
      style.textContent = studyHubStyles;
      document.head.appendChild(style);
    }
    
    // Check access
    checkAccess();
  }, []);

  const checkAccess = async () => {
    try {
      const res = await api.get('/services/studyhub/access');
      setHasAccess(res.data.hasAccess);
    } catch (e) {
      console.error('Access check error:', e);
      setHasAccess(false);
    }
  };

  const purchaseAccess = async () => {
    if (user?.balance < 1000) {
      setError('Insufficient balance. Please fund your wallet first.');
      return;
    }
    
    setPurchasing(true);
    setError('');
    
    try {
      const res = await api.post('/services/studyhub/purchase');
      if (res.data.success) {
        await refreshUser();
        setHasAccess(true);
      }
    } catch (e) {
      setError(e.response?.data?.error || 'Purchase failed. Please try again.');
    }
    
    setPurchasing(false);
  };

  const toggleFullscreen = () => {
    setIsFullscreen(!isFullscreen);
  };

  // Loading state
  if (hasAccess === null) {
    return (
      <div className="studyhub-container" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center' }}>
          <Loader size={40} className="spin" style={{ color: '#10B981', marginBottom: 16 }} />
          <p style={{ color: 'rgba(255,255,255,0.6)' }}>Checking access...</p>
        </div>
      </div>
    );
  }

  // No access - show purchase modal
  if (!hasAccess) {
    return (
      <div className="studyhub-container">
        <div className="purchase-modal">
          <div className="purchase-card">
            {/* Hero Section */}
            <div className="hero-gradient">
              <div style={{ width: 70, height: 70, borderRadius: 20, background: 'rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px', position: 'relative', zIndex: 1 }}>
                <Brain size={36} />
              </div>
              <h2 style={{ fontSize: 24, fontWeight: 800, marginBottom: 8, position: 'relative', zIndex: 1 }}>AI Study Hub</h2>
              <p style={{ opacity: 0.9, fontSize: 14, position: 'relative', zIndex: 1 }}>Your AI-powered study companion</p>
            </div>

            {/* Content */}
            <div style={{ padding: 24 }}>
              <p style={{ color: 'rgba(255,255,255,0.7)', fontSize: 14, marginBottom: 20, lineHeight: 1.6 }}>
                Unlock lifetime access to AI-powered note-taking, summaries, and study tools. Study smarter, ace your exams! 🚀
              </p>

              {/* Features */}
              <div className="feature-item">
                <span style={{ fontSize: 20 }}>🧠</span>
                <span style={{ fontSize: 14 }}>AI-Powered Notes & Summaries</span>
              </div>
              <div className="feature-item">
                <span style={{ fontSize: 20 }}>📚</span>
                <span style={{ fontSize: 14 }}>Smart Study Assistant</span>
              </div>
              <div className="feature-item">
                <span style={{ fontSize: 20 }}>🎯</span>
                <span style={{ fontSize: 14 }}>Exam Prep & Practice Questions</span>
              </div>
              <div className="feature-item">
                <span style={{ fontSize: 20 }}>♾️</span>
                <span style={{ fontSize: 14, fontWeight: 600, color: '#10B981' }}>Lifetime Access - Pay Once!</span>
              </div>

              {/* Price */}
              <div className="price-box">
                <p style={{ color: 'rgba(255,255,255,0.6)', fontSize: 13, marginBottom: 8 }}>One-time payment</p>
                <p style={{ fontSize: 36, fontWeight: 800, color: '#10B981' }}>₦1,000</p>
                <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 12, marginTop: 8 }}>
                  Balance: {formatNaira(user?.balance)}
                </p>
              </div>

              {error && (
                <p style={{ color: '#EF4444', fontSize: 13, textAlign: 'center', marginBottom: 16 }}>{error}</p>
              )}

              <button 
                onClick={purchaseAccess} 
                disabled={purchasing}
                className="unlock-btn"
              >
                {purchasing ? (
                  <><Loader size={20} className="spin" /> Processing...</>
                ) : (
                  <><Rocket size={20} /> Unlock AI Study Hub</>
                )}
              </button>

              <button 
                onClick={() => navigate(-1)} 
                style={{ 
                  width: '100%', 
                  padding: 14, 
                  marginTop: 12, 
                  background: 'transparent', 
                  border: '1px solid rgba(255,255,255,0.1)', 
                  borderRadius: 12, 
                  color: 'rgba(255,255,255,0.6)', 
                  fontSize: 14, 
                  cursor: 'pointer' 
                }}
              >
                Maybe Later
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Has access - show embedded BuikeCore
  return (
    <div className="studyhub-container">
      {/* Header */}
      {!isFullscreen && (
        <div className="studyhub-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button 
              onClick={() => navigate(-1)} 
              style={{ 
                width: 40, height: 40, borderRadius: 12, 
                background: 'rgba(255,255,255,0.05)', 
                border: 'none', color: '#fff', 
                cursor: 'pointer', display: 'flex', 
                alignItems: 'center', justifyContent: 'center' 
              }}
            >
              <ArrowLeft size={20} />
            </button>
            <div>
              <h1 style={{ fontSize: 16, fontWeight: 700 }}>AI Study Hub</h1>
              <p style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)' }}>Powered by BuikeCore</p>
            </div>
          </div>
          
          <div style={{ display: 'flex', gap: 8 }}>
            <button 
              onClick={toggleFullscreen}
              style={{ 
                width: 40, height: 40, borderRadius: 12, 
                background: 'rgba(255,255,255,0.05)', 
                border: 'none', color: 'rgba(255,255,255,0.6)', 
                cursor: 'pointer', display: 'flex', 
                alignItems: 'center', justifyContent: 'center' 
              }}
            >
              <Maximize2 size={18} />
            </button>
          </div>
        </div>
      )}

      {/* Fullscreen exit button */}
      {isFullscreen && (
        <button 
          onClick={toggleFullscreen}
          style={{ 
            position: 'fixed', top: 16, right: 16, zIndex: 60,
            width: 44, height: 44, borderRadius: 12, 
            background: 'rgba(0,0,0,0.8)', 
            border: '1px solid rgba(255,255,255,0.1)', 
            color: '#fff', cursor: 'pointer', 
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            backdropFilter: 'blur(10px)'
          }}
        >
          <Minimize2 size={20} />
        </button>
      )}

      {/* Iframe Container */}
      <div 
        className="studyhub-iframe-container" 
        style={{ height: isFullscreen ? '100vh' : 'calc(100vh - 60px)' }}
      >
        {/* Loading overlay */}
        {!iframeLoaded && (
          <div className="studyhub-loading">
            <div style={{ width: 60, height: 60, borderRadius: 16, background: 'linear-gradient(135deg, #059669, #10B981)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Brain size={30} />
            </div>
            <Loader size={24} className="spin" style={{ color: '#10B981' }} />
            <p style={{ color: 'rgba(255,255,255,0.6)', fontSize: 14 }}>Loading AI Study Hub...</p>
          </div>
        )}
        
        {/* The actual iframe - URL is hidden from user */}
        <iframe
          src="https://buikecore.com"
          className="studyhub-iframe"
          onLoad={() => setIframeLoaded(true)}
          title="AI Study Hub"
          allow="clipboard-read; clipboard-write"
          sandbox="allow-same-origin allow-scripts allow-popups allow-forms allow-modals"
          style={{ opacity: iframeLoaded ? 1 : 0 }}
        />
      </div>
    </div>
  );
}
