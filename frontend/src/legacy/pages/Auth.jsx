import { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { C, useUser, OneTapLogo } from '../shared';
import { Mail, Lock, User, Phone, Eye, EyeOff, ArrowLeft, CheckCircle, KeyRound, Fingerprint } from 'lucide-react';
import api from '../../api';

// Simple device fingerprinting - NO AudioContext (crashes mobile)
const getDeviceFingerprint = async () => {
  const components = [];
  
  try {
    // Screen info
    components.push(window.screen.width + 'x' + window.screen.height);
    components.push(window.screen.colorDepth || 24);
    components.push(window.devicePixelRatio || 1);
    
    // Timezone
    components.push(Intl.DateTimeFormat().resolvedOptions().timeZone || 'unknown');
    components.push(new Date().getTimezoneOffset());
    
    // Language
    components.push(navigator.language || 'en');
    
    // Platform
    components.push(navigator.platform || 'unknown');
    components.push(navigator.hardwareConcurrency || 0);
    components.push(navigator.maxTouchPoints || 0);
    
    // User agent
    components.push(navigator.userAgent || 'unknown');
    
    // Canvas fingerprint (safe)
    try {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (ctx) {
        canvas.width = 200;
        canvas.height = 50;
        ctx.textBaseline = 'top';
        ctx.font = '14px Arial';
        ctx.fillStyle = '#f60';
        ctx.fillRect(0, 0, 100, 50);
        ctx.fillStyle = '#069';
        ctx.fillText('OneTap', 2, 15);
        components.push(canvas.toDataURL().slice(-50));
      }
    } catch (e) {
      components.push('canvas-na');
    }
    
    // WebGL (safe)
    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
      if (gl) {
        const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
        if (debugInfo) {
          components.push(gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL) || 'unknown');
          components.push(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || 'unknown');
        }
      }
    } catch (e) {
      components.push('webgl-na');
    }
  } catch (e) {
    components.push('error-' + Date.now());
  }
  
  // Create hash
  const str = components.join('|||');
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  
  return Math.abs(hash).toString(16).padStart(16, '0');
};

// Biometric helpers
const isBiometricSupported = () => {
  return window.PublicKeyCredential !== undefined && typeof window.PublicKeyCredential === 'function';
};

const checkBiometricAvailable = async () => {
  if (!isBiometricSupported()) return false;
  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch (e) {
    return false;
  }
};

const getStoredCredential = () => {
  try {
    const cred = localStorage.getItem('biometric_credential');
    const email = localStorage.getItem('biometric_email');
    const storedRpId = localStorage.getItem('biometric_rpid');
    if (storedRpId && storedRpId !== window.location.hostname) {
      clearStoredCredential();
      return null;
    }
    if (cred && email) return { credentialId: cred, email };
  } catch (e) {}
  return null;
};

const storeCredential = (credentialId, email) => {
  try {
    localStorage.setItem('biometric_credential', credentialId);
    localStorage.setItem('biometric_email', email);
    localStorage.setItem('biometric_rpid', window.location.hostname);
  } catch (e) {}
};

const clearStoredCredential = () => {
  localStorage.removeItem('biometric_credential');
  localStorage.removeItem('biometric_email');
  localStorage.removeItem('biometric_rpid');
};

const base64ToArrayBuffer = (base64) => {
  const binaryString = atob(base64.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes.buffer;
};

const arrayBufferToBase64 = (buffer) => {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
};

const registerBiometric = async (userId, userEmail, userName) => {
  if (!isBiometricSupported()) throw new Error('Biometric not supported');
  
  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);
  
  const credential = await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: { name: 'OneTap', id: window.location.hostname },
      user: {
        id: new TextEncoder().encode(userId.toString()),
        name: userEmail,
        displayName: userName
      },
      pubKeyCredParams: [
        { alg: -7, type: 'public-key' },
        { alg: -257, type: 'public-key' }
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
        residentKey: 'preferred'
      },
      timeout: 60000,
      attestation: 'none'
    }
  });
  
  if (credential) {
    const credentialId = arrayBufferToBase64(credential.rawId);
    storeCredential(credentialId, userEmail);
    return credentialId;
  }
  throw new Error('Failed to create credential');
};

