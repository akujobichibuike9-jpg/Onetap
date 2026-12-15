import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../api';
import { C, formatNaira, useUser } from '../shared';
import { BottomNav } from './Dashboard';
import { 
  ArrowLeft, Globe, Search, ChevronRight, Loader, Check, 
  Phone, CreditCard, AlertCircle, X, Smartphone, Signal
} from 'lucide-react';

// Popular countries for quick selection
const POPULAR_COUNTRIES = [
  { isoName: 'US', name: 'United States', flag: '🇺🇸', callingCode: '1' },
  { isoName: 'GB', name: 'United Kingdom', flag: '🇬🇧', callingCode: '44' },
  { isoName: 'CA', name: 'Canada', flag: '🇨🇦', callingCode: '1' },
  { isoName: 'IN', name: 'India', flag: '🇮🇳', callingCode: '91' },
  { isoName: 'GH', name: 'Ghana', flag: '🇬🇭', callingCode: '233' },
  { isoName: 'KE', name: 'Kenya', flag: '🇰🇪', callingCode: '254' },
  { isoName: 'ZA', name: 'South Africa', flag: '🇿🇦', callingCode: '27' },
  { isoName: 'PH', name: 'Philippines', flag: '🇵🇭', callingCode: '63' },
];

export default function InternationalTopup() {
  const navigate = useNavigate();
  const { user, refreshUser } = useUser();
  
  // States
  const [step, setStep] = useState('country'); // country, operator, amount, success
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  
  // Data states
  const [countries, setCountries] = useState([]);
  const [operators, setOperators] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  
  // Selection states
  const [selectedCountry, setSelectedCountry] = useState(null);
  const [selectedOperator, setSelectedOperator] = useState(null);
  const [phoneNumber, setPhoneNumber] = useState('');
  const [amount, setAmount] = useState('');
  const [selectedFixedAmount, setSelectedFixedAmount] = useState(null);
  
  // Pricing state
  const [markup, setMarkup] = useState(3);
  const [fxRate, setFxRate] = useState(null);
  const [calculatedPrice, setCalculatedPrice] = useState(0);
  const [exchangeRate, setExchangeRate] = useState(1600);
  
  // Result
  const [purchaseResult, setPurchaseResult] = useState(null);

  // Load countries on mount
  useEffect(() => {
    loadCountries();
  }, []);

  // Load countries
  const loadCountries = async () => {
    setLoading(true);
    try {
      const res = await api.get('/international/countries');
      setCountries(res.data.countries || []);
    } catch (err) {
      console.error('Load countries error:', err);
      setError('Failed to load countries');
    }
    setLoading(false);
  };

  // Load operators when country is selected
  const loadOperators = async (countryCode) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get(`/international/operators?country=${countryCode}`);
      
      // ===== CRITICAL DEBUG - CHECK CONSOLE =====
      console.log('='.repeat(50));
      console.log('🌍 RAW API RESPONSE:', res.data);
      console.log('='.repeat(50));
      
      const operatorsData = res.data.operators || [];
      
      // Check if first operator has NGN prices
      if (operatorsData.length > 0) {
        const op = operatorsData[0];
        console.log('🌍 FIRST OPERATOR:', op.name);
        console.log('🌍 fixedAmounts:', op.fixedAmounts);
        console.log('🌍 localFixedAmounts:', op.localFixedAmounts);
        console.log('🌍 fixedAmountsNGN:', op.fixedAmountsNGN);
        console.log('🌍 HAS NGN PRICES?', !!op.fixedAmountsNGN);
        
        if (op.fixedAmountsNGN && op.fixedAmountsNGN[0]) {
          console.log('✅ FIRST NGN PRICE:', op.fixedAmountsNGN[0]);
        } else {
          console.error('❌ NO fixedAmountsNGN FROM BACKEND!');
        }
      }
      
      setOperators(operatorsData);
      setMarkup(res.data.markup || 3);
      
      if (res.data.exchangeRate) {
        setExchangeRate(res.data.exchangeRate);
        console.log('🌍 Exchange rate:', res.data.exchangeRate);
      }
    } catch (err) {
      console.error('Load operators error:', err);
      setError('Failed to load operators');
    }
    setLoading(false);
  };

  // Handle country selection
  const handleCountrySelect = (country) => {
    setSelectedCountry(country);
    setSelectedOperator(null);
    setPhoneNumber('');
    setAmount('');
    setSelectedFixedAmount(null);
    loadOperators(country.isoName);
    setStep('operator');
  };

  // Handle operator selection
  const handleOperatorSelect = (operator) => {
    setSelectedOperator(operator);
    setAmount('');
    setSelectedFixedAmount(null);
    setCalculatedPrice(0);
    setStep('amount');
  };

  // Calculate price when amount changes
  useEffect(() => {
    if (selectedOperator && (amount || selectedFixedAmount)) {
      calculatePrice();
    }
  }, [amount, selectedFixedAmount, selectedOperator]);

  // Calculate price - using backend NGN prices or convert locally
  const calculatePrice = async () => {
    const selectedAmount = selectedFixedAmount || parseFloat(amount);
    if (!selectedAmount || !selectedOperator) return;

    try {
      if (selectedOperator.denominationType === 'FIXED') {
        // For fixed amounts, use pre-calculated NGN prices from backend
        const index = selectedOperator.fixedAmounts?.indexOf(selectedAmount);
        if (index !== -1) {
          // First try: Use backend-calculated NGN price
          if (selectedOperator.fixedAmountsNGN && selectedOperator.fixedAmountsNGN[index]) {
            const ngnPrice = selectedOperator.fixedAmountsNGN[index].priceNGN;
            console.log(`Using backend NGN price: ₦${ngnPrice}`);
            setCalculatedPrice(ngnPrice);
          } 
          // Fallback: Calculate locally using exchange rate
          else if (selectedOperator.localFixedAmounts) {
            const localAmountUSD = selectedOperator.localFixedAmounts[index];
            const ngnBase = localAmountUSD * exchangeRate;
            const finalPrice = Math.ceil(ngnBase * (1 + markup / 100));
            console.log(`Calculated locally: $${localAmountUSD} × ₦${exchangeRate} = ₦${finalPrice}`);
            setCalculatedPrice(finalPrice);
          }
        }
      } else {
        // For range amounts, call FX API (returns NGN price)
        console.log(`🌍 Calling FX API for ${selectedOperator.destinationCurrencyCode} ${selectedAmount}...`);
        const res = await api.post('/international/fx-rate', {
          operatorId: selectedOperator.operatorId,
          amount: selectedAmount
        });
        
        console.log('🌍 FX API Response:', res.data);
        
        // Use the finalAmountNGN from backend (already converted to NGN with markup)
        const finalNGN = res.data.finalAmountNGN;
        if (finalNGN && finalNGN > 0) {
          console.log(`✅ FX API price: ₦${finalNGN}`);
          setCalculatedPrice(finalNGN);
        } else {
          console.error('❌ Invalid FX response:', res.data);
          setError('Failed to calculate price');
        }
      }
    } catch (err) {
      console.error('Calculate price error:', err);
    }
  };

  // Handle purchase
  const handlePurchase = async () => {
    const selectedAmount = selectedFixedAmount || parseFloat(amount);
    
    if (!selectedAmount) {
      setError('Please select or enter an amount');
      return;
    }
    if (!phoneNumber || phoneNumber.length < 6) {
      setError('Please enter a valid phone number');
      return;
    }
    if (user.balance < calculatedPrice) {
      setError(`Insufficient balance. You need ${formatNaira(calculatedPrice)}`);
      return;
    }

    setLoading(true);
    setError('');

    try {
      const res = await api.post('/international/topup', {
        operatorId: selectedOperator.operatorId,
        amount: selectedAmount,
        phone: phoneNumber,
        countryCode: selectedCountry.isoName
      });

      setPurchaseResult(res.data.data);
      await refreshUser();
      setStep('success');
    } catch (err) {
      console.error('Purchase error:', err);
      setError(err.response?.data?.error || 'Topup failed. Please try again.');
    }

    setLoading(false);
  };

  // Reset form
  const resetForm = () => {
    setStep('country');
    setSelectedCountry(null);
    setSelectedOperator(null);
    setPhoneNumber('');
    setAmount('');
    setSelectedFixedAmount(null);
    setCalculatedPrice(0);
    setPurchaseResult(null);
    setError('');
  };

  // Filter countries by search
  const filteredCountries = countries.filter(c => 
    c.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    c.isoName?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  // Get flag emoji from country code
  const getFlag = (code) => {
    if (!code) return '🌍';
    const codePoints = code
      .toUpperCase()
      .split('')
      .map(char => 127397 + char.charCodeAt());
    return String.fromCodePoint(...codePoints);
  };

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
          onClick={() => {
            if (step === 'country') navigate(-1);
            else if (step === 'operator') setStep('country');
            else if (step === 'amount') setStep('operator');
            else if (step === 'success') resetForm();
          }} 
          style={{ background: 'none', border: 'none', color: C.text, cursor: 'pointer', padding: 8 }}
        >
          <ArrowLeft size={24} />
        </button>
        <div style={{ flex: 1 }}>
          <h1 style={{ fontSize: 18, fontWeight: 700, color: C.text }}>International Topup</h1>
          <p style={{ fontSize: 12, color: C.textMuted }}>
            {step === 'country' && 'Select a country'}
            {step === 'operator' && selectedCountry?.name}
            {step === 'amount' && selectedOperator?.name}
            {step === 'success' && 'Topup Complete!'}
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

      <div style={{ padding: 20 }}>
        {/* COUNTRY SELECTION */}
        {step === 'country' && (
          <>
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
                placeholder="Search countries..."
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

            {/* Popular Countries */}
            {!searchQuery && (
              <div style={{ marginBottom: 24 }}>
                <h3 style={{ fontSize: 13, fontWeight: 600, color: '#94A3B8', marginBottom: 12, letterSpacing: 1 }}>
                  POPULAR DESTINATIONS
                </h3>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
                  {POPULAR_COUNTRIES.map(country => (
                    <button
                      key={country.isoName}
                      onClick={() => handleCountrySelect(country)}
                      style={{
                        padding: '16px 8px',
                        background: 'rgba(255,255,255,0.03)',
                        border: '1px solid rgba(255,255,255,0.1)',
                        borderRadius: 12,
                        cursor: 'pointer',
                        textAlign: 'center'
                      }}
                    >
                      <div style={{ 
                        fontSize: 24, 
                        fontWeight: 700, 
                        color: '#A78BFA',
                        marginBottom: 8 
                      }}>
                        {country.isoName}
                      </div>
                      <span style={{ fontSize: 12, color: '#E2E8F0', fontWeight: 500, display: 'block' }}>
                        {country.name.length > 12 ? country.name.split(' ')[0] : country.name}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* All Countries */}
            <h3 style={{ fontSize: 14, fontWeight: 600, color: C.textMuted, marginBottom: 12 }}>
              {searchQuery ? 'SEARCH RESULTS' : 'ALL COUNTRIES'}
            </h3>
            
            {loading ? (
              <div style={{ textAlign: 'center', padding: 40 }}>
                <Loader size={32} color={C.primary} style={{ animation: 'spin 1s linear infinite' }} />
                <p style={{ color: C.textMuted, marginTop: 12 }}>Loading countries...</p>
              </div>
            ) : (
              <div style={{ background: C.bgCard, borderRadius: 12, border: `1px solid ${C.border}` }}>
                {filteredCountries.slice(0, 50).map((country, idx) => (
                  <button
                    key={country.isoName}
                    onClick={() => handleCountrySelect(country)}
                    style={{
                      width: '100%',
                      padding: 14,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 14,
                      background: 'transparent',
                      border: 'none',
                      borderBottom: idx < filteredCountries.slice(0, 50).length - 1 ? `1px solid rgba(255,255,255,0.1)` : 'none',
                      cursor: 'pointer',
                      textAlign: 'left'
                    }}
                  >
                    <div style={{ 
                      width: 44, 
                      height: 44, 
                      borderRadius: 10, 
                      background: 'rgba(139, 92, 246, 0.2)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 13,
                      fontWeight: 700,
                      color: '#A78BFA',
                      flexShrink: 0
                    }}>
                      {country.isoName}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ color: '#F8FAFC', fontWeight: 500, fontSize: 15, margin: 0 }}>{country.name}</p>
                      <p style={{ color: '#94A3B8', fontSize: 13, margin: '4px 0 0 0' }}>+{country.callingCodes?.[0] || ''}</p>
                    </div>
                    <ChevronRight size={20} color="#64748B" />
                  </button>
                ))}
              </div>
            )}
          </>
        )}

        {/* OPERATOR SELECTION */}
        {step === 'operator' && (
          <>
            {/* Selected Country Banner */}
            <div style={{ 
              display: 'flex', 
              alignItems: 'center', 
              gap: 12, 
              padding: 14, 
              background: 'rgba(139, 92, 246, 0.15)', 
              borderRadius: 12,
              marginBottom: 20
            }}>
              <div style={{ 
                width: 50, 
                height: 50, 
                borderRadius: 12, 
                background: 'rgba(139, 92, 246, 0.25)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 14,
                fontWeight: 700,
                color: '#A78BFA'
              }}>
                {selectedCountry?.isoName}
              </div>
              <div>
                <p style={{ color: '#F8FAFC', fontWeight: 600, margin: 0 }}>{selectedCountry?.name}</p>
                <p style={{ color: '#94A3B8', fontSize: 13, margin: '4px 0 0 0' }}>+{selectedCountry?.callingCodes?.[0] || ''}</p>
              </div>
            </div>

            <h3 style={{ fontSize: 14, fontWeight: 600, color: C.textMuted, marginBottom: 12 }}>
              SELECT OPERATOR
            </h3>

            {loading ? (
              <div style={{ textAlign: 'center', padding: 40 }}>
                <Loader size={32} color={C.primary} style={{ animation: 'spin 1s linear infinite' }} />
                <p style={{ color: C.textMuted, marginTop: 12 }}>Loading operators...</p>
              </div>
            ) : operators.length === 0 ? (
              <div style={{ textAlign: 'center', padding: 40 }}>
                <Signal size={48} color={C.textMuted} style={{ marginBottom: 12 }} />
                <p style={{ color: C.textMuted }}>No operators found</p>
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
                {operators.map(op => (
                  <button
                    key={op.operatorId}
                    onClick={() => handleOperatorSelect(op)}
                    style={{
                      padding: 16,
                      background: C.bgCard,
                      border: `1px solid ${C.border}`,
                      borderRadius: 14,
                      cursor: 'pointer',
                      textAlign: 'center'
                    }}
                  >
                    {/* Operator Logo */}
                    <div style={{
                      width: 60,
                      height: 60,
                      borderRadius: 12,
                      margin: '0 auto 10px',
                      overflow: 'hidden',
                      background: '#fff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}>
                      {op.logoUrls?.[0] ? (
                        <img 
                          src={op.logoUrls[0]} 
                          alt={op.name}
                          style={{ maxWidth: '90%', maxHeight: '90%', objectFit: 'contain' }}
                          onError={(e) => { e.target.style.display = 'none'; }}
                        />
                      ) : (
                        <Signal size={28} color={C.primary} />
                      )}
                    </div>
                    <p style={{ color: C.text, fontSize: 13, fontWeight: 600, marginBottom: 4 }}>
                      {op.name}
                    </p>
                    <p style={{ color: C.textMuted, fontSize: 11 }}>
                      {op.denominationType === 'FIXED' 
                        ? `${op.fixedAmounts?.length || 0} options` 
                        : `${op.destinationCurrencyCode} ${op.minAmount} - ${op.maxAmount}`}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </>
        )}

        {/* AMOUNT & PHONE */}
        {step === 'amount' && selectedOperator && (
          <>
            {/* Operator Card */}
            <div style={{ 
              background: C.bgCard, 
              border: `1px solid ${C.border}`, 
              borderRadius: 16, 
              padding: 20, 
              marginBottom: 20,
              textAlign: 'center'
            }}>
              <div style={{
                width: 70,
                height: 70,
                borderRadius: 14,
                margin: '0 auto 12px',
                overflow: 'hidden',
                background: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                {selectedOperator.logoUrls?.[0] ? (
                  <img 
                    src={selectedOperator.logoUrls[0]} 
                    alt={selectedOperator.name}
                    style={{ maxWidth: '90%', maxHeight: '90%', objectFit: 'contain' }}
                  />
                ) : (
                  <Signal size={32} color={C.primary} />
                )}
              </div>
              <h2 style={{ fontSize: 18, fontWeight: 700, color: C.text, marginBottom: 4 }}>
                {selectedOperator.name}
              </h2>
              <p style={{ color: C.textMuted, fontSize: 13, margin: 0 }}>
                {selectedCountry?.name}
              </p>
            </div>

            {/* Phone Number Input */}
            <div style={{ marginBottom: 20 }}>
              <label style={{ display: 'block', color: C.text, fontSize: 14, fontWeight: 600, marginBottom: 10 }}>
                Recipient Phone Number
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
                <span style={{ color: C.textMuted, fontSize: 15 }}>
                  +{selectedCountry?.callingCodes?.[0] || ''}
                </span>
                <input
                  type="tel"
                  value={phoneNumber}
                  onChange={e => setPhoneNumber(e.target.value.replace(/\D/g, ''))}
                  placeholder="Phone number"
                  style={{
                    flex: 1,
                    background: 'none',
                    border: 'none',
                    color: C.text,
                    fontSize: 16,
                    outline: 'none'
                  }}
                />
                <Phone size={20} color={C.textMuted} />
              </div>
            </div>

            {/* Amount Selection */}
            <div style={{ marginBottom: 20 }}>
              <label style={{ display: 'block', color: C.text, fontSize: 14, fontWeight: 600, marginBottom: 10 }}>
                Select Amount
              </label>

              {selectedOperator.denominationType === 'FIXED' && selectedOperator.fixedAmounts ? (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
                  {selectedOperator.fixedAmounts.map((amt, index) => {
                    // Use pre-calculated NGN price from backend (PREFERRED - already converted)
                    let finalPrice;
                    if (selectedOperator.fixedAmountsNGN && selectedOperator.fixedAmountsNGN[index]) {
                      finalPrice = selectedOperator.fixedAmountsNGN[index].priceNGN;
                      console.log(`✅ Using backend price for ${selectedOperator.destinationCurrencyCode} ${amt}: ₦${finalPrice}`);
                    } else {
                      // FALLBACK: This should rarely happen - backend should provide fixedAmountsNGN
                      // But if it doesn't, we need to estimate (this won't be accurate for non-USD currencies)
                      console.warn(`⚠️ No backend price for ${selectedOperator.destinationCurrencyCode} ${amt}, using fallback`);
                      // For USD, just multiply by exchange rate
                      // For other currencies, we'd need to convert - but backend should handle this
                      const baseAmount = amt * exchangeRate;
                      finalPrice = Math.ceil(baseAmount * (1 + markup / 100));
                    }
                    return (
                      <button
                        key={amt}
                        onClick={() => {
                          setSelectedFixedAmount(amt);
                          setAmount('');
                          setCalculatedPrice(finalPrice);
                        }}
                        style={{
                          padding: 12,
                          borderRadius: 12,
                          background: selectedFixedAmount === amt ? `${C.primary}20` : C.bgCard,
                          border: `2px solid ${selectedFixedAmount === amt ? C.primary : C.border}`,
                          cursor: 'pointer',
                          textAlign: 'center'
                        }}
                      >
                        <p style={{ 
                          color: selectedFixedAmount === amt ? C.primary : C.text, 
                          fontWeight: 700, 
                          fontSize: 15,
                          marginBottom: 2
                        }}>
                          {selectedOperator.destinationCurrencyCode} {amt}
                        </p>
                        <p style={{ color: C.textMuted, fontSize: 10 }}>
                          {formatNaira(finalPrice)}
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
                    <span style={{ color: C.textMuted, fontWeight: 600 }}>
                      {selectedOperator.destinationCurrencyCode}
                    </span>
                    <input
                      type="number"
                      value={amount}
                      onChange={e => {
                        setAmount(e.target.value);
                        setSelectedFixedAmount(null);
                      }}
                      placeholder={`${selectedOperator.minAmount} - ${selectedOperator.maxAmount}`}
                      min={selectedOperator.minAmount}
                      max={selectedOperator.maxAmount}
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
                    Min: {selectedOperator.destinationCurrencyCode} {selectedOperator.minAmount} • 
                    Max: {selectedOperator.destinationCurrencyCode} {selectedOperator.maxAmount}
                  </p>
                </div>
              )}
            </div>

            {/* Price Summary */}
            {(selectedFixedAmount || amount) && calculatedPrice > 0 && (
              <div style={{ 
                background: C.bgCard, 
                border: `1px solid ${C.border}`, 
                borderRadius: 14, 
                padding: 16,
                marginBottom: 20
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                  <span style={{ color: C.textMuted }}>Topup Amount</span>
                  <span style={{ color: C.text, fontWeight: 600 }}>
                    {selectedOperator.destinationCurrencyCode} {selectedFixedAmount || amount}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                  <span style={{ color: C.textMuted }}>Service Fee ({markup}%)</span>
                  <span style={{ color: C.textMuted }}>Included</span>
                </div>
                <div style={{ 
                  display: 'flex', 
                  justifyContent: 'space-between', 
                  paddingTop: 10, 
                  borderTop: `1px solid ${C.border}` 
                }}>
                  <span style={{ color: C.text, fontWeight: 600 }}>You Pay</span>
                  <span style={{ color: C.primary, fontWeight: 700, fontSize: 18 }}>
                    {formatNaira(calculatedPrice)}
                  </span>
                </div>
              </div>
            )}

            {/* Purchase Button */}
            <button
              onClick={handlePurchase}
              disabled={loading || (!selectedFixedAmount && !amount) || !phoneNumber || calculatedPrice === 0}
              style={{
                width: '100%',
                padding: 16,
                borderRadius: 14,
                background: (selectedFixedAmount || amount) && phoneNumber && calculatedPrice > 0 ? C.grad1 : C.border,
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
                  Send Topup
                </>
              )}
            </button>
          </>
        )}

        {/* SUCCESS */}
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
              Topup Successful! 🎉
            </h2>
            <p style={{ color: C.textMuted, fontSize: 14, marginBottom: 24 }}>
              Airtime has been sent to {purchaseResult.phone}
            </p>

            {/* Details Card */}
            <div style={{ 
              background: C.bgCard, 
              border: `1px solid ${C.border}`, 
              borderRadius: 16, 
              padding: 20, 
              textAlign: 'left',
              marginBottom: 20
            }}>
              <h3 style={{ fontSize: 15, fontWeight: 600, color: C.text, marginBottom: 16 }}>
                Transaction Details
              </h3>

              <div style={{ marginBottom: 14 }}>
                <p style={{ color: C.textMuted, fontSize: 12, marginBottom: 4 }}>Operator</p>
                <p style={{ color: C.text, fontWeight: 600 }}>{purchaseResult.operatorName}</p>
              </div>

              <div style={{ marginBottom: 14 }}>
                <p style={{ color: C.textMuted, fontSize: 12, marginBottom: 4 }}>Phone Number</p>
                <p style={{ color: C.text, fontWeight: 600 }}>{purchaseResult.phone}</p>
              </div>

              <div style={{ marginBottom: 14 }}>
                <p style={{ color: C.textMuted, fontSize: 12, marginBottom: 4 }}>Amount Sent</p>
                <p style={{ color: C.success, fontWeight: 700, fontSize: 20 }}>
                  {purchaseResult.amount}
                </p>
              </div>

              <div style={{ marginBottom: 14 }}>
                <p style={{ color: C.textMuted, fontSize: 12, marginBottom: 4 }}>Amount Paid</p>
                <p style={{ color: C.text, fontWeight: 600 }}>{formatNaira(purchaseResult.paidAmount)}</p>
              </div>

              <div>
                <p style={{ color: C.textMuted, fontSize: 12, marginBottom: 4 }}>Reference</p>
                <p style={{ color: C.text, fontSize: 12, fontFamily: 'monospace' }}>{purchaseResult.reference}</p>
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
                Send Another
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
