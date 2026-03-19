import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api';
import { C, formatNaira, useUser } from '../App';
import { BottomNav } from './Dashboard';
import { 
  ArrowLeft, Gift, Search, ChevronRight, Loader, Check, Copy, 
  Mail, AlertCircle, X, Globe, Sparkles, ShoppingBag, Gamepad2,
  Music, Film, Coffee, Smartphone, CreditCard, ChevronDown
} from 'lucide-react';

// Categories with icons
const CATEGORIES = [
  { id: 'all', name: 'All', icon: Sparkles },
  { id: 'shopping', name: 'Shopping', icon: ShoppingBag },
  { id: 'gaming', name: 'Gaming', icon: Gamepad2 },
  { id: 'entertainment', name: 'Entertainment', icon: Film },
  { id: 'music', name: 'Music', icon: Music },
  { id: 'food', name: 'Food', icon: Coffee },
  { id: 'mobile', name: 'Mobile', icon: Smartphone },
];

// Country options
const COUNTRIES = [
  { code: 'US', name: 'United States', flag: '🇺🇸' },
  { code: 'GB', name: 'United Kingdom', flag: '🇬🇧' },
  { code: 'CA', name: 'Canada', flag: '🇨🇦' },
  { code: 'DE', name: 'Germany', flag: '🇩🇪' },
  { code: 'FR', name: 'France', flag: '🇫🇷' },
  { code: 'NG', name: 'Nigeria', flag: '🇳🇬' },
  { code: 'GH', name: 'Ghana', flag: '🇬🇭' },
  { code: 'KE', name: 'Kenya', flag: '🇰🇪' },
  { code: 'ZA', name: 'South Africa', flag: '🇿🇦' },
  { code: 'IN', name: 'India', flag: '🇮🇳' },
  { code: 'AU', name: 'Australia', flag: '🇦🇺' },
  { code: 'AE', name: 'UAE', flag: '🇦🇪' },
];

// Brand colors for known brands
const BRAND_COLORS = {
  'amazon': { bg: 'linear-gradient(135deg, #FF9900 0%, #FFB84D 100%)', text: '#232F3E' },
  'steam': { bg: 'linear-gradient(135deg, #1B2838 0%, #2A475E 100%)', text: '#66C0F4' },
  'playstation': { bg: 'linear-gradient(135deg, #003087 0%, #0070D1 100%)', text: '#FFFFFF' },
  'xbox': { bg: 'linear-gradient(135deg, #107C10 0%, #1DB954 100%)', text: '#FFFFFF' },
  'netflix': { bg: 'linear-gradient(135deg, #E50914 0%, #FF4444 100%)', text: '#FFFFFF' },
  'spotify': { bg: 'linear-gradient(135deg, #1DB954 0%, #1ED760 100%)', text: '#FFFFFF' },
  'apple': { bg: 'linear-gradient(135deg, #555555 0%, #333333 100%)', text: '#FFFFFF' },
  'itunes': { bg: 'linear-gradient(135deg, #FB5BC5 0%, #8B5CF6 100%)', text: '#FFFFFF' },
  'google': { bg: 'linear-gradient(135deg, #4285F4 0%, #34A853 50%, #FBBC04 100%)', text: '#FFFFFF' },
  'uber': { bg: 'linear-gradient(135deg, #000000 0%, #276EF1 100%)', text: '#FFFFFF' },
  'nike': { bg: 'linear-gradient(135deg, #111111 0%, #333333 100%)', text: '#FFFFFF' },
  'ebay': { bg: 'linear-gradient(135deg, #E53238 0%, #F5AF02 50%, #86B817 100%)', text: '#FFFFFF' },
  'roblox': { bg: 'linear-gradient(135deg, #FF0000 0%, #FF4444 100%)', text: '#FFFFFF' },
  'fortnite': { bg: 'linear-gradient(135deg, #9D4DCC 0%, #5BCEFA 100%)', text: '#FFFFFF' },
  'default': { bg: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)', text: '#FFFFFF' }
};

// Get brand styling
const getBrandStyle = (productName) => {
  const name = productName?.toLowerCase() || '';
  for (const [brand, style] of Object.entries(BRAND_COLORS)) {
    if (name.includes(brand)) return style;
  }
  return BRAND_COLORS.default;
};

// Get category from product name
const getCategory = (productName) => {
  const name = productName?.toLowerCase() || '';
  if (name.includes('amazon') || name.includes('ebay') || name.includes('walmart') || name.includes('target')) return 'shopping';
  if (name.includes('steam') || name.includes('playstation') || name.includes('xbox') || name.includes('nintendo') || name.includes('roblox') || name.includes('fortnite')) return 'gaming';
  if (name.includes('netflix') || name.includes('hulu') || name.includes('disney')) return 'entertainment';
  if (name.includes('spotify') || name.includes('apple music') || name.includes('itunes')) return 'music';
  if (name.includes('uber eat') || name.includes('doordash') || name.includes('starbucks') || name.includes('mcdonald')) return 'food';
  if (name.includes('google play') || name.includes('app store') || name.includes('apple')) return 'mobile';
  return 'all';
};

