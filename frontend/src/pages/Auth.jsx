import { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { C, useUser, OneTapLogo } from '../App';
import { Mail, Lock, User, Phone, Eye, EyeOff, ArrowLeft, CheckCircle, KeyRound, Shield, Fingerprint } from 'lucide-react';
import api from '../api';

// Simple device fingerprinting function
const getDeviceFingerprint = async () => {
  const components = [];
  
  // Screen info
  components.push(window.screen.width + 'x' + window.screen.height);
  components.push(window.screen.colorDepth);
  components.push(window.devicePixelRatio || 1);
  
  // Timezone
  components.push(Intl.DateTimeFormat().resolvedOptions().timeZone);
  components.push(new Date().getTimezoneOffset());
  
  // Language
  components.push(navigator.language);
  components.push(navigator.languages?.join(',') || '');
  
  // Platform
  components.push(navigator.platform);
  components.push(navigator.hardwareConcurrency || 0);
  components.push(navigator.maxTouchPoints || 0);
  
  // Browser info
  components.push(navigator.userAgent);
  
  // Canvas fingerprint
  try {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    canvas.width = 200;
    canvas.height = 50;
    ctx.textBaseline = 'top';
    ctx.font = '14px Arial';
    ctx.fillStyle = '#f60';
    ctx.fillRect(0, 0, 100, 50);
    ctx.fillStyle = '#069';
    ctx.fillText('OneTap FP', 2, 15);
    ctx.fillStyle = 'rgba(102, 204, 0, 0.7)';
    ctx.fillText('OneTap FP', 4, 17);
    components.push(canvas.toDataURL().slice(-50));
  } catch (e) {
    components.push('canvas-error');
  }
  
  // WebGL info
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (gl) {
      const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
      if (debugInfo) {
        components.push(gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL));
        components.push(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL));
      }
    }
  } catch (e) {
    components.push('webgl-error');
  }
  
  // Audio fingerprint (simplified)
  try {
    const audioContext = new (window.AudioContext || window.webkitAudioContext)();
    components.push(audioContext.sampleRate);
    audioContext.close();
  } catch (e) {
    components.push('audio-error');
  }
  
  // Create hash from all components
  const str = components.join('|||');
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  
  // Convert to hex string
  const fingerprint = Math.abs(hash).toString(16).padStart(16, '0');
  return fingerprint;
};

// ============================================
// BIOMETRIC (WebAuthn) HELPER FUNCTIONS
// ============================================

// Check if WebAuthn is supported
const isBiometricSupported = () => {
  return window.PublicKeyCredential !== undefined && 
         typeof window.PublicKeyCredential === 'function';
};

// Check if platform authenticator is available (Face ID, Touch ID, Fingerprint)
const checkBiometricAvailable = async () => {
  if (!isBiometricSupported()) return false;
  try {
    const available = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    return available;
  } catch (e) {
    console.error('Biometric check error:', e);
    return false;
  }
};

// Get stored credential ID
const getStoredCredential = () => {
  try {
    const cred = localStorage.getItem('biometric_credential');
    const email = localStorage.getItem('biometric_email');
    const storedRpId = localStorage.getItem('biometric_rpid');
    
    // Check if credential was created for this domain
    if (storedRpId && storedRpId !== window.location.hostname) {
      console.log('Credential from different domain, clearing...');
      clearStoredCredential();
      return null;
    }
    
    if (cred && email) {
      return { credentialId: cred, email };
    }
  } catch (e) {
    console.error('Get credential error:', e);
  }
  return null;
};

// Store credential
const storeCredential = (credentialId, email) => {
  try {
    localStorage.setItem('biometric_credential', credentialId);
    localStorage.setItem('biometric_email', email);
    localStorage.setItem('biometric_rpid', window.location.hostname);
  } catch (e) {
    console.error('Store credential error:', e);
  }
};

// Clear stored credential
const clearStoredCredential = () => {
  localStorage.removeItem('biometric_credential');
  localStorage.removeItem('biometric_email');
  localStorage.removeItem('biometric_rpid');
};

// Convert base64 to ArrayBuffer
const base64ToArrayBuffer = (base64) => {
  const binaryString = atob(base64.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes.buffer;
};

// Convert ArrayBuffer to base64
const arrayBufferToBase64 = (buffer) => {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
};

// Register biometric credential
const registerBiometric = async (userId, userEmail, userName) => {
  if (!isBiometricSupported()) throw new Error('Biometric not supported');
  
  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);
  
  const publicKeyCredentialCreationOptions = {
    challenge: challenge,
    rp: {
      name: 'OneTap',
      id: window.location.hostname
    },
    user: {
      id: new TextEncoder().encode(userId.toString()),
      name: userEmail,
      displayName: userName
    },
    pubKeyCredParams: [
      { alg: -7, type: 'public-key' },   // ES256
      { alg: -257, type: 'public-key' }  // RS256
    ],
    authenticatorSelection: {
      authenticatorAttachment: 'platform',
      userVerification: 'required',
      residentKey: 'preferred'
    },
    timeout: 60000,
    attestation: 'none'
  };
  
  const credential = await navigator.credentials.create({
    publicKey: publicKeyCredentialCreationOptions
  });
  
  if (credential) {
    const credentialId = arrayBufferToBase64(credential.rawId);
    storeCredential(credentialId, userEmail);
    return credentialId;
  }
  
  throw new Error('Failed to create credential');
};