const authenticateWithBiometric = async () => {
  const stored = getStoredCredential();
  if (!stored?.credentialId || !stored?.email) throw new Error('No stored credential');
  
  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);
  
  const assertion = await navigator.credentials.get({
    publicKey: {
      challenge,
      allowCredentials: [{
        id: base64ToArrayBuffer(stored.credentialId),
        type: 'public-key'
      }],
      userVerification: 'required',
      timeout: 60000,
      rpId: window.location.hostname
    }
  });
  
  if (assertion) return stored.email;
  throw new Error('Biometric authentication failed');
};

// Minimal styles - no heavy animations
const styles = `
  .auth-input {
    width: 100%;
    padding: 16px;
    padding-left: 48px;
    border-radius: 14px;
    background: rgba(255,255,255,0.06);
    border: 1px solid rgba(255,255,255,0.1);
    color: #F8FAFC;
    font-size: 15px;
    outline: none;
    transition: border-color 0.2s, background 0.2s;
    box-sizing: border-box;
  }
  .auth-input:focus {
    background: rgba(255,255,255,0.08);
    border-color: rgba(139,92,246,0.5);
  }
  .auth-input::placeholder {
    color: rgba(255,255,255,0.4);
  }
  .auth-btn {
    width: 100%;
    padding: 16px;
    border-radius: 14px;
    background: linear-gradient(135deg, #8B5CF6, #7C3AED);
    border: none;
    color: #fff;
    font-size: 16px;
    font-weight: 600;
    cursor: pointer;
    transition: opacity 0.2s, transform 0.2s;
  }
  .auth-btn:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
  .auth-btn:not(:disabled):active {
    transform: scale(0.98);
  }
`;

