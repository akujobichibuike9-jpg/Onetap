import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../api';
import { formatNaira, useUser } from '../shared';
import { ArrowLeft, Phone, Search, Loader, Copy, Check, RefreshCw, X, Clock, ChevronRight, AlertTriangle } from 'lucide-react';

// Brand colors and icons for popular services
const SERVICE_BRANDS = {
  'whatsapp': { color: '#25D366', icon: '💬', bg: 'rgba(37,211,102,0.15)' },
  'telegram': { color: '#0088CC', icon: '✈️', bg: 'rgba(0,136,204,0.15)' },
  'google': { color: '#4285F4', icon: '🔍', bg: 'rgba(66,133,244,0.15)' },
  'gmail': { color: '#EA4335', icon: '📧', bg: 'rgba(234,67,53,0.15)' },
  'facebook': { color: '#1877F2', icon: '👤', bg: 'rgba(24,119,242,0.15)' },
  'instagram': { color: '#E4405F', icon: '📷', bg: 'rgba(228,64,95,0.15)' },
  'twitter': { color: '#1DA1F2', icon: '🐦', bg: 'rgba(29,161,242,0.15)' },
  'x.com': { color: '#000000', icon: '✖️', bg: 'rgba(255,255,255,0.1)' },
  'tiktok': { color: '#000000', icon: '🎵', bg: 'rgba(255,255,255,0.1)' },
  'discord': { color: '#5865F2', icon: '🎮', bg: 'rgba(88,101,242,0.15)' },
  'snapchat': { color: '#FFFC00', icon: '👻', bg: 'rgba(255,252,0,0.15)' },
  'netflix': { color: '#E50914', icon: '🎬', bg: 'rgba(229,9,20,0.15)' },
  'spotify': { color: '#1DB954', icon: '🎧', bg: 'rgba(29,185,84,0.15)' },
  'amazon': { color: '#FF9900', icon: '📦', bg: 'rgba(255,153,0,0.15)' },
  'microsoft': { color: '#00A4EF', icon: '🪟', bg: 'rgba(0,164,239,0.15)' },
  'apple': { color: '#A2AAAD', icon: '🍎', bg: 'rgba(162,170,173,0.15)' },
  'paypal': { color: '#00457C', icon: '💳', bg: 'rgba(0,69,124,0.15)' },
  'uber': { color: '#000000', icon: '🚗', bg: 'rgba(255,255,255,0.1)' },
  'lyft': { color: '#FF00BF', icon: '🚕', bg: 'rgba(255,0,191,0.15)' },
  'tinder': { color: '#FE3C72', icon: '🔥', bg: 'rgba(254,60,114,0.15)' },
  'bumble': { color: '#FFC629', icon: '🐝', bg: 'rgba(255,198,41,0.15)' },
  'linkedin': { color: '#0A66C2', icon: '💼', bg: 'rgba(10,102,194,0.15)' },
  'yahoo': { color: '#6001D2', icon: '📧', bg: 'rgba(96,1,210,0.15)' },
  'outlook': { color: '#0078D4', icon: '📬', bg: 'rgba(0,120,212,0.15)' },
  'steam': { color: '#1B2838', icon: '🎮', bg: 'rgba(27,40,56,0.3)' },
  'epic': { color: '#313131', icon: '🎮', bg: 'rgba(49,49,49,0.3)' },
  'coinbase': { color: '#0052FF', icon: '🪙', bg: 'rgba(0,82,255,0.15)' },
  'binance': { color: '#F0B90B', icon: '🪙', bg: 'rgba(240,185,11,0.15)' },
  'openai': { color: '#10A37F', icon: '🤖', bg: 'rgba(16,163,127,0.15)' },
  'chatgpt': { color: '#10A37F', icon: '🤖', bg: 'rgba(16,163,127,0.15)' },
  'youtube': { color: '#FF0000', icon: '▶️', bg: 'rgba(255,0,0,0.15)' },
  'twitch': { color: '#9146FF', icon: '📺', bg: 'rgba(145,70,255,0.15)' },
  'reddit': { color: '#FF4500', icon: '🔴', bg: 'rgba(255,69,0,0.15)' },
  'pinterest': { color: '#E60023', icon: '📌', bg: 'rgba(230,0,35,0.15)' },
  'airbnb': { color: '#FF5A5F', icon: '🏠', bg: 'rgba(255,90,95,0.15)' },
  'doordash': { color: '#FF3008', icon: '🍔', bg: 'rgba(255,48,8,0.15)' },
  'grubhub': { color: '#F63440', icon: '🍕', bg: 'rgba(246,52,64,0.15)' },
  'venmo': { color: '#008CFF', icon: '💸', bg: 'rgba(0,140,255,0.15)' },
  'cashapp': { color: '#00D632', icon: '💵', bg: 'rgba(0,214,50,0.15)' },
  'zelle': { color: '#6D1ED4', icon: '💜', bg: 'rgba(109,30,212,0.15)' },
  'wise': { color: '#9FE870', icon: '💱', bg: 'rgba(159,232,112,0.15)' },
  'revolut': { color: '#0075EB', icon: '🏦', bg: 'rgba(0,117,235,0.15)' },
  'stripe': { color: '#635BFF', icon: '💳', bg: 'rgba(99,91,255,0.15)' },
  'dropbox': { color: '#0061FF', icon: '📁', bg: 'rgba(0,97,255,0.15)' },
  'zoom': { color: '#2D8CFF', icon: '📹', bg: 'rgba(45,140,255,0.15)' },
  'slack': { color: '#4A154B', icon: '💬', bg: 'rgba(74,21,75,0.15)' },
  'notion': { color: '#000000', icon: '📝', bg: 'rgba(255,255,255,0.1)' },
  'figma': { color: '#F24E1E', icon: '🎨', bg: 'rgba(242,78,30,0.15)' },
  'canva': { color: '#00C4CC', icon: '🖼️', bg: 'rgba(0,196,204,0.15)' },
  'shopify': { color: '#96BF48', icon: '🛒', bg: 'rgba(150,191,72,0.15)' },
  'ebay': { color: '#E53238', icon: '🛍️', bg: 'rgba(229,50,56,0.15)' },
  'aliexpress': { color: '#FF4747', icon: '📦', bg: 'rgba(255,71,71,0.15)' },
  'wish': { color: '#2FB7EC', icon: '⭐', bg: 'rgba(47,183,236,0.15)' },
  'nike': { color: '#000000', icon: '👟', bg: 'rgba(255,255,255,0.1)' },
  'adidas': { color: '#000000', icon: '👟', bg: 'rgba(255,255,255,0.1)' },
  'default': { color: '#8B5CF6', icon: '📱', bg: 'rgba(139,92,246,0.15)' }
};