// Authenticate with biometric
const authenticateWithBiometric = async () => {
  const stored = getStoredCredential();
  if (!stored || !stored.credentialId || !stored.email) {
    throw new Error('No stored credential');
  }
  
  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);
  
  // Try to decode the credential ID
  let credentialIdBuffer;
  try {
    credentialIdBuffer = base64ToArrayBuffer(stored.credentialId);
  } catch (e) {
    console.error('Invalid credential ID format');
    throw new Error('Invalid credential');
  }
  
  const publicKeyCredentialRequestOptions = {
    challenge: challenge,
    allowCredentials: [{
      id: credentialIdBuffer,
      type: 'public-key',
      // Don't specify transports - let the browser figure it out (better iOS compatibility)
    }],
    userVerification: 'required',
    timeout: 60000,
    rpId: window.location.hostname
  };
  
  const assertion = await navigator.credentials.get({
    publicKey: publicKeyCredentialRequestOptions
  });
  
  if (assertion) {
    return stored.email;
  }
  
  throw new Error('Biometric authentication failed');
};

// Liquid Glass Styles
const liquidGlassStyles = `
  @keyframes shimmer {
    0% { background-position: -200% 0; }
    100% { background-position: 200% 0; }
  }
  
  @keyframes logo-glow {
    0%, 100% { filter: drop-shadow(0 0 20px rgba(138, 92, 246, 0.4)) drop-shadow(0 0 40px rgba(6, 182, 212, 0.2)); }
    50% { filter: drop-shadow(0 0 30px rgba(138, 92, 246, 0.6)) drop-shadow(0 0 60px rgba(6, 182, 212, 0.4)); }
  }
  
  .liquid-glass {
    background: linear-gradient(135deg, rgba(255, 255, 255, 0.08) 0%, rgba(255, 255, 255, 0.03) 50%, rgba(255, 255, 255, 0.08) 100%);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
    border: 1px solid rgba(255, 255, 255, 0.12);
    box-shadow: 0 8px 32px rgba(0, 0, 0, 0.2), inset 0 1px 0 rgba(255, 255, 255, 0.15);
    position: relative;
    overflow: hidden;
  }
  
  .liquid-glass::before {
    content: '';
    position: absolute;
    top: 0;
    left: -200%;
    width: 200%;
    height: 100%;
    background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.06), transparent);
    animation: shimmer 10s ease-in-out infinite;
    pointer-events: none;
  }
  
  .liquid-glass-input {
    background: rgba(255, 255, 255, 0.05);
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    border: 1px solid rgba(255, 255, 255, 0.1);
    transition: border-color 0.2s ease, background 0.2s ease, box-shadow 0.2s ease;
  }
  
  .liquid-glass-input:focus {
    background: rgba(255, 255, 255, 0.08);
    border-color: rgba(138, 92, 246, 0.5);
    box-shadow: 0 0 0 3px rgba(138, 92, 246, 0.15);
  }
  
  .liquid-glass-btn {
    position: relative;
    overflow: hidden;
    transition: transform 0.2s ease, box-shadow 0.2s ease;
  }
  
  .liquid-glass-btn:hover {
    transform: translateY(-1px);
    box-shadow: 0 8px 30px rgba(138, 92, 246, 0.35);
  }
  
  .liquid-orb {
    position: absolute;
    border-radius: 50%;
    pointer-events: none;
  }
  
  .liquid-orb-1 {
    top: 10%;
    left: 5%;
    width: 350px;
    height: 350px;
    background: radial-gradient(circle, rgba(138, 92, 246, 0.25) 0%, transparent 70%);
    filter: blur(60px);
  }
  
  .liquid-orb-2 {
    bottom: 10%;
    right: 5%;
    width: 300px;
    height: 300px;
    background: radial-gradient(circle, rgba(6, 182, 212, 0.2) 0%, transparent 70%);
    filter: blur(60px);
  }
`;

// Input style - defined outside component
const inputStyle = { 
  width: '100%', 
  padding: 16, 
  borderRadius: 16, 
  background: 'rgba(255, 255, 255, 0.05)', 
  backdropFilter: 'blur(10px)',
  WebkitBackdropFilter: 'blur(10px)',
  border: '1px solid rgba(255, 255, 255, 0.1)', 
  color: '#F8FAFC', 
  fontSize: 15, 
  boxSizing: 'border-box',
  outline: 'none',
};