export default function Auth() {
  const navigate = useNavigate();
  const location = useLocation();
  const { setUser } = useUser();
  
  // Simplified screens: login, signup, forgot, otp, reset
  const [screen, setScreen] = useState('login');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [form, setForm] = useState({ 
    firstName: '', 
    lastName: '', 
    email: '', 
    phone: '', 
    password: '', 
    otp: '', 
    newPassword: '' 
  });
  const [deviceFingerprint, setDeviceFingerprint] = useState('');
  
  // Biometric state
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [hasStoredCredential, setHasStoredCredential] = useState(false);
  const [showBiometricPrompt, setShowBiometricPrompt] = useState(false);
  const [pendingUser, setPendingUser] = useState(null);

  // Initialize
  useEffect(() => {
    // Inject styles
    if (!document.getElementById('auth-styles')) {
      const style = document.createElement('style');
      style.id = 'auth-styles';
      style.textContent = styles;
      document.head.appendChild(style);
    }
    
    // Get fingerprint (safe, won't crash)
    getDeviceFingerprint().then(fp => setDeviceFingerprint(fp)).catch(() => {});
    
    // Check biometric
    checkBiometricAvailable().then(available => {
      setBiometricAvailable(available);
      setHasStoredCredential(!!getStoredCredential());
    });
  }, []);

  useEffect(() => {
    if (location.pathname === '/reset-password') {
      setScreen('forgot');
    } else {
      // Check for mode query parameter
      const params = new URLSearchParams(location.search);
      if (params.get('mode') === 'signup') {
        setScreen('signup');
      }
    }
  }, [location]);

  const update = (k, v) => { 
    setForm(prev => ({ ...prev, [k]: v })); 
    setError(''); 
    setSuccess(''); 
  };

  // LOGIN
  const handleLogin = async () => {
    if (!form.email || !form.password) return setError('Please fill all fields');
    setLoading(true);
    setError('');
    try {
      const { data } = await api.post('/auth/login', { 
        email: form.email.trim().toLowerCase(), 
        password: form.password,
        deviceFingerprint 
      });
      localStorage.setItem('token', data.token);
      localStorage.setItem('user', JSON.stringify(data.user));
      
      if (biometricAvailable && !getStoredCredential()) {
        setPendingUser(data.user);
        setShowBiometricPrompt(true);
      } else {
        setUser(data.user);
        navigate('/dashboard');
      }
    } catch (e) {
      setError(e.response?.data?.error || 'Login failed. Please try again.');
    }
    setLoading(false);
  };

  // BIOMETRIC LOGIN
  const handleBiometricLogin = async () => {
    setLoading(true);
    setError('');
    try {
      const email = await authenticateWithBiometric();
      const { data } = await api.post('/auth/biometric-login', { 
        email, 
        deviceFingerprint 
      });
      localStorage.setItem('token', data.token);
      localStorage.setItem('user', JSON.stringify(data.user));
      setUser(data.user);
      navigate('/dashboard');
    } catch (e) {
      if (e.name === 'NotAllowedError') {
        setError('Biometric cancelled');
      } else {
        clearStoredCredential();
        setHasStoredCredential(false);
        setError('Biometric failed. Please login with password.');
      }
    }
    setLoading(false);
  };

  // Setup biometric after login
  const handleSetupBiometric = async () => {
    if (!pendingUser) return;
    try {
      await registerBiometric(
        pendingUser.id,
        pendingUser.email,
        `${pendingUser.first_name} ${pendingUser.last_name}`
      );
      setHasStoredCredential(true);
    } catch (e) {
      console.log('Biometric setup skipped');
    }
    setUser(pendingUser);
    navigate('/dashboard');
  };

  const skipBiometric = () => {
    if (pendingUser) {
      setUser(pendingUser);
      navigate('/dashboard');
    }
  };

  // SIGNUP - Step 1: Validate form and send OTP
  const handleSignupSendOtp = async () => {
    const { firstName, lastName, email, phone, password } = form;
    
    if (!firstName || !lastName || !email || !phone || !password) {
      return setError('Please fill all fields');
    }
    if (password.length < 6) {
      return setError('Password must be at least 6 characters');
    }
    if (!/^\d{11}$/.test(phone.replace(/\D/g, ''))) {
      return setError('Please enter a valid 11-digit phone number');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return setError('Please enter a valid email address');
    }
    
    setLoading(true);
    setError('');
    
    try {
      // Send OTP to verify email
      await api.post('/auth/send-otp', { 
        email: email.trim().toLowerCase() 
      });
      setSuccess('Verification code sent to your email');
      setScreen('signup-otp');
    } catch (e) {
      setError(e.response?.data?.error || 'Failed to send verification code');
    }
    setLoading(false);
  };

  // SIGNUP - Step 2: Verify OTP and create account
  const handleSignupVerifyOtp = async () => {
    if (!form.otp || form.otp.length !== 6) {
      return setError('Please enter 6-digit code');
    }
    
    setLoading(true);
    setError('');
    
    try {
      // Step 1: Verify the OTP first
      await api.post('/auth/verify-otp', {
        email: form.email.trim().toLowerCase(),
        otp: form.otp
      });
      
      // Step 2: Now register the account
      const { data } = await api.post('/auth/register', {
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        email: form.email.trim().toLowerCase(),
        phone: form.phone.replace(/\D/g, ''),
        password: form.password,
        deviceFingerprint
      });
      
      localStorage.setItem('token', data.token);
      localStorage.setItem('user', JSON.stringify(data.user));
      setUser(data.user);
      navigate('/dashboard');
    } catch (e) {
      setError(e.response?.data?.error || 'Verification failed. Please try again.');
    }
    setLoading(false);
  };

  // Resend signup OTP
  const handleResendSignupOtp = async () => {
    setLoading(true);
    setError('');
    try {
      await api.post('/auth/send-otp', { 
        email: form.email.trim().toLowerCase() 
      });
      setSuccess('New code sent!');
    } catch (e) {
      setError('Failed to resend code');
    }
    setLoading(false);
  };

  // FORGOT PASSWORD
  const handleForgot = async () => {
    if (!form.email) return setError('Please enter your email');
    setLoading(true);
    setError('');
    try {
      await api.post('/auth/forgot-password', { email: form.email.trim().toLowerCase() });
      setSuccess('Reset code sent to your email');
      setScreen('otp');
    } catch (e) {
      setError(e.response?.data?.error || 'Failed to send reset code');
    }
    setLoading(false);
  };

  // VERIFY OTP
  const handleVerifyOtp = async () => {
    if (!form.otp || form.otp.length !== 6) return setError('Please enter 6-digit code');
    setLoading(true);
    setError('');
    try {
      await api.post('/auth/verify-reset-otp', { 
        email: form.email.trim().toLowerCase(), 
        otp: form.otp 
      });
      setScreen('reset');
    } catch (e) {
      setError(e.response?.data?.error || 'Invalid code');
    }
    setLoading(false);
  };

  // RESET PASSWORD
  const handleReset = async () => {
    if (!form.newPassword || form.newPassword.length < 6) {
      return setError('Password must be at least 6 characters');
    }
    setLoading(true);
    setError('');
    try {
      await api.post('/auth/reset-password', {
        email: form.email.trim().toLowerCase(),
        otp: form.otp,
        newPassword: form.newPassword
      });
      setSuccess('Password reset! Please login.');
      setTimeout(() => setScreen('login'), 1500);
    } catch (e) {
      setError(e.response?.data?.error || 'Reset failed');
    }
    setLoading(false);
  };

  // RESEND OTP
  const handleResendOtp = async () => {
    setLoading(true);
    try {
      await api.post('/auth/forgot-password', { email: form.email.trim().toLowerCase() });
      setSuccess('New code sent!');
    } catch (e) {
      setError('Failed to resend');
    }
    setLoading(false);
  };

  // Shared styles
  const container = {
    minHeight: '100vh',
    background: C.bg,
    padding: '24px 20px',
    display: 'flex',
    flexDirection: 'column',
  };

  const card = {
    background: 'rgba(255,255,255,0.03)',
    border: '1px solid rgba(255,255,255,0.08)',
    borderRadius: 24,
    padding: 28,
    maxWidth: 400,
    width: '100%',
    margin: '0 auto',
  };

  const errorBox = {
    background: 'rgba(239,68,68,0.1)',
    border: '1px solid rgba(239,68,68,0.3)',
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
    color: '#EF4444',
    fontSize: 14,
  };

  const successBox = {
    background: 'rgba(16,185,129,0.1)',
    border: '1px solid rgba(16,185,129,0.3)',
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
    color: '#10B981',
    fontSize: 14,
  };

  const inputWrap = {
    position: 'relative',
    marginBottom: 14,
  };

  const iconStyle = {
    position: 'absolute',
    left: 16,
    top: '50%',
    transform: 'translateY(-50%)',
    color: C.textMuted,
    pointerEvents: 'none',
  };

  const link = {
    background: 'none',
    border: 'none',
    color: C.primary,
    fontWeight: 600,
    cursor: 'pointer',
    fontSize: 14,
  };

  // BIOMETRIC PROMPT MODAL
  if (showBiometricPrompt) {
    return (
      <div style={container}>
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={card}>
            <div style={{ textAlign: 'center', marginBottom: 24 }}>
              <div style={{
                width: 70,
                height: 70,
                borderRadius: 20,
                background: 'linear-gradient(135deg, rgba(139,92,246,0.2), rgba(6,182,212,0.2))',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 16px'
              }}>
                <Fingerprint size={32} color={C.primary} />
              </div>
              <h2 style={{ color: C.text, fontSize: 22, fontWeight: 700, marginBottom: 8 }}>
                Enable Quick Login?
              </h2>
              <p style={{ color: C.textSec, fontSize: 14 }}>
                Use fingerprint or Face ID to login faster next time
              </p>
            </div>
            
            <button onClick={handleSetupBiometric} className="auth-btn" style={{ marginBottom: 12 }}>
              Enable Biometric Login
            </button>
            <button onClick={skipBiometric} style={{ ...link, width: '100%', padding: 12 }}>
              Maybe Later
            </button>
          </div>
        </div>
      </div>
    );
  }

  // LOGIN SCREEN
  if (screen === 'login') {
    return (
      <div style={container}>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
          <div style={{ textAlign: 'center', marginBottom: 32 }}>
            <OneTapLogo size={70} />
            <h1 style={{ color: C.text, fontSize: 26, fontWeight: 700, marginTop: 16 }}>Welcome back</h1>
            <p style={{ color: C.textSec, marginTop: 6 }}>Sign in to continue</p>
          </div>

          <div style={card}>
            {error && <div style={errorBox}>{error}</div>}
            {success && <div style={successBox}>{success}</div>}

            {/* Biometric Login Button */}
            {hasStoredCredential && (
              <button
                onClick={handleBiometricLogin}
                disabled={loading}
                style={{
                  width: '100%',
                  padding: 16,
                  borderRadius: 14,
                  background: 'rgba(139,92,246,0.1)',
                  border: '1px solid rgba(139,92,246,0.3)',
                  color: C.primary,
                  fontSize: 15,
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 10,
                  marginBottom: 20
                }}
              >
                <Fingerprint size={20} />
                {loading ? 'Authenticating...' : 'Login with Biometric'}
              </button>
            )}

            {hasStoredCredential && (
              <div style={{ 
                display: 'flex', 
                alignItems: 'center', 
                gap: 12, 
                marginBottom: 20,
                color: C.textMuted,
                fontSize: 13 
              }}>
                <div style={{ flex: 1, height: 1, background: 'rgba(255,255,255,0.1)' }} />
                <span>or use password</span>
                <div style={{ flex: 1, height: 1, background: 'rgba(255,255,255,0.1)' }} />
              </div>
            )}

            <div style={inputWrap}>
              <Mail size={18} style={iconStyle} />
              <input
                type="email"
                placeholder="Email address"
                value={form.email}
                onChange={e => update('email', e.target.value)}
                className="auth-input"
                autoComplete="email"
                autoCapitalize="none"
              />
            </div>

            <div style={inputWrap}>
              <Lock size={18} style={iconStyle} />
              <input
                type={showPwd ? 'text' : 'password'}
                placeholder="Password"
                value={form.password}
                onChange={e => update('password', e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleLogin()}
                className="auth-input"
                autoComplete="current-password"
              />
              <button
                type="button"
                onClick={() => setShowPwd(!showPwd)}
                style={{
                  position: 'absolute',
                  right: 14,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none',
                  border: 'none',
                  color: C.textMuted,
                  cursor: 'pointer',
                  padding: 4,
                }}
              >
                {showPwd ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>

            <div style={{ textAlign: 'right', marginBottom: 20 }}>
              <button onClick={() => setScreen('forgot')} style={link}>
                Forgot Password?
              </button>
            </div>

            <button onClick={handleLogin} disabled={loading} className="auth-btn">
              {loading ? 'Signing in...' : 'Sign In'}
            </button>

            <p style={{ color: C.textSec, fontSize: 14, textAlign: 'center', marginTop: 24 }}>
              Don't have an account?{' '}
              <button onClick={() => setScreen('signup')} style={link}>
                Create Account
              </button>
            </p>
          </div>
        </div>
      </div>
    );
  }

  // SIGNUP SCREEN - Simple, all fields on one page
  if (screen === 'signup') {
    return (
      <div style={container}>
        <button
          onClick={() => setScreen('login')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            background: 'none',
            border: 'none',
            color: C.textSec,
            fontSize: 14,
            cursor: 'pointer',
            padding: 0,
            marginBottom: 20,
          }}
        >
          <ArrowLeft size={18} /> Back to Login
        </button>

        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
          <div style={{ textAlign: 'center', marginBottom: 24 }}>
            <OneTapLogo size={60} />
            <h1 style={{ color: C.text, fontSize: 24, fontWeight: 700, marginTop: 12 }}>Create Account</h1>
            <p style={{ color: C.textSec, marginTop: 6, fontSize: 14 }}>Join thousands of Nigerians</p>
          </div>

          <div style={card}>
            {error && <div style={errorBox}>{error}</div>}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 14 }}>
              <div style={{ position: 'relative' }}>
                <User size={18} style={iconStyle} />
                <input
                  placeholder="First Name"
                  value={form.firstName}
                  onChange={e => update('firstName', e.target.value)}
                  className="auth-input"
                  autoComplete="given-name"
                />
              </div>
              <div style={{ position: 'relative' }}>
                <User size={18} style={iconStyle} />
                <input
                  placeholder="Last Name"
                  value={form.lastName}
                  onChange={e => update('lastName', e.target.value)}
                  className="auth-input"
                  autoComplete="family-name"
                />
              </div>
            </div>

            <div style={inputWrap}>
              <Mail size={18} style={iconStyle} />
              <input
                type="email"
                placeholder="Email address"
                value={form.email}
                onChange={e => update('email', e.target.value)}
                className="auth-input"
                autoComplete="email"
                autoCapitalize="none"
              />
            </div>

            <div style={inputWrap}>
              <Phone size={18} style={iconStyle} />
              <input
                type="tel"
                placeholder="Phone (08012345678)"
                value={form.phone}
                onChange={e => update('phone', e.target.value)}
                className="auth-input"
                autoComplete="tel"
              />
            </div>

            <div style={inputWrap}>
              <Lock size={18} style={iconStyle} />
              <input
                type={showPwd ? 'text' : 'password'}
                placeholder="Password (min 6 characters)"
                value={form.password}
                onChange={e => update('password', e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleSignupSendOtp()}
                className="auth-input"
                autoComplete="new-password"
              />
              <button
                type="button"
                onClick={() => setShowPwd(!showPwd)}
                style={{
                  position: 'absolute',
                  right: 14,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none',
                  border: 'none',
                  color: C.textMuted,
                  cursor: 'pointer',
                  padding: 4,
                }}
              >
                {showPwd ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>

            <button onClick={handleSignupSendOtp} disabled={loading} className="auth-btn" style={{ marginTop: 6 }}>
              {loading ? 'Sending Code...' : 'Create Account'}
            </button>

            <p style={{ color: C.textMuted, fontSize: 12, textAlign: 'center', marginTop: 16 }}>
              By signing up, you agree to our Terms of Service
            </p>

            <p style={{ color: C.textSec, fontSize: 14, textAlign: 'center', marginTop: 20 }}>
              Already have an account?{' '}
              <button onClick={() => setScreen('login')} style={link}>
                Sign In
              </button>
            </p>
          </div>
        </div>
      </div>
    );
  }

  // SIGNUP OTP VERIFICATION
  if (screen === 'signup-otp') {
    return (
      <div style={container}>
        <button
          onClick={() => { setScreen('signup'); setError(''); setSuccess(''); }}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            background: 'none',
            border: 'none',
            color: C.textSec,
            fontSize: 14,
            cursor: 'pointer',
            padding: 0,
            marginBottom: 20,
          }}
        >
          <ArrowLeft size={18} /> Back
        </button>

        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={card}>
            <div style={{ textAlign: 'center', marginBottom: 24 }}>
              <div style={{
                width: 70,
                height: 70,
                borderRadius: 20,
                background: 'rgba(6,182,212,0.15)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 16px'
              }}>
                <Mail size={32} color={C.secondary} />
              </div>
              <h2 style={{ color: C.text, fontSize: 22, fontWeight: 700 }}>Verify Your Email</h2>
              <p style={{ color: C.textSec, marginTop: 8, fontSize: 14 }}>
                We sent a 6-digit code to
              </p>
              <p style={{ color: C.text, fontWeight: 600 }}>{form.email}</p>
            </div>

            {error && <div style={errorBox}>{error}</div>}
            {success && <div style={successBox}>{success}</div>}

            <div style={{
              background: 'rgba(139,92,246,0.1)',
              border: '1px solid rgba(139,92,246,0.2)',
              borderRadius: 12,
              padding: 12,
              marginBottom: 20,
              fontSize: 13,
              color: C.textSec
            }}>
              📧 Check your inbox and spam folder. Code expires in 15 minutes.
            </div>

            <input
              type="text"
              maxLength={6}
              placeholder="000000"
              value={form.otp}
              onChange={e => update('otp', e.target.value.replace(/\D/g, ''))}
              onKeyDown={e => e.key === 'Enter' && handleSignupVerifyOtp()}
              className="auth-input"
              style={{
                textAlign: 'center',
                fontSize: 28,
                letterSpacing: 10,
                fontWeight: 700,
                paddingLeft: 16,
                marginBottom: 20,
              }}
            />

            <button onClick={handleSignupVerifyOtp} disabled={loading} className="auth-btn">
              {loading ? 'Creating Account...' : 'Verify & Create Account'}
            </button>

            <p style={{ color: C.textMuted, fontSize: 14, textAlign: 'center', marginTop: 20 }}>
              Didn't receive code?{' '}
              <button onClick={handleResendSignupOtp} disabled={loading} style={link}>
                Resend
              </button>
            </p>
          </div>
        </div>
      </div>
    );
  }

  // FORGOT PASSWORD
  if (screen === 'forgot') {
    return (
      <div style={container}>
        <button
          onClick={() => setScreen('login')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            background: 'none',
            border: 'none',
            color: C.textSec,
            fontSize: 14,
            cursor: 'pointer',
            padding: 0,
            marginBottom: 20,
          }}
        >
          <ArrowLeft size={18} /> Back
        </button>

        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={card}>
            <div style={{ textAlign: 'center', marginBottom: 24 }}>
              <div style={{
                width: 70,
                height: 70,
                borderRadius: 20,
                background: 'rgba(139,92,246,0.15)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 16px'
              }}>
                <KeyRound size={32} color={C.primary} />
              </div>
              <h2 style={{ color: C.text, fontSize: 22, fontWeight: 700 }}>Forgot Password?</h2>
              <p style={{ color: C.textSec, marginTop: 8, fontSize: 14 }}>
                Enter your email to receive a reset code
              </p>
            </div>

            {error && <div style={errorBox}>{error}</div>}
            {success && <div style={successBox}>{success}</div>}

            <div style={inputWrap}>
              <Mail size={18} style={iconStyle} />
              <input
                type="email"
                placeholder="Email address"
                value={form.email}
                onChange={e => update('email', e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleForgot()}
                className="auth-input"
              />
            </div>

            <button onClick={handleForgot} disabled={loading} className="auth-btn">
              {loading ? 'Sending...' : 'Send Reset Code'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // OTP SCREEN
  if (screen === 'otp') {
    return (
      <div style={container}>
        <button
          onClick={() => setScreen('forgot')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            background: 'none',
            border: 'none',
            color: C.textSec,
            fontSize: 14,
            cursor: 'pointer',
            padding: 0,
            marginBottom: 20,
          }}
        >
          <ArrowLeft size={18} /> Back
        </button>

        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={card}>
            <div style={{ textAlign: 'center', marginBottom: 24 }}>
              <div style={{
                width: 70,
                height: 70,
                borderRadius: 20,
                background: 'rgba(6,182,212,0.15)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 16px'
              }}>
                <Mail size={32} color={C.secondary} />
              </div>
              <h2 style={{ color: C.text, fontSize: 22, fontWeight: 700 }}>Check Your Email</h2>
              <p style={{ color: C.textSec, marginTop: 8, fontSize: 14 }}>
                We sent a 6-digit code to
              </p>
              <p style={{ color: C.text, fontWeight: 600 }}>{form.email}</p>
            </div>

            {error && <div style={errorBox}>{error}</div>}
            {success && <div style={successBox}>{success}</div>}

            <input
              type="text"
              maxLength={6}
              placeholder="000000"
              value={form.otp}
              onChange={e => update('otp', e.target.value.replace(/\D/g, ''))}
              onKeyDown={e => e.key === 'Enter' && handleVerifyOtp()}
              className="auth-input"
              style={{
                textAlign: 'center',
                fontSize: 28,
                letterSpacing: 10,
                fontWeight: 700,
                paddingLeft: 16,
                marginBottom: 20,
              }}
            />

            <button onClick={handleVerifyOtp} disabled={loading} className="auth-btn">
              {loading ? 'Verifying...' : 'Verify Code'}
            </button>

            <p style={{ color: C.textMuted, fontSize: 14, textAlign: 'center', marginTop: 20 }}>
              Didn't receive code?{' '}
              <button onClick={handleResendOtp} disabled={loading} style={link}>
                Resend
              </button>
            </p>
          </div>
        </div>
      </div>
    );
  }

  // RESET PASSWORD
  if (screen === 'reset') {
    return (
      <div style={container}>
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={card}>
            <div style={{ textAlign: 'center', marginBottom: 24 }}>
              <div style={{
                width: 70,
                height: 70,
                borderRadius: 20,
                background: 'rgba(16,185,129,0.15)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 16px'
              }}>
                <CheckCircle size={32} color={C.success} />
              </div>
              <h2 style={{ color: C.text, fontSize: 22, fontWeight: 700 }}>New Password</h2>
              <p style={{ color: C.textSec, marginTop: 8, fontSize: 14 }}>
                Create a new password for your account
              </p>
            </div>

            {error && <div style={errorBox}>{error}</div>}
            {success && <div style={successBox}>{success}</div>}

            <div style={inputWrap}>
              <Lock size={18} style={iconStyle} />
              <input
                type={showPwd ? 'text' : 'password'}
                placeholder="New password (min 6 characters)"
                value={form.newPassword}
                onChange={e => update('newPassword', e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleReset()}
                className="auth-input"
              />
              <button
                type="button"
                onClick={() => setShowPwd(!showPwd)}
                style={{
                  position: 'absolute',
                  right: 14,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none',
                  border: 'none',
                  color: C.textMuted,
                  cursor: 'pointer',
                  padding: 4,
                }}
              >
                {showPwd ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>

            <button onClick={handleReset} disabled={loading} className="auth-btn">
              {loading ? 'Resetting...' : 'Reset Password'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
}