// Country flags
const COUNTRY_FLAGS = {
  'united states': '🇺🇸', 'usa': '🇺🇸', 'us': '🇺🇸',
  'united kingdom': '🇬🇧', 'uk': '🇬🇧', 'england': '🇬🇧', 'britain': '🇬🇧',
  'canada': '🇨🇦', 'netherlands': '🇳🇱', 'germany': '🇩🇪',
  'france': '🇫🇷', 'australia': '🇦🇺', 'brazil': '🇧🇷',
  'india': '🇮🇳', 'indonesia': '🇮🇩', 'philippines': '🇵🇭',
  'russia': '🇷🇺', 'mexico': '🇲🇽', 'spain': '🇪🇸',
  'italy': '🇮🇹', 'poland': '🇵🇱', 'sweden': '🇸🇪',
  'nigeria': '🇳🇬', 'south africa': '🇿🇦', 'china': '🇨🇳',
  'japan': '🇯🇵', 'korea': '🇰🇷', 'south korea': '🇰🇷', 'thailand': '🇹🇭',
  'vietnam': '🇻🇳', 'malaysia': '🇲🇾', 'singapore': '🇸🇬',
  'hong kong': '🇭🇰', 'taiwan': '🇹🇼', 'ukraine': '🇺🇦',
  'israel': '🇮🇱', 'turkey': '🇹🇷', 'egypt': '🇪🇬',
  'argentina': '🇦🇷', 'colombia': '🇨🇴', 'chile': '🇨🇱',
  'peru': '🇵🇪', 'portugal': '🇵🇹', 'belgium': '🇧🇪',
  'austria': '🇦🇹', 'switzerland': '🇨🇭', 'denmark': '🇩🇰',
  'norway': '🇳🇴', 'finland': '🇫🇮', 'ireland': '🇮🇪',
  'czech': '🇨🇿', 'romania': '🇷🇴', 'hungary': '🇭🇺',
  'greece': '🇬🇷', 'new zealand': '🇳🇿', 'pakistan': '🇵🇰',
  'bangladesh': '🇧🇩', 'kenya': '🇰🇪', 'ghana': '🇬🇭',
  'morocco': '🇲🇦', 'saudi': '🇸🇦', 'uae': '🇦🇪', 'emirates': '🇦🇪'
};