export default function Auth() {
  const navigate = useNavigate();
  const location = useLocation();
  const { setUser } = useUser();
  const [screen, setScreen] = useState('login'); // login, signup, signup-otp, signup-complete, forgot, otp, reset
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', phone: '', password: '', otp: '', newPassword: '' });
  const [emailVerified, setEmailVerified] = useState(false);
  const [deviceFingerprint, setDeviceFingerprint] = useState('');
  
  // Biometric state
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [hasStoredCredential, setHasStoredCredential] = useState(false);
  const [showBiometricPrompt, setShowBiometricPrompt] = useState(false);
  const [pendingUser, setPendingUser] = useState(null);
  // Generate device fingerprint on mount
  useEffect(() => {
    getDeviceFingerprint().then(fp => {
      setDeviceFingerprint(fp);
      console.log('📱 Device fingerprint:', fp);
    });
  }, []);

  // Check biometric availability on mount
  useEffect(() => {
    const checkBiometric = async () => {
      const available = await checkBiometricAvailable();
      setBiometricAvailable(available);
      
      const stored = getStoredCredential();
      setHasStoredCredential(!!stored);
      
      console.log('🔐 Biometric available:', available, 'Has credential:', !!stored);
    };
    checkBiometric();
  }, []);

  // Inject styles once
  useEffect(() => {
    const styleId = 'liquid-glass-styles';
    if (!document.getElementById(styleId)) {
      const styleSheet = document.createElement('style');
      styleSheet.id = styleId;
      styleSheet.textContent = liquidGlassStyles;
      document.head.appendChild(styleSheet);
    }
  }, []);

  useEffect(() => {
    if (location.pathname === '/reset-password') setScreen('forgot');
  }, [location]);

  const update = (k, v) => { 
    setForm(prev => ({ ...prev, [k]: v })); 
    setError(''); 
    setSuccess(''); 
  };

  const handleLogin = async () => {
    if (!form.email || !form.password) return setError('Please fill all fields');
    setLoading(true);
    setError('');
    try {
      const { data } = await api.post('/auth/login', { email: form.email.trim(), password: form.password });
      localStorage.setItem('token', data.token);
      localStorage.setItem('user', JSON.stringify(data.user));
      
      // Check if we should show biometric prompt
      const stored = getStoredCredential();
      if (biometricAvailable && !stored) {
        setPendingUser(data.user);
        setShowBiometricPrompt(true);
      } else {
        setUser(data.user);
        navigate('/dashboard');
      }
    } catch (e) {
      setError(e.response?.data?.error || e.message || 'Login failed');
    }
    setLoading(false);
  };

  // Handle biometric login
  const handleBiometricLogin = async () => {
    setLoading(true);
    setError('');
    try {
      const email = await authenticateWithBiometric();
      
      if (!email) {
        throw new Error('No email found');
      }
      
      // Login with stored email (request special biometric token from server)
      const { data } = await api.post('/auth/biometric-login', { email });
      
      localStorage.setItem('token', data.token);
      localStorage.setItem('user', JSON.stringify(data.user));
      setUser(data.user);
      navigate('/dashboard');
    } catch (e) {
      console.error('Biometric login error:', e);
      
      // Handle different error types
      if (e.name === 'NotAllowedError') {
        // User cancelled - don't clear credential
        setError('Authentication cancelled. Try again or use password.');
      } else if (e.name === 'InvalidStateError' || e.name === 'NotFoundError' || e.message?.includes('No stored credential')) {
        // Credential is invalid/missing - clear it
        clearStoredCredential();
        setHasStoredCredential(false);
        setError('Biometric not set up. Please login with password.');
      } else if (e.response?.status === 404 || e.response?.status === 401) {
        // Server doesn't recognize user - clear credential
        clearStoredCredential();
        setHasStoredCredential(false);
        setError('Session expired. Please login with password.');
      } else {
        // Other errors - clear credential to be safe (especially for iOS quirks)
        clearStoredCredential();
        setHasStoredCredential(false);
        setError('Biometric failed. Please login with password.');
      }
    }
    setLoading(false);
  };

  // Enable biometric for this device
  const handleEnableBiometric = async () => {
    setLoading(true);
    try {
      await registerBiometric(
        pendingUser.id, 
        pendingUser.email, 
        `${pendingUser.first_name} ${pendingUser.last_name}`
      );
      setSuccess('Biometric login enabled!');
      setTimeout(() => {
        setUser(pendingUser);
        navigate('/dashboard');
      }, 1000);
    } catch (e) {
      console.error('Biometric registration error:', e);
      setError('Could not enable biometric. Continuing...');
      setTimeout(() => {
        setUser(pendingUser);
        navigate('/dashboard');
      }, 1500);
    }
    setLoading(false);
  };

  // Skip biometric setup
  const handleSkipBiometric = () => {
    setUser(pendingUser);
    navigate('/dashboard');
  };

  // STEP 1: Send OTP to email
  const handleSendOTP = async () => {
    if (!form.email) return setError('Please enter your email');
    if (!form.email.includes('@')) return setError('Please enter a valid email');
    setLoading(true);
    setError('');
    try {
      const { data } = await api.post('/auth/send-otp', { email: form.email.trim() });
      if (data.success) {
        setSuccess('OTP sent to your email!');
        setScreen('signup-otp');
      }
    } catch (e) {
      setError(e.response?.data?.error || 'Failed to send OTP');
    }
    setLoading(false);
  };

  // STEP 2: Verify OTP
  const handleVerifySignupOTP = async () => {
    if (!form.otp || form.otp.length !== 6) return setError('Enter 6-digit code');
    setLoading(true);
    setError('');
    try {
      const { data } = await api.post('/auth/verify-otp', { email: form.email.trim(), otp: form.otp });
      if (data.success || data.verified) {
        setEmailVerified(true);
        setSuccess('Email verified! Complete your registration.');
        setScreen('signup-complete');
      } else {
        setError('Invalid code');
      }
    } catch (e) {
      setError(e.response?.data?.error || 'Invalid or expired code');
    }
    setLoading(false);
  };

  // STEP 3: Complete signup
  const handleSignup = async () => {
    if (!form.firstName || !form.lastName || !form.phone || !form.password) return setError('Please fill all fields');
    if (form.password.length < 6) return setError('Password must be at least 6 characters');
    if (!emailVerified) return setError('Please verify your email first');
    setLoading(true);
    setError('');
    try {
      const { data } = await api.post('/auth/register', { 
        firstName: form.firstName.trim(), 
        lastName: form.lastName.trim(), 
        email: form.email.trim(), 
        phone: form.phone.trim(), 
        password: form.password,
        deviceFingerprint: deviceFingerprint
      });
      localStorage.setItem('token', data.token);
      localStorage.setItem('user', JSON.stringify(data.user));
      setUser(data.user);
      navigate('/dashboard');
    } catch (e) {
      // If OTP not verified, go back to OTP step
      if (e.response?.data?.requireOTP) {
        setEmailVerified(false);
        setScreen('signup-otp');
        setError('Please verify your email first');
      } else {
        setError(e.response?.data?.error || e.message || 'Registration failed');
      }
    }
    setLoading(false);
  };

  // Resend signup OTP
  const handleResendSignupOTP = async () => {
    setLoading(true);
    setError('');
    try {
      await api.post('/auth/send-otp', { email: form.email.trim() });
      setSuccess('New code sent!');
    } catch (e) {
      setError(e.response?.data?.error || 'Failed to resend code');
    }
    setLoading(false);
  };

  const handleForgot = async () => {
    if (!form.email) return setError('Enter your email address');
    setLoading(true);
    setError('');
    try {
      await api.post('/auth/forgot-password', { email: form.email.trim() });
      setSuccess('Reset code sent! Check your email.');
      setScreen('otp');
    } catch (e) { 
      setError(e.response?.data?.error || 'Failed to send reset code'); 
    }
    setLoading(false);
  };

  const handleVerifyOtp = async () => {
    if (!form.otp || form.otp.length !== 6) return setError('Enter 6-digit code');
    setLoading(true);
    setError('');
    try {
      const { data } = await api.post('/auth/verify-otp', { email: form.email.trim(), otp: form.otp });
      if (data.valid) setScreen('reset');
      else setError('Invalid code');
    } catch (e) { 
      setError(e.response?.data?.error || 'Invalid or expired code'); 
    }
    setLoading(false);
  };

  const handleReset = async () => {
    if (!form.newPassword || form.newPassword.length < 6) return setError('Password must be at least 6 characters');
    setLoading(true);
    setError('');
    try {
      await api.post('/auth/reset-password', { email: form.email.trim(), otp: form.otp, newPassword: form.newPassword });
      setSuccess('Password reset successful!');
      setTimeout(() => { setScreen('login'); navigate('/auth'); }, 1500);
    } catch (e) { 
      setError(e.response?.data?.error || 'Reset failed'); 
    }
    setLoading(false);
  };

  const handleResendOtp = async () => {
    setLoading(true);
    setError('');
    try {
      await api.post('/auth/forgot-password', { email: form.email.trim() });
      setSuccess('New code sent!');
    } catch (e) { 
      setError('Failed to resend code'); 
    }
    setLoading(false);
  };

  const btnStyle = { 
    width: '100%', 
    padding: 18, 
    borderRadius: 16, 
    border: 'none', 
    background: `linear-gradient(135deg, ${C.primary} 0%, ${C.secondary} 100%)`,
    color: '#fff', 
    fontSize: 16, 
    fontWeight: 600, 
    cursor: loading ? 'not-allowed' : 'pointer', 
    opacity: loading ? 0.6 : 1,
    boxShadow: '0 4px 20px rgba(138, 92, 246, 0.3)',
  };

  const backBtnStyle = { 
    background: 'rgba(255, 255, 255, 0.05)', 
    backdropFilter: 'blur(10px)',
    border: '1px solid rgba(255, 255, 255, 0.1)', 
    color: C.textSec, 
    display: 'flex', 
    alignItems: 'center', 
    gap: 8, 
    cursor: 'pointer', 
    marginBottom: 24,
    padding: '10px 16px',
    borderRadius: 12,
  };

  const errorStyle = { padding: 14, borderRadius: 14, background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)', color: '#EF4444', marginBottom: 20, fontSize: 14 };
  const successStyle = { padding: 14, borderRadius: 14, background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.3)', color: '#10B981', marginBottom: 20, fontSize: 14 };

  // BIOMETRIC PROMPT MODAL (after successful login)
  if (showBiometricPrompt && pendingUser) return (
    <div style={{ minHeight: '100vh', background: C.bg, position: 'relative', overflow: 'hidden' }}>
      <div className="liquid-orb liquid-orb-1" />
      <div className="liquid-orb liquid-orb-2" />
      <div style={{ minHeight: '100vh', padding: 24, position: 'relative', zIndex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ maxWidth: 420, width: '100%' }}>
          <div className="liquid-glass" style={{ padding: 32, borderRadius: 24, textAlign: 'center' }}>
            <div style={{ width: 80, height: 80, borderRadius: '50%', background: 'linear-gradient(135deg, rgba(139,92,246,0.2), rgba(6,182,212,0.2))', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 24px', border: '2px solid rgba(139,92,246,0.3)' }}>
              <Fingerprint size={40} color="#8B5CF6" />
            </div>
            <h2 style={{ fontSize: 24, fontWeight: 700, color: C.text, marginBottom: 12 }}>Enable Biometric Login?</h2>
            <p style={{ color: C.textSec, fontSize: 14, marginBottom: 8 }}>Use Face ID or Fingerprint to login faster next time.</p>
            <p style={{ color: C.textMuted, fontSize: 12, marginBottom: 28 }}>You can change this later in Settings.</p>
            
            {error && <div style={errorStyle}>{error}</div>}
            {success && <div style={successStyle}>{success}</div>}
            
            <button 
              onClick={handleEnableBiometric} 
              disabled={loading} 
              style={{ 
                width: '100%', 
                padding: 16, 
                borderRadius: 14, 
                background: 'linear-gradient(135deg, #8B5CF6, #06B6D4)', 
                border: 'none', 
                color: '#fff', 
                fontSize: 16, 
                fontWeight: 600, 
                cursor: 'pointer',
                marginBottom: 12,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 10
              }}
            >
              <Fingerprint size={20} />
              {loading ? 'Setting up...' : 'Enable Biometric'}
            </button>
            
            <button 
              onClick={handleSkipBiometric} 
              style={{ 
                width: '100%', 
                padding: 14, 
                borderRadius: 14, 
                background: 'rgba(255,255,255,0.05)', 
                border: '1px solid rgba(255,255,255,0.1)', 
                color: C.textSec, 
                fontSize: 14, 
                cursor: 'pointer' 
              }}
            >
              Skip for now
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  // LOGIN SCREEN
  if (screen === 'login') return (
    <div style={{ minHeight: '100vh', background: C.bg, position: 'relative', overflow: 'hidden' }}>
      <div className="liquid-orb liquid-orb-1" />
      <div className="liquid-orb liquid-orb-2" />
      <div style={{ minHeight: '100vh', padding: 24, position: 'relative', zIndex: 1 }}>
        <div style={{ maxWidth: 420, margin: '0 auto', paddingTop: 40 }}>
          <button onClick={() => navigate('/')} style={backBtnStyle}><ArrowLeft size={20} /> Back</button>
          <div className="liquid-glass" style={{ padding: 32, borderRadius: 24 }}>
            <div style={{ textAlign: 'center', marginBottom: 32 }}>
              <OneTapLogo size={60} />
              <h1 style={{ fontSize: 28, fontWeight: 700, color: C.text, marginTop: 16 }}>Welcome Back</h1>
              <p style={{ color: C.textSec }}>Sign in to continue</p>
            </div>
            {error && <div style={errorStyle}>{error}</div>}
            {success && <div style={successStyle}>{success}</div>}
            
            {/* Biometric Login Button - Show if user has stored credential */}
            {biometricAvailable && hasStoredCredential && (
              <button 
                onClick={handleBiometricLogin} 
                disabled={loading}
                style={{ 
                  width: '100%', 
                  padding: 18, 
                  borderRadius: 16, 
                  background: 'linear-gradient(135deg, rgba(139,92,246,0.15), rgba(6,182,212,0.15))', 
                  border: '2px solid rgba(139,92,246,0.3)', 
                  color: '#fff', 
                  fontSize: 16, 
                  fontWeight: 600, 
                  cursor: 'pointer',
                  marginBottom: 24,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 12
                }}
              >
                <Fingerprint size={24} color="#8B5CF6" />
                {loading ? 'Authenticating...' : 'Login with Biometrics'}
              </button>
            )}
            
            {/* Divider - only show if biometric available */}
            {biometricAvailable && hasStoredCredential && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 20 }}>
                <div style={{ flex: 1, height: 1, background: 'rgba(255,255,255,0.1)' }} />
                <span style={{ color: C.textMuted, fontSize: 12 }}>or use password</span>
                <div style={{ flex: 1, height: 1, background: 'rgba(255,255,255,0.1)' }} />
              </div>
            )}
            
            <div style={{ marginBottom: 20, position: 'relative' }}>
              <Mail size={18} color={C.textMuted} style={{ position: 'absolute', left: 16, top: '50%', transform: 'translateY(-50%)', zIndex: 1 }} />
              <input type="email" placeholder="Email" value={form.email} onChange={e => update('email', e.target.value)} onKeyDown={e => e.key === 'Enter' && handleLogin()} className="liquid-glass-input" style={{ ...inputStyle, paddingLeft: 48 }} />
            </div>
            <div style={{ marginBottom: 20, position: 'relative' }}>
              <Lock size={18} color={C.textMuted} style={{ position: 'absolute', left: 16, top: '50%', transform: 'translateY(-50%)', zIndex: 1 }} />
              <input type={showPwd ? 'text' : 'password'} placeholder="Password" value={form.password} onChange={e => update('password', e.target.value)} onKeyDown={e => e.key === 'Enter' && handleLogin()} className="liquid-glass-input" style={{ ...inputStyle, paddingLeft: 48 }} />
              <button type="button" onClick={() => setShowPwd(!showPwd)} style={{ position: 'absolute', right: 16, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: C.textMuted, cursor: 'pointer', zIndex: 1 }}>{showPwd ? <EyeOff size={18} /> : <Eye size={18} />}</button>
            </div>
            <button onClick={() => setScreen('forgot')} style={{ background: 'none', border: 'none', color: C.primary, fontSize: 14, marginBottom: 24, cursor: 'pointer', display: 'block', marginLeft: 'auto' }}>Forgot Password?</button>
            <button onClick={handleLogin} disabled={loading} className="liquid-glass-btn" style={btnStyle}>{loading ? 'Signing in...' : 'Sign In'}</button>
            <p style={{ color: C.textMuted, fontSize: 14, textAlign: 'center', marginTop: 24 }}>
              Don't have an account? <button onClick={() => { setScreen('signup'); setEmailVerified(false); setForm({ ...form, otp: '' }); }} style={{ background: 'none', border: 'none', color: C.primary, fontWeight: 600, cursor: 'pointer' }}>Sign Up</button>
            </p>
          </div>
        </div>
      </div>
    </div>
  );

  // SIGNUP SCREEN - STEP 1: Enter Email
  if (screen === 'signup') return (
    <div style={{ minHeight: '100vh', background: C.bg, position: 'relative', overflow: 'hidden' }}>
      <div className="liquid-orb liquid-orb-1" />
      <div className="liquid-orb liquid-orb-2" />
      <div style={{ minHeight: '100vh', padding: 24, position: 'relative', zIndex: 1 }}>
        <div style={{ maxWidth: 420, margin: '0 auto', paddingTop: 20 }}>
          <button onClick={() => setScreen('login')} style={backBtnStyle}><ArrowLeft size={20} /> Back</button>
          <div className="liquid-glass" style={{ padding: 32, borderRadius: 24 }}>
            <div style={{ textAlign: 'center', marginBottom: 28 }}>
              <OneTapLogo size={50} />
              <h1 style={{ fontSize: 26, fontWeight: 700, color: C.text, marginTop: 12 }}>Create Account</h1>
              <p style={{ color: C.textSec, fontSize: 14 }}>Step 1 of 2: Verify your email</p>
            </div>
            
            {/* Progress indicator */}
            <div style={{ display: 'flex', gap: 8, marginBottom: 24 }}>
              <div style={{ flex: 1, height: 4, borderRadius: 2, background: C.primary }} />
              <div style={{ flex: 1, height: 4, borderRadius: 2, background: 'rgba(255,255,255,0.1)' }} />
            </div>
            
            {error && <div style={errorStyle}>{error}</div>}
            {success && <div style={successStyle}>{success}</div>}
            
            <div style={{ background: 'rgba(138, 92, 246, 0.1)', border: '1px solid rgba(138, 92, 246, 0.25)', borderRadius: 14, padding: 14, marginBottom: 20 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Shield size={20} color={C.primary} />
                <p style={{ color: C.textSec, fontSize: 13, margin: 0 }}>We'll send a verification code to your email</p>
              </div>
            </div>
            
            <div style={{ marginBottom: 24, position: 'relative' }}>
              <Mail size={18} color={C.textMuted} style={{ position: 'absolute', left: 16, top: '50%', transform: 'translateY(-50%)', zIndex: 1 }} />
              <input type="email" placeholder="Enter your email" value={form.email} onChange={e => update('email', e.target.value)} onKeyDown={e => e.key === 'Enter' && handleSendOTP()} className="liquid-glass-input" style={{ ...inputStyle, paddingLeft: 48 }} />
            </div>
            
            <button onClick={handleSendOTP} disabled={loading} className="liquid-glass-btn" style={btnStyle}>{loading ? 'Sending...' : 'Send Verification Code'}</button>
            
            <p style={{ color: C.textMuted, fontSize: 14, textAlign: 'center', marginTop: 24 }}>
              Already have an account? <button onClick={() => setScreen('login')} style={{ background: 'none', border: 'none', color: C.primary, fontWeight: 600, cursor: 'pointer' }}>Sign In</button>
            </p>
          </div>
        </div>
      </div>
    </div>
  );

  // SIGNUP OTP SCREEN - STEP 1b: Verify Email OTP
  if (screen === 'signup-otp') return (
    <div style={{ minHeight: '100vh', background: C.bg, position: 'relative', overflow: 'hidden' }}>
      <div className="liquid-orb liquid-orb-1" />
      <div className="liquid-orb liquid-orb-2" />
      <div style={{ minHeight: '100vh', padding: 24, position: 'relative', zIndex: 1 }}>
        <div style={{ maxWidth: 420, margin: '0 auto', paddingTop: 40 }}>
          <button onClick={() => { setScreen('signup'); setError(''); }} style={backBtnStyle}><ArrowLeft size={20} /> Back</button>
          <div className="liquid-glass" style={{ padding: 32, borderRadius: 24 }}>
            <div style={{ textAlign: 'center', marginBottom: 32 }}>
              <div style={{ width: 80, height: 80, borderRadius: 24, background: 'rgba(6, 182, 212, 0.15)', border: '1px solid rgba(6, 182, 212, 0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px' }}>
                <Mail size={36} color={C.secondary} />
              </div>
              <h1 style={{ fontSize: 26, fontWeight: 700, color: C.text }}>Check Your Email</h1>
              <p style={{ color: C.textSec, marginTop: 8 }}>We sent a 6-digit code to</p>
              <p style={{ color: C.text, fontWeight: 600 }}>{form.email}</p>
            </div>
            
            {/* Progress indicator */}
            <div style={{ display: 'flex', gap: 8, marginBottom: 24 }}>
              <div style={{ flex: 1, height: 4, borderRadius: 2, background: C.primary }} />
              <div style={{ flex: 1, height: 4, borderRadius: 2, background: 'rgba(255,255,255,0.1)' }} />
            </div>
            
            {error && <div style={errorStyle}>{error}</div>}
            {success && <div style={successStyle}>{success}</div>}
            
            <div style={{ background: 'rgba(138, 92, 246, 0.1)', border: '1px solid rgba(138, 92, 246, 0.25)', borderRadius: 14, padding: 14, marginBottom: 20 }}>
              <p style={{ color: C.textSec, fontSize: 13, margin: 0 }}>📧 Check your inbox and spam folder. The code expires in 10 minutes.</p>
            </div>
            
            <div style={{ marginBottom: 24 }}>
              <input type="text" maxLength={6} placeholder="000000" value={form.otp} onChange={e => update('otp', e.target.value.replace(/\D/g, ''))} onKeyDown={e => e.key === 'Enter' && handleVerifySignupOTP()} className="liquid-glass-input" style={{ ...inputStyle, textAlign: 'center', fontSize: 32, letterSpacing: 12, fontWeight: 700, padding: 20 }} />
            </div>
            
            <button onClick={handleVerifySignupOTP} disabled={loading} className="liquid-glass-btn" style={btnStyle}>{loading ? 'Verifying...' : 'Verify Email'}</button>
            
            <p style={{ color: C.textMuted, fontSize: 14, textAlign: 'center', marginTop: 20 }}>
              Didn't receive code? <button onClick={handleResendSignupOTP} disabled={loading} style={{ background: 'none', border: 'none', color: C.primary, cursor: 'pointer', fontWeight: 600 }}>Resend</button>
            </p>
          </div>
        </div>
      </div>
    </div>
  );

  // SIGNUP COMPLETE SCREEN - STEP 2: Fill Details
  if (screen === 'signup-complete') return (
    <div style={{ minHeight: '100vh', background: C.bg, position: 'relative', overflow: 'hidden' }}>
      <div className="liquid-orb liquid-orb-1" />
      <div className="liquid-orb liquid-orb-2" />
      <div style={{ minHeight: '100vh', padding: 24, position: 'relative', zIndex: 1 }}>
        <div style={{ maxWidth: 420, margin: '0 auto', paddingTop: 20 }}>
          <button onClick={() => { setScreen('signup'); setEmailVerified(false); }} style={backBtnStyle}><ArrowLeft size={20} /> Start Over</button>
          <div className="liquid-glass" style={{ padding: 32, borderRadius: 24 }}>
            <div style={{ textAlign: 'center', marginBottom: 28 }}>
              <OneTapLogo size={50} />
              <h1 style={{ fontSize: 26, fontWeight: 700, color: C.text, marginTop: 12 }}>Almost Done!</h1>
              <p style={{ color: C.textSec, fontSize: 14 }}>Step 2 of 2: Complete your profile</p>
            </div>
            
            {/* Progress indicator */}
            <div style={{ display: 'flex', gap: 8, marginBottom: 24 }}>
              <div style={{ flex: 1, height: 4, borderRadius: 2, background: C.primary }} />
              <div style={{ flex: 1, height: 4, borderRadius: 2, background: C.primary }} />
            </div>
            
            {/* Verified email badge */}
            <div style={{ background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.3)', borderRadius: 14, padding: 14, marginBottom: 20 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <CheckCircle size={20} color="#10B981" />
                <div>
                  <p style={{ color: '#10B981', fontSize: 13, fontWeight: 600, margin: 0 }}>Email Verified</p>
                  <p style={{ color: C.textMuted, fontSize: 12, margin: 0 }}>{form.email}</p>
                </div>
              </div>
            </div>
            
            {error && <div style={errorStyle}>{error}</div>}
            
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
              <div style={{ position: 'relative' }}>
                <User size={18} color={C.textMuted} style={{ position: 'absolute', left: 16, top: '50%', transform: 'translateY(-50%)', zIndex: 1 }} />
                <input placeholder="First Name" value={form.firstName} onChange={e => update('firstName', e.target.value)} className="liquid-glass-input" style={{ ...inputStyle, paddingLeft: 48 }} />
              </div>
              <div style={{ position: 'relative' }}>
                <User size={18} color={C.textMuted} style={{ position: 'absolute', left: 16, top: '50%', transform: 'translateY(-50%)', zIndex: 1 }} />
                <input placeholder="Last Name" value={form.lastName} onChange={e => update('lastName', e.target.value)} className="liquid-glass-input" style={{ ...inputStyle, paddingLeft: 48 }} />
              </div>
            </div>
            
            <div style={{ marginBottom: 16, position: 'relative' }}>
              <Phone size={18} color={C.textMuted} style={{ position: 'absolute', left: 16, top: '50%', transform: 'translateY(-50%)', zIndex: 1 }} />
              <input type="tel" placeholder="Phone (e.g. 08012345678)" value={form.phone} onChange={e => update('phone', e.target.value)} className="liquid-glass-input" style={{ ...inputStyle, paddingLeft: 48 }} />
            </div>
            
            <div style={{ marginBottom: 24, position: 'relative' }}>
              <Lock size={18} color={C.textMuted} style={{ position: 'absolute', left: 16, top: '50%', transform: 'translateY(-50%)', zIndex: 1 }} />
              <input type={showPwd ? 'text' : 'password'} placeholder="Password (min 6 chars)" value={form.password} onChange={e => update('password', e.target.value)} className="liquid-glass-input" style={{ ...inputStyle, paddingLeft: 48 }} />
              <button type="button" onClick={() => setShowPwd(!showPwd)} style={{ position: 'absolute', right: 16, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: C.textMuted, cursor: 'pointer', zIndex: 1 }}>{showPwd ? <EyeOff size={18} /> : <Eye size={18} />}</button>
            </div>
            
            <button onClick={handleSignup} disabled={loading} className="liquid-glass-btn" style={btnStyle}>{loading ? 'Creating Account...' : 'Create Account'}</button>
            
            <p style={{ color: C.textMuted, fontSize: 14, textAlign: 'center', marginTop: 24 }}>
              Already have an account? <button onClick={() => setScreen('login')} style={{ background: 'none', border: 'none', color: C.primary, fontWeight: 600, cursor: 'pointer' }}>Sign In</button>
            </p>
          </div>
        </div>
      </div>
    </div>
  );

  // FORGOT PASSWORD SCREEN
  if (screen === 'forgot') return (
    <div style={{ minHeight: '100vh', background: C.bg, position: 'relative', overflow: 'hidden' }}>
      <div className="liquid-orb liquid-orb-1" />
      <div className="liquid-orb liquid-orb-2" />
      <div style={{ minHeight: '100vh', padding: 24, position: 'relative', zIndex: 1 }}>
        <div style={{ maxWidth: 420, margin: '0 auto', paddingTop: 40 }}>
          <button onClick={() => { setScreen('login'); setError(''); }} style={backBtnStyle}><ArrowLeft size={20} /> Back</button>
          <div className="liquid-glass" style={{ padding: 32, borderRadius: 24 }}>
            <div style={{ textAlign: 'center', marginBottom: 32 }}>
              <div style={{ width: 80, height: 80, borderRadius: 24, background: 'rgba(138, 92, 246, 0.15)', border: '1px solid rgba(138, 92, 246, 0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px' }}>
                <KeyRound size={36} color={C.primary} />
              </div>
              <h1 style={{ fontSize: 26, fontWeight: 700, color: C.text }}>Forgot Password?</h1>
              <p style={{ color: C.textSec, marginTop: 8 }}>Enter your email to receive a reset code</p>
            </div>
            {error && <div style={errorStyle}>{error}</div>}
            {success && <div style={successStyle}>{success}</div>}
            <div style={{ marginBottom: 24, position: 'relative' }}>
              <Mail size={18} color={C.textMuted} style={{ position: 'absolute', left: 16, top: '50%', transform: 'translateY(-50%)', zIndex: 1 }} />
              <input type="email" placeholder="Enter your email" value={form.email} onChange={e => update('email', e.target.value)} onKeyDown={e => e.key === 'Enter' && handleForgot()} className="liquid-glass-input" style={{ ...inputStyle, paddingLeft: 48 }} />
            </div>
            <button onClick={handleForgot} disabled={loading} className="liquid-glass-btn" style={btnStyle}>{loading ? 'Sending...' : 'Send Reset Code'}</button>
          </div>
        </div>
      </div>
    </div>
  );

  // OTP SCREEN (for password reset)
  if (screen === 'otp') return (
    <div style={{ minHeight: '100vh', background: C.bg, position: 'relative', overflow: 'hidden' }}>
      <div className="liquid-orb liquid-orb-1" />
      <div className="liquid-orb liquid-orb-2" />
      <div style={{ minHeight: '100vh', padding: 24, position: 'relative', zIndex: 1 }}>
        <div style={{ maxWidth: 420, margin: '0 auto', paddingTop: 40 }}>
          <button onClick={() => { setScreen('forgot'); setError(''); }} style={backBtnStyle}><ArrowLeft size={20} /> Back</button>
          <div className="liquid-glass" style={{ padding: 32, borderRadius: 24 }}>
            <div style={{ textAlign: 'center', marginBottom: 32 }}>
              <div style={{ width: 80, height: 80, borderRadius: 24, background: 'rgba(6, 182, 212, 0.15)', border: '1px solid rgba(6, 182, 212, 0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px' }}>
                <Mail size={36} color={C.secondary} />
              </div>
              <h1 style={{ fontSize: 26, fontWeight: 700, color: C.text }}>Check Your Email</h1>
              <p style={{ color: C.textSec, marginTop: 8 }}>We sent a 6-digit code to</p>
              <p style={{ color: C.text, fontWeight: 600 }}>{form.email}</p>
            </div>
            {error && <div style={errorStyle}>{error}</div>}
            {success && <div style={successStyle}>{success}</div>}
            <div style={{ background: 'rgba(138, 92, 246, 0.1)', border: '1px solid rgba(138, 92, 246, 0.25)', borderRadius: 14, padding: 14, marginBottom: 20 }}>
              <p style={{ color: C.textSec, fontSize: 13, margin: 0 }}>📧 Check your inbox and spam folder. The code expires in 15 minutes.</p>
            </div>
            <div style={{ marginBottom: 24 }}>
              <input type="text" maxLength={6} placeholder="000000" value={form.otp} onChange={e => update('otp', e.target.value.replace(/\D/g, ''))} onKeyDown={e => e.key === 'Enter' && handleVerifyOtp()} className="liquid-glass-input" style={{ ...inputStyle, textAlign: 'center', fontSize: 32, letterSpacing: 12, fontWeight: 700, padding: 20 }} />
            </div>
            <button onClick={handleVerifyOtp} disabled={loading} className="liquid-glass-btn" style={btnStyle}>{loading ? 'Verifying...' : 'Verify Code'}</button>
            <p style={{ color: C.textMuted, fontSize: 14, textAlign: 'center', marginTop: 20 }}>
              Didn't receive code? <button onClick={handleResendOtp} disabled={loading} style={{ background: 'none', border: 'none', color: C.primary, cursor: 'pointer', fontWeight: 600 }}>Resend</button>
            </p>
          </div>
        </div>
      </div>
    </div>
  );

  // RESET PASSWORD SCREEN
  if (screen === 'reset') return (
    <div style={{ minHeight: '100vh', background: C.bg, position: 'relative', overflow: 'hidden' }}>
      <div className="liquid-orb liquid-orb-1" />
      <div className="liquid-orb liquid-orb-2" />
      <div style={{ minHeight: '100vh', padding: 24, position: 'relative', zIndex: 1 }}>
        <div style={{ maxWidth: 420, margin: '0 auto', paddingTop: 40 }}>
          <button onClick={() => { setScreen('otp'); setError(''); }} style={backBtnStyle}><ArrowLeft size={20} /> Back</button>
          <div className="liquid-glass" style={{ padding: 32, borderRadius: 24 }}>
            <div style={{ textAlign: 'center', marginBottom: 32 }}>
              <div style={{ width: 80, height: 80, borderRadius: 24, background: 'rgba(16, 185, 129, 0.15)', border: '1px solid rgba(16, 185, 129, 0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px' }}>
                <CheckCircle size={36} color={C.success} />
              </div>
              <h1 style={{ fontSize: 26, fontWeight: 700, color: C.text }}>Create New Password</h1>
              <p style={{ color: C.textSec, marginTop: 8 }}>Your new password must be different from previous passwords</p>
            </div>
            {error && <div style={errorStyle}>{error}</div>}
            {success && <div style={successStyle}>{success}</div>}
            <div style={{ marginBottom: 24, position: 'relative' }}>
              <Lock size={18} color={C.textMuted} style={{ position: 'absolute', left: 16, top: '50%', transform: 'translateY(-50%)', zIndex: 1 }} />
              <input type={showPwd ? 'text' : 'password'} placeholder="New password (min 6 chars)" value={form.newPassword} onChange={e => update('newPassword', e.target.value)} onKeyDown={e => e.key === 'Enter' && handleReset()} className="liquid-glass-input" style={{ ...inputStyle, paddingLeft: 48 }} />
              <button type="button" onClick={() => setShowPwd(!showPwd)} style={{ position: 'absolute', right: 16, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: C.textMuted, cursor: 'pointer', zIndex: 1 }}>{showPwd ? <EyeOff size={18} /> : <Eye size={18} />}</button>
            </div>
            <button onClick={handleReset} disabled={loading} className="liquid-glass-btn" style={btnStyle}>{loading ? 'Resetting...' : 'Reset Password'}</button>
          </div>
        </div>
      </div>
    </div>
  );

  return null;
}