// Popular brands to feature at top
const POPULAR_BRANDS = ['amazon', 'steam', 'netflix', 'spotify', 'playstation', 'xbox', 'apple', 'google'];

// Check if product is popular
const isPopular = (productName) => {
  const name = productName?.toLowerCase() || '';
  return POPULAR_BRANDS.some(brand => name.includes(brand));
};

export default function GiftCards() {
  const navigate = useNavigate();
  const { user, refreshUser } = useUser();
  const searchRef = useRef(null);
  
  // States
  const [step, setStep] = useState('browse');
  const [loading, setLoading] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [products, setProducts] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCountry, setSelectedCountry] = useState('US');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [selectedAmount, setSelectedAmount] = useState(null);
  const [selectedIndex, setSelectedIndex] = useState(null);
  const [customAmount, setCustomAmount] = useState('');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [senderName, setSenderName] = useState('');
  const [error, setError] = useState('');
  const [purchaseResult, setPurchaseResult] = useState(null);
  const [copiedField, setCopiedField] = useState(null);
  const [showCountryPicker, setShowCountryPicker] = useState(false);
  const [markup, setMarkup] = useState(5);

  // Load products
  useEffect(() => {
    loadProducts();
  }, [selectedCountry]);

  const loadProducts = async (search = '') => {
    setSearchLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ country: selectedCountry });
      if (search) params.append('productName', search);
      
      const res = await api.get(`/giftcards/products?${params}`);
      setProducts(res.data.products || []);
      setMarkup(res.data.markup || 5);
    } catch (err) {
      console.error('Load products error:', err);
      setError(err.response?.data?.error || 'Failed to load gift cards');
    }
    setSearchLoading(false);
  };

  // Search debounce
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchQuery.length >= 2) {
        loadProducts(searchQuery);
      } else if (searchQuery.length === 0) {
        loadProducts();
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Filter products by category
  const filteredProducts = selectedCategory === 'all' 
    ? products 
    : products.filter(p => getCategory(p.productName) === selectedCategory);

  // Get price in NGN
  const getPriceNGN = (product, amount, index) => {
    if (!product) return 0;
    
    // Use backend-calculated prices (now correctly using sender currency)
    if (product.pricesNGN && index !== null && index !== undefined) {
      const priceData = product.pricesNGN[index];
      if (priceData?.priceNGN) return priceData.priceNGN;
    }
    
    // RANGE fallback
    if (product.denominationType === 'RANGE' && amount) {
      if (product.minPriceNGN && product.maxPriceNGN) {
        const minRecip = product.minRecipientDenomination;
        const maxRecip = product.maxRecipientDenomination;
        const ratio = (amount - minRecip) / (maxRecip - minRecip);
        return Math.ceil(product.minPriceNGN + ratio * (product.maxPriceNGN - product.minPriceNGN));
      }
    }
    
    return 0;
  };

  // Currency symbols
  const getCurrencySymbol = (code) => {
    const symbols = { USD: '$', GBP: '£', EUR: '€', NGN: '₦', CAD: 'C$', AUD: 'A$' };
    return symbols[code] || code + ' ';
  };

  // Handle purchase
  const handlePurchase = async () => {
    const amount = selectedAmount || parseFloat(customAmount);
    
    if (!amount) return setError('Please select an amount');
    if (!recipientEmail?.includes('@')) return setError('Enter a valid email');

    const totalPrice = getPriceNGN(selectedProduct, amount, selectedIndex);
    if (user.balance < totalPrice) {
      return setError(`Insufficient balance. Need ${formatNaira(totalPrice)}`);
    }

    setLoading(true);
    setError('');

    try {
      const res = await api.post('/giftcards/purchase', {
        productId: selectedProduct.productId,
        amount,
        recipientEmail,
        senderName: senderName || user?.name || 'OneTap User'
      });

      setPurchaseResult(res.data.data);
      await refreshUser();
      setStep('success');
    } catch (err) {
      setError(err.response?.data?.error || 'Purchase failed');
    }
    setLoading(false);
  };

  // Copy to clipboard
  const copyToClipboard = (text, field) => {
    navigator.clipboard.writeText(text);
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 2000);
  };

  // Reset form
  const resetForm = () => {
    setStep('browse');
    setSelectedProduct(null);
    setSelectedAmount(null);
    setSelectedIndex(null);
    setCustomAmount('');
    setRecipientEmail('');
    setSenderName('');
    setPurchaseResult(null);
    setError('');
  };

  const selectedCountryData = COUNTRIES.find(c => c.code === selectedCountry);

  return (
    <div style={{ 
      minHeight: '100vh', 
      background: C.bg, 
      paddingBottom: 100,
      position: 'relative'
    }}>
      {/* Ambient glow */}
      <div style={{
        position: 'fixed',
        top: -200,
        right: -200,
        width: 400,
        height: 400,
        background: 'radial-gradient(circle, rgba(139,92,246,0.15) 0%, transparent 70%)',
        pointerEvents: 'none',
        zIndex: 0
      }} />
      
      {/* Header */}
      <div style={{ 
        padding: '16px 20px', 
        background: `linear-gradient(180deg, ${C.bgCard} 0%, transparent 100%)`,
        position: 'sticky',
        top: 0,
        zIndex: 10,
        backdropFilter: 'blur(20px)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
          <button 
            onClick={() => step === 'browse' ? navigate(-1) : resetForm()} 
            style={{ 
              background: 'rgba(255,255,255,0.05)', 
              border: 'none', 
              color: C.text, 
              cursor: 'pointer', 
              padding: 10,
              borderRadius: 12,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <ArrowLeft size={20} />
          </button>
          <div style={{ flex: 1 }}>
            <h1 style={{ fontSize: 20, fontWeight: 700, color: C.text, letterSpacing: '-0.5px' }}>
              Gift Cards
            </h1>
          </div>
          <div style={{ 
            padding: '8px 14px', 
            background: 'linear-gradient(135deg, rgba(16,185,129,0.15) 0%, rgba(16,185,129,0.05) 100%)',
            borderRadius: 12, 
            border: '1px solid rgba(16,185,129,0.2)'
          }}>
            <span style={{ fontSize: 14, color: C.success, fontWeight: 600 }}>
              {formatNaira(user?.balance)}
            </span>
          </div>
        </div>

        {/* Search Bar - only on browse */}
        {step === 'browse' && (
          <div style={{ 
            display: 'flex', 
            alignItems: 'center', 
            gap: 10, 
            padding: '12px 16px', 
            background: 'rgba(255,255,255,0.03)',
            border: '1px solid rgba(255,255,255,0.06)',
            borderRadius: 14,
          }}>
            <Search size={18} color={C.textMuted} />
            <input
              ref={searchRef}
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search gift cards..."
              style={{
                flex: 1,
                background: 'none',
                border: 'none',
                color: C.text,
                fontSize: 15,
                outline: 'none'
              }}
            />
            {searchLoading && <Loader size={16} color={C.primary} className="spin" />}
          </div>
        )}
      </div>

      {/* Error Toast */}
      {error && (
        <div style={{ 
          position: 'fixed',
          bottom: 100,
          left: 20,
          right: 20,
          padding: 16, 
          background: 'rgba(239,68,68,0.95)',
          backdropFilter: 'blur(10px)',
          borderRadius: 14,
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          zIndex: 100,
          boxShadow: '0 10px 40px rgba(239,68,68,0.3)'
        }}>
          <AlertCircle size={20} color="#fff" />
          <span style={{ color: '#fff', fontSize: 14, flex: 1 }}>{error}</span>
          <button onClick={() => setError('')} style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer' }}>
            <X size={18} />
          </button>
        </div>
      )}

      {/* Country Picker Modal */}
      {showCountryPicker && (
        <div 
          style={{ 
            position: 'fixed', 
            inset: 0, 
            background: 'rgba(0,0,0,0.8)', 
            backdropFilter: 'blur(10px)',
            zIndex: 100,
            display: 'flex',
            alignItems: 'flex-end'
          }}
          onClick={() => setShowCountryPicker(false)}
        >
          <div 
            style={{ 
              width: '100%', 
              maxHeight: '70vh',
              background: C.bgCard, 
              borderRadius: '24px 24px 0 0',
              padding: 24,
              overflowY: 'auto'
            }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{ 
              width: 40, 
              height: 4, 
              background: 'rgba(255,255,255,0.2)', 
              borderRadius: 2, 
              margin: '0 auto 20px' 
            }} />
            <h3 style={{ color: C.text, fontSize: 18, fontWeight: 600, marginBottom: 20, textAlign: 'center' }}>
              Select Country
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10 }}>
              {COUNTRIES.map(country => (
                <button
                  key={country.code}
                  onClick={() => { setSelectedCountry(country.code); setShowCountryPicker(false); }}
                  style={{
                    padding: 16,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    background: selectedCountry === country.code 
                      ? 'linear-gradient(135deg, rgba(139,92,246,0.2) 0%, rgba(139,92,246,0.1) 100%)'
                      : 'rgba(255,255,255,0.03)',
                    border: selectedCountry === country.code 
                      ? '1px solid rgba(139,92,246,0.4)'
                      : '1px solid rgba(255,255,255,0.06)',
                    borderRadius: 14,
                    cursor: 'pointer'
                  }}
                >
                  <span style={{ fontSize: 28 }}>{country.flag}</span>
                  <span style={{ color: C.text, fontSize: 14, fontWeight: 500 }}>{country.name}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <div style={{ padding: '0 20px' }}>
        {/* BROWSE STEP */}
        {step === 'browse' && (
          <>
            {/* Country Selector */}
            <button
              onClick={() => setShowCountryPicker(true)}
              style={{
                width: '100%',
                padding: 14,
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid rgba(255,255,255,0.06)',
                borderRadius: 14,
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                cursor: 'pointer',
                marginBottom: 20
              }}
            >
              <span style={{ fontSize: 26 }}>{selectedCountryData?.flag}</span>
              <span style={{ color: C.text, flex: 1, textAlign: 'left', fontWeight: 500, fontSize: 15 }}>
                {selectedCountryData?.name}
              </span>
              <ChevronDown size={20} color={C.textMuted} />
            </button>

            {/* Category Tabs */}
            <div style={{ 
              display: 'flex', 
              gap: 8, 
              overflowX: 'auto', 
              paddingBottom: 16,
              marginBottom: 8,
              msOverflowStyle: 'none',
              scrollbarWidth: 'none'
            }}>
              {CATEGORIES.map(cat => {
                const Icon = cat.icon;
                const isActive = selectedCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    onClick={() => setSelectedCategory(cat.id)}
                    style={{
                      padding: '10px 16px',
                      background: isActive 
                        ? 'linear-gradient(135deg, #8B5CF6 0%, #A855F7 100%)'
                        : 'rgba(255,255,255,0.03)',
                      border: isActive ? 'none' : '1px solid rgba(255,255,255,0.06)',
                      borderRadius: 12,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                      transition: 'all 0.2s'
                    }}
                  >
                    <Icon size={16} color={isActive ? '#fff' : C.textMuted} />
                    <span style={{ 
                      color: isActive ? '#fff' : C.textMuted, 
                      fontSize: 13, 
                      fontWeight: isActive ? 600 : 500 
                    }}>
                      {cat.name}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Products List */}
            {searchLoading && products.length === 0 ? (
              <div style={{ textAlign: 'center', padding: 60 }}>
                <div style={{
                  width: 50,
                  height: 50,
                  borderRadius: 16,
                  background: 'linear-gradient(135deg, rgba(139,92,246,0.2) 0%, rgba(139,92,246,0.1) 100%)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  margin: '0 auto 16px'
                }}>
                  <Loader size={24} color={C.primary} className="spin" />
                </div>
                <p style={{ color: C.textMuted }}>Loading gift cards...</p>
              </div>
            ) : filteredProducts.length === 0 ? (
              <div style={{ textAlign: 'center', padding: 60 }}>
                <Gift size={48} color={C.textMuted} style={{ marginBottom: 12 }} />
                <p style={{ color: C.textMuted }}>No gift cards found</p>
              </div>
            ) : (
              <>
                {/* Popular Section */}
                {selectedCategory === 'all' && !searchQuery && (
                  <div style={{ marginBottom: 28 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                      <h3 style={{ fontSize: 18, fontWeight: 700, color: C.text }}>Popular</h3>
                      <button 
                        onClick={() => setSelectedCategory('all')}
                        style={{ 
                          background: 'none', 
                          border: 'none', 
                          color: C.primary, 
                          fontSize: 13, 
                          fontWeight: 600,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 4
                        }}
                      >
                        Show All <ChevronRight size={16} />
                      </button>
                    </div>
                    
                    {/* Featured Large Card */}
                    {(() => {
                      const featured = filteredProducts.filter(p => isPopular(p.productName))[0];
                      if (!featured) return null;
                      const brandStyle = getBrandStyle(featured.productName);
                      const minPrice = featured.pricesNGN?.[0]?.priceNGN || featured.minPriceNGN;
                      
                      return (
                        <button
                          onClick={() => {
                            setSelectedProduct(featured);
                            setStep('details');
                          }}
                          style={{
                            width: '100%',
                            height: 180,
                            background: brandStyle.bg,
                            border: 'none',
                            borderRadius: 20,
                            cursor: 'pointer',
                            position: 'relative',
                            overflow: 'hidden',
                            marginBottom: 14
                          }}
                        >
                          {/* Decorative elements */}
                          <div style={{
                            position: 'absolute',
                            top: -40,
                            right: -40,
                            width: 150,
                            height: 150,
                            borderRadius: '50%',
                            background: 'rgba(255,255,255,0.1)'
                          }} />
                          <div style={{
                            position: 'absolute',
                            bottom: -50,
                            left: -50,
                            width: 180,
                            height: 180,
                            borderRadius: '50%',
                            background: 'rgba(255,255,255,0.05)'
                          }} />
                          
                          {/* Logo */}
                          <div style={{ 
                            position: 'absolute',
                            top: '50%',
                            left: '50%',
                            transform: 'translate(-50%, -50%)'
                          }}>
                            {featured.logoUrls?.[0] ? (
                              <img 
                                src={featured.logoUrls[0]} 
                                alt={featured.productName}
                                style={{ width: 80, height: 80, objectFit: 'contain' }}
                              />
                            ) : (
                              <Gift size={60} color="#fff" />
                            )}
                          </div>
                          
                          {/* Price Tag */}
                          <div style={{
                            position: 'absolute',
                            bottom: 16,
                            left: 16,
                            background: 'rgba(0,0,0,0.6)',
                            backdropFilter: 'blur(10px)',
                            padding: '8px 14px',
                            borderRadius: 10
                          }}>
                            <span style={{ color: '#fff', fontSize: 16, fontWeight: 700 }}>
                              From {formatNaira(minPrice)}
                            </span>
                            {featured.discountPercentage > 0 && (
                              <span style={{ 
                                marginLeft: 8,
                                color: C.success, 
                                fontSize: 12, 
                                fontWeight: 600 
                              }}>
                                Save {featured.discountPercentage}%
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })()}
                    
                    {/* Popular Grid - 2 smaller cards */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
                      {filteredProducts.filter(p => isPopular(p.productName)).slice(1, 3).map((product) => {
                        const brandStyle = getBrandStyle(product.productName);
                        const minPrice = product.pricesNGN?.[0]?.priceNGN || product.minPriceNGN;
                        
                        return (
                          <button
                            key={product.productId}
                            onClick={() => {
                              setSelectedProduct(product);
                              setStep('details');
                            }}
                            style={{
                              height: 140,
                              background: brandStyle.bg,
                              border: 'none',
                              borderRadius: 16,
                              cursor: 'pointer',
                              position: 'relative',
                              overflow: 'hidden'
                            }}
                          >
                            <div style={{
                              position: 'absolute',
                              top: -20,
                              right: -20,
                              width: 60,
                              height: 60,
                              borderRadius: '50%',
                              background: 'rgba(255,255,255,0.1)'
                            }} />
                            
                            <div style={{ 
                              position: 'absolute',
                              top: '40%',
                              left: '50%',
                              transform: 'translate(-50%, -50%)'
                            }}>
                              {product.logoUrls?.[0] ? (
                                <img 
                                  src={product.logoUrls[0]} 
                                  alt={product.productName}
                                  style={{ width: 50, height: 50, objectFit: 'contain' }}
                                />
                              ) : (
                                <Gift size={40} color="#fff" />
                              )}
                            </div>
                            
                            <div style={{
                              position: 'absolute',
                              bottom: 12,
                              left: 12,
                              right: 12
                            }}>
                              <p style={{ 
                                color: '#fff', 
                                fontSize: 14, 
                                fontWeight: 700,
                                textShadow: '0 2px 8px rgba(0,0,0,0.3)'
                              }}>
                                {formatNaira(minPrice)}
                              </p>
                              {product.discountPercentage > 0 && (
                                <p style={{ color: 'rgba(255,255,255,0.8)', fontSize: 11 }}>
                                  Save {product.discountPercentage}%
                                </p>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* All Cards Section */}
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                    <h3 style={{ fontSize: 18, fontWeight: 700, color: C.text }}>
                      {selectedCategory === 'all' ? 'All Gift Cards' : CATEGORIES.find(c => c.id === selectedCategory)?.name}
                    </h3>
                    <span style={{ fontSize: 13, color: C.textMuted }}>
                      {filteredProducts.length} cards
                    </span>
                  </div>

                  {/* Cards Grid */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    {filteredProducts.map((product, idx) => {
                      const brandStyle = getBrandStyle(product.productName);
                      const minPrice = product.pricesNGN?.[0]?.priceNGN || product.minPriceNGN;
                      
                      return (
                        <button
                          key={product.productId}
                          onClick={() => {
                            setSelectedProduct(product);
                            setStep('details');
                          }}
                          style={{
                            width: '100%',
                            background: 'transparent',
                            border: 'none',
                            padding: 0,
                            cursor: 'pointer',
                            textAlign: 'left',
                            animation: `fadeIn 0.3s ease ${idx * 0.02}s both`
                          }}
                        >
                          {/* Large Image Card */}
                          <div style={{
                            width: '100%',
                            height: 160,
                            background: brandStyle.bg,
                            borderRadius: 18,
                            position: 'relative',
                            overflow: 'hidden',
                            marginBottom: 10
                          }}>
                            {/* Decorative circles */}
                            <div style={{
                              position: 'absolute',
                              top: -30,
                              right: -30,
                              width: 100,
                              height: 100,
                              borderRadius: '50%',
                              background: 'rgba(255,255,255,0.1)'
                            }} />
                            <div style={{
                              position: 'absolute',
                              bottom: -40,
                              left: -40,
                              width: 120,
                              height: 120,
                              borderRadius: '50%',
                              background: 'rgba(255,255,255,0.05)'
                            }} />
                            
                            {/* Center Logo */}
                            <div style={{ 
                              position: 'absolute',
                              top: '50%',
                              left: '50%',
                              transform: 'translate(-50%, -50%)'
                            }}>
                              {product.logoUrls?.[0] ? (
                                <img 
                                  src={product.logoUrls[0]} 
                                  alt={product.productName}
                                  style={{ 
                                    width: 70, 
                                    height: 70,
                                    objectFit: 'contain'
                                  }}
                                  onError={(e) => { e.target.style.display = 'none'; }}
                                />
                              ) : (
                                <Gift size={50} color={brandStyle.text} />
                              )}
                            </div>
                            
                            {/* Price Overlay */}
                            <div style={{
                              position: 'absolute',
                              bottom: 14,
                              left: 14,
                              background: 'rgba(0,0,0,0.6)',
                              backdropFilter: 'blur(10px)',
                              padding: '8px 12px',
                              borderRadius: 10,
                              display: 'flex',
                              alignItems: 'center',
                              gap: 10
                            }}>
                              <span style={{ color: '#fff', fontSize: 15, fontWeight: 700 }}>
                                {formatNaira(minPrice)}
                              </span>
                              {product.discountPercentage > 0 && (
                                <span style={{ 
                                  color: C.success, 
                                  fontSize: 12, 
                                  fontWeight: 600 
                                }}>
                                  Save {product.discountPercentage}%
                                </span>
                              )}
                            </div>
                            
                            {/* Discount Badge */}
                            {product.discountPercentage > 0 && (
                              <div style={{
                                position: 'absolute',
                                top: 14,
                                right: 14,
                                background: C.success,
                                padding: '5px 10px',
                                borderRadius: 8
                              }}>
                                <span style={{ color: '#fff', fontSize: 11, fontWeight: 700 }}>
                                  {product.discountPercentage}% OFF
                                </span>
                              </div>
                            )}
                          </div>
                          
                          {/* Product Info Below */}
                          <div style={{ paddingLeft: 4 }}>
                            <p style={{ 
                              color: C.text, 
                              fontSize: 15, 
                              fontWeight: 600,
                              marginBottom: 2
                            }}>
                              {product.productName}
                            </p>
                            <p style={{ color: C.textMuted, fontSize: 13 }}>
                              {product.country?.name || 'Gift Card'}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </>
        )}

        {/* DETAILS STEP */}
        {step === 'details' && selectedProduct && (
          <div style={{ paddingTop: 10 }}>
            {/* Product Hero */}
            <div style={{ 
              background: getBrandStyle(selectedProduct.productName).bg,
              borderRadius: 20,
              padding: 30,
              textAlign: 'center',
              marginBottom: 24,
              position: 'relative',
              overflow: 'hidden'
            }}>
              {/* Decorative elements */}
              <div style={{
                position: 'absolute',
                top: -50,
                right: -50,
                width: 150,
                height: 150,
                borderRadius: '50%',
                background: 'rgba(255,255,255,0.1)'
              }} />
              <div style={{
                position: 'absolute',
                bottom: -60,
                left: -60,
                width: 180,
                height: 180,
                borderRadius: '50%',
                background: 'rgba(255,255,255,0.05)'
              }} />
              
              {selectedProduct.logoUrls?.[0] ? (
                <img 
                  src={selectedProduct.logoUrls[0]} 
                  alt={selectedProduct.productName}
                  style={{ 
                    maxWidth: '50%', 
                    maxHeight: 80,
                    objectFit: 'contain',
                    marginBottom: 16,
                    position: 'relative',
                    zIndex: 1
                  }}
                />
              ) : (
                <Gift size={48} color="#fff" style={{ marginBottom: 16 }} />
              )}
              
              <h2 style={{ 
                fontSize: 20, 
                fontWeight: 700, 
                color: '#fff', 
                marginBottom: 4,
                position: 'relative',
                zIndex: 1
              }}>
                {selectedProduct.productName}
              </h2>
              <p style={{ 
                color: 'rgba(255,255,255,0.7)', 
                fontSize: 13,
                position: 'relative',
                zIndex: 1
              }}>
                {selectedProduct.country?.name}
              </p>
            </div>

            {/* Amount Selection */}
            <div style={{ marginBottom: 24 }}>
              <h3 style={{ 
                fontSize: 14, 
                fontWeight: 600, 
                color: C.textMuted, 
                marginBottom: 14,
                textTransform: 'uppercase',
                letterSpacing: '0.5px'
              }}>
                Select Amount
              </h3>

              {selectedProduct.denominationType === 'FIXED' && selectedProduct.fixedRecipientDenominations ? (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
                  {selectedProduct.fixedRecipientDenominations.map((amount, index) => {
                    const priceNGN = getPriceNGN(selectedProduct, amount, index);
                    const isSelected = selectedAmount === amount;
                    
                    return (
                      <button
                        key={amount}
                        onClick={() => {
                          setSelectedAmount(amount);
                          setSelectedIndex(index);
                          setCustomAmount('');
                        }}
                        style={{
                          padding: 16,
                          borderRadius: 14,
                          background: isSelected 
                            ? 'linear-gradient(135deg, rgba(139,92,246,0.2) 0%, rgba(139,92,246,0.1) 100%)'
                            : 'rgba(255,255,255,0.03)',
                          border: isSelected 
                            ? '2px solid rgba(139,92,246,0.5)'
                            : '1px solid rgba(255,255,255,0.06)',
                          cursor: 'pointer',
                          textAlign: 'center',
                          transition: 'all 0.2s'
                        }}
                      >
                        <p style={{ 
                          color: isSelected ? C.primary : C.text, 
                          fontWeight: 700, 
                          fontSize: 18,
                          marginBottom: 4
                        }}>
                          {getCurrencySymbol(selectedProduct.recipientCurrencyCode)}{amount}
                        </p>
                        <p style={{ color: C.textMuted, fontSize: 11 }}>
                          {formatNaira(priceNGN)}
                        </p>
                      </button>
                    );
                  })}
                </div>
              ) : (
                // RANGE input
                <div>
                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    padding: 16,
                    background: 'rgba(255,255,255,0.03)',
                    border: '1px solid rgba(255,255,255,0.06)',
                    borderRadius: 14
                  }}>
                    <span style={{ color: C.textMuted, fontSize: 18, fontWeight: 600 }}>
                      {getCurrencySymbol(selectedProduct.recipientCurrencyCode)}
                    </span>
                    <input
                      type="number"
                      value={customAmount}
                      onChange={e => {
                        setCustomAmount(e.target.value);
                        setSelectedAmount(null);
                        setSelectedIndex(null);
                      }}
                      placeholder={`${selectedProduct.minRecipientDenomination} - ${selectedProduct.maxRecipientDenomination}`}
                      style={{
                        flex: 1,
                        background: 'none',
                        border: 'none',
                        color: C.text,
                        fontSize: 20,
                        fontWeight: 600,
                        outline: 'none'
                      }}
                    />
                  </div>
                  {customAmount && (
                    <p style={{ color: C.textMuted, fontSize: 13, marginTop: 10, textAlign: 'right' }}>
                      ≈ {formatNaira(getPriceNGN(selectedProduct, parseFloat(customAmount), null))}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Recipient Email */}
            <div style={{ marginBottom: 24 }}>
              <h3 style={{ 
                fontSize: 14, 
                fontWeight: 600, 
                color: C.textMuted, 
                marginBottom: 14,
                textTransform: 'uppercase',
                letterSpacing: '0.5px'
              }}>
                Delivery Details
              </h3>
              
              <div style={{
                padding: 16,
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid rgba(255,255,255,0.06)',
                borderRadius: 14,
                marginBottom: 12
              }}>
                <label style={{ color: C.textMuted, fontSize: 12, marginBottom: 8, display: 'block' }}>
                  Recipient Email *
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <Mail size={18} color={C.textMuted} />
                  <input
                    type="email"
                    value={recipientEmail}
                    onChange={e => setRecipientEmail(e.target.value)}
                    placeholder="email@example.com"
                    style={{
                      flex: 1,
                      background: 'none',
                      border: 'none',
                      color: C.text,
                      fontSize: 15,
                      outline: 'none'
                    }}
                  />
                </div>
              </div>

              <div style={{
                padding: 16,
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid rgba(255,255,255,0.06)',
                borderRadius: 14
              }}>
                <label style={{ color: C.textMuted, fontSize: 12, marginBottom: 8, display: 'block' }}>
                  Your Name (optional)
                </label>
                <input
                  value={senderName}
                  onChange={e => setSenderName(e.target.value)}
                  placeholder="Gift from..."
                  style={{
                    width: '100%',
                    background: 'none',
                    border: 'none',
                    color: C.text,
                    fontSize: 15,
                    outline: 'none'
                  }}
                />
              </div>
            </div>

            {/* Summary & Purchase Button */}
            {(selectedAmount || customAmount) && (
              <div style={{
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid rgba(255,255,255,0.06)',
                borderRadius: 16,
                padding: 20,
                marginBottom: 20
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                  <span style={{ color: C.textMuted }}>Gift Card Value</span>
                  <span style={{ color: C.text, fontWeight: 600 }}>
                    {getCurrencySymbol(selectedProduct.recipientCurrencyCode)}
                    {selectedAmount || customAmount}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: C.textMuted }}>You Pay</span>
                  <span style={{ color: C.success, fontWeight: 700, fontSize: 18 }}>
                    {formatNaira(getPriceNGN(selectedProduct, selectedAmount || parseFloat(customAmount), selectedIndex))}
                  </span>
                </div>
              </div>
            )}

            <button
              onClick={handlePurchase}
              disabled={loading || (!selectedAmount && !customAmount) || !recipientEmail}
              style={{
                width: '100%',
                padding: 18,
                borderRadius: 16,
                background: (selectedAmount || customAmount) && recipientEmail
                  ? 'linear-gradient(135deg, #8B5CF6 0%, #A855F7 100%)'
                  : 'rgba(255,255,255,0.05)',
                border: 'none',
                color: '#fff',
                fontSize: 16,
                fontWeight: 600,
                cursor: loading ? 'wait' : 'pointer',
                opacity: loading ? 0.7 : 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 10,
                boxShadow: (selectedAmount || customAmount) && recipientEmail
                  ? '0 10px 40px rgba(139,92,246,0.3)'
                  : 'none',
                transition: 'all 0.2s'
              }}
            >
              {loading ? (
                <>
                  <Loader size={20} className="spin" />
                  Processing...
                </>
              ) : (
                <>
                  <CreditCard size={20} />
                  Purchase Gift Card
                </>
              )}
            </button>
          </div>
        )}

        {/* SUCCESS STEP */}
        {step === 'success' && purchaseResult && (
          <div style={{ paddingTop: 20, textAlign: 'center' }}>
            {/* Success Animation */}
            <div style={{ 
              width: 90, 
              height: 90, 
              borderRadius: 24, 
              background: 'linear-gradient(135deg, rgba(16,185,129,0.2) 0%, rgba(16,185,129,0.1) 100%)',
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'center',
              margin: '0 auto 24px',
              border: '2px solid rgba(16,185,129,0.3)'
            }}>
              <Check size={44} color={C.success} strokeWidth={3} />
            </div>

            <h2 style={{ fontSize: 24, fontWeight: 700, color: C.text, marginBottom: 8 }}>
              Purchase Complete! 🎉
            </h2>
            <p style={{ color: C.textMuted, fontSize: 14, marginBottom: 30 }}>
              Gift card sent to {purchaseResult.recipientEmail}
            </p>

            {/* Gift Card Preview */}
            <div style={{ 
              background: getBrandStyle(purchaseResult.productName).bg,
              borderRadius: 20,
              padding: 24,
              marginBottom: 24,
              position: 'relative',
              overflow: 'hidden'
            }}>
              <div style={{
                position: 'absolute',
                top: -30,
                right: -30,
                width: 100,
                height: 100,
                borderRadius: '50%',
                background: 'rgba(255,255,255,0.1)'
              }} />
              
              <p style={{ color: 'rgba(255,255,255,0.7)', fontSize: 13, marginBottom: 8 }}>
                {purchaseResult.productName}
              </p>
              <p style={{ color: '#fff', fontSize: 32, fontWeight: 700 }}>
                {purchaseResult.amount} {purchaseResult.currency}
              </p>
            </div>

            {/* Card Details */}
            {(purchaseResult.cardNumber || purchaseResult.pinCode) && (
              <div style={{ 
                background: C.bgCard, 
                border: '1px solid rgba(255,255,255,0.06)', 
                borderRadius: 16, 
                padding: 20, 
                textAlign: 'left',
                marginBottom: 24
              }}>
                <h3 style={{ fontSize: 14, fontWeight: 600, color: C.textMuted, marginBottom: 16 }}>
                  REDEMPTION CODES
                </h3>

                {purchaseResult.cardNumber && (
                  <div style={{ marginBottom: 16 }}>
                    <p style={{ color: C.textMuted, fontSize: 11, marginBottom: 6 }}>Card Number</p>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <code style={{ 
                        flex: 1, 
                        padding: 12, 
                        background: 'rgba(139,92,246,0.1)', 
                        borderRadius: 10, 
                        fontSize: 14, 
                        color: C.primary,
                        fontFamily: 'monospace',
                        letterSpacing: '1px'
                      }}>
                        {purchaseResult.cardNumber}
                      </code>
                      <button
                        onClick={() => copyToClipboard(purchaseResult.cardNumber, 'card')}
                        style={{ 
                          padding: 12, 
                          background: copiedField === 'card' ? C.success : 'rgba(255,255,255,0.05)', 
                          border: 'none', 
                          borderRadius: 10, 
                          cursor: 'pointer',
                          color: copiedField === 'card' ? '#fff' : C.text,
                          transition: 'all 0.2s'
                        }}
                      >
                        {copiedField === 'card' ? <Check size={18} /> : <Copy size={18} />}
                      </button>
                    </div>
                  </div>
                )}

                {purchaseResult.pinCode && (
                  <div>
                    <p style={{ color: C.textMuted, fontSize: 11, marginBottom: 6 }}>PIN Code</p>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <code style={{ 
                        flex: 1, 
                        padding: 12, 
                        background: 'rgba(139,92,246,0.1)', 
                        borderRadius: 10, 
                        fontSize: 14, 
                        color: C.primary,
                        fontFamily: 'monospace',
                        letterSpacing: '1px'
                      }}>
                        {purchaseResult.pinCode}
                      </code>
                      <button
                        onClick={() => copyToClipboard(purchaseResult.pinCode, 'pin')}
                        style={{ 
                          padding: 12, 
                          background: copiedField === 'pin' ? C.success : 'rgba(255,255,255,0.05)', 
                          border: 'none', 
                          borderRadius: 10, 
                          cursor: 'pointer',
                          color: copiedField === 'pin' ? '#fff' : C.text,
                          transition: 'all 0.2s'
                        }}
                      >
                        {copiedField === 'pin' ? <Check size={18} /> : <Copy size={18} />}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Info Banner */}
            <div style={{ 
              background: 'rgba(59,130,246,0.1)', 
              borderRadius: 14, 
              padding: 16,
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              marginBottom: 24
            }}>
              <Mail size={20} color="#3b82f6" />
              <p style={{ color: C.text, fontSize: 13, textAlign: 'left' }}>
                Full details also sent to <strong>{purchaseResult.recipientEmail}</strong>
              </p>
            </div>

            {/* Action Buttons */}
            <div style={{ display: 'flex', gap: 12 }}>
              <button
                onClick={resetForm}
                style={{
                  flex: 1,
                  padding: 16,
                  borderRadius: 14,
                  background: 'rgba(255,255,255,0.05)',
                  border: '1px solid rgba(255,255,255,0.1)',
                  color: C.text,
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Buy Another
              </button>
              <button
                onClick={() => navigate('/history')}
                style={{
                  flex: 1,
                  padding: 16,
                  borderRadius: 14,
                  background: 'linear-gradient(135deg, #8B5CF6 0%, #A855F7 100%)',
                  border: 'none',
                  color: '#fff',
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: 'pointer',
                  boxShadow: '0 10px 30px rgba(139,92,246,0.3)'
                }}
              >
                View History
              </button>
            </div>
          </div>
        )}
      </div>

      <BottomNav active="services" onAIClick={() => {}} />

      {/* Animations */}
      <style>{`
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        .spin {
          animation: spin 1s linear infinite;
        }
        @keyframes fadeIn {
          from { opacity: 0; transform: translateY(10px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </div>
  );
}