const getServiceBrand = (name) => {
  const lower = (name || '').toLowerCase();
  for (const [key, brand] of Object.entries(SERVICE_BRANDS)) {
    if (key !== 'default' && lower.includes(key)) return brand;
  }
  return SERVICE_BRANDS.default;
};

const getCountryFlag = (name) => {
  const lower = (name || '').toLowerCase();
  for (const [key, flag] of Object.entries(COUNTRY_FLAGS)) {
    if (lower.includes(key)) return flag;
  }
  return '🌍';
};

export default function VirtualNumbers() {
  const navigate = useNavigate();
  const { user, refreshUser } = useUser();
  const [step, setStep] = useState(1);
  
  const [services, setServices] = useState([]);
  const [countries, setCountries] = useState([]);
  const [selectedService, setSelectedService] = useState(null);
  const [selectedCountry, setSelectedCountry] = useState(null);
  const [price, setPrice] = useState(null);
  
  const [serviceSearch, setServiceSearch] = useState('');
  const [countrySearch, setCountrySearch] = useState('');
  
  const [loading, setLoading] = useState(true);
  const [ordering, setOrdering] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  
  const [activeOrder, setActiveOrder] = useState(null);
  const [smsCode, setSmsCode] = useState(null);
  const [copied, setCopied] = useState(false);
  const [timeLeft, setTimeLeft] = useState(null);
  
  const [history, setHistory] = useState([]);
  const [showHistory, setShowHistory] = useState(false);
  
  const pollInterval = useRef(null);
  const timerInterval = useRef(null);

  useEffect(() => {
    loadServices();
    loadActiveOrders();
    return () => {
      if (pollInterval.current) clearInterval(pollInterval.current);
      if (timerInterval.current) clearInterval(timerInterval.current);
    };
  }, []);

  const loadServices = async () => {
    try {
      const res = await api.get('/sms/services');
      setServices(res.data.services || []);
    } catch (e) {
      setError(e.response?.data?.error || 'Failed to load services');
    }
    setLoading(false);
  };

  const loadCountries = async () => {
    setLoading(true);
    try {
      const res = await api.get('/sms/countries');
      setCountries(res.data.countries || []);
    } catch (e) {
      setError(e.response?.data?.error || 'Failed to load countries');
    }
    setLoading(false);
  };

  const loadActiveOrders = async () => {
    try {
      const res = await api.get('/sms/active');
      if (res.data.orders?.length > 0) {
        const order = res.data.orders[0];
        setActiveOrder(order);
        setStep(4);
        startPolling(order.order_id);
      }
    } catch (e) {
      console.error('Load active orders error:', e);
    }
  };

  const loadHistory = async () => {
    try {
      const res = await api.get('/sms/history');
      setHistory(res.data.orders || []);
    } catch (e) {
      console.error('Load history error:', e);
    }
  };

  const selectService = async (service) => {
    setSelectedService(service);
    setStep(2);
    setCountrySearch('');
    await loadCountries();
  };

  const selectCountry = async (country) => {
    setSelectedCountry(country);
    setLoading(true);
    setError('');
    
    try {
      const res = await api.post('/sms/price', {
        service: selectedService.ID || selectedService.id,
        country: country.ID || country.id
      });
      setPrice(res.data);
      setStep(3);
    } catch (e) {
      setError(e.response?.data?.error || 'Failed to get price');
    }
    setLoading(false);
  };

  const orderNumber = async () => {
    setOrdering(true);
    setError('');
    
    try {
      const res = await api.post('/sms/order', {
        service: selectedService.ID || selectedService.id,
        country: selectedCountry.ID || selectedCountry.id,
        service_name: selectedService.name,
        country_name: selectedCountry.name
      });
      
      setActiveOrder({
        order_id: res.data.order_id,
        phone_number: res.data.phone_number,
        service_name: selectedService.name,
        country_name: selectedCountry.name,
        cost_ngn: res.data.cost_ngn
      });
      
      setTimeLeft(res.data.expires_in || 1200);
      setStep(4);
      startPolling(res.data.order_id);
      refreshUser();
    } catch (e) {
      setError(e.response?.data?.error || 'Failed to order number');
    }
    setOrdering(false);
  };

  const startPolling = (orderId) => {
    if (pollInterval.current) clearInterval(pollInterval.current);
    if (timerInterval.current) clearInterval(timerInterval.current);
    
    checkSms(orderId);
    
    pollInterval.current = setInterval(() => {
      checkSms(orderId);
    }, 5000);
    
    timerInterval.current = setInterval(() => {
      setTimeLeft(prev => {
        if (prev <= 1) {
          clearInterval(timerInterval.current);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const checkSms = async (orderId) => {
    setChecking(true);
    try {
      const res = await api.get(`/sms/check/${orderId}`);
      
      if (res.data.sms) {
        setSmsCode(res.data.sms);
        if (pollInterval.current) clearInterval(pollInterval.current);
      }
      
      if (res.data.time_left) {
        setTimeLeft(res.data.time_left);
      }
    } catch (e) {
      console.error('Check SMS error:', e);
    }
    setChecking(false);
  };

  const cancelOrder = async () => {
    if (!activeOrder) return;
    
    setOrdering(true);
    setError('');
    try {
      await api.post(`/sms/cancel/${activeOrder.order_id}`);
      
      if (pollInterval.current) clearInterval(pollInterval.current);
      if (timerInterval.current) clearInterval(timerInterval.current);
      
      setActiveOrder(null);
      setSmsCode(null);
      setSelectedService(null);
      setSelectedCountry(null);
      setPrice(null);
      setStep(1);
      refreshUser();
    } catch (e) {
      setError(e.response?.data?.error || 'Failed to cancel order');
    }
    setOrdering(false);
  };

  const copyToClipboard = (text) => {
    navigator.clipboard?.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const newOrder = () => {
    if (pollInterval.current) clearInterval(pollInterval.current);
    if (timerInterval.current) clearInterval(timerInterval.current);
    setActiveOrder(null);
    setSmsCode(null);
    setSelectedService(null);
    setSelectedCountry(null);
    setPrice(null);
    setTimeLeft(null);
    setStep(1);
  };

  const formatTime = (seconds) => {
    if (!seconds || seconds < 0) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const filteredServices = services.filter(s => 
    (s.name || '').toLowerCase().includes(serviceSearch.toLowerCase())
  );

  const filteredCountries = countries.filter(c => 
    (c.name || '').toLowerCase().includes(countrySearch.toLowerCase())
  );

  // Styles
  const styles = {
    page: { minHeight: '100vh', background: '#0A0A0F', color: '#fff', paddingBottom: 40 },
    header: { padding: '16px 20px', display: 'flex', alignItems: 'center', gap: 16, borderBottom: '1px solid rgba(255,255,255,0.06)', position: 'sticky', top: 0, background: '#0A0A0F', zIndex: 10 },
    backBtn: { width: 40, height: 40, borderRadius: 12, background: 'rgba(255,255,255,0.05)', border: 'none', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' },
    title: { fontSize: 18, fontWeight: 700, margin: 0 },
    content: { padding: 20, maxWidth: 500, margin: '0 auto' },
    balance: { background: 'linear-gradient(135deg, #8B5CF6, #6366F1)', borderRadius: 16, padding: '16px 20px', marginBottom: 24, display: 'flex', justifyContent: 'space-between', alignItems: 'center' },
    balanceLabel: { fontSize: 13, opacity: 0.8, margin: 0 },
    balanceAmount: { fontSize: 24, fontWeight: 700, margin: '4px 0 0' },
    search: { position: 'relative', marginBottom: 16 },
    searchInput: { width: '100%', padding: '14px 14px 14px 44px', borderRadius: 12, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', fontSize: 15, outline: 'none', boxSizing: 'border-box' },
    searchIcon: { position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: 'rgba(255,255,255,0.3)' },
    list: { display: 'flex', flexDirection: 'column', gap: 8 },
    listItem: { display: 'flex', alignItems: 'center', gap: 14, padding: 16, borderRadius: 14, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)', cursor: 'pointer', transition: 'all 0.2s' },
    itemIcon: { width: 48, height: 48, borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, flexShrink: 0 },
    itemInfo: { flex: 1, minWidth: 0 },
    itemName: { fontSize: 15, fontWeight: 600, color: '#fff', margin: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
    itemSub: { fontSize: 12, color: 'rgba(255,255,255,0.4)', margin: '2px 0 0' },
    chevron: { color: 'rgba(255,255,255,0.3)' },
    btn: { width: '100%', padding: 16, borderRadius: 14, border: 'none', fontSize: 15, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, transition: 'all 0.2s' },
    btnPrimary: { background: 'linear-gradient(135deg, #8B5CF6, #6366F1)', color: '#fff' },
    btnSecondary: { background: 'rgba(255,255,255,0.08)', color: '#fff', border: '1px solid rgba(255,255,255,0.1)' },
    btnDanger: { background: 'rgba(239,68,68,0.15)', color: '#EF4444', border: '1px solid rgba(239,68,68,0.3)' },
    error: { background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 12, padding: 14, marginBottom: 20, display: 'flex', alignItems: 'center', gap: 10 },
    priceCard: { background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 16, padding: 20, marginBottom: 20 },
    priceRow: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0', borderBottom: '1px solid rgba(255,255,255,0.05)' },
    activeOrder: { background: 'linear-gradient(135deg, rgba(16,185,129,0.15), rgba(16,185,129,0.05))', border: '1px solid rgba(16,185,129,0.3)', borderRadius: 16, padding: 20, marginBottom: 20 },
    phone: { fontSize: 26, fontWeight: 700, letterSpacing: 1, fontFamily: 'monospace', margin: '8px 0', color: '#10B981' },
    codeBox: { background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.3)', borderRadius: 12, padding: 20, textAlign: 'center', margin: '16px 0', cursor: 'pointer' },
    codeValue: { fontSize: 36, fontWeight: 700, letterSpacing: 6, color: '#10B981', fontFamily: 'monospace', margin: 0 },
    timer: { display: 'flex', alignItems: 'center', gap: 6, color: '#F59E0B', fontSize: 14 },
    sectionTitle: { fontSize: 13, fontWeight: 600, color: 'rgba(255,255,255,0.5)', textTransform: 'uppercase', letterSpacing: 0.5, margin: '0 0 12px' },
    spinner: { animation: 'spin 1s linear infinite' }
  };

  return (
    <div style={styles.page}>
      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
      
      {/* Header */}
      <div style={styles.header}>
        <button style={styles.backBtn} onClick={() => step > 1 && step < 4 ? setStep(step - 1) : navigate('/dashboard')}>
          <ArrowLeft size={20} />
        </button>
        <h1 style={styles.title}>
          {step === 1 ? 'Virtual Numbers' : step === 2 ? 'Select Country' : step === 3 ? 'Confirm Order' : 'Your Number'}
        </h1>
        {step === 1 && (
          <button 
            onClick={() => { setShowHistory(!showHistory); if (!showHistory) loadHistory(); }}
            style={{ marginLeft: 'auto', background: 'rgba(255,255,255,0.05)', border: 'none', borderRadius: 10, padding: '8px 14px', color: 'rgba(255,255,255,0.6)', fontSize: 13, cursor: 'pointer' }}
          >
            History
          </button>
        )}
      </div>

      <div style={styles.content}>
        {/* Balance */}
        <div style={styles.balance}>
          <div>
            <p style={styles.balanceLabel}>Your Balance</p>
            <p style={styles.balanceAmount}>{formatNaira(user?.balance)}</p>
          </div>
          <Phone size={32} style={{ opacity: 0.5 }} />
        </div>

        {/* Error */}
        {error && (
          <div style={styles.error}>
            <AlertTriangle size={18} color="#EF4444" />
            <p style={{ color: '#EF4444', fontSize: 14, margin: 0, flex: 1 }}>{error}</p>
            <button onClick={() => setError('')} style={{ background: 'none', border: 'none', color: '#EF4444', cursor: 'pointer', padding: 4 }}><X size={16} /></button>
          </div>
        )}

        {/* History Panel */}
        {showHistory && step === 1 && (
          <div style={{ marginBottom: 24 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <p style={styles.sectionTitle}>Order History</p>
              <button onClick={() => setShowHistory(false)} style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.5)', cursor: 'pointer' }}><X size={16} /></button>
            </div>
            {history.length === 0 ? (
              <p style={{ textAlign: 'center', color: 'rgba(255,255,255,0.4)', padding: 40 }}>No orders yet</p>
            ) : (
              <div style={styles.list}>
                {history.slice(0, 10).map(order => {
                  const brand = getServiceBrand(order.service_name);
                  return (
                    <div key={order.id} style={{ ...styles.listItem, opacity: order.status === 'cancelled' ? 0.5 : 1 }}>
                      <div style={{ ...styles.itemIcon, background: brand.bg, color: brand.color }}>{brand.icon}</div>
                      <div style={styles.itemInfo}>
                        <p style={styles.itemName}>{order.service_name}</p>
                        <p style={styles.itemSub}>{order.country_name} • {order.phone_number}</p>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <p style={{ margin: 0, fontWeight: 600, fontSize: 14 }}>{formatNaira(order.cost_ngn)}</p>
                        <p style={{ margin: '2px 0 0', fontSize: 11, color: order.status === 'completed' ? '#10B981' : order.status === 'cancelled' ? '#EF4444' : '#F59E0B' }}>
                          {order.status}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Step 1: Select Service */}
        {step === 1 && !showHistory && (
          <>
            <p style={styles.sectionTitle}>Select Service</p>
            <div style={styles.search}>
              <Search size={18} style={styles.searchIcon} />
              <input 
                type="text" 
                placeholder="Search services..." 
                value={serviceSearch}
                onChange={e => setServiceSearch(e.target.value)}
                style={styles.searchInput}
              />
            </div>
            {loading ? (
              <div style={{ textAlign: 'center', padding: 60 }}>
                <Loader size={28} style={styles.spinner} />
              </div>
            ) : (
              <div style={styles.list}>
                {filteredServices.slice(0, 100).map(service => {
                  const brand = getServiceBrand(service.name);
                  return (
                    <div 
                      key={service.ID || service.id} 
                      style={styles.listItem}
                      onClick={() => selectService(service)}
                      onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.06)'}
                      onMouseLeave={e => e.currentTarget.style.background = 'rgba(255,255,255,0.03)'}
                    >
                      <div style={{ ...styles.itemIcon, background: brand.bg, color: brand.color, border: `1px solid ${brand.color}30` }}>
                        {brand.icon}
                      </div>
                      <div style={styles.itemInfo}>
                        <p style={styles.itemName}>{service.name}</p>
                        <p style={styles.itemSub}>SMS verification</p>
                      </div>
                      <ChevronRight size={18} style={styles.chevron} />
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* Step 2: Select Country */}
        {step === 2 && (
          <>
            <div style={{ ...styles.listItem, marginBottom: 20, background: getServiceBrand(selectedService?.name).bg, borderColor: getServiceBrand(selectedService?.name).color + '40' }}>
              <div style={{ ...styles.itemIcon, background: 'rgba(255,255,255,0.1)', color: getServiceBrand(selectedService?.name).color }}>
                {getServiceBrand(selectedService?.name).icon}
              </div>
              <div style={styles.itemInfo}>
                <p style={{ ...styles.itemName, color: getServiceBrand(selectedService?.name).color }}>{selectedService?.name}</p>
                <p style={styles.itemSub}>Selected service</p>
              </div>
            </div>

            <p style={styles.sectionTitle}>Select Country</p>
            <div style={styles.search}>
              <Search size={18} style={styles.searchIcon} />
              <input 
                type="text" 
                placeholder="Search countries..." 
                value={countrySearch}
                onChange={e => setCountrySearch(e.target.value)}
                style={styles.searchInput}
              />
            </div>
            {loading ? (
              <div style={{ textAlign: 'center', padding: 60 }}>
                <Loader size={28} style={styles.spinner} />
              </div>
            ) : (
              <div style={styles.list}>
                {filteredCountries.slice(0, 100).map(country => (
                  <div 
                    key={country.ID || country.id} 
                    style={styles.listItem}
                    onClick={() => selectCountry(country)}
                    onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.06)'}
                    onMouseLeave={e => e.currentTarget.style.background = 'rgba(255,255,255,0.03)'}
                  >
                    <div style={{ ...styles.itemIcon, background: 'rgba(255,255,255,0.08)', fontSize: 26 }}>
                      {getCountryFlag(country.name)}
                    </div>
                    <div style={styles.itemInfo}>
                      <p style={styles.itemName}>{country.name}</p>
                      <p style={styles.itemSub}>Phone numbers available</p>
                    </div>
                    <ChevronRight size={18} style={styles.chevron} />
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {/* Step 3: Confirm Order */}
        {step === 3 && (
          <>
            <div style={styles.priceCard}>
              <div style={{ ...styles.priceRow, borderBottom: 'none', paddingTop: 0 }}>
                <span style={{ color: 'rgba(255,255,255,0.5)' }}>Service</span>
                <span style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8 }}>
                  {getServiceBrand(selectedService?.name).icon} {selectedService?.name}
                </span>
              </div>
              <div style={styles.priceRow}>
                <span style={{ color: 'rgba(255,255,255,0.5)' }}>Country</span>
                <span style={{ fontWeight: 600 }}>{getCountryFlag(selectedCountry?.name)} {selectedCountry?.name}</span>
              </div>
              {price?.success_rate && (
                <div style={styles.priceRow}>
                  <span style={{ color: 'rgba(255,255,255,0.5)' }}>Success Rate</span>
                  <span style={{ fontWeight: 600, color: parseFloat(price.success_rate) > 70 ? '#10B981' : '#F59E0B' }}>
                    {price.success_rate}%
                  </span>
                </div>
              )}
              <div style={{ ...styles.priceRow, borderBottom: 'none', paddingBottom: 0, marginTop: 8 }}>
                <span style={{ color: 'rgba(255,255,255,0.5)', fontSize: 16 }}>Total</span>
                <span style={{ fontWeight: 700, fontSize: 24, color: '#10B981' }}>{formatNaira(price?.price_ngn)}</span>
              </div>
            </div>

            {parseFloat(user?.balance) < (price?.price_ngn || 0) && (
              <div style={{ background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.3)', borderRadius: 12, padding: 14, marginBottom: 16 }}>
                <p style={{ color: '#F59E0B', fontSize: 14, margin: 0 }}>⚠️ Insufficient balance. Please fund your wallet.</p>
              </div>
            )}

            <button 
              style={{ ...styles.btn, ...styles.btnPrimary, opacity: ordering || parseFloat(user?.balance) < (price?.price_ngn || 0) ? 0.5 : 1 }}
              onClick={orderNumber}
              disabled={ordering || parseFloat(user?.balance) < (price?.price_ngn || 0)}
            >
              {ordering ? <><Loader size={18} style={styles.spinner} /> Ordering...</> : '🚀 Get Number'}
            </button>
          </>
        )}

        {/* Step 4: Active Order */}
        {step === 4 && activeOrder && (
          <>
            <div style={styles.activeOrder}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
                <div>
                  <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.5)', margin: 0 }}>
                    {getServiceBrand(activeOrder.service_name).icon} {activeOrder.service_name} • {getCountryFlag(activeOrder.country_name)} {activeOrder.country_name}
                  </p>
                  <p style={styles.phone}>{activeOrder.phone_number}</p>
                </div>
                <button 
                  onClick={() => copyToClipboard(activeOrder.phone_number)} 
                  style={{ background: 'rgba(255,255,255,0.1)', border: 'none', borderRadius: 8, padding: '8px 12px', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}
                >
                  {copied ? <Check size={14} /> : <Copy size={14} />} Copy
                </button>
              </div>
              
              {!smsCode && timeLeft > 0 && (
                <div style={styles.timer}>
                  <Clock size={16} />
                  <span>Waiting for SMS... {formatTime(timeLeft)}</span>
                  {checking && <Loader size={14} style={{ ...styles.spinner, marginLeft: 8 }} />}
                </div>
              )}
            </div>

            {smsCode ? (
              <>
                <div style={styles.codeBox} onClick={() => copyToClipboard(smsCode)}>
                  <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.5)', margin: '0 0 8px' }}>Verification Code</p>
                  <p style={styles.codeValue}>{smsCode}</p>
                  <p style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)', margin: '8px 0 0' }}>Tap to copy</p>
                </div>
                
                <button style={{ ...styles.btn, ...styles.btnPrimary }} onClick={newOrder}>
                  ✨ Get Another Number
                </button>
              </>
            ) : (
              <div style={{ display: 'flex', gap: 10 }}>
                <button 
                  style={{ ...styles.btn, ...styles.btnSecondary, flex: 1 }}
                  onClick={() => checkSms(activeOrder.order_id)}
                  disabled={checking}
                >
                  <RefreshCw size={16} className={checking ? 'spinning' : ''} /> Refresh
                </button>
                <button 
                  style={{ ...styles.btn, ...styles.btnDanger, flex: 1 }}
                  onClick={cancelOrder}
                  disabled={ordering}
                >
                  {ordering ? <Loader size={16} style={styles.spinner} /> : '❌ Cancel'}
                </button>
              </div>
            )}
            
            <p style={{ textAlign: 'center', fontSize: 12, color: 'rgba(255,255,255,0.4)', marginTop: 16, lineHeight: 1.5 }}>
              Use this number to receive your verification code.<br />
              The number expires in {formatTime(timeLeft || 0)}.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
