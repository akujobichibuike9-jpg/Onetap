import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api';
import { C, formatNaira, useUser } from '../App';
import { BottomNav } from './Dashboard';
import { 
  ArrowLeft, Gift, Search, ChevronRight, Loader, Check, Copy, 
  Mail, Phone, CreditCard, AlertCircle, X, Globe
} from 'lucide-react';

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
  { code: 'BR', name: 'Brazil', flag: '🇧🇷' },
  { code: 'MX', name: 'Mexico', flag: '🇲🇽' },
  { code: 'AU', name: 'Australia', flag: '🇦🇺' },
  { code: 'AE', name: 'UAE', flag: '🇦🇪' },
];

export default function GiftCards() {
  const navigate = useNavigate();
  const { user, refreshUser } = useUser();
  
  // States
  const [step, setStep] = useState('browse'); // browse, details, checkout, success
  const [loading, setLoading] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [products, setProducts] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCountry, setSelectedCountry] = useState('US');
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [selectedAmount, setSelectedAmount] = useState(null);
  const [selectedDenominationIndex, setSelectedDenominationIndex] = useState(null);
  const [customAmount, setCustomAmount] = useState('');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  const [senderName, setSenderName] = useState('');
  const [markup, setMarkup] = useState(5);
  const [exchangeRate, setExchangeRate] = useState(1600); // Default USD to NGN rate - will be updated from API
  const [error, setError] = useState('');
  const [purchaseResult, setPurchaseResult] = useState(null);
  const [copiedField, setCopiedField] = useState(null);
  const [showCountryPicker, setShowCountryPicker] = useState(false);

  // Load products on mount and country change
  useEffect(() => {
    loadProducts();
  }, [selectedCountry]);

  // Load products (now includes exchange rate from backend)
  const loadProducts = async (search = '') => {
    setSearchLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ country: selectedCountry });
      if (search) params.append('productName', search);
      
      const res = await api.get(`/giftcards/products?${params}`);
      
      // DEBUG: Log full response
      console.log('🎁 GiftCards API Response:', {
        productCount: res.data.products?.length || 0,
        exchangeRate: res.data.exchangeRate,
        markup: res.data.markup,
        rateSource: res.data.rateSource
      });
      
      setProducts(res.data.products || []);
      setMarkup(res.data.markup || 5);
      
      // Get live exchange rate from backend
      if (res.data.exchangeRate && res.data.exchangeRate > 100) {
        console.log(`🎁 Exchange rate set: ₦${res.data.exchangeRate}/USD (from ${res.data.rateSource || 'API'})`);
        setExchangeRate(res.data.exchangeRate);
      }
      
      // DEBUG: Log first product's NGN prices
      if (res.data.products?.length > 0) {
        const p = res.data.products[0];
        console.log('🎁 First product:', {
          name: p.productName,
          type: p.denominationType,
          recipientCurrency: p.recipientCurrencyCode,
          pricesNGN: p.pricesNGN?.slice(0, 3),
          minPriceNGN: p.minPriceNGN,
          maxPriceNGN: p.maxPriceNGN,
          hasNGNPrices: !!p.pricesNGN
        });
      }
    } catch (err) {
      console.error('🎁 Load products error:', err);
      setError(err.response?.data?.error || 'Failed to load gift cards');
    }
    setSearchLoading(false);
  };

  // Search with debounce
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

  // Handle product selection
  const handleProductSelect = (product) => {
    setSelectedProduct(product);
    setSelectedAmount(null);
    setSelectedDenominationIndex(null);
    setCustomAmount('');
    setStep('details');
  };

  // Get price in NGN - using backend-calculated prices (based on Reloadly's USD cost)
  const getPriceNGN = (product, recipientAmount, index) => {
    if (!product) return 0;
    
    // Use pre-calculated NGN prices from backend (based on Reloadly's USD cost + markup)
    if (product.pricesNGN && index !== null && index !== undefined) {
      const priceData = product.pricesNGN[index];
      if (priceData?.priceNGN) {
        console.log(`🎁 Using backend price: ${priceData.recipientCurrency} ${priceData.recipientValue} → $${priceData.costUSD} → ₦${priceData.priceNGN}`);
        return priceData.priceNGN;
      }
    }
    
    // RANGE denomination - use minPriceNGN/maxPriceNGN for interpolation
    if (product.denominationType === 'RANGE' && recipientAmount) {
      if (product.minPriceNGN && product.maxPriceNGN && 
          product.minRecipientDenomination && product.maxRecipientDenomination) {
        const minRecip = product.minRecipientDenomination;
        const maxRecip = product.maxRecipientDenomination;
        const minNGN = product.minPriceNGN;
        const maxNGN = product.maxPriceNGN;
        
        // Linear interpolation
        const ratio = (recipientAmount - minRecip) / (maxRecip - minRecip);
        const interpolatedPrice = minNGN + ratio * (maxNGN - minNGN);
        const finalPrice = Math.ceil(interpolatedPrice);
        
        console.log(`🎁 RANGE: ${product.recipientCurrencyCode} ${recipientAmount} → ₦${finalPrice}`);
        return finalPrice;
      }
      
      // Fallback for RANGE
      const amountNGN = recipientAmount * exchangeRate;
      return Math.ceil(amountNGN * (1 + markup / 100));
    }
    
    // Fallback for FIXED without backend prices
    if (product.denominationType === 'FIXED' && index !== null) {
      // Use fixedSenderDenominations if available (USD cost)
      const costUSD = product.fixedSenderDenominations?.[index] || recipientAmount;
      const costNGN = costUSD * exchangeRate;
      const finalPrice = Math.ceil(costNGN * (1 + markup / 100));
      console.log(`🎁 FIXED fallback: $${costUSD} × ₦${exchangeRate} = ₦${finalPrice}`);
      return finalPrice;
    }
    
    return 0;
  };

  // Handle fixed denomination selection
  const handleDenominationSelect = (amount, index) => {
    setSelectedAmount(amount);
    setSelectedDenominationIndex(index);
    setCustomAmount('');
  };

  // Handle purchase
  const handlePurchase = async () => {
    const amount = selectedAmount || parseFloat(customAmount);
    
    if (!amount) {
      setError('Please select or enter an amount');
      return;
    }
    if (!recipientEmail || !recipientEmail.includes('@')) {
      setError('Please enter a valid email address');
      return;
    }

    const totalPrice = getPriceNGN(selectedProduct, amount, selectedDenominationIndex);
    if (user.balance < totalPrice) {
      setError(`Insufficient balance. You need ${formatNaira(totalPrice)}`);
      return;
    }

    setLoading(true);
    setError('');

    try {
      const res = await api.post('/giftcards/purchase', {
        productId: selectedProduct.productId,
        amount,
        recipientEmail,
        recipientPhone: recipientPhone || undefined,
        senderName: senderName || user?.name || 'OneTap User'
      });

      setPurchaseResult(res.data.data);
      await refreshUser();
      setStep('success');
    } catch (err) {
      console.error('Purchase error:', err);
      setError(err.response?.data?.error || 'Purchase failed. Please try again.');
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
    setSelectedDenominationIndex(null);
    setCustomAmount('');
    setRecipientEmail('');
    setRecipientPhone('');
    setSenderName('');
    setPurchaseResult(null);
    setError('');
  };

  // Get currency symbol
  const getCurrencySymbol = (code) => {
    const symbols = { USD: '$', GBP: '£', EUR: '€', NGN: '₦', CAD: 'C$', AUD: 'A$', INR: '₹' };
    return symbols[code] || code + ' ';
  };

  // Get selected country
  const selectedCountryData = COUNTRIES.find(c => c.code === selectedCountry);

  return (
    <div style={{ minHeight: '100vh', background: C.bg, paddingBottom: 100 }}>
      {/* Header */}
      <div style={{ 
        padding: '16px 20px', 
        background: C.bgCard, 
        borderBottom: `1px solid ${C.border}`,
        display: 'flex', 
        alignItems: 'center', 
        gap: 16,
        position: 'sticky',
        top: 0,
        zIndex: 10
      }}>
        <button 
          onClick={() => step === 'browse' ? navigate(-1) : setStep('browse')} 
          style={{ background: 'none', border: 'none', color: C.text, cursor: 'pointer', padding: 8 }}
        >
          <ArrowLeft size={24} />
        </button>
        <div style={{ flex: 1 }}>
          <h1 style={{ fontSize: 18, fontWeight: 700, color: C.text }}>Gift Cards</h1>
          <p style={{ fontSize: 12, color: C.textMuted }}>
            {step === 'browse' && `${products.length} cards available`}
            {step === 'details' && selectedProduct?.productName}
            {step === 'checkout' && 'Complete Purchase'}
            {step === 'success' && 'Purchase Complete!'}
          </p>
        </div>
        <div style={{ 
          padding: '8px 12px', 
          background: C.bgGlass, 
          borderRadius: 10, 
          fontSize: 13, 
          color: C.success, 
          fontWeight: 600 
        }}>
          {formatNaira(user?.balance)}
        </div>
      </div>

      {/* Error Display */}
      {error && (
        <div style={{ 
          margin: '16px 20px', 
          padding: 14, 
          background: 'rgba(239,68,68,0.1)', 
          border: '1px solid rgba(239,68,68,0.3)',
          borderRadius: 12,
          display: 'flex',
          alignItems: 'center',
          gap: 10
        }}>
          <AlertCircle size={20} color="#ef4444" />
          <span style={{ color: '#ef4444', fontSize: 14, flex: 1 }}>{error}</span>
          <button onClick={() => setError('')} style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer' }}>
            <X size={18} />
          </button>
        </div>
      )}

      {/* Country Picker Modal */}
      {showCountryPicker && (
        <div style={{ 
          position: 'fixed', 
          inset: 0, 
          background: 'rgba(0,0,0,0.8)', 
          zIndex: 100,
          display: 'flex',
          alignItems: 'flex-end'
        }}>
          <div style={{ 
            width: '100%', 
            maxHeight: '70vh',
            background: C.bgCard, 
            borderRadius: '20px 20px 0 0',
            padding: 20,
            overflowY: 'auto'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h3 style={{ color: C.text, fontSize: 18, fontWeight: 600 }}>Select Country</h3>
              <button onClick={() => setShowCountryPicker(false)} style={{ background: 'none', border: 'none', color: C.textMuted, cursor: 'pointer' }}>
                <X size={24} />
              </button>
            </div>
            {COUNTRIES.map(country => (
              <button
                key={country.code}
                onClick={() => { setSelectedCountry(country.code); setShowCountryPicker(false); }}
                style={{
                  width: '100%',
                  padding: 14,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  background: selectedCountry === country.code ? `${C.primary}20` : 'transparent',
                  border: 'none',
                  borderRadius: 10,
                  cursor: 'pointer',
                  marginBottom: 4
                }}
              >
                <span style={{ fontSize: 24 }}>{country.flag}</span>
                <span style={{ color: C.text, fontSize: 15, flex: 1, textAlign: 'left' }}>{country.name}</span>
                {selectedCountry === country.code && <Check size={20} color={C.primary} />}
              </button>
            ))}
          </div>
        </div>
      )}

      <div style={{ padding: 20 }}>
        {/* BROWSE STEP */}
        {step === 'browse' && (
          <>
            {/* Country Selector */}
            <button
              onClick={() => setShowCountryPicker(true)}
              style={{
                width: '100%',
                padding: 14,
                background: C.bgCard,
                border: `1px solid ${C.border}`,
                borderRadius: 12,
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                cursor: 'pointer',
                marginBottom: 16
              }}
            >
              <Globe size={20} color={C.primary} />
              <span style={{ fontSize: 24 }}>{selectedCountryData?.flag}</span>
              <span style={{ color: C.text, flex: 1, textAlign: 'left', fontWeight: 500 }}>
                {selectedCountryData?.name}
              </span>
              <ChevronRight size={20} color={C.textMuted} />
            </button>

            {/* Search */}
            <div style={{ 
              display: 'flex', 
              alignItems: 'center', 
              gap: 12, 
              padding: 14, 
              background: C.bgCard, 
              border: `1px solid ${C.border}`,
              borderRadius: 12,
              marginBottom: 20
            }}>
              <Search size={20} color={C.textMuted} />
              <input
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Search Amazon, Steam, Netflix..."
                style={{
                  flex: 1,
                  background: 'none',
                  border: 'none',
                  color: C.text,
                  fontSize: 15,
                  outline: 'none'
                }}
              />
              {searchLoading && <Loader size={18} color={C.primary} style={{ animation: 'spin 1s linear infinite' }} />}
            </div>

            {/* Products Grid */}
            {searchLoading && products.length === 0 ? (
              <div style={{ textAlign: 'center', padding: 60 }}>
                <Loader size={32} color={C.primary} style={{ animation: 'spin 1s linear infinite' }} />
                <p style={{ color: C.textMuted, marginTop: 12 }}>Loading gift cards...</p>
              </div>
            ) : products.length === 0 ? (
              <div style={{ textAlign: 'center', padding: 60 }}>
                <Gift size={48} color={C.textMuted} style={{ marginBottom: 12 }} />
                <p style={{ color: C.textMuted }}>No gift cards found</p>
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
                {products.map(product => (
                  <button
                    key={product.productId}
                    onClick={() => handleProductSelect(product)}
                    style={{
                      background: C.bgCard,
                      border: `1px solid ${C.border}`,
                      borderRadius: 14,
                      padding: 12,
                      cursor: 'pointer',
                      textAlign: 'center',
                      transition: 'all 0.2s'
                    }}
                  >
                    {/* Brand Logo */}
                    <div style={{
                      width: '100%',
                      height: 70,
                      borderRadius: 10,
                      marginBottom: 10,
                      overflow: 'hidden',
                      background: '#fff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}>
                      {product.logoUrls?.[0] ? (
                        <img 
                          src={product.logoUrls[0]} 
                          alt={product.productName}
                          style={{ 
                            maxWidth: '100%', 
                            maxHeight: '100%',
                            objectFit: 'contain'
                          }}
                          onError={(e) => {
                            e.target.style.display = 'none';
                            e.target.nextSibling.style.display = 'flex';
                          }}
                        />
                      ) : null}
                      <div style={{ 
                        display: product.logoUrls?.[0] ? 'none' : 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        width: '100%',
                        height: '100%',
                        background: `${C.primary}15`
                      }}>
                        <Gift size={28} color={C.primary} />
                      </div>
                    </div>

                    {/* Product Name */}
                    <p style={{ 
                      color: C.text, 
                      fontSize: 12, 
                      fontWeight: 600, 
                      marginBottom: 6,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap'
                    }}>
                      {product.productName}
                    </p>

                    {/* Price Range */}
                    <p style={{ color: C.textMuted, fontSize: 11 }}>
                      {product.denominationType === 'FIXED' && product.fixedRecipientDenominations ? (
                        <>
                          {getCurrencySymbol(product.recipientCurrencyCode)}
                          {Math.min(...product.fixedRecipientDenominations)} - {getCurrencySymbol(product.recipientCurrencyCode)}
                          {Math.max(...product.fixedRecipientDenominations)}
                        </>
                      ) : (
                        <>
                          {getCurrencySymbol(product.recipientCurrencyCode)}
                          {product.minRecipientDenomination} - {getCurrencySymbol(product.recipientCurrencyCode)}
                          {product.maxRecipientDenomination}
                        </>
                      )}
                    </p>

                    {/* Discount Badge */}
                    {product.discountPercentage > 0 && (
                      <span style={{
                        display: 'inline-block',
                        marginTop: 6,
                        padding: '3px 8px',
                        background: 'rgba(16,185,129,0.15)',
                        color: C.success,
                        fontSize: 10,
                        fontWeight: 600,
                        borderRadius: 6
                      }}>
                        {product.discountPercentage}% OFF
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </>
        )}

        {/* DETAILS STEP */}
        {step === 'details' && selectedProduct && (
          <>
            {/* Product Card */}
            <div style={{ 
              background: C.bgCard, 
              border: `1px solid ${C.border}`, 
              borderRadius: 16, 
              padding: 20, 
              marginBottom: 20,
              textAlign: 'center'
            }}>
              {/* Logo */}
              <div style={{
                width: 100,
                height: 100,
                borderRadius: 16,
                margin: '0 auto 16px',
                overflow: 'hidden',
                background: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                {selectedProduct.logoUrls?.[0] ? (
                  <img 
                    src={selectedProduct.logoUrls[0]} 
                    alt={selectedProduct.productName}
                    style={{ maxWidth: '90%', maxHeight: '90%', objectFit: 'contain' }}
                  />
                ) : (
                  <Gift size={40} color={C.primary} />
                )}
              </div>

              <h2 style={{ fontSize: 18, fontWeight: 700, color: C.text, marginBottom: 8 }}>
                {selectedProduct.productName}
              </h2>
              <p style={{ color: C.textMuted, fontSize: 13 }}>
                {selectedProduct.brand?.brandName} • {selectedProduct.country?.name}
              </p>
              
              {selectedProduct.discountPercentage > 0 && (
                <span style={{
                  display: 'inline-block',
                  marginTop: 10,
                  padding: '6px 12px',
                  background: 'rgba(16,185,129,0.15)',
                  color: C.success,
                  fontSize: 12,
                  fontWeight: 600,
                  borderRadius: 8
                }}>
                  🎉 {selectedProduct.discountPercentage}% Discount Applied
                </span>
              )}
            </div>

            {/* Amount Selection */}
            <div style={{ marginBottom: 20 }}>
              <h3 style={{ fontSize: 15, fontWeight: 600, color: C.text, marginBottom: 12 }}>
                Select Amount
              </h3>

              {selectedProduct.denominationType === 'FIXED' && selectedProduct.fixedRecipientDenominations ? (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
                  {selectedProduct.fixedRecipientDenominations.map((amount, index) => {
                    const priceNGN = getPriceNGN(selectedProduct, amount, index);
                    return (
                      <button
                        key={amount}
                        onClick={() => handleDenominationSelect(amount, index)}
                        style={{
                          padding: 14,
                          borderRadius: 12,
                          background: selectedAmount === amount ? `${C.primary}20` : C.bgCard,
                          border: `2px solid ${selectedAmount === amount ? C.primary : C.border}`,
                          cursor: 'pointer',
                          textAlign: 'center'
                        }}
                      >
                        <p style={{ 
                          color: selectedAmount === amount ? C.primary : C.text, 
                          fontWeight: 700, 
                          fontSize: 16,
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
                <div>
                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    padding: 14,
                    background: C.bgCard,
                    border: `1px solid ${C.border}`,
                    borderRadius: 12
                  }}>
                    <span style={{ color: C.textMuted, fontSize: 16, fontWeight: 600 }}>
                      {getCurrencySymbol(selectedProduct.recipientCurrencyCode)}
                    </span>
                    <input
                      type="number"
                      value={customAmount}
                      onChange={e => {
                        setCustomAmount(e.target.value);
                        setSelectedAmount(null);
                        setSelectedDenominationIndex(null);
                      }}
                      placeholder={`${selectedProduct.minRecipientDenomination} - ${selectedProduct.maxRecipientDenomination}`}
                      min={selectedProduct.minRecipientDenomination}
                      max={selectedProduct.maxRecipientDenomination}
                      style={{
                        flex: 1,
                        background: 'none',
                        border: 'none',
                        color: C.text,
                        fontSize: 18,
                        fontWeight: 600,
                        outline: 'none'
                      }}
                    />
                  </div>
                  <p style={{ color: C.textMuted, fontSize: 12, marginTop: 8 }}>
                    Min: {getCurrencySymbol(selectedProduct.recipientCurrencyCode)}{selectedProduct.minRecipientDenomination} • 
                    Max: {getCurrencySymbol(selectedProduct.recipientCurrencyCode)}{selectedProduct.maxRecipientDenomination}
                  </p>
                  {customAmount && (
                    <p style={{ color: C.primary, fontSize: 14, fontWeight: 600, marginTop: 8 }}>
                      ≈ {formatNaira(getPriceNGN(selectedProduct, parseFloat(customAmount), null))}
                    </p>
                  )}
                  {/* Exchange rate indicator */}
                  <p style={{ color: C.textMuted, fontSize: 10, marginTop: 6, opacity: 0.7 }}>
                    Rate: ₦{exchangeRate.toLocaleString()}/USD • {markup}% markup
                  </p>
                </div>
              )}
            </div>

            {/* Recipient Details */}
            <div style={{ marginBottom: 20 }}>
              <h3 style={{ fontSize: 15, fontWeight: 600, color: C.text, marginBottom: 12 }}>
                Delivery Details
              </h3>

              <div style={{ marginBottom: 12 }}>
                <label style={{ display: 'block', color: C.textMuted, fontSize: 12, marginBottom: 6 }}>
                  Recipient Email *
                </label>
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: 14,
                  background: C.bgCard,
                  border: `1px solid ${C.border}`,
                  borderRadius: 12
                }}>
                  <Mail size={20} color={C.textMuted} />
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

              <div style={{ marginBottom: 12 }}>
                <label style={{ display: 'block', color: C.textMuted, fontSize: 12, marginBottom: 6 }}>
                  Recipient Phone (Optional)
                </label>
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: 14,
                  background: C.bgCard,
                  border: `1px solid ${C.border}`,
                  borderRadius: 12
                }}>
                  <Phone size={20} color={C.textMuted} />
                  <input
                    type="tel"
                    value={recipientPhone}
                    onChange={e => setRecipientPhone(e.target.value)}
                    placeholder="+1234567890"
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

              <div>
                <label style={{ display: 'block', color: C.textMuted, fontSize: 12, marginBottom: 6 }}>
                  Sender Name (Optional)
                </label>
                <input
                  value={senderName}
                  onChange={e => setSenderName(e.target.value)}
                  placeholder={user?.name || 'Your name'}
                  style={{
                    width: '100%',
                    padding: 14,
                    background: C.bgCard,
                    border: `1px solid ${C.border}`,
                    borderRadius: 12,
                    color: C.text,
                    fontSize: 15,
                    boxSizing: 'border-box'
                  }}
                />
              </div>
            </div>

            {/* Price Summary */}
            {(selectedAmount || customAmount) && (
              <div style={{ 
                background: C.bgCard, 
                border: `1px solid ${C.border}`, 
                borderRadius: 14, 
                padding: 16,
                marginBottom: 20
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                  <span style={{ color: C.textMuted }}>Gift Card Value</span>
                  <span style={{ color: C.text, fontWeight: 600 }}>
                    {getCurrencySymbol(selectedProduct.recipientCurrencyCode)}
                    {selectedAmount || customAmount}
                  </span>
                </div>
                {markup > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                    <span style={{ color: C.textMuted }}>Service Fee ({markup}%)</span>
                    <span style={{ color: C.textMuted }}>Included</span>
                  </div>
                )}
                <div style={{ 
                  display: 'flex', 
                  justifyContent: 'space-between', 
                  paddingTop: 10, 
                  borderTop: `1px solid ${C.border}` 
                }}>
                  <span style={{ color: C.text, fontWeight: 600 }}>You Pay</span>
                  <span style={{ color: C.primary, fontWeight: 700, fontSize: 18 }}>
                    {formatNaira(getPriceNGN(selectedProduct, selectedAmount || parseFloat(customAmount), selectedDenominationIndex))}
                  </span>
                </div>
              </div>
            )}

            {/* Purchase Button */}
            <button
              onClick={handlePurchase}
              disabled={loading || (!selectedAmount && !customAmount) || !recipientEmail}
              style={{
                width: '100%',
                padding: 16,
                borderRadius: 14,
                background: (selectedAmount || customAmount) && recipientEmail ? C.grad1 : C.border,
                border: 'none',
                color: '#fff',
                fontSize: 16,
                fontWeight: 600,
                cursor: loading ? 'wait' : 'pointer',
                opacity: loading ? 0.7 : 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 10
              }}
            >
              {loading ? (
                <>
                  <Loader size={20} style={{ animation: 'spin 1s linear infinite' }} />
                  Processing...
                </>
              ) : (
                <>
                  <CreditCard size={20} />
                  Purchase Gift Card
                </>
              )}
            </button>
          </>
        )}

        {/* SUCCESS STEP */}
        {step === 'success' && purchaseResult && (
          <div style={{ textAlign: 'center' }}>
            {/* Success Icon */}
            <div style={{ 
              width: 80, 
              height: 80, 
              borderRadius: 20, 
              background: 'rgba(16,185,129,0.15)', 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'center',
              margin: '0 auto 20px'
            }}>
              <Check size={40} color={C.success} />
            </div>

            <h2 style={{ fontSize: 22, fontWeight: 700, color: C.text, marginBottom: 8 }}>
              Purchase Successful! 🎉
            </h2>
            <p style={{ color: C.textMuted, fontSize: 14, marginBottom: 24 }}>
              Your gift card has been sent to {purchaseResult.recipientEmail}
            </p>

            {/* Gift Card Details */}
            <div style={{ 
              background: C.bgCard, 
              border: `1px solid ${C.border}`, 
              borderRadius: 16, 
              padding: 20, 
              textAlign: 'left',
              marginBottom: 20
            }}>
              <h3 style={{ fontSize: 15, fontWeight: 600, color: C.text, marginBottom: 16 }}>
                Gift Card Details
              </h3>

              <div style={{ marginBottom: 16 }}>
                <p style={{ color: C.textMuted, fontSize: 12, marginBottom: 4 }}>Product</p>
                <p style={{ color: C.text, fontWeight: 600 }}>{purchaseResult.productName}</p>
              </div>

              <div style={{ marginBottom: 16 }}>
                <p style={{ color: C.textMuted, fontSize: 12, marginBottom: 4 }}>Value</p>
                <p style={{ color: C.success, fontWeight: 700, fontSize: 20 }}>
                  {purchaseResult.amount} {purchaseResult.currency}
                </p>
              </div>

              {purchaseResult.cardNumber && (
                <div style={{ marginBottom: 16 }}>
                  <p style={{ color: C.textMuted, fontSize: 12, marginBottom: 4 }}>Card Number</p>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <code style={{ 
                      flex: 1, 
                      padding: 10, 
                      background: C.bg, 
                      borderRadius: 8, 
                      fontSize: 14, 
                      color: C.primary,
                      fontFamily: 'monospace'
                    }}>
                      {purchaseResult.cardNumber}
                    </code>
                    <button
                      onClick={() => copyToClipboard(purchaseResult.cardNumber, 'card')}
                      style={{ 
                        padding: 10, 
                        background: copiedField === 'card' ? C.success : C.bgGlass, 
                        border: 'none', 
                        borderRadius: 8, 
                        cursor: 'pointer',
                        color: copiedField === 'card' ? '#fff' : C.text
                      }}
                    >
                      {copiedField === 'card' ? <Check size={18} /> : <Copy size={18} />}
                    </button>
                  </div>
                </div>
              )}

              {purchaseResult.pinCode && (
                <div style={{ marginBottom: 16 }}>
                  <p style={{ color: C.textMuted, fontSize: 12, marginBottom: 4 }}>PIN Code</p>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <code style={{ 
                      flex: 1, 
                      padding: 10, 
                      background: C.bg, 
                      borderRadius: 8, 
                      fontSize: 14, 
                      color: C.primary,
                      fontFamily: 'monospace'
                    }}>
                      {purchaseResult.pinCode}
                    </code>
                    <button
                      onClick={() => copyToClipboard(purchaseResult.pinCode, 'pin')}
                      style={{ 
                        padding: 10, 
                        background: copiedField === 'pin' ? C.success : C.bgGlass, 
                        border: 'none', 
                        borderRadius: 8, 
                        cursor: 'pointer',
                        color: copiedField === 'pin' ? '#fff' : C.text
                      }}
                    >
                      {copiedField === 'pin' ? <Check size={18} /> : <Copy size={18} />}
                    </button>
                  </div>
                </div>
              )}

              <div style={{ marginBottom: 16 }}>
                <p style={{ color: C.textMuted, fontSize: 12, marginBottom: 4 }}>Reference</p>
                <p style={{ color: C.text, fontSize: 13, fontFamily: 'monospace' }}>{purchaseResult.reference}</p>
              </div>

              <div style={{ 
                background: 'rgba(59,130,246,0.1)', 
                borderRadius: 10, 
                padding: 12,
                display: 'flex',
                alignItems: 'center',
                gap: 10
              }}>
                <Mail size={18} color="#3b82f6" />
                <p style={{ color: C.text, fontSize: 13 }}>
                  Details also sent to <strong>{purchaseResult.recipientEmail}</strong>
                </p>
              </div>
            </div>

            {/* Action Buttons */}
            <div style={{ display: 'flex', gap: 12 }}>
              <button
                onClick={resetForm}
                style={{
                  flex: 1,
                  padding: 14,
                  borderRadius: 12,
                  background: C.bgCard,
                  border: `1px solid ${C.border}`,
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
                  padding: 14,
                  borderRadius: 12,
                  background: C.grad1,
                  border: 'none',
                  color: '#fff',
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                View History
              </button>
            </div>
          </div>
        )}
      </div>

      <BottomNav active="services" onAIClick={() => {}} />

      {/* CSS for spinner animation */}
      <style>{`
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}
