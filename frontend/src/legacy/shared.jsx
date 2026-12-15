import { createContext, useContext } from 'react';
import { useUser } from '../lib/user';
export { useUser };

export const C = {
  bg: '#0a0a0f',
  bgCard: 'rgba(15, 15, 25, 0.9)',
  bgGlass: 'rgba(255, 255, 255, 0.03)',
  border: 'rgba(139, 92, 246, 0.2)',
  borderLight: 'rgba(255, 255, 255, 0.06)',
  primary: '#8B5CF6',
  secondary: '#06B6D4',
  accent: '#D946EF',
  gold: '#F59E0B',
  success: '#10B981',
  error: '#EF4444',
  text: '#F8FAFC',
  textSec: 'rgba(248, 250, 252, 0.7)',
  textMuted: 'rgba(248, 250, 252, 0.4)',
  grad1: 'linear-gradient(135deg, #8B5CF6, #06B6D4)',
  grad2: 'linear-gradient(135deg, #D946EF, #8B5CF6)',
  grad3: 'linear-gradient(135deg, #06B6D4, #10B981)',
};

export const formatNaira = n => '₦' + Number(n || 0).toLocaleString();

/* =======================
   Context
======================= */


/* =======================
   UI Components
======================= */

export const OneTapLogo = ({ size = 80 }) => (
  <svg width={size} height={size} viewBox="0 0 100 100">
    <defs>
      <linearGradient id="logoGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#8B5CF6" />
        <stop offset="100%" stopColor="#06B6D4" />
      </linearGradient>
    </defs>
    <rect width="100" height="100" rx="24" fill="url(#logoGrad)" />
    <path d="M55 15L35 50H48L42 85L70 45H55L65 15H55Z" fill="#fff" />
  </svg>
);

