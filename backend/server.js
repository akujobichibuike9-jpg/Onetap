import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import pg from 'pg';
import axios from 'axios';
import crypto from 'crypto';
import { createClient } from '@supabase/supabase-js';
import rateLimit from 'express-rate-limit';
import { mountV2Webhooks, mountV2, initV2 } from './v2/routes.js';

const app = express();

// ===========================================
// CONFIGURATION
// ===========================================
const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET || 'onetap-secret-key-2026';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123';
const SUB_ADMIN_PASSWORD = process.env.SUB_ADMIN_PASSWORD || 'support123';
const DATABASE_URL = process.env.DATABASE_URL;
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_SERVICE_KEY;
const KYC_API_KEY = process.env.KYC_API_KEY;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const VTU_TOKEN = process.env.VTU_TOKEN;
const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:5173';
const SMSPOOL_API_KEY = process.env.SMSPOOL_API_KEY || '';
const FIVESIM_API_KEY = process.env.FIVESIM_API_KEY || '';
const STAFF_PORTAL_PASSWORD = process.env.STAFF_PORTAL_PASSWORD || '';

// Debug: Check if API keys are loaded
console.log('[CONFIG] SMSPOOL_API_KEY loaded:', SMSPOOL_API_KEY ? `${SMSPOOL_API_KEY.substring(0, 6)}...` : 'NOT SET');
console.log('[CONFIG] FIVESIM_API_KEY loaded:', FIVESIM_API_KEY ? `${FIVESIM_API_KEY.substring(0, 6)}...` : 'NOT SET');

// ===========================================
// RATE LIMITING CONFIGURATION
// ===========================================

// Strict rate limit for auth endpoints (login, register, forgot password)
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 3, // HARDENED: 3 attempts (was 5)
  message: { error: 'Too many attempts. Please try again in 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true, // Don't count successful logins
  keyGenerator: (req) => {
    const identifier = req.body?.email || req.body?.phone || '';
    return `auth-${req.ip}-${identifier.toLowerCase()}`;
  }
});

// Medium rate limit for sensitive operations (transactions, wallet)
const transactionLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minute
  max: 10, // 10 requests per minute
  message: { error: 'Too many requests. Please slow down.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// General API rate limit
const generalLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minute
  max: 100, // 100 requests per minute
  message: { error: 'Rate limit exceeded. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => {
    // Skip rate limiting for webhooks
    return req.path.includes('/webhook');
  }
});

// AI endpoint rate limit (expensive operations)
const aiLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minute
  max: 5, // 5 AI requests per minute
  message: { error: 'AI rate limit reached. Please wait a moment.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// OTP rate limit
const otpLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 5, // 5 OTP requests per hour
  message: { error: 'Too many OTP requests. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// ===========================================
// ADMIN SECURITY - Hardened Rate Limiting & Lockout
// ===========================================
const adminFailedAttempts = new Map(); // IP -> { count, firstAttempt, lockedUntil }

const ADMIN_MAX_ATTEMPTS = 3; // HARDENED: 3 attempts (was 5)
const ADMIN_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const ADMIN_LOCKOUT_MS = 2 * 60 * 60 * 1000; // HARDENED: 2 hour lockout (was 1 hour)

const adminRateLimiter = (req, res, next) => {
  const ip = req.ip || req.connection.remoteAddress || 'unknown';
  const now = Date.now();
  
  let record = adminFailedAttempts.get(ip);
  
  // Check if IP is locked out
  if (record?.lockedUntil && now < record.lockedUntil) {
    const remainingMins = Math.ceil((record.lockedUntil - now) / 60000);
    console.log(`[ADMIN SECURITY] 🔒 Locked IP ${ip} attempted access. ${remainingMins} mins remaining.`);
    return res.status(429).json({ 
      error: `Too many failed attempts. Try again in ${remainingMins} minutes.`,
      lockedOut: true,
      retryAfter: remainingMins
    });
  }
  
  // Reset if window has passed (and not locked)
  if (record && !record.lockedUntil && now - record.firstAttempt > ADMIN_WINDOW_MS) {
    adminFailedAttempts.delete(ip);
    record = null;
  }
  
  // Check if at limit
  if (record && record.count >= ADMIN_MAX_ATTEMPTS) {
    record.lockedUntil = now + ADMIN_LOCKOUT_MS;
    adminFailedAttempts.set(ip, record);
    console.log(`[ADMIN SECURITY] 🚫 IP ${ip} LOCKED for 2 hours after ${record.count} failed attempts`);
    return res.status(429).json({ 
      error: 'Too many failed attempts. IP locked for 2 hours.',
      lockedOut: true,
      retryAfter: 120
    });
  }
  
  req.adminRateRecord = { ip, record };
  next();
};

const trackAdminFailure = (ip) => {
  const now = Date.now();
  let record = adminFailedAttempts.get(ip) || { count: 0, firstAttempt: now };
  record.count++;
  adminFailedAttempts.set(ip, record);
  
  const remaining = ADMIN_MAX_ATTEMPTS - record.count;
  return remaining;
};

const clearAdminFailures = (ip) => {
  adminFailedAttempts.delete(ip);
};

// Monnify Configuration
const MONNIFY_API_KEY = process.env.MONNIFY_API_KEY;
const MONNIFY_SECRET_KEY = process.env.MONNIFY_SECRET_KEY;
const MONNIFY_CONTRACT_CODE = process.env.MONNIFY_CONTRACT_CODE;
const MONNIFY_BASE_URL = process.env.MONNIFY_BASE_URL || 'https://sandbox.monnify.com';

// Email Configuration (Resend)
const RESEND_API_KEY = process.env.RESEND_API_KEY;
const FROM_EMAIL = process.env.FROM_EMAIL || 'OneTap <onboarding@resend.dev>';

// ===========================================
// TERMII SMS CONFIGURATION (Phone OTP) - DISABLED
// ===========================================
// const TERMII_API_KEY = process.env.TERMII_API_KEY;
// const TERMII_SENDER_ID = process.env.TERMII_SENDER_ID || 'OneTap';

// ===========================================
// OTP STORAGE (In-Memory with expiry)
// ===========================================
const otpStore = new Map(); // { email: { code, expiresAt, verified } }

// Clean expired OTPs every 5 minutes
setInterval(() => {
  const now = Date.now();
  for (const [key, value] of otpStore.entries()) {
    if (value.expiresAt < now) {
      otpStore.delete(key);
    }
  }
}, 5 * 60 * 1000);

// Generate 6-digit OTP
function generateOTP() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

// ===========================================
// IP BLOCKING STORAGE (For registration)
// ===========================================
const registeredIPs = new Map(); // { ip: { userId, registeredAt } }

// ===========================================
// RELOADLY GIFT CARDS CONFIGURATION
// ===========================================
const RELOADLY_CLIENT_ID = process.env.RELOADLY_CLIENT_ID;
const RELOADLY_CLIENT_SECRET = process.env.RELOADLY_CLIENT_SECRET;
const RELOADLY_SANDBOX = process.env.RELOADLY_SANDBOX === 'true';
const RELOADLY_AUTH_URL = 'https://auth.reloadly.com/oauth/token';
const RELOADLY_API_URL = RELOADLY_SANDBOX 
  ? 'https://giftcards-sandbox.reloadly.com' 
  : 'https://giftcards.reloadly.com';

// Reloadly token cache
let reloadlyToken = null;
let reloadlyTokenExpiry = null;

// ===========================================
// RELOADLY INTERNATIONAL AIRTIME CONFIGURATION
// ===========================================
const RELOADLY_AIRTIME_URL = RELOADLY_SANDBOX 
  ? 'https://topups-sandbox.reloadly.com' 
  : 'https://topups.reloadly.com';

// Reloadly Airtime token cache (separate from gift cards)
let reloadlyAirtimeToken = null;
let reloadlyAirtimeTokenExpiry = null;

console.log('\n========================================');
console.log('🚀 ONETAP BACKEND STARTING...');
console.log('========================================');

// ===========================================
// DATABASE - FIXED FOR WINDOWS
// ===========================================
const { Pool } = pg;
const pool = new Pool({
  connectionString: DATABASE_URL,
  ssl: DATABASE_URL?.includes('localhost') ? false : (process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false),
  // Connection pool settings to prevent ECONNRESET
  max: 10, // Maximum number of clients in the pool
  idleTimeoutMillis: 30000, // Close idle clients after 30 seconds
  connectionTimeoutMillis: 10000, // Return an error after 10 seconds if connection could not be established
  maxUses: 7500, // Close a connection after it has been used 7500 times
});

// Handle pool errors gracefully
pool.on('error', (err, client) => {
  console.error('❌ Unexpected database pool error:', err.message);
});

// Test database connection
pool.query('SELECT NOW()')
  .then(() => console.log('✅ Database: Connected'))
  .catch(e => console.error('❌ Database connection failed:', e.message));

// ===========================================
// SUPABASE
// ===========================================
let supabase = null;
if (SUPABASE_URL && SUPABASE_KEY) {
  supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
  console.log('✅ Supabase: Connected');
} else {
  console.log('⚠️  Supabase: Not configured');
}

// ===========================================
// INIT DATABASE - FIXED COLUMN NAMES
// ===========================================
async function initDB() {
  const c = await pool.connect();
  try {
    await c.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        first_name VARCHAR(100),
        last_name VARCHAR(100),
        email VARCHAR(255) UNIQUE,
        phone VARCHAR(20) UNIQUE,
        password_hash VARCHAR(255),
        balance DECIMAL(12,2) DEFAULT 0,
        status VARCHAR(20) DEFAULT 'active',
        reset_otp VARCHAR(10),
        reset_expires TIMESTAMP,
        virtual_account_number VARCHAR(20),
        virtual_account_bank VARCHAR(100),
        virtual_account_name VARCHAR(200),
        virtual_account_ref VARCHAR(100),
        created_at TIMESTAMP DEFAULT NOW()
      )
    `);
    
    // Add virtual account columns for existing databases
    try {
      await c.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS virtual_account_number VARCHAR(20)`);
      await c.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS virtual_account_bank VARCHAR(100)`);
      await c.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS virtual_account_name VARCHAR(200)`);
      await c.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS virtual_account_ref VARCHAR(100)`);
      await c.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_otp VARCHAR(10)`);
      await c.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_expires TIMESTAMP`);
      await c.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS registration_ip VARCHAR(50)`);
      await c.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS device_fingerprint VARCHAR(50)`);
      await c.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS first_deposit_bonus_received BOOLEAN DEFAULT FALSE`);
      console.log('✅ Database columns verified (including registration_ip, device_fingerprint, first_deposit_bonus_received)');
    } catch (e) {
      console.log('⚠️ Column migration error:', e.message);
    }
    
    await c.query(`
      CREATE TABLE IF NOT EXISTS transactions (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id),
        type VARCHAR(20),
        category VARCHAR(50),
        amount DECIMAL(12,2),
        profit DECIMAL(12,2) DEFAULT 0,
        balance_before DECIMAL(12,2),
        balance_after DECIMAL(12,2),
        status VARCHAR(20) DEFAULT 'pending',
        reference VARCHAR(100) UNIQUE,
        description TEXT,
        metadata JSONB DEFAULT '{}',
        created_at TIMESTAMP DEFAULT NOW()
      )
    `);
    
    // KYC records - FIXED: use lookup_input instead of input_value
    await c.query(`
      CREATE TABLE IF NOT EXISTS kyc_records (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id),
        service_type VARCHAR(50),
        lookup_input VARCHAR(100),
        result_data JSONB,
        status VARCHAR(20),
        amount DECIMAL(12,2),
        reference VARCHAR(100),
        created_at TIMESTAMP DEFAULT NOW()
      )
    `);
    
    // Try to add column if missing (for existing databases)
    try {
      await c.query(`ALTER TABLE kyc_records ADD COLUMN IF NOT EXISTS lookup_input VARCHAR(100)`);
      await c.query(`ALTER TABLE kyc_records ADD COLUMN IF NOT EXISTS result_data JSONB`);
    } catch (e) {}
    
    await c.query(`
      CREATE TABLE IF NOT EXISTS activity_logs (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id),
        action VARCHAR(100),
        ip_address VARCHAR(50),
        user_agent TEXT,
        device_type VARCHAR(50),
        metadata JSONB DEFAULT '{}',
        created_at TIMESTAMP DEFAULT NOW()
      )
    `);
    await c.query(`
      CREATE TABLE IF NOT EXISTS announcements (
        id SERIAL PRIMARY KEY,
        title VARCHAR(255),
        message TEXT,
        type VARCHAR(20) DEFAULT 'info',
        active BOOLEAN DEFAULT true,
        created_at TIMESTAMP DEFAULT NOW()
      )
    `);
    await c.query(`
      CREATE TABLE IF NOT EXISTS settings (
        id SERIAL PRIMARY KEY,
        key VARCHAR(100) UNIQUE,
        value JSONB,
        updated_at TIMESTAMP DEFAULT NOW()
      )
    `);
    await c.query(`INSERT INTO settings (key, value) VALUES ('pricing', '{"vtu_markup":2,"kyc_profit":50}') ON CONFLICT (key) DO NOTHING`);

    // CBT Tables
    await c.query(`
      CREATE TABLE IF NOT EXISTS cbt_access (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id),
        amount_paid DECIMAL(10,2),
        reference VARCHAR(100),
        purchased_at TIMESTAMP DEFAULT NOW()
      )
    `);
    
    await c.query(`
      CREATE TABLE IF NOT EXISTS cbt_sessions (
        id SERIAL PRIMARY KEY,
        session_id VARCHAR(255) UNIQUE,
        user_id INTEGER,
        correct_answers JSONB,
        subjects JSONB,
        created_at TIMESTAMP DEFAULT NOW()
      )
    `);
    
    await c.query(`
      CREATE TABLE IF NOT EXISTS cbt_results (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id),
        subjects JSONB,
        answers JSONB,
        scores JSONB,
        total_score INTEGER,
        total_questions INTEGER,
        time_used INTEGER,
        created_at TIMESTAMP DEFAULT NOW()
      )
    `);

    // Support Messages Table
    await c.query(`
      CREATE TABLE IF NOT EXISTS support_messages (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id),
        sender VARCHAR(10) DEFAULT 'user',
        message TEXT NOT NULL,
        is_read BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT NOW()
      )
    `);
    
    // Virtual Cards Table (Dollar Cards)
    await c.query(`
      CREATE TABLE IF NOT EXISTS virtual_cards (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) UNIQUE,
        card_id VARCHAR(100) UNIQUE,
        last_four VARCHAR(4),
        balance_usd DECIMAL(12,2) DEFAULT 0,
        card_design VARCHAR(50) DEFAULT 'obsidian',
        is_frozen BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT NOW(),
        updated_at TIMESTAMP DEFAULT NOW()
      )
    `);
    
    // SMS Orders Table (Virtual Numbers)
    await c.query(`
      CREATE TABLE IF NOT EXISTS sms_orders (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id),
        order_id VARCHAR(100) UNIQUE,
        service_name VARCHAR(100),
        country_name VARCHAR(100),
        phone_number VARCHAR(50),
        sms_code TEXT,
        cost_usd DECIMAL(10,4),
        cost_ngn DECIMAL(12,2),
        profit DECIMAL(12,2) DEFAULT 0,
        status VARCHAR(20) DEFAULT 'pending',
        created_at TIMESTAMP DEFAULT NOW(),
        updated_at TIMESTAMP DEFAULT NOW()
      )
    `);
    
    console.log('✅ Database: Ready');
  } catch (e) {
    console.error('❌ DB Error:', e.message);
  } finally {
    c.release();
  }
}

// Add provider column for 5sim support
pool.query(`ALTER TABLE sms_orders ADD COLUMN IF NOT EXISTS provider VARCHAR(20) DEFAULT 'smspool'`)
  .then(() => console.log('✅ sms_orders.provider column verified'))
  .catch(() => {});

// Create staff table for Staff Portal
pool.query(`
  CREATE TABLE IF NOT EXISTS staff (
    id SERIAL PRIMARY KEY,
    staff_id VARCHAR(12) UNIQUE NOT NULL,
    full_name VARCHAR(200) NOT NULL,
    role VARCHAR(100) NOT NULL,
    email VARCHAR(255),
    phone VARCHAR(30),
    department VARCHAR(100),
    photo_url TEXT,
    date_employed DATE DEFAULT CURRENT_DATE,
    status VARCHAR(20) DEFAULT 'active',
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
  )
`).then(() => console.log('✅ Staff table verified')).catch(() => {});

// ===========================================
// HELPERS
// ===========================================
const genRef = (p = 'OT') => `${p}${Date.now()}${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
const genOTP = () => Math.floor(100000 + Math.random() * 900000).toString();

async function logActivity(userId, action, req, meta = {}) {
  try {
    const ua = req.headers['user-agent'] || '';
    let device = 'Unknown';
    if (/mobile|android|iphone/i.test(ua)) device = 'Mobile';
    else if (/windows|macintosh|linux/i.test(ua)) device = 'Desktop';
    const ip = req.headers['x-forwarded-for']?.split(',')[0] || req.socket?.remoteAddress || '';
    await pool.query(
      'INSERT INTO activity_logs (user_id, action, ip_address, user_agent, device_type, metadata) VALUES ($1,$2,$3,$4,$5,$6)',
      [userId, action, ip, ua, device, JSON.stringify(meta)]
    );
  } catch (e) {}
}

// Get pricing settings from database - UPDATED WITH GIFTCARD_MARKUP
const getPricing = async () => {
  try {
    const r = await pool.query("SELECT value FROM settings WHERE key='pricing'");
    const defaults = { 
      airtime_markup: 2, 
      data_markup: 2, 
      electricity_markup: 0, 
      cable_markup: 0, 
      education_markup: 0,
      giftcard_markup: 5,
      international_markup: 5,
      betting_markup: 0,
      kyc_profit: 50
    };
    return { ...defaults, ...(r.rows[0]?.value || {}) };
  } catch (e) {
    return { airtime_markup: 2, data_markup: 2, electricity_markup: 0, cable_markup: 0, education_markup: 0, giftcard_markup: 5, international_markup: 5, betting_markup: 0, kyc_profit: 50 };
  }
};

// ===========================================
// LIVE EXCHANGE RATE SYSTEM
// ===========================================

// Cache for exchange rates (in-memory, refreshes every hour)
let exchangeRateCache = {
  rates: {},
  lastFetch: null,
  source: 'api'
};

// Fetch live exchange rates from free API
async function fetchLiveExchangeRates() {
  try {
    console.log('💱 Fetching live exchange rates...');
    
    const response = await axios.get('https://api.exchangerate-api.com/v4/latest/USD', {
      timeout: 10000
    });
    
    if (response.data && response.data.rates) {
      // ✅ Store ALL rates from the API (~150 currencies)
      const rates = {
        USD: 1,
        ...response.data.rates
      };
      
      // Validate NGN rate
      if (!rates.NGN || rates.NGN < 100) {
        console.warn('💱 WARNING: NGN rate looks wrong, using fallback');
        rates.NGN = 1600;
      }
      
      console.log(`💱 Live rates fetched. USD/NGN: ${rates.NGN} | Total currencies: ${Object.keys(rates).length}`);
      return rates;
    }
    throw new Error('Invalid API response');
  } catch (error) {
    console.error('💱 Failed to fetch live rates:', error.message);
    
    // Try backup API (frankfurter)
    try {
      const backup = await axios.get('https://api.frankfurter.app/latest?from=USD', { timeout: 5000 });
      if (backup.data && backup.data.rates) {
        console.log('💱 Using backup API (frankfurter)');
        const rates = {
          USD: 1,
          NGN: 1600, // Frankfurter doesn't have NGN
          ...backup.data.rates
        };
        return rates;
      }
    } catch (e) {
      console.error('💱 Backup API also failed');
    }
    
    return null;
  }
}

// Get exchange rates (with caching and admin override support)
async function getExchangeRates() {
  try {
    // Check for admin-set manual rates first
    const manualRates = await pool.query("SELECT value FROM settings WHERE key='exchange_rates'");
    let adminSettings = manualRates.rows[0]?.value;
    
    // Debug: Log raw value from database
    console.log('💱 Raw DB value type:', typeof adminSettings);
    console.log('💱 Raw DB value:', JSON.stringify(adminSettings));
    
    // Handle different storage formats
    if (!adminSettings) {
      adminSettings = {};
    } else if (typeof adminSettings === 'string') {
      try {
        adminSettings = JSON.parse(adminSettings);
      } catch (e) {
        console.error('💱 Failed to parse admin settings:', e.message);
        adminSettings = {};
      }
    }
    
    console.log('💱 Parsed admin settings:', JSON.stringify(adminSettings));
    
    // If admin has set manual mode, use their NGN rate (for Gift Cards)
    if (adminSettings.mode === 'manual' && adminSettings.rates?.NGN) {
      const manualNGN = parseFloat(adminSettings.rates.NGN);
      console.log(`💱 ✅ MANUAL MODE ACTIVE: Using admin rate ₦${manualNGN}/USD`);
      
      return {
        rates: { USD: 1, NGN: manualNGN },
        source: 'manual',
        lastUpdate: adminSettings.lastUpdate || new Date().toISOString()
      };
    }
    
    console.log('💱 Auto mode - fetching live rates');
    // Auto mode - fetch from API
    return await getLiveExchangeRates();
    
  } catch (error) {
    console.error('💱 getExchangeRates error:', error.message);
    return {
      rates: { USD: 1, NGN: 1600 },
      source: 'error_fallback',
      lastUpdate: new Date().toISOString()
    };
  }
}

// For International Topup - ALWAYS use live API rates (ignores manual override)
async function getLiveExchangeRates() {
  try {
    // Check if cache is fresh (less than 1 hour old)
    const cacheAge = exchangeRateCache.lastFetch ? 
      (Date.now() - new Date(exchangeRateCache.lastFetch).getTime()) / 1000 / 60 : 999;
    
    if (cacheAge < 60 && Object.keys(exchangeRateCache.rates).length > 0) {
      console.log(`💱 Using cached rates (${Math.round(cacheAge)} min old)`);
      return {
        rates: exchangeRateCache.rates,
        source: 'cache',
        lastUpdate: exchangeRateCache.lastFetch
      };
    }
    
    // Fetch fresh rates
    const liveRates = await fetchLiveExchangeRates();
    
    if (liveRates) {
      // Update cache
      exchangeRateCache = {
        rates: liveRates,
        lastFetch: new Date().toISOString(),
        source: 'api'
      };
      
      // Also save to database as backup
      await pool.query(`
        INSERT INTO settings (key, value) VALUES ('exchange_rates_cache', $1)
        ON CONFLICT (key) DO UPDATE SET value = $1
      `, [JSON.stringify({ rates: liveRates, lastFetch: exchangeRateCache.lastFetch })]);
      
      return {
        rates: liveRates,
        source: 'live',
        lastUpdate: exchangeRateCache.lastFetch
      };
    }
    
    // Fallback to database cache if API fails
    const dbCache = await pool.query("SELECT value FROM settings WHERE key='exchange_rates_cache'");
    if (dbCache.rows[0]?.value?.rates) {
      console.log('💱 Using database cached rates');
      exchangeRateCache = {
        rates: dbCache.rows[0].value.rates,
        lastFetch: dbCache.rows[0].value.lastFetch,
        source: 'db_cache'
      };
      return {
        rates: exchangeRateCache.rates,
        source: 'db_cache',
        lastUpdate: exchangeRateCache.lastFetch
      };
    }
    
    // Ultimate fallback - hardcoded rates
    console.log('💱 Using fallback hardcoded rates');
    return {
      rates: { USD: 1, NGN: 1600, EUR: 0.92, GBP: 0.79, GHS: 15.5, KES: 153, ZAR: 18.5 },
      source: 'fallback',
      lastUpdate: new Date().toISOString()
    };
    
  } catch (error) {
    console.error('💱 getLiveExchangeRates error:', error.message);
    return {
      rates: { USD: 1, NGN: 1600, EUR: 0.92, GBP: 0.79 },
      source: 'error_fallback',
      lastUpdate: new Date().toISOString()
    };
  }
}

// Convert any currency to NGN using live rates
// GBP 10 → ₦20,000 (direct conversion, not through USD cost)
async function convertToNGN(amount, fromCurrency = 'USD') {
  const { rates } = await getExchangeRates();
  
  const currency = fromCurrency.toUpperCase();
  const ngnRate = rates.NGN || 1600; // NGN per 1 USD
  
  if (currency === 'NGN') {
    return amount;
  }
  
  if (currency === 'USD') {
    return amount * ngnRate;
  }
  
  // For other currencies (GBP, EUR, CAD, etc.), convert directly to NGN
  // The API returns: rates.GBP = 0.79 means 1 USD = 0.79 GBP
  // So 1 GBP = 1/0.79 USD = 1.266 USD
  // And 1 GBP = 1.266 × ngnRate NGN
  const currencyPerUSD = rates[currency];
  
  if (currencyPerUSD && currencyPerUSD > 0) {
    // Calculate how many NGN per 1 unit of this currency
    const currencyToNGN = ngnRate / currencyPerUSD;
    const result = amount * currencyToNGN;
    
    console.log(`💱 ${currency} ${amount} → NGN: 1 ${currency} = ₦${currencyToNGN.toFixed(2)} → ₦${result.toFixed(0)}`);
    return result;
  }
  
  // Fallback rates if API doesn't have the currency
  const fallbackRates = {
    'GBP': 0.79,  // 1 GBP = ~₦2,025
    'EUR': 0.92,  // 1 EUR = ~₦1,739
    'CAD': 1.36,  // 1 CAD = ~₦1,176
    'AUD': 1.53,  // 1 AUD = ~₦1,046
    'INR': 83.0,  // 1 INR = ~₦19
    'GHS': 14.5,  // 1 GHS = ~₦110
    'KES': 153,   // 1 KES = ~₦10.5
    'ZAR': 18.5,  // 1 ZAR = ~₦86
    'XOF': 600,   // 1 XOF = ~₦2.67
    'XAF': 600,   // 1 XAF = ~₦2.67
    'PHP': 56,    // 1 PHP = ~₦28
    'PKR': 278,   // 1 PKR = ~₦5.7
    'BDT': 110,   // 1 BDT = ~₦14.5
    'EGP': 31,    // 1 EGP = ~₦52
    'AED': 3.67,  // 1 AED = ~₦437
  };
  
  if (fallbackRates[currency]) {
    const currencyToNGN = ngnRate / fallbackRates[currency];
    console.warn(`💱 ⚠️ Using fallback for ${currency}: 1 ${currency} = ₦${currencyToNGN.toFixed(2)}`);
    return amount * currencyToNGN;
  }
  
  console.warn(`💱 ⚠️ Currency "${currency}" not found! Treating as USD.`);
  return amount * ngnRate;
}

// Get system status (maintenance, payment toggle) from database - UPDATED WITH GIFTCARDS_ENABLED
const getSystemStatus = async () => {
  try {
    const r = await pool.query("SELECT value FROM settings WHERE key='system'");
    const defaults = { 
      maintenance_mode: false, 
      payment_enabled: true,
      airtime_enabled: true,
      data_enabled: true,
      electricity_enabled: true,
      cable_enabled: true,
      kyc_enabled: true,
      education_enabled: true,
      giftcards_enabled: true,
      international_enabled: true,
      betting_enabled: true,
      welcome_bonus_enabled: false,
      welcome_bonus_amount: 0,
      funding_bonus_enabled: false,
      funding_bonus_percent: 0,
      first_deposit_bonus_enabled: false,
      first_deposit_minimum: 300,
      first_deposit_bonus_amount: 100,
      ip_restriction_enabled: true,
      fingerprint_restriction_enabled: true,
      // Dollar Card Settings
      dollarcard_enabled: true,
      card_requires_kyc: true,
      card_funding_min: 500,
      card_funding_max: 500000,
      card_creation_fee: 0,
      card_funding_fee_percent: 0,
      exchange_rate_ngn_usd: 1600,
      // SMS Virtual Numbers Settings
      sms_enabled: true,
      sms_markup_percent: 30,
      // SMS Pro (5sim) Settings
      sms_pro_enabled: true,
      sms_pro_markup_percent: 40
    };
    return { ...defaults, ...(r.rows[0]?.value || {}) };
  } catch (e) {
    return { maintenance_mode: false, payment_enabled: true, education_enabled: true, giftcards_enabled: true, betting_enabled: true, welcome_bonus_enabled: false, welcome_bonus_amount: 0, funding_bonus_enabled: false, funding_bonus_percent: 0, first_deposit_bonus_enabled: false, first_deposit_minimum: 300, first_deposit_bonus_amount: 100, ip_restriction_enabled: true, fingerprint_restriction_enabled: true, dollarcard_enabled: true, card_requires_kyc: true, card_funding_min: 500, card_funding_max: 500000, card_creation_fee: 0, card_funding_fee_percent: 0, exchange_rate_ngn_usd: 1600, sms_enabled: true, sms_markup_percent: 30, sms_pro_enabled: true, sms_pro_markup_percent: 40 };
  }
};

// ===========================================
// RELOADLY GIFT CARDS HELPER FUNCTIONS
// ===========================================

// Get Reloadly access token (with caching)
const getReloadlyToken = async () => {
  // Return cached token if still valid
  if (reloadlyToken && reloadlyTokenExpiry && Date.now() < reloadlyTokenExpiry) {
    return reloadlyToken;
  }

  if (!RELOADLY_CLIENT_ID || !RELOADLY_CLIENT_SECRET) {
    throw new Error('Reloadly not configured');
  }

  try {
    const response = await axios.post(RELOADLY_AUTH_URL, {
      client_id: RELOADLY_CLIENT_ID,
      client_secret: RELOADLY_CLIENT_SECRET,
      grant_type: 'client_credentials',
      audience: RELOADLY_SANDBOX 
        ? 'https://giftcards-sandbox.reloadly.com' 
        : 'https://giftcards.reloadly.com'
    }, {
      headers: { 'Content-Type': 'application/json' }
    });

    const data = response.data;
    
    if (data.access_token) {
      reloadlyToken = data.access_token;
      // Token expires in `expires_in` seconds, cache for slightly less
      reloadlyTokenExpiry = Date.now() + (data.expires_in - 60) * 1000;
      console.log('✅ Reloadly: Access token refreshed');
      return reloadlyToken;
    } else {
      throw new Error(data.error_description || 'Failed to get Reloadly token');
    }
  } catch (error) {
    console.error('Reloadly auth error:', error.response?.data || error.message);
    throw error;
  }
};

// Make Reloadly API call
const callReloadlyAPI = async (endpoint, method = 'GET', body = null) => {
  const token = await getReloadlyToken();
  
  const options = {
    method,
    url: `${RELOADLY_API_URL}${endpoint}`,
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
      'Accept': 'application/com.reloadly.giftcards-v1+json'
    },
    timeout: 60000
  };

  if (body && method !== 'GET') {
    options.data = body;
  }

  const response = await axios(options);
  return response.data;
};

// ===========================================
// RELOADLY INTERNATIONAL AIRTIME HELPER FUNCTIONS
// ===========================================

// Get Reloadly Airtime access token (with caching)
const getReloadlyAirtimeToken = async () => {
  if (reloadlyAirtimeToken && reloadlyAirtimeTokenExpiry && Date.now() < reloadlyAirtimeTokenExpiry) {
    return reloadlyAirtimeToken;
  }

  if (!RELOADLY_CLIENT_ID || !RELOADLY_CLIENT_SECRET) {
    throw new Error('Reloadly not configured');
  }

  try {
    const response = await axios.post(RELOADLY_AUTH_URL, {
      client_id: RELOADLY_CLIENT_ID,
      client_secret: RELOADLY_CLIENT_SECRET,
      grant_type: 'client_credentials',
      audience: RELOADLY_SANDBOX 
        ? 'https://topups-sandbox.reloadly.com' 
        : 'https://topups.reloadly.com'
    }, {
      headers: { 'Content-Type': 'application/json' }
    });

    const data = response.data;
    
    if (data.access_token) {
      reloadlyAirtimeToken = data.access_token;
      reloadlyAirtimeTokenExpiry = Date.now() + (data.expires_in - 60) * 1000;
      console.log('✅ Reloadly Airtime: Access token refreshed');
      return reloadlyAirtimeToken;
    } else {
      throw new Error(data.error_description || 'Failed to get Reloadly Airtime token');
    }
  } catch (error) {
    console.error('Reloadly Airtime auth error:', error.response?.data || error.message);
    throw error;
  }
};

// Make Reloadly Airtime API call
const callReloadlyAirtimeAPI = async (endpoint, method = 'GET', body = null) => {
  const token = await getReloadlyAirtimeToken();
  
  const options = {
    method,
    url: `${RELOADLY_AIRTIME_URL}${endpoint}`,
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
      'Accept': 'application/com.reloadly.topups-v1+json'
    },
    timeout: 60000
  };

  if (body && method !== 'GET') {
    options.data = body;
  }

  const response = await axios(options);
  return response.data;
};

// Popular gift card categories for Nigeria
const GIFT_CARD_CATEGORIES = {
  gaming: {
    name: 'Gaming',
    icon: '🎮',
    brands: ['Steam', 'PlayStation', 'Xbox', 'Nintendo', 'PUBG', 'Free Fire', 'Roblox']
  },
  entertainment: {
    name: 'Entertainment',
    icon: '🎬',
    brands: ['Netflix', 'Spotify', 'Apple Music', 'YouTube']
  },
  shopping: {
    name: 'Shopping',
    icon: '🛒',
    brands: ['Amazon', 'eBay', 'AliExpress', 'Jumia']
  },
  apps: {
    name: 'Apps & Services',
    icon: '📱',
    brands: ['Google Play', 'iTunes', 'Apple', 'Uber']
  },
  social: {
    name: 'Social & Dating',
    icon: '💬',
    brands: ['Tinder', 'Badoo', 'Bumble']
  }
};

// ===========================================
// WALLET OPERATIONS
// ===========================================
async function creditWallet(userId, amount, category, desc, meta = {}) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const u = await c.query('SELECT balance FROM users WHERE id=$1 FOR UPDATE', [userId]);
    if (!u.rows[0]) throw new Error('User not found');
    const oldBal = parseFloat(u.rows[0].balance);
    const newBal = oldBal + parseFloat(amount);
    await c.query('UPDATE users SET balance=$1 WHERE id=$2', [newBal, userId]);
    const ref = genRef('CR');
    await c.query(
      'INSERT INTO transactions (user_id, type, category, amount, balance_before, balance_after, status, reference, description, metadata) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
      [userId, 'credit', category, amount, oldBal, newBal, 'completed', ref, desc, JSON.stringify(meta)]
    );
    await c.query('COMMIT');
    return { success: true, reference: ref, newBalance: newBal };
  } catch (e) {
    await c.query('ROLLBACK');
    return { success: false, error: e.message };
  } finally {
    c.release();
  }
}

async function debitWallet(userId, amount, category, desc, meta = {}, profit = 0) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const u = await c.query('SELECT balance FROM users WHERE id=$1 FOR UPDATE', [userId]);
    if (!u.rows[0]) throw new Error('User not found');
    const oldBal = parseFloat(u.rows[0].balance);
    if (oldBal < parseFloat(amount)) {
      await c.query('ROLLBACK');
      return { success: false, error: 'Insufficient balance' };
    }
    const newBal = oldBal - parseFloat(amount);
    await c.query('UPDATE users SET balance=$1 WHERE id=$2', [newBal, userId]);
    const ref = genRef('TX');
    await c.query(
      'INSERT INTO transactions (user_id, type, category, amount, profit, balance_before, balance_after, status, reference, description, metadata) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
      [userId, 'debit', category, amount, profit, oldBal, newBal, 'completed', ref, desc, JSON.stringify(meta)]
    );
    await c.query('COMMIT');
    return { success: true, reference: ref, newBalance: newBal };
  } catch (e) {
    await c.query('ROLLBACK');
    return { success: false, error: e.message };
  } finally {
    c.release();
  }
}

// ===========================================
// MONNIFY VIRTUAL ACCOUNT FUNCTIONS - UPDATED WITH BVN SUPPORT
// ===========================================
let monnifyAccessToken = null;
let monnifyTokenExpiry = 0;

async function getMonnifyToken() {
  // Return cached token if still valid
  if (monnifyAccessToken && Date.now() < monnifyTokenExpiry) {
    return monnifyAccessToken;
  }
  
  if (!MONNIFY_API_KEY || !MONNIFY_SECRET_KEY) {
    throw new Error('Monnify not configured');
  }
  
  const credentials = Buffer.from(`${MONNIFY_API_KEY}:${MONNIFY_SECRET_KEY}`).toString('base64');
  
  try {
    const response = await axios.post(
      `${MONNIFY_BASE_URL}/api/v1/auth/login`,
      {},
      {
        headers: {
          'Authorization': `Basic ${credentials}`,
          'Content-Type': 'application/json'
        }
      }
    );
    
    if (response.data.requestSuccessful) {
      monnifyAccessToken = response.data.responseBody.accessToken;
      // Token expires in 1 hour, refresh at 55 minutes
      monnifyTokenExpiry = Date.now() + (55 * 60 * 1000);
      console.log('✅ Monnify: Access token refreshed');
      return monnifyAccessToken;
    }
    throw new Error('Failed to get Monnify token');
  } catch (e) {
    console.error('Monnify token error:', e.response?.data || e.message);
    throw e;
  }
}

// UPDATED: Now accepts BVN or NIN for live mode
async function createMonnifyVirtualAccount(user, bvn = null, nin = null) {
  const token = await getMonnifyToken();
  const accountRef = `ONETAP-${user.id}-${Date.now()}`;
  const accountName = `${user.first_name} ${user.last_name}`.toUpperCase();
  
  try {
    const requestBody = {
      accountReference: accountRef,
      accountName: accountName,
      currencyCode: 'NGN',
      contractCode: MONNIFY_CONTRACT_CODE,
      customerEmail: user.email,
      customerName: accountName,
      getAllAvailableBanks: true,
      preferredBanks: [] 
    };
    
    // Add BVN or NIN for live environment (required by Monnify Live)
    if (bvn) {
      requestBody.bvn = bvn;
    }
    if (nin) {
      requestBody.nin = nin;
    }
    
    console.log(`🏦 Creating Monnify account with BVN: ${bvn ? 'Yes' : 'No'}, NIN: ${nin ? 'Yes' : 'No'}`);
    console.log(`🏦 Request:`, JSON.stringify({ ...requestBody, bvn: bvn ? '***HIDDEN***' : null, nin: nin ? '***HIDDEN***' : null }));
    
    const response = await axios.post(
      `${MONNIFY_BASE_URL}/api/v2/bank-transfer/reserved-accounts`,
      requestBody,
      {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      }
    );
    
    console.log(`🏦 Monnify Response:`, JSON.stringify(response.data).substring(0, 300));
    
    if (response.data.requestSuccessful) {
      const account = response.data.responseBody.accounts[0];
      return {
        success: true,
        accountNumber: account.accountNumber,
        bankName: account.bankName,
        accountName: account.accountName,
        accountRef: accountRef
      };
    }
    throw new Error(response.data.responseMessage || 'Failed to create account');
  } catch (e) {
    console.error('Monnify create account error:', e.response?.data || e.message);
    throw e;
  }
}

// ===========================================
// MIDDLEWARE - SECURITY & CORS
// ===========================================

// Allowed origins for CORS
const allowedOrigins = [
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:3000',
  'https://onetap-eight.vercel.app',
  'https://www.onetap-eight.vercel.app',
  'https://payengine.uk',
  'https://www.payengine.uk',
  'https://onetapng.com',
  'https://www.onetapng.com',
  process.env.FRONTEND_URL
].filter(Boolean);

app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (mobile apps, Postman, etc)
    if (!origin) return callback(null, true);
    
    if (allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      console.warn(`🚫 CORS blocked origin: ${origin}`);
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
 allowedHeaders: ['Content-Type', 'Authorization', 'x-admin-key', 'x-staff-portal-password'],
  maxAge: 86400 // Cache preflight for 24 hours
}));

// Security headers
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false,
  crossOriginResourcePolicy: { policy: "cross-origin" }
}));

// Additional security headers
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.removeHeader('X-Powered-By');
  next();
});

// Apply general rate limit to all routes
app.use(generalLimiter);

// Monnify webhook needs raw body for signature verification - MUST be before express.json()
app.post('/api/webhook/monnify', express.raw({ type: 'application/json' }), async (req, res) => {
  try {
    const rawBody = req.body.toString('utf8');
    const payload = JSON.parse(rawBody);
    
    console.log('\n🔔 ========== MONNIFY WEBHOOK ==========');
    console.log('Event:', payload.eventType);
    console.log('Data:', JSON.stringify(payload.eventData || {}).substring(0, 300));
    
    // Verify signature
    // Always require a valid signature. (Before, a request with no signature header skipped this check.)
    const signature = String(req.headers['monnify-signature'] || '');
    if (!MONNIFY_SECRET_KEY) {
      console.log('❌ Monnify webhook rejected: MONNIFY_SECRET_KEY is not set');
      return res.status(503).json({ error: 'Webhook not configured' });
    }
    const computedHash = crypto
      .createHmac('sha512', MONNIFY_SECRET_KEY)
      .update(rawBody)
      .digest('hex');
    const sigBuf = Buffer.from(signature, 'utf8');
    const hashBuf = Buffer.from(computedHash, 'utf8');
    if (sigBuf.length !== hashBuf.length || !crypto.timingSafeEqual(sigBuf, hashBuf)) {
      console.log('❌ Monnify webhook rejected: missing or invalid signature');
      return res.status(401).json({ error: 'Invalid signature' });
    }
    console.log('✅ Signature verified');
    
    // Handle successful transaction
    if (payload.eventType === 'SUCCESSFUL_TRANSACTION') {
      const data = payload.eventData;
      const transactionRef = data.transactionReference;
      const amount = parseFloat(data.amountPaid || data.amount);
      const accountRef = data.product?.reference;
      const payerBank = data.paymentSourceInformation?.[0]?.bankName || 'Bank Transfer';
      
      console.log(`💰 Payment: ₦${amount} | Ref: ${transactionRef} | AccRef: ${accountRef}`);
      
      // Check if already processed (prevent duplicates)
      const existing = await pool.query(
        'SELECT id FROM transactions WHERE reference = $1 OR metadata->>\'monnifyRef\' = $1',
        [transactionRef]
      );
      
      if (existing.rows.length > 0) {
        console.log('⚠️ Transaction already processed, skipping');
        return res.json({ success: true, message: 'Already processed' });
      }
      
      // Find user by account reference
      const userResult = await pool.query(
        'SELECT * FROM users WHERE virtual_account_ref = $1',
        [accountRef]
      );
      
      if (!userResult.rows[0]) {
        console.log('❌ User not found for account ref:', accountRef);
        // Still return 200 to prevent Monnify retries
        return res.status(200).json({ error: 'User not found', received: true });
      }
      
      const user = userResult.rows[0];
      console.log(`👤 User found: ${user.email} (ID: ${user.id})`);
      
      // Check for funding bonus
      let bonusAmount = 0;
      let bonusPercent = 0;
      let firstDepositBonus = 0;
      try {
        const systemSettings = await pool.query("SELECT value FROM settings WHERE key = 'system'");
        if (systemSettings.rows.length > 0) {
          const settings = systemSettings.rows[0].value;
          
          // Regular funding bonus (percentage of deposit)
          if (settings.funding_bonus_enabled && settings.funding_bonus_percent > 0) {
            bonusPercent = parseFloat(settings.funding_bonus_percent);
            bonusAmount = amount * (bonusPercent / 100);
            console.log(`🎁 Funding bonus: ${bonusPercent}% = ₦${bonusAmount.toFixed(2)}`);
          }
          
          // First deposit bonus (one-time, requires minimum deposit)
          if (settings.first_deposit_bonus_enabled && !user.first_deposit_bonus_received) {
            const minDeposit = parseFloat(settings.first_deposit_minimum) || 300;
            const bonusAmt = parseFloat(settings.first_deposit_bonus_amount) || 100;
            
            console.log(`🎁 First deposit check: Deposited ₦${amount}, Minimum: ₦${minDeposit}`);
            
            if (amount >= minDeposit) {
              firstDepositBonus = bonusAmt;
              // Mark user as having received first deposit bonus
              await pool.query('UPDATE users SET first_deposit_bonus_received = TRUE WHERE id = $1', [user.id]);
              console.log(`🎁 First Deposit Bonus UNLOCKED! +₦${firstDepositBonus}`);
            } else {
              console.log(`ℹ️ Deposit ₦${amount} below minimum ₦${minDeposit} for first deposit bonus`);
            }
          }
        }
      } catch (e) {
        console.log('⚠️ Could not check funding bonus settings:', e.message);
      }
      
      const totalCredit = amount + bonusAmount + firstDepositBonus;
      
      // Build description
      let description = `Bank Transfer - ${payerBank}`;
      let bonusDescription = [];
      if (bonusAmount > 0) bonusDescription.push(`${bonusPercent}% bonus: +₦${bonusAmount.toFixed(0)}`);
      if (firstDepositBonus > 0) bonusDescription.push(`First deposit bonus: +₦${firstDepositBonus}`);
      if (bonusDescription.length > 0) description += ` (${bonusDescription.join(', ')})`;
      
      // Credit wallet with total amount (original + all bonuses)
      const result = await creditWallet(
        user.id,
        totalCredit,
        'funding',
        description,
        { monnifyRef: transactionRef, paymentMethod: 'bank_transfer', payerBank, originalAmount: amount, bonusAmount, bonusPercent, firstDepositBonus }
      );
      
      if (result.success) {
        const bonusLog = [];
        if (bonusAmount > 0) bonusLog.push(`₦${bonusAmount.toFixed(0)} funding bonus`);
        if (firstDepositBonus > 0) bonusLog.push(`₦${firstDepositBonus} first deposit bonus`);
        console.log(`✅ Wallet credited! Amount: ₦${amount}${bonusLog.length > 0 ? ` + ${bonusLog.join(' + ')}` : ''} = ₦${totalCredit.toFixed(0)} | New balance: ₦${result.newBalance}`);
        return res.json({ success: true, message: 'Wallet credited' });
      } else {
        console.log('❌ Failed to credit wallet:', result.error);
        return res.status(500).json({ error: 'Failed to credit wallet' });
      }
    }
    
    // Handle other events
    console.log('ℹ️ Event received:', payload.eventType);
    res.json({ success: true, message: 'Event received' });
  } catch (e) {
    console.error('❌ Webhook error:', e.message);
    // Return 200 to prevent endless retries from Monnify
    res.status(200).json({ error: 'Processing failed', received: true });
  }
});

// v2 (ledger) Monnify webhook: needs the raw body, so it goes before express.json().
mountV2Webhooks(app, { pool, monnifySecret: MONNIFY_SECRET_KEY });

app.use(express.json({ limit: '10mb' }));
app.set('trust proxy', 1);

// Log all requests
app.use((req, res, next) => {
  console.log(`📨 ${req.method} ${req.path}`);
  next();
});

// Health check endpoint
app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', database: 'connected', time: new Date().toISOString() });
  } catch (e) {
    res.status(500).json({ status: 'error', database: 'disconnected', error: e.message });
  }
});

// Super fast ping - keeps server warm (use with cron-job.org every 5 mins)
app.get('/api/ping', (req, res) => {
  res.json({ pong: Date.now() });
});

// Test endpoint
app.get('/api/test', (req, res) => {
  res.json({ message: 'API is working!', openai: !!OPENAI_API_KEY, kyc: !!KYC_API_KEY });
});

// DEBUG: Test currency conversion - visit /api/debug/currency?amount=10&currency=GBP
app.get('/api/debug/currency', async (req, res) => {
  try {
    const { amount = 10, currency = 'USD' } = req.query;
    const { rates, source } = await getExchangeRates();
    const ngnRate = rates.NGN || 1600;
    const currencyPerUSD = rates[currency.toUpperCase()] || 1;
    
    // Calculate: 1 [CURRENCY] = ngnRate / currencyPerUSD NGN
    // e.g., 1 GBP = 1353 / 0.79 = ₦1,713
    const oneUnitInNGN = currency.toUpperCase() === 'USD' ? ngnRate : (ngnRate / currencyPerUSD);
    const baseNGN = parseFloat(amount) * oneUnitInNGN;
    
    res.json({
      input: { amount: parseFloat(amount), currency: currency.toUpperCase() },
      rates: {
        NGN_per_USD: ngnRate,
        [`${currency.toUpperCase()}_per_USD`]: currencyPerUSD,
        [`NGN_per_${currency.toUpperCase()}`]: oneUnitInNGN.toFixed(2)
      },
      calculation: {
        formula: `${amount} ${currency.toUpperCase()} × ₦${oneUnitInNGN.toFixed(0)} = ₦${Math.round(baseNGN)}`,
        baseNGN: Math.round(baseNGN),
        with3PercentMarkup: Math.ceil(baseNGN * 1.03),
        with5PercentMarkup: Math.ceil(baseNGN * 1.05)
      },
      source
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

const auth = async (req, res, next) => {
  try {
    const token = req.headers.authorization?.replace('Bearer ', '');
    if (!token) return res.status(401).json({ error: 'No token' });
    const decoded = jwt.verify(token, JWT_SECRET);
    const r = await pool.query('SELECT * FROM users WHERE id=$1', [decoded.userId]);
    if (!r.rows[0]) return res.status(401).json({ error: 'User not found' });
    if (r.rows[0].status !== 'active') return res.status(403).json({ error: 'Account blocked' });
    req.user = r.rows[0];
    next();
  } catch (e) {
    return res.status(401).json({ error: 'Invalid token' });
  }
};

const adminAuth = (req, res, next) => {
  const ip = req.ip || req.connection.remoteAddress || 'unknown';
  const now = Date.now();
  
  // 1. CHECK IF IP IS LOCKED OUT FIRST
  const record = adminFailedAttempts.get(ip);
  
  if (record?.lockedUntil && now < record.lockedUntil) {
    const remainingMins = Math.ceil((record.lockedUntil - now) / 60000);
    console.log(`[ADMIN SECURITY] 🔒 Locked IP ${ip} tried to access admin. ${remainingMins} mins remaining.`);
    return res.status(429).json({ 
      error: `IP locked due to too many failed attempts. Try again in ${remainingMins} minutes.`,
      lockedOut: true,
      retryAfter: remainingMins
    });
  }
  
  // 2. Reset if window has passed (and not locked)
  if (record && !record.lockedUntil && now - record.firstAttempt > ADMIN_WINDOW_MS) {
    adminFailedAttempts.delete(ip);
  }
  
  // 3. Check credentials - ONLY ADMIN PASSWORD (not sub-admin)
  const key = req.headers['x-admin-key'];
  
  if (!key || key !== ADMIN_PASSWORD) {
    // Track failed attempt
    const remaining = trackAdminFailure(ip);
    
    console.log(`[ADMIN SECURITY] ❌ Failed admin attempt from IP: ${ip}. Remaining: ${remaining}`);
    
    // Lock out if no attempts remaining
    if (remaining <= 0) {
      const updatedRecord = adminFailedAttempts.get(ip);
      updatedRecord.lockedUntil = Date.now() + ADMIN_LOCKOUT_MS;
      adminFailedAttempts.set(ip, updatedRecord);
      console.log(`[ADMIN SECURITY] 🚫 IP ${ip} NOW LOCKED for 2 hours`);
      
      return res.status(429).json({ 
        error: 'Too many failed attempts. IP locked for 2 hours.',
        lockedOut: true,
        retryAfter: 120
      });
    }
    
    return res.status(401).json({ 
      error: 'Unauthorized',
      remainingAttempts: remaining
    });
  }
  
  // 4. Successful auth - clear any failure records
  clearAdminFailures(ip);
  console.log(`[ADMIN SECURITY] ✅ Authorized FULL ADMIN access from IP: ${ip}`);
  req.isFullAdmin = true;
  next();
};

// Sub-admin can access limited endpoints (also allows full admin)
const subAdminAuth = (req, res, next) => {
  const ip = req.ip || req.connection.remoteAddress || 'unknown';
  const now = Date.now();
  
  // 1. CHECK IF IP IS LOCKED OUT
  const record = adminFailedAttempts.get(ip);
  
  if (record?.lockedUntil && now < record.lockedUntil) {
    const remainingMins = Math.ceil((record.lockedUntil - now) / 60000);
    console.log(`[ADMIN SECURITY] 🔒 Locked IP ${ip} tried subadmin access. ${remainingMins} mins remaining.`);
    return res.status(429).json({ 
      error: `IP locked. Try again in ${remainingMins} minutes.`,
      lockedOut: true,
      retryAfter: remainingMins
    });
  }
  
  // 2. Reset if window passed
  if (record && !record.lockedUntil && now - record.firstAttempt > ADMIN_WINDOW_MS) {
    adminFailedAttempts.delete(ip);
  }
  
  // 3. Check credentials - accepts BOTH admin and sub-admin passwords
  const key = req.headers['x-admin-key'];
  
  if (!key || (key !== ADMIN_PASSWORD && key !== SUB_ADMIN_PASSWORD)) {
    const remaining = trackAdminFailure(ip);
    console.log(`[ADMIN SECURITY] ❌ SubAdmin failed attempt from IP: ${ip}. Remaining: ${remaining}`);
    
    if (remaining <= 0) {
      const updatedRecord = adminFailedAttempts.get(ip);
      updatedRecord.lockedUntil = Date.now() + ADMIN_LOCKOUT_MS;
      adminFailedAttempts.set(ip, updatedRecord);
      console.log(`[ADMIN SECURITY] 🚫 IP ${ip} NOW LOCKED for 2 hours`);
      
      return res.status(429).json({ 
        error: 'Too many failed attempts. IP locked for 2 hours.',
        lockedOut: true
      });
    }
    
    return res.status(401).json({ error: 'Unauthorized', remainingAttempts: remaining });
  }
  
  // 4. Success - determine role
  clearAdminFailures(ip);
  req.isFullAdmin = key === ADMIN_PASSWORD;
  console.log(`[ADMIN SECURITY] ✅ Authorized ${req.isFullAdmin ? 'FULL ADMIN' : 'SUB-ADMIN'} access from IP: ${ip}`);
  next();
};

// Middleware to check maintenance mode
const checkMaintenance = async (req, res, next) => {
  const status = await getSystemStatus();
  if (status.maintenance_mode) {
    return res.status(503).json({ 
      error: 'System is under maintenance. Please try again later.',
      maintenance: true
    });
  }
  next();
};

// Middleware to check if payments are enabled
const checkPayments = async (req, res, next) => {
  const status = await getSystemStatus();
  if (status.payment_enabled === false) {
    return res.status(503).json({ 
      error: 'Payment processing is temporarily disabled.',
      payments_disabled: true
    });
  }
  next();
};

// v2 (ledger): wallet, transfers, admin adjustments and reconciliation, side by side with /api.
mountV2(app, { pool, auth, adminAuth, limiter: transactionLimiter, checkPayments });

// Middleware to check specific service
const checkService = (serviceName) => async (req, res, next) => {
  const status = await getSystemStatus();
  const serviceKey = `${serviceName}_enabled`;
  if (status[serviceKey] === false) {
    return res.status(503).json({ 
      error: `${serviceName.charAt(0).toUpperCase() + serviceName.slice(1)} service is temporarily unavailable.`,
      service_disabled: true
    });
  }
  next();
};

// ===========================================
// PUBLIC SYSTEM STATUS ENDPOINT
// ===========================================
// Frontend can check this to show maintenance messages
app.get('/api/system/status', async (req, res) => {
  try {
    const status = await getSystemStatus();
    res.json({
      maintenance_mode: status.maintenance_mode || false,
      payment_enabled: status.payment_enabled !== false,
      message: status.maintenance_mode ? 'System is under maintenance. Please try again later.' : null
    });
  } catch (e) {
    res.json({ maintenance_mode: false, payment_enabled: true });
  }
});

// FIXED: Public endpoint to get pricing settings for frontend
app.get('/api/settings/pricing', async (_, res) => {
  try {
    const pricing = await getPricing();
    const { rates } = await getExchangeRates();
    
    res.json({ 
      airtime_markup: pricing.airtime_markup || 2,
      data_markup: pricing.data_markup || 2,
      vtu_markup: pricing.airtime_markup || 2, // Backward compatibility
      kyc_profit: pricing.kyc_profit || 50,
      electricity_markup: pricing.electricity_markup || 0,
      cable_markup: pricing.cable_markup || 0,
      education_markup: pricing.education_markup || 0,
      giftcard_markup: pricing.giftcard_markup || 5,
      international_markup: pricing.international_markup || 3,
      betting_markup: pricing.betting_markup || 0,
      usd_to_ngn_rate: rates.NGN || 1600  // Live rate!
    });
  } catch (e) {
    res.json({ 
      airtime_markup: 2, 
      data_markup: 2, 
      vtu_markup: 2, 
      kyc_profit: 50, 
      electricity_markup: 0, 
      cable_markup: 0,
      education_markup: 0,
      giftcard_markup: 5,
      international_markup: 3,
      betting_markup: 0,
      usd_to_ngn_rate: 1600
    });
  }
});

// Get current exchange rates (user-facing)
app.get('/api/settings/exchange-rates', async (_, res) => {
  try {
    const { rates, source, lastUpdate } = await getExchangeRates();
    res.json({ 
      success: true,
      rates: {
        USD: rates.USD || 1,
        NGN: rates.NGN || 1600,
        EUR: rates.EUR || 0.92,
        GBP: rates.GBP || 0.79
      },
      usdToNgn: rates.NGN || 1600,
      source,
      lastUpdate
    });
  } catch (e) {
    res.json({ 
      success: true,
      rates: { USD: 1, NGN: 1600, EUR: 0.92, GBP: 0.79 },
      usdToNgn: 1600,
      source: 'fallback',
      lastUpdate: new Date().toISOString()
    });
  }
});

// ===========================================
// AUTH ROUTES
// ===========================================

// ===========================================
// OTP ENDPOINTS
// ===========================================

// Send OTP (Email Only)
app.post('/api/auth/send-otp', authLimiter, async (req, res) => {
  try {
    const { email } = req.body;
    
    if (!email) {
      return res.status(400).json({ error: 'Email is required' });
    }
    
    const identifier = email.toLowerCase().trim();
    
    // Check if email already registered
    const exists = await pool.query('SELECT id FROM users WHERE email=$1', [identifier]);
    if (exists.rows.length) {
      return res.status(400).json({ error: 'This email is already registered. Please login instead.' });
    }
    
    // Generate OTP
    const otp = generateOTP();
    const expiresAt = Date.now() + 10 * 60 * 1000; // 10 minutes
    
    // Store OTP
    otpStore.set(identifier, { code: otp, expiresAt, verified: false });
    
    console.log(`📨 OTP generated for email: ${identifier} → ${otp}`);
    
    // Send via Resend
    if (!RESEND_API_KEY) {
      console.log('⚠️ RESEND_API_KEY not set, OTP:', otp);
      return res.json({ success: true, message: 'OTP sent to your email', dev_otp: process.env.NODE_ENV === 'development' ? otp : undefined });
    }
    
    try {
      await axios.post('https://api.resend.com/emails', {
        from: FROM_EMAIL,
        to: identifier,
        subject: 'Your OneTap Verification Code',
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
            <div style="background: linear-gradient(135deg, #8B5CF6, #06B6D4); padding: 30px; border-radius: 15px; text-align: center;">
              <h1 style="color: white; margin: 0;">OneTap</h1>
              <p style="color: rgba(255,255,255,0.8); margin: 10px 0 0 0;">Verification Code</p>
            </div>
            <div style="padding: 30px; background: #f9f9f9; border-radius: 0 0 15px 15px;">
              <p style="color: #333; font-size: 16px;">Your verification code is:</p>
              <div style="background: #8B5CF6; color: white; font-size: 32px; font-weight: bold; padding: 20px; border-radius: 10px; text-align: center; letter-spacing: 8px;">
                ${otp}
              </div>
              <p style="color: #666; font-size: 14px; margin-top: 20px;">This code expires in 10 minutes.</p>
              <p style="color: #999; font-size: 12px;">If you didn't request this code, please ignore this email.</p>
            </div>
          </div>
        `
      }, {
        headers: { 'Authorization': `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' }
      });
      
      console.log(`✅ OTP email sent to ${identifier}`);
      res.json({ success: true, message: 'OTP sent to your email' });
    } catch (emailErr) {
      console.error('❌ Email OTP error:', emailErr.response?.data || emailErr.message);
      res.status(500).json({ error: 'Failed to send OTP. Please try again.' });
    }
    
  } catch (e) {
    console.error('❌ Send OTP error:', e.message);
    res.status(500).json({ error: 'Failed to send OTP' });
  }
});

// Verify OTP (Email Only)
app.post('/api/auth/verify-otp', authLimiter, async (req, res) => {
  try {
    const { email, otp } = req.body;
    
    if (!email || !otp) {
      return res.status(400).json({ error: 'Email and OTP are required' });
    }
    
    const identifier = email.toLowerCase().trim();
    const storedOTP = otpStore.get(identifier);
    
    if (!storedOTP) {
      return res.status(400).json({ error: 'OTP expired or not found. Please request a new one.' });
    }
    
    if (storedOTP.expiresAt < Date.now()) {
      otpStore.delete(identifier);
      return res.status(400).json({ error: 'OTP has expired. Please request a new one.' });
    }
    
    if (storedOTP.code !== otp.toString()) {
      return res.status(400).json({ error: 'Invalid OTP. Please check and try again.' });
    }
    
    // Mark as verified
    storedOTP.verified = true;
    otpStore.set(identifier, storedOTP);
    
    console.log(`✅ OTP verified for ${identifier}`);
    res.json({ success: true, message: 'Email verified successfully', verified: true });
    
  } catch (e) {
    console.error('❌ Verify OTP error:', e.message);
    res.status(500).json({ error: 'Verification failed' });
  }
});

// Check if IP restriction is enabled
async function isIPRestrictionEnabled() {
  try {
    const result = await pool.query("SELECT value FROM settings WHERE key = 'system'");
    if (result.rows.length > 0) {
      const settings = result.rows[0].value;
      return settings.ip_restriction_enabled !== false; // Default to true
    }
    return true;
  } catch (e) {
    return true;
  }
}

// ===========================================
// REGISTER (With Email OTP Verification + IP Blocking + Device Fingerprinting)
// ===========================================
app.post('/api/auth/register', authLimiter, async (req, res) => {
  try {
    console.log('📝 Register attempt:', req.body.email);
    const { firstName, lastName, email, phone, password, deviceFingerprint } = req.body;
    
    if (!firstName || !lastName || !email || !phone || !password) {
      console.log('❌ Missing fields');
      return res.status(400).json({ error: 'All fields required' });
    }
    
    // Get system settings for restrictions
    const settings = await getSystemStatus();
    
    // ===========================================
    // IP RESTRICTION CHECK
    // ===========================================
    const clientIP = req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.ip || req.connection?.remoteAddress;
    const ipRestrictionEnabled = settings.ip_restriction_enabled !== false;
    
    console.log('🌐 IP Check:', { clientIP, ipRestrictionEnabled });
    
    if (ipRestrictionEnabled && clientIP) {
      // Check if this IP already registered an account
      const ipCheck = await pool.query(
        'SELECT id, email FROM users WHERE registration_ip = $1',
        [clientIP]
      );
      console.log('🌐 IP Lookup Result:', ipCheck.rows.length, 'accounts found for IP:', clientIP);
      
      if (ipCheck.rows.length > 0) {
        console.log(`🚫 IP ${clientIP} already has account: ${ipCheck.rows[0].email}`);
        return res.status(400).json({ error: 'An account has already been created from this network. Contact support if you need help.' });
      }
    }
    
    // ===========================================
    // DEVICE FINGERPRINT RESTRICTION CHECK
    // ===========================================
    const fingerprintRestrictionEnabled = settings.fingerprint_restriction_enabled !== false;
    
    console.log('📱 Fingerprint Check:', { deviceFingerprint, fingerprintRestrictionEnabled });
    
    if (fingerprintRestrictionEnabled && deviceFingerprint) {
      // Check if this device fingerprint already registered an account
      const fpCheck = await pool.query(
        'SELECT id, email FROM users WHERE device_fingerprint = $1',
        [deviceFingerprint]
      );
      console.log('📱 Fingerprint Lookup Result:', fpCheck.rows.length, 'accounts found for fingerprint:', deviceFingerprint);
      
      if (fpCheck.rows.length > 0) {
        console.log(`🚫 Device ${deviceFingerprint} already has account: ${fpCheck.rows[0].email}`);
        return res.status(400).json({ error: 'An account has already been created from this device. Contact support if you need help.' });
      }
    }
    
    // ===========================================
    // EMAIL OTP VERIFICATION CHECK
    // ===========================================
    const emailKey = email.toLowerCase().trim();
    const storedOTP = otpStore.get(emailKey);
    
    if (!storedOTP || !storedOTP.verified) {
      console.log(`❌ Email OTP not verified for ${emailKey}`);
      return res.status(400).json({ error: 'Please verify your email first', requireOTP: true });
    }
    
    // Check if user exists
    const exists = await pool.query('SELECT id FROM users WHERE email=$1 OR phone=$2', [emailKey, phone.trim()]);
    if (exists.rows.length) {
      console.log('❌ User already exists');
      return res.status(400).json({ error: 'Email or phone already exists' });
    }
    
    // Hash password
    const hash = await bcrypt.hash(password, 12);
    
    // Check welcome bonus settings
    let welcomeBonus = 0;
    try {
      const systemSettings = await pool.query("SELECT value FROM settings WHERE key = 'system'");
      if (systemSettings.rows.length > 0) {
        const settings = systemSettings.rows[0].value;
        if (settings.welcome_bonus_enabled && settings.welcome_bonus_amount > 0) {
          welcomeBonus = parseFloat(settings.welcome_bonus_amount);
          console.log('🎁 Welcome bonus enabled:', welcomeBonus);
        }
      }
    } catch (e) {
      console.log('⚠️ Could not check welcome bonus settings:', e.message);
    }
    
    // Create user (with welcome bonus if applicable + store IP + fingerprint)
    const r = await pool.query(
      'INSERT INTO users (first_name, last_name, email, phone, password_hash, balance, registration_ip, device_fingerprint) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *',
      [firstName.trim(), lastName.trim(), emailKey, phone.trim(), hash, welcomeBonus, clientIP, deviceFingerprint || null]
    );
    
    const u = r.rows[0];
    console.log('🌐 User created with IP:', u.registration_ip, '| Fingerprint:', u.device_fingerprint);
    
    const token = jwt.sign({ userId: u.id }, JWT_SECRET, { expiresIn: '30d' });
    
    await logActivity(u.id, 'register', req);
    
    // Clear used OTP
    otpStore.delete(emailKey);
    
    // If welcome bonus was applied, record the transaction
    if (welcomeBonus > 0) {
      const bonusRef = 'WB' + Date.now() + crypto.randomBytes(3).toString('hex').toUpperCase();
      await pool.query(
        'INSERT INTO transactions (user_id, type, category, amount, description, status, reference, balance_before, balance_after) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)',
        [u.id, 'credit', 'bonus', welcomeBonus, 'Welcome Bonus - New Account', 'completed', bonusRef, 0, welcomeBonus]
      );
      console.log('🎁 Welcome bonus credited:', u.email, '₦' + welcomeBonus);
    }
    
    console.log('✅ User registered:', u.email, '| IP:', clientIP);
    res.json({ 
      token, 
      user: { id: u.id, name: `${u.first_name} ${u.last_name}`, email: u.email, phone: u.phone, balance: parseFloat(u.balance), status: u.status },
      welcomeBonus: welcomeBonus > 0 ? welcomeBonus : undefined
    });
  } catch (e) {
    console.error('❌ Register error:', e.message);
    res.status(500).json({ error: 'Registration failed: ' + e.message });
  }
});

app.post('/api/auth/login', authLimiter, async (req, res) => {
  try {
    console.log('🔐 Login attempt:', req.body.email);
    const { email, password } = req.body;
    
    if (!email || !password) {
      console.log('❌ Missing credentials');
      return res.status(400).json({ error: 'Email and password required' });
    }
    
    // Find user by email or phone
    const r = await pool.query('SELECT * FROM users WHERE email=$1 OR phone=$1', [email.toLowerCase().trim()]);
    
    if (!r.rows[0]) {
      console.log('❌ User not found:', email);
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    
    // Check password
    const valid = await bcrypt.compare(password, r.rows[0].password_hash);
    if (!valid) {
      console.log('❌ Wrong password for:', email);
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    
    // Check status
    if (r.rows[0].status !== 'active') {
      console.log('❌ Account blocked:', email);
      return res.status(403).json({ error: 'Account is blocked. Contact support.' });
    }
    
    const u = r.rows[0];
    const token = jwt.sign({ userId: u.id }, JWT_SECRET, { expiresIn: '30d' });
    
    await logActivity(u.id, 'login', req);
    
    console.log('✅ Login successful:', u.email);
    res.json({ token, user: { id: u.id, name: `${u.first_name} ${u.last_name}`, email: u.email, phone: u.phone, balance: parseFloat(u.balance), status: u.status } });
  } catch (e) {
    console.error('❌ Login error:', e.message);
    res.status(500).json({ error: 'Login failed: ' + e.message });
  }
});

// Biometric login - trusts device credential
app.post('/api/auth/biometric-login', authLimiter, async (req, res) => {
  try {
    const { email } = req.body;
    
    if (!email) {
      return res.status(400).json({ error: 'Email required' });
    }
    
    console.log('🔐 Biometric login attempt:', email);
    
    // Find user by email
    const r = await pool.query('SELECT * FROM users WHERE email=$1', [email.toLowerCase().trim()]);
    
    if (!r.rows[0]) {
      console.log('❌ Biometric user not found:', email);
      return res.status(401).json({ error: 'User not found' });
    }
    
    // Check status
    if (r.rows[0].status !== 'active') {
      console.log('❌ Account blocked:', email);
      return res.status(403).json({ error: 'Account is blocked. Contact support.' });
    }
    
    const u = r.rows[0];
    const token = jwt.sign({ userId: u.id }, JWT_SECRET, { expiresIn: '30d' });
    
    await logActivity(u.id, 'biometric_login', req);
    
    console.log('✅ Biometric login successful:', u.email);
    res.json({ 
      token, 
      user: { 
        id: u.id, 
        name: `${u.first_name} ${u.last_name}`, 
        first_name: u.first_name,
        last_name: u.last_name,
        email: u.email, 
        phone: u.phone, 
        balance: parseFloat(u.balance), 
        status: u.status 
      } 
    });
  } catch (e) {
    console.error('❌ Biometric login error:', e.message);
    res.status(500).json({ error: 'Biometric login failed' });
  }
});

app.get('/api/auth/me', auth, (req, res) => {
  const u = req.user;
  res.json({ user: { id: u.id, name: `${u.first_name} ${u.last_name}`, first_name: u.first_name, last_name: u.last_name, email: u.email, phone: u.phone, balance: parseFloat(u.balance), status: u.status, created_at: u.created_at } });
});

// ===========================================
// PASSWORD RESET WITH SUPABASE MAGIC LINK
// ===========================================
app.post('/api/auth/forgot-password', authLimiter, otpLimiter, async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ error: 'Email required' });
    
    // Check if user exists in our database
    const r = await pool.query('SELECT * FROM users WHERE email=$1', [email.toLowerCase()]);
    if (!r.rows[0]) {
      // Don't reveal if email exists or not for security
      return res.json({ success: true, message: 'If this email is registered, you will receive a reset code' });
    }
    
    // Generate OTP and save to database
    const otp = genOTP();
    const expires = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes
    await pool.query('UPDATE users SET reset_otp=$1, reset_expires=$2 WHERE id=$3', [otp, expires, r.rows[0].id]);
    
    const userName = r.rows[0].first_name || 'User';
    
    // Send email via Resend
    if (RESEND_API_KEY) {
      try {
        const emailHtml = `
          <!DOCTYPE html>
          <html>
          <head>
            <meta charset="utf-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
          </head>
          <body style="margin: 0; padding: 0; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #0a0a0f;">
            <div style="max-width: 500px; margin: 0 auto; padding: 40px 20px;">
              <div style="text-align: center; margin-bottom: 40px;">
                <div style="width: 70px; height: 70px; background: linear-gradient(135deg, #8B5CF6, #06B6D4); border-radius: 20px; margin: 0 auto 20px; display: flex; align-items: center; justify-content: center;">
                  <span style="color: white; font-size: 32px; font-weight: bold;">⚡</span>
                </div>
                <h1 style="color: #F8FAFC; font-size: 28px; margin: 0;">OneTap</h1>
                <p style="color: rgba(248, 250, 252, 0.5); font-size: 12px; letter-spacing: 2px; margin-top: 5px;">by CHIVERA</p>
              </div>
              
              <div style="background: rgba(255, 255, 255, 0.05); border: 1px solid rgba(139, 92, 246, 0.2); border-radius: 20px; padding: 30px; text-align: center;">
                <h2 style="color: #F8FAFC; font-size: 22px; margin: 0 0 10px;">Password Reset</h2>
                <p style="color: rgba(248, 250, 252, 0.7); font-size: 15px; margin: 0 0 30px;">
                  Hi ${userName}, use the code below to reset your password.
                </p>
                
                <div style="background: linear-gradient(135deg, #8B5CF6, #06B6D4); border-radius: 16px; padding: 25px; margin-bottom: 25px;">
                  <p style="color: rgba(255,255,255,0.8); font-size: 12px; margin: 0 0 10px; text-transform: uppercase; letter-spacing: 2px;">Your Code</p>
                  <p style="color: white; font-size: 42px; font-weight: 800; letter-spacing: 10px; margin: 0;">${otp}</p>
                </div>
                
                <p style="color: rgba(248, 250, 252, 0.5); font-size: 13px; margin: 0;">
                  This code expires in <strong style="color: #F59E0B;">15 minutes</strong>
                </p>
              </div>
              
              <div style="text-align: center; margin-top: 30px;">
                <p style="color: rgba(248, 250, 252, 0.4); font-size: 12px; margin: 0;">
                  If you didn't request this, please ignore this email.
                </p>
                <p style="color: rgba(248, 250, 252, 0.3); font-size: 11px; margin-top: 20px;">
                  © ${new Date().getFullYear()} OneTap by CHIVERA. All rights reserved.
                </p>
              </div>
            </div>
          </body>
          </html>
        `;
        
        await axios.post('https://api.resend.com/emails', {
          from: FROM_EMAIL,
          to: email.toLowerCase(),
          subject: `${otp} is your OneTap password reset code`,
          html: emailHtml
        }, {
          headers: {
            'Authorization': `Bearer ${RESEND_API_KEY}`,
            'Content-Type': 'application/json'
          }
        });
        
        console.log(`📧 Password reset email sent to ${email}`);
        res.json({ success: true, message: 'Reset code sent to your email' });
        
      } catch (emailErr) {
        console.error('Email send error:', emailErr.response?.data || emailErr.message);
        // Fall back to console if email fails
        console.log(`\n🔐 PASSWORD RESET OTP for ${email}: ${otp}\n`);
        res.json({ success: true, message: 'Reset code sent! Check your email.' });
      }
    } else {
      // No email configured - show in console
      console.log(`\n🔐 ========================================`);
      console.log(`🔐 PASSWORD RESET OTP for ${email}`);
      console.log(`🔐 Code: ${otp}`);
      console.log(`🔐 Expires in 15 minutes`);
      console.log(`🔐 ========================================\n`);
      res.json({ success: true, message: 'Reset code sent! Check your email.' });
    }
  } catch (e) {
    console.error('❌ Forgot password error:', e.message);
    console.error('Full error:', e);
    res.status(500).json({ error: 'Failed to process request: ' + e.message });
  }
});

// Verify OTP (fallback when Supabase not available)
app.post('/api/auth/verify-otp', authLimiter, async (req, res) => {
  try {
    const { email, otp } = req.body;
    if (!email || !otp) return res.status(400).json({ error: 'Email and OTP required' });
    const r = await pool.query('SELECT * FROM users WHERE email=$1 AND reset_otp=$2 AND reset_expires > NOW()', [email.toLowerCase(), otp]);
    if (!r.rows[0]) return res.status(400).json({ error: 'Invalid or expired OTP' });
    res.json({ success: true, valid: true });
  } catch (e) {
    res.status(500).json({ error: 'Verification failed' });
  }
});

// Reset password - OTP verification
app.post('/api/auth/reset-password', authLimiter, async (req, res) => {
  try {
    const { email, otp, newPassword } = req.body;
    
    if (!newPassword || newPassword.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }
    if (!email || !otp) {
      return res.status(400).json({ error: 'Email and OTP required' });
    }
    
    const userEmail = email.toLowerCase();
    
    // Verify OTP
    const r = await pool.query(
      'SELECT * FROM users WHERE email=$1 AND reset_otp=$2 AND reset_expires > NOW()', 
      [userEmail, otp]
    );
    
    if (!r.rows[0]) {
      return res.status(400).json({ error: 'Invalid or expired code. Please request a new one.' });
    }
    
    // Update password
    const hash = await bcrypt.hash(newPassword, 12);
    await pool.query(
      'UPDATE users SET password_hash=$1, reset_otp=NULL, reset_expires=NULL WHERE id=$2', 
      [hash, r.rows[0].id]
    );
    
    console.log(`✅ Password reset successful for: ${userEmail}`);
    res.json({ success: true, message: 'Password reset successful' });
  } catch (e) {
    console.error('Reset password error:', e);
    res.status(500).json({ error: 'Reset failed' });
  }
});

// Delete Account
app.delete('/api/auth/delete-account', auth, async (req, res) => {
  try {
    const { password } = req.body;
    if (!password) return res.status(400).json({ error: 'Password required' });
    
    // Verify password
    const valid = await bcrypt.compare(password, req.user.password_hash);
    if (!valid) return res.status(400).json({ error: 'Incorrect password' });
    
    const userId = req.user.id;
    const email = req.user.email;
    
    // Delete user data (transactions, logs, kyc records, then user)
    await pool.query('DELETE FROM transactions WHERE user_id=$1', [userId]);
    await pool.query('DELETE FROM activity_logs WHERE user_id=$1', [userId]);
    await pool.query('DELETE FROM kyc_records WHERE user_id=$1', [userId]);
    await pool.query('DELETE FROM users WHERE id=$1', [userId]);
    
    console.log(`🗑️ Account deleted: ${email}`);
    res.json({ success: true, message: 'Account deleted successfully' });
  } catch (e) {
    console.error('Delete account error:', e);
    res.status(500).json({ error: 'Failed to delete account' });
  }
});

// ===========================================
// WALLET
// ===========================================
app.get('/api/wallet/balance', auth, (req, res) => {
  res.json({ balance: parseFloat(req.user.balance) });
});

app.get('/api/wallet/transactions', auth, async (req, res) => {
  try {
    const r = await pool.query('SELECT * FROM transactions WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50', [req.user.id]);
    res.json({ transactions: r.rows });
  } catch (e) {
    res.json({ transactions: [] });
  }
});

app.post('/api/wallet/fund/test', auth, async (req, res) => {
  // Disabled: this credited real money to any signed-in user's wallet.
  return res.status(410).json({ error: 'Not available' });
  try {
    const { amount } = req.body;
    console.log(`💰 Test funding request: ₦${amount} for user ${req.user.id}`);
    
    if (!amount || isNaN(amount) || amount < 100) {
      return res.status(400).json({ error: 'Minimum amount is ₦100' });
    }
    if (amount > 100000) {
      return res.status(400).json({ error: 'Maximum test amount is ₦100,000' });
    }
    
    const fundAmount = parseFloat(amount);
    
    // Check for funding bonus
    let bonusAmount = 0;
    let bonusPercent = 0;
    try {
      console.log('🔍 Checking funding bonus settings...');
      const systemSettings = await pool.query("SELECT value FROM settings WHERE key = 'system'");
      console.log('🔍 Settings query result:', systemSettings.rows.length, 'rows');
      
      if (systemSettings.rows.length > 0) {
        const settings = systemSettings.rows[0].value;
        console.log('🔍 Settings found:', JSON.stringify(settings));
        console.log('🔍 funding_bonus_enabled:', settings.funding_bonus_enabled);
        console.log('🔍 funding_bonus_percent:', settings.funding_bonus_percent);
        
        if (settings.funding_bonus_enabled && settings.funding_bonus_percent > 0) {
          bonusPercent = parseFloat(settings.funding_bonus_percent);
          bonusAmount = fundAmount * (bonusPercent / 100);
          console.log(`🎁 Funding bonus: ${bonusPercent}% = ₦${bonusAmount.toFixed(2)}`);
        } else {
          console.log('🔍 Bonus not applied - enabled:', settings.funding_bonus_enabled, 'percent:', settings.funding_bonus_percent);
        }
      } else {
        console.log('🔍 No system settings found in database');
      }
    } catch (e) {
      console.log('⚠️ Could not check funding bonus settings:', e.message);
    }
    
    const totalCredit = fundAmount + bonusAmount;
    console.log(`💰 Total to credit: ₦${fundAmount} + ₦${bonusAmount} = ₦${totalCredit}`);
    
    const result = await creditWallet(
      req.user.id, 
      totalCredit, 
      'funding', 
      bonusAmount > 0 
        ? `Test wallet funding - ₦${fundAmount} (includes ${bonusPercent}% bonus: +₦${bonusAmount.toFixed(0)})`
        : `Test wallet funding - ₦${fundAmount}`,
      { originalAmount: fundAmount, bonusAmount, bonusPercent }
    );
    
    if (!result.success) {
      console.log('💰 Funding failed:', result.error);
      return res.status(400).json({ error: result.error });
    }
    
    await logActivity(req.user.id, 'test_fund', req, { amount: fundAmount, bonus: bonusAmount });
    
    console.log(`💰 Funded ₦${fundAmount}${bonusAmount > 0 ? ` + ₦${bonusAmount.toFixed(0)} bonus` : ''} = ₦${totalCredit.toFixed(0)} → New balance: ₦${result.newBalance}`);
    res.json({ 
      success: true, 
      message: bonusAmount > 0 
        ? `₦${fundAmount.toLocaleString()} + ₦${bonusAmount.toFixed(0)} bonus added to your wallet!`
        : `₦${fundAmount.toLocaleString()} added to your wallet!`, 
      reference: result.reference, 
      newBalance: result.newBalance,
      bonus: bonusAmount > 0 ? { percent: bonusPercent, amount: bonusAmount } : undefined
    });
  } catch (e) {
    console.error('💰 Fund error:', e.message);
    res.status(500).json({ error: 'Funding failed: ' + e.message });
  }
});

// ===========================================
// MONNIFY VIRTUAL ACCOUNT ROUTES - UPDATED WITH BVN
// ===========================================

// GET - Check if user has virtual account (returns requiresBvn flag for live mode)
app.get('/api/wallet/virtual-account', auth, async (req, res) => {
  try {
    const user = req.user;
    
    // Check if user already has a virtual account
    if (user.virtual_account_number) {
      return res.json({
        success: true,
        hasAccount: true,
        accountNumber: user.virtual_account_number,
        bankName: user.virtual_account_bank,
        accountName: user.virtual_account_name
      });
    }
    
    // Check if Monnify is configured
    if (!MONNIFY_API_KEY || !MONNIFY_SECRET_KEY || !MONNIFY_CONTRACT_CODE) {
      return res.json({
        success: false,
        hasAccount: false,
        error: 'Virtual account service not configured'
      });
    }
    
    // Check if live mode (requires BVN)
    const isLiveMode = MONNIFY_BASE_URL.includes('api.monnify.com');
    
    res.json({
      success: false,
      hasAccount: false,
      requiresBvn: isLiveMode
    });
  } catch (e) {
    console.error('Virtual account check error:', e.message);
    res.status(500).json({ success: false, error: 'Failed to check account status' });
  }
});

// POST - Create virtual account with BVN or NIN (for live mode)
app.post('/api/wallet/virtual-account', auth, checkMaintenance, checkPayments, async (req, res) => {
  try {
    const user = req.user;
    const { bvn, nin } = req.body;
    
    // Check if user already has a virtual account
    if (user.virtual_account_number) {
      return res.json({
        success: true,
        hasAccount: true,
        accountNumber: user.virtual_account_number,
        bankName: user.virtual_account_bank,
        accountName: user.virtual_account_name
      });
    }
    
    // Check if Monnify is configured
    if (!MONNIFY_API_KEY || !MONNIFY_SECRET_KEY || !MONNIFY_CONTRACT_CODE) {
      return res.json({
        success: false,
        hasAccount: false,
        error: 'Virtual account service not configured'
      });
    }
    
    // Check if BVN or NIN is required (live mode)
    const isLiveMode = MONNIFY_BASE_URL.includes('api.monnify.com');
    if (isLiveMode && !bvn && !nin) {
      return res.json({
        success: false,
        hasAccount: false,
        requiresBvn: true,
        error: 'BVN or NIN is required to create your account'
      });
    }
    
    // Validate BVN format (11 digits)
    if (bvn && !/^\d{11}$/.test(bvn)) {
      return res.status(400).json({
        success: false,
        error: 'BVN must be 11 digits'
      });
    }
    
    // Validate NIN format (11 digits)
    if (nin && !/^\d{11}$/.test(nin)) {
      return res.status(400).json({
        success: false,
        error: 'NIN must be 11 digits'
      });
    }
    
    // Create new virtual account with BVN or NIN
    console.log(`🏦 Creating virtual account for user ${user.id} (${user.email}) with ${bvn ? 'BVN' : 'NIN'}`);
    const account = await createMonnifyVirtualAccount(user, bvn, nin);
    
    // Save to database
    await pool.query(
      `UPDATE users SET 
        virtual_account_number = $1, 
        virtual_account_bank = $2, 
        virtual_account_name = $3, 
        virtual_account_ref = $4 
       WHERE id = $5`,
      [account.accountNumber, account.bankName, account.accountName, account.accountRef, user.id]
    );
    
    console.log(`🏦 Virtual account created: ${account.accountNumber} (${account.bankName})`);
    
    await logActivity(user.id, 'virtual_account_created', req, { bank: account.bankName });
    
    res.json({
      success: true,
      hasAccount: true,
      accountNumber: account.accountNumber,
      bankName: account.bankName,
      accountName: account.accountName
    });
  } catch (e) {
    console.error('Virtual account error:', e.response?.data || e.message);
    res.status(500).json({
      success: false,
      error: e.response?.data?.responseMessage || 'Failed to create virtual account. Please verify your BVN/NIN and try again.'
    });
  }
});

// Get recent deposits (funding transactions)
app.get('/api/wallet/deposits', auth, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT * FROM transactions 
       WHERE user_id = $1 AND category = 'funding' 
       ORDER BY created_at DESC LIMIT 10`,
      [req.user.id]
    );
    res.json({ deposits: result.rows });
  } catch (e) {
    res.json({ deposits: [] });
  }
});

// Test webhook endpoint (for verifying your setup works) - REMOVE IN PRODUCTION
app.post('/api/webhook/monnify/test', auth, async (req, res) => {
  // Disabled: this credited real money (no limit) to any signed-in user's wallet.
  return res.status(410).json({ error: 'Not available' });
  try {
    const { amount } = req.body;
    const testAmount = parseFloat(amount) || 100;
    
    console.log(`\n🧪 TEST WEBHOOK: Simulating ₦${testAmount} deposit for user ${req.user.id}`);
    
    // Check for funding bonus
    let bonusAmount = 0;
    let bonusPercent = 0;
    try {
      const systemSettings = await pool.query("SELECT value FROM settings WHERE key = 'system'");
      if (systemSettings.rows.length > 0) {
        const settings = systemSettings.rows[0].value;
        if (settings.funding_bonus_enabled && settings.funding_bonus_percent > 0) {
          bonusPercent = parseFloat(settings.funding_bonus_percent);
          bonusAmount = testAmount * (bonusPercent / 100);
          console.log(`🎁 Funding bonus: ${bonusPercent}% = ₦${bonusAmount.toFixed(2)}`);
        }
      }
    } catch (e) {
      console.log('⚠️ Could not check funding bonus settings:', e.message);
    }
    
    const totalCredit = testAmount + bonusAmount;
    
    const result = await creditWallet(
      req.user.id,
      totalCredit,
      'funding',
      bonusAmount > 0 
        ? `Test Bank Transfer - Webhook Test (includes ${bonusPercent}% bonus: +₦${bonusAmount.toFixed(0)})`
        : 'Test Bank Transfer - Webhook Test',
      { monnifyRef: `TEST-${Date.now()}`, paymentMethod: 'test', originalAmount: testAmount, bonusAmount, bonusPercent }
    );
    
    if (result.success) {
      console.log(`🧪 Test successful! Amount: ₦${testAmount}${bonusAmount > 0 ? ` + ₦${bonusAmount.toFixed(0)} bonus` : ''} = ₦${totalCredit.toFixed(0)} | New balance: ₦${result.newBalance}`);
      res.json({ 
        success: true, 
        message: bonusAmount > 0 
          ? `Test deposit of ₦${testAmount} + ₦${bonusAmount.toFixed(0)} bonus successful`
          : `Test deposit of ₦${testAmount} successful`, 
        newBalance: result.newBalance,
        bonus: bonusAmount > 0 ? { percent: bonusPercent, amount: bonusAmount } : undefined
      });
    } else {
      res.status(400).json({ error: result.error });
    }
  } catch (e) {
    res.status(500).json({ error: 'Test failed: ' + e.message });
  }
});

// Check Monnify configuration status
app.get('/api/wallet/monnify-status', auth, async (req, res) => {
  try {
    const configured = !!(MONNIFY_API_KEY && MONNIFY_SECRET_KEY && MONNIFY_CONTRACT_CODE);
    const user = req.user;
    
    let tokenValid = false;
    if (configured) {
      try {
        await getMonnifyToken();
        tokenValid = true;
      } catch (e) {
        tokenValid = false;
      }
    }
    
    res.json({
      configured,
      tokenValid,
      baseUrl: MONNIFY_BASE_URL,
      isProduction: MONNIFY_BASE_URL.includes('api.monnify.com'),
      userHasAccount: !!user.virtual_account_number,
      account: user.virtual_account_number ? {
        number: user.virtual_account_number,
        bank: user.virtual_account_bank,
        name: user.virtual_account_name
      } : null
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ===========================================
// VTU DATA - DancityNG API Integration
// ===========================================
const VTU_API_URL = 'https://dancityng.com/api';
const VTU_API_KEY = process.env.VTU_API_KEY || process.env.DANCITY_API_KEY;

if (VTU_API_KEY) {
  console.log('✅ VTU API: DancityNG configured');
} else {
  console.log('⚠️ VTU API: Not configured (add VTU_API_KEY to .env)');
}

const NETWORKS = [
  { id: 1, name: 'MTN', code: 'mtn', color: '#FFCC00' },
  { id: 2, name: 'GLO', code: 'glo', color: '#50B651' },
  { id: 3, name: '9mobile', code: '9mobile', color: '#006E53' },
  { id: 4, name: 'Airtel', code: 'airtel', color: '#FF0000' }
];

// ===========================================
// DATA PLANS - Updated: MTN only SME2 + Awoof (tested working)
// ===========================================
const DATA_PLANS = {
  1: [ // MTN - Only SME2 and Awoof Data (TESTED & WORKING)
    // SME2 Plans - WORKING ✅
    { id: 'mtn-sme2-1gb', planId: 306, name: '1GB SME2', size: '1GB', price: 650, validity: '30 Days', type: 'SME2' },
    { id: 'mtn-sme2-2gb', planId: 267, name: '2GB SME2', size: '2GB', price: 1200, validity: '30 Days', type: 'SME2' },
    { id: 'mtn-sme2-3gb', planId: 268, name: '3GB SME2', size: '3GB', price: 1600, validity: '30 Days', type: 'SME2' },
    { id: 'mtn-sme2-5gb', planId: 269, name: '5GB SME2', size: '5GB', price: 2500, validity: '30 Days', type: 'SME2' },
    
    // Awoof Data Plans - WORKING ✅
    { id: 'mtn-awoof-1gb', planId: 290, name: '1GB Awoof', size: '1GB', price: 500, validity: '1 Day', type: 'Awoof Data' },
    { id: 'mtn-awoof-3.2gb', planId: 292, name: '3.2GB Awoof', size: '3.2GB', price: 1000, validity: '2 Days', type: 'Awoof Data' },
    { id: 'mtn-awoof-6gb', planId: 293, name: '6GB Awoof', size: '6GB', price: 2500, validity: '7 Days', type: 'Awoof Data' },
    { id: 'mtn-awoof-11gb', planId: 284, name: '11GB Awoof', size: '11GB', price: 3500, validity: '7 Days', type: 'Awoof Data' },
  ],
  
  2: [ // GLO - 11 Plans
    // Corporate Gifting Plans
    { id: 'glo-cg-200mb', planId: 243, name: '200MB CG', size: '200MB', price: 88, validity: '30 Days', type: 'Corporate Gifting' },
    { id: 'glo-cg-500mb', planId: 244, name: '500MB CG', size: '500MB', price: 220, validity: '30 Days', type: 'Corporate Gifting' },
    { id: 'glo-cg-1gb', planId: 245, name: '1GB CG', size: '1GB', price: 440, validity: '30 Days', type: 'Corporate Gifting' },
    { id: 'glo-cg-2gb', planId: 246, name: '2GB CG', size: '2GB', price: 880, validity: '30 Days', type: 'Corporate Gifting' },
    { id: 'glo-cg-3gb', planId: 247, name: '3GB CG', size: '3GB', price: 1320, validity: '30 Days', type: 'Corporate Gifting' },
    { id: 'glo-cg-5gb', planId: 248, name: '5GB CG', size: '5GB', price: 2200, validity: '30 Days', type: 'Corporate Gifting' },
    { id: 'glo-cg-10gb', planId: 249, name: '10GB CG', size: '10GB', price: 4400, validity: '30 Days', type: 'Corporate Gifting' },
    
    // Gifting (Awoof) Plans
    { id: 'glo-awoof-750mb', planId: 286, name: '750MB Awoof', size: '750MB', price: 200, validity: '1 Day', type: 'Gifting (Awoof)' },
    { id: 'glo-awoof-1.5gb', planId: 287, name: '1.5GB Awoof', size: '1.5GB', price: 300, validity: '1 Day', type: 'Gifting (Awoof)' },
    { id: 'glo-awoof-2.5gb', planId: 288, name: '2.5GB Awoof', size: '2.5GB', price: 500, validity: '2 Days', type: 'Gifting (Awoof)' },
    { id: 'glo-awoof-10gb', planId: 289, name: '10GB Awoof', size: '10GB', price: 2000, validity: '7 Days', type: 'Gifting (Awoof)' },
  ],
  
  3: [ // 9MOBILE - 6 Plans
    // SME Plans
    { id: '9mobile-sme-500mb', planId: 231, name: '500MB SME', size: '500MB', price: 250, validity: '30 Days', type: 'SME' },
    { id: '9mobile-sme-1gb', planId: 234, name: '1GB SME', size: '1GB', price: 500, validity: '30 Days', type: 'SME' },
    { id: '9mobile-sme-2gb', planId: 232, name: '2GB SME', size: '2GB', price: 1000, validity: '30 Days', type: 'SME' },
    { id: '9mobile-sme-3gb', planId: 185, name: '3GB SME', size: '3GB', price: 1500, validity: '30 Days', type: 'SME' },
    { id: '9mobile-sme-5gb', planId: 230, name: '5GB SME', size: '5GB', price: 2500, validity: '30 Days', type: 'SME' },
    { id: '9mobile-sme-11gb', planId: 260, name: '11GB SME', size: '11GB', price: 5500, validity: '30 Days', type: 'SME' },
  ],
  
  4: [ // AIRTEL - 9 Plans (with warning notes)
    // Corporate Gifting Plans
    { id: 'airtel-cg-150mb', planId: 218, name: '150MB CG', size: '150MB', price: 70, validity: '1 Day', type: 'Corporate Gifting', note: "Don't buy if owing" },
    { id: 'airtel-cg-300mb', planId: 219, name: '300MB CG', size: '300MB', price: 130, validity: '2 Days', type: 'Corporate Gifting', note: "Don't buy if owing" },
    { id: 'airtel-cg-600mb', planId: 215, name: '600MB CG', size: '600MB', price: 250, validity: '2 Days', type: 'Corporate Gifting', note: "Don't buy if owing" },
    { id: 'airtel-cg-1gb-social', planId: 214, name: '1GB Social', size: '1GB', price: 370, validity: '2 Days', type: 'Corporate Gifting', note: 'Social Bundle' },
    { id: 'airtel-cg-1gb-weekly', planId: 216, name: '1GB Weekly', size: '1GB', price: 800, validity: '7 Days', type: 'Corporate Gifting', note: "Don't buy if owing" },
    { id: 'airtel-cg-3.5gb', planId: 217, name: '3.5GB CG', size: '3.5GB', price: 1500, validity: '7 Days', type: 'Corporate Gifting', note: "Don't buy if owing" },
    { id: 'airtel-cg-4gb', planId: 242, name: '4GB CG', size: '4GB', price: 2500, validity: '30 Days', type: 'Corporate Gifting' },
    { id: 'airtel-cg-10gb', planId: 237, name: '10GB CG', size: '10GB', price: 3300, validity: '30 Days', type: 'Corporate Gifting', note: "Don't buy if owing" },
    { id: 'airtel-cg-20gb', planId: 241, name: '20GB CG', size: '20GB', price: 18000, validity: '30 Days', type: 'Corporate Gifting' },
  ]
};

// DancityNG Disco IDs for Electricity
const DISCOS = [
  { id: 1, name: 'Ikeja Electric', code: 'ikeja' },
  { id: 2, name: 'Eko Electric', code: 'eko' },
  { id: 3, name: 'Abuja Electric', code: 'abuja' },
  { id: 4, name: 'Kano Electric', code: 'kano' },
  { id: 5, name: 'Enugu Electric', code: 'enugu' },
  { id: 6, name: 'Port Harcourt Electric', code: 'portharcourt' },
  { id: 8, name: 'Kaduna Electric', code: 'kaduna' },
  { id: 9, name: 'Jos Electric', code: 'jos' },
  { id: 10, name: 'Benin Electric', code: 'benin' },
  { id: 11, name: 'Yola Electric', code: 'yola' },
  { id: 12, name: 'Ibadan Electric', code: 'ibadan' }
];

// DancityNG Cable Providers
const CABLE_PROVIDERS = [
  { id: 1, name: 'GOtv', code: 'gotv' },
  { id: 2, name: 'DStv', code: 'dstv' },
  { id: 3, name: 'Startimes', code: 'startimes' }
];

// DancityNG Cable Plans with their actual plan IDs
const CABLE_PLANS = {
  1: [ // GOtv
    { id: 'gotv-smallie', planId: 34, name: 'GOtv Smallie', price: 1900 },
    { id: 'gotv-jinja', planId: 16, name: 'GOtv Jinja', price: 3900 },
    { id: 'gotv-jolli', planId: 17, name: 'GOtv Jolli', price: 5800 },
    { id: 'gotv-max', planId: 2, name: 'GOtv Max', price: 8500 },
    { id: 'gotv-supa', planId: 47, name: 'GOtv Supa', price: 11400 }
  ],
  2: [ // DStv
    { id: 'dstv-padi', planId: 20, name: 'DStv Padi', price: 4400 },
    { id: 'dstv-yanga', planId: 6, name: 'DStv Yanga', price: 6000 },
    { id: 'dstv-confam', planId: 19, name: 'DStv Confam', price: 11000 },
    { id: 'dstv-compact', planId: 7, name: 'DStv Compact', price: 19000 },
    { id: 'dstv-compact-plus', planId: 8, name: 'DStv Compact Plus', price: 30000 },
    { id: 'dstv-premium', planId: 9, name: 'DStv Premium', price: 44500 }
  ],
  3: [ // Startimes
    { id: 'star-nova', planId: 14, name: 'Nova', price: 1900 },
    { id: 'star-basic', planId: 12, name: 'Basic', price: 3700 },
    { id: 'star-smart', planId: 13, name: 'Smart', price: 4700 },
    { id: 'star-classic', planId: 11, name: 'Classic', price: 5500 },
    { id: 'star-super', planId: 15, name: 'Super', price: 9000 }
  ]
};

// ===========================================
// VTU AFRICA EDUCATION PINS - WAEC, JAMB, NECO, NABTEB
// ===========================================
const VTUAFRICA_API_KEY = process.env.VTUAFRICA_API_KEY;
const VTUAFRICA_BASE_URL = 'https://vtuafrica.com.ng/portal/api';

// VTU Africa Education Service IDs
const EDUCATION_PROVIDERS = [
  { id: 1, name: 'WAEC', code: 'waec', serviceID: 'waec', description: 'West African Examinations Council', logo: '🎓' },
  { id: 2, name: 'JAMB', code: 'jamb', serviceID: 'jamb', description: 'Joint Admissions and Matriculation Board', logo: '📚' },
  { id: 3, name: 'NECO', code: 'neco', serviceID: 'neco', description: 'National Examinations Council', logo: '📝' },
  { id: 4, name: 'NABTEB', code: 'nabteb', serviceID: 'nabteb', description: 'National Business and Technical Examinations Board', logo: '🏫' }
];

// VTU Africa Education Products
// product_code: 1 = Result Checker, 2 = Registration (for JAMB: 1 = UTME, 2 = Direct Entry)
const EDUCATION_PINS = {
  1: [ // WAEC
    { 
      id: 'waec-result', 
      productCode: '1', 
      name: 'WAEC Result Checker PIN', 
      price: 3500, // VTU Africa price
      description: 'Check your WAEC results online',
      serviceID: 'waec'
    },
  ],
  2: [ // JAMB
    { 
      id: 'jamb-utme', 
      productCode: '1', 
      name: 'JAMB UTME ePIN', 
      price: 5500, 
      description: 'JAMB UTME Registration ePIN',
      serviceID: 'jamb',
      requiresProfile: true
    },
    { 
      id: 'jamb-de', 
      productCode: '2', 
      name: 'JAMB Direct Entry ePIN', 
      price: 5500, 
      description: 'JAMB Direct Entry Registration ePIN',
      serviceID: 'jamb',
      requiresProfile: true
    },
  ],
  3: [ // NECO
    { 
      id: 'neco-result', 
      productCode: '1', 
      name: 'NECO Result Checker PIN', 
      price: 1000, 
      description: 'Check your NECO results online',
      serviceID: 'neco'
    },
  ],
  4: [ // NABTEB
    { 
      id: 'nabteb-result', 
      productCode: '1', 
      name: 'NABTEB Result Checker PIN', 
      price: 800, 
      description: 'Check your NABTEB results online',
      serviceID: 'nabteb'
    },
  ]
};

// Generate VTU Africa reference ID
const generateVTUAfricaRef = () => {
  return `ONETAP${Date.now()}${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
};

// KYC Services
const KYC_SERVICES = {
  'nin': { name: 'NIN Verification', description: 'Verify NIN by number', endpoint: '/nin-verification', field: 'nin', price: 200, available: true },
  'nin-phone': { name: 'NIN by Phone', description: 'Find NIN by phone number', endpoint: '/nin-phone', field: 'phone', price: 250, available: true },
  'nin-demography': { name: 'NIN by Demographics', description: 'Search NIN using name, gender & DOB', endpoint: '/nin-demography', field: 'demography', price: 300, available: true, isMultiField: true },
  'bvn': { name: 'BVN Verification', description: 'Verify BVN by number', endpoint: '/bvn-verification', field: 'bvn', price: 150, available: true },
  'bvn-phone': { name: 'BVN by Phone', description: 'Find BVN by phone number', endpoint: '/bvn-phone', field: 'phone', price: 200, available: true }
};

// ===========================================
// VTU ROUTES - DancityNG API
// ===========================================

app.get('/api/vtu/networks', (_, res) => res.json({ networks: NETWORKS }));

// Data plans with dynamic markup
app.get('/api/vtu/data-plans/:networkId', async (req, res) => {
  try {
    const pricing = await getPricing();
    // Use data_markup specifically
    const markup = (pricing.data_markup || 2) / 100;
    const plans = DATA_PLANS[parseInt(req.params.networkId)] || [];
    // Apply markup to each plan price
    const plansWithMarkup = plans.map(p => ({
      ...p,
      price: Math.ceil(p.price * (1 + markup))
    }));
    res.json({ plans: plansWithMarkup, markup: pricing.data_markup });
  } catch (e) {
    res.json({ plans: DATA_PLANS[parseInt(req.params.networkId)] || [] });
  }
});

// Buy Airtime - Real DancityNG API
app.post('/api/vtu/airtime', auth, transactionLimiter, checkMaintenance, checkPayments, checkService('airtime'), async (req, res) => {
  try {
    const { network, phone, amount } = req.body;
    if (!network || !phone || !amount) return res.status(400).json({ error: 'Missing fields' });
    if (amount < 50) return res.status(400).json({ error: 'Minimum ₦50' });
    if (!/^0[789]\d{9}$/.test(phone)) return res.status(400).json({ error: 'Invalid phone number' });
    
    const net = NETWORKS.find(n => n.id === parseInt(network));
    if (!net) return res.status(400).json({ error: 'Invalid network' });
    
    // Get pricing and calculate markup
    const pricing = await getPricing();
    const markupPercent = pricing.airtime_markup || 0;
    const baseAmount = parseFloat(amount);
    const markupAmount = Math.ceil(baseAmount * (markupPercent / 100));
    const totalAmount = baseAmount + markupAmount;
    
    // Check balance (total includes markup)
    if (parseFloat(req.user.balance) < totalAmount) {
      return res.status(400).json({ error: `Insufficient balance. You need ₦${totalAmount.toLocaleString()}${markupAmount > 0 ? ` (includes ₦${markupAmount} service fee)` : ''}` });
    }
    
    // Call DancityNG API
    if (!VTU_API_KEY) {
      return res.status(400).json({ error: 'VTU API not configured. Add VTU_API_KEY to .env' });
    }
    
    console.log(`\n📱 AIRTIME: ₦${baseAmount} ${net.name} to ${phone} | Markup: ₦${markupAmount} (${markupPercent}%) | Total: ₦${totalAmount}`);
    
    try {
      // Send base amount to API (not markup)
      const apiRes = await axios.post(`${VTU_API_URL}/topup/`, {
        network: parseInt(network),
        amount: parseInt(baseAmount),
        mobile_number: phone,
        Ported_number: true,
        airtime_type: 'VTU'
      }, {
        headers: {
          'Authorization': `Token ${VTU_API_KEY}`,
          'Content-Type': 'application/json'
        },
        timeout: 60000
      });
      
      console.log('📱 DancityNG Response:', JSON.stringify(apiRes.data).substring(0, 200));
      
      // Check response - DancityNG returns various status formats
      const status = (apiRes.data?.Status || apiRes.data?.status || '').toString().toLowerCase();
      const isSuccess = status === 'successful' || status === 'success' || status === 'true' || status === '1';
      const balanceDeducted = apiRes.data?.balance_before && apiRes.data?.balance_after && 
                              parseFloat(apiRes.data.balance_before) > parseFloat(apiRes.data.balance_after);
      
      if (isSuccess || balanceDeducted) {
        // Debit wallet (total amount includes markup, markup is profit)
        const d = await debitWallet(req.user.id, totalAmount, 'airtime', `${net.name} ₦${baseAmount} to ${phone}`, { 
          network: net.name, phone, baseAmount, markupAmount,
          apiRef: apiRes.data?.ident || apiRes.data?.id
        }, markupAmount);
        
        if (!d.success) {
          console.log('📱 ❌ Wallet debit failed after successful API call');
          return res.status(400).json({ error: d.error });
        }
        
        await logActivity(req.user.id, 'buy_airtime', req, { network: net.name, phone, amount: totalAmount, profit: markupAmount });
        
        console.log(`📱 ✅ Success! Ref: ${d.reference} | Profit: ₦${markupAmount}`);
        return res.json({ 
          success: true, 
          message: `₦${baseAmount} ${net.name} airtime sent to ${phone}`, 
          reference: d.reference, 
          newBalance: d.newBalance,
          phone, amount: totalAmount
        });
      } else {
        console.log('📱 ❌ API failed:', apiRes.data?.message || apiRes.data);
        return res.status(400).json({ error: apiRes.data?.message || 'Airtime purchase failed' });
      }
    } catch (apiErr) {
      console.error('📱 ❌ API Error:', apiErr.response?.data || apiErr.message);
      return res.status(400).json({ error: apiErr.response?.data?.message || 'Network error. Try again.' });
    }
  } catch (e) {
    console.error('Airtime error:', e);
    res.status(500).json({ error: 'Purchase failed' });
  }
});

// Buy Data - Real DancityNG API
app.post('/api/vtu/data', auth, transactionLimiter, checkMaintenance, checkPayments, checkService('data'), async (req, res) => {
  try {
    const { network, phone, planId } = req.body;
    if (!network || !phone || !planId) return res.status(400).json({ error: 'Missing fields' });
    if (!/^0[789]\d{9}$/.test(phone)) return res.status(400).json({ error: 'Invalid phone number' });
    
    const net = NETWORKS.find(n => n.id === parseInt(network));
    if (!net) return res.status(400).json({ error: 'Invalid network' });
    
    const plans = DATA_PLANS[parseInt(network)] || [];
    const plan = plans.find(p => p.id === planId);
    if (!plan) return res.status(400).json({ error: 'Invalid plan' });
    
    if (!plan.planId) {
      return res.status(400).json({ error: 'This plan is not available' });
    }
    
    // Get pricing and calculate markup
    const pricing = await getPricing();
    const markupPercent = pricing.data_markup || 0;
    const basePrice = plan.price;
    const markupAmount = Math.ceil(basePrice * (markupPercent / 100));
    const totalPrice = basePrice + markupAmount;
    
    // Check balance (total includes markup)
    if (parseFloat(req.user.balance) < totalPrice) {
      return res.status(400).json({ error: `Insufficient balance. Need ₦${totalPrice.toLocaleString()}${markupAmount > 0 ? ` (includes ₦${markupAmount} service fee)` : ''}` });
    }
    
    // Call DancityNG API
    if (!VTU_API_KEY) {
      return res.status(400).json({ error: 'VTU API not configured. Add VTU_API_KEY to .env' });
    }
    
    console.log(`\n📶 DATA: ${plan.size} ${net.name} to ${phone} | Base: ₦${basePrice} | Markup: ₦${markupAmount} (${markupPercent}%) | Total: ₦${totalPrice}`);
    
    try {
      const apiRes = await axios.post(`${VTU_API_URL}/data/`, {
        network: parseInt(network),
        mobile_number: phone,
        plan: plan.planId,
        Ported_number: true
      }, {
        headers: {
          'Authorization': `Token ${VTU_API_KEY}`,
          'Content-Type': 'application/json'
        },
        timeout: 60000
      });
      
      console.log('📶 DancityNG Response:', JSON.stringify(apiRes.data).substring(0, 200));
      
      // Check response - DancityNG returns various status formats
      const status = (apiRes.data?.Status || apiRes.data?.status || '').toString().toLowerCase();
      const isSuccess = status === 'successful' || status === 'success' || status === 'true' || status === '1';
      const balanceDeducted = apiRes.data?.balance_before && apiRes.data?.balance_after && 
                              parseFloat(apiRes.data.balance_before) > parseFloat(apiRes.data.balance_after);
      
      if (isSuccess || balanceDeducted) {
        // Debit wallet (total price includes markup, markup is profit)
        const d = await debitWallet(req.user.id, totalPrice, 'data', `${net.name} ${plan.size} to ${phone}`, { 
          network: net.name, phone, plan: plan.name, basePrice, markupAmount,
          apiRef: apiRes.data?.ident || apiRes.data?.id
        }, markupAmount);
        
        if (!d.success) {
          console.log('📶 ❌ Wallet debit failed after successful API call');
          return res.status(400).json({ error: d.error });
        }
        
        await logActivity(req.user.id, 'buy_data', req, { network: net.name, phone, plan: plan.name, amount: totalPrice, profit: markupAmount });
        
        console.log(`📶 ✅ Success! Ref: ${d.reference} | Profit: ₦${markupAmount}`);
        return res.json({ 
          success: true, 
          message: `${net.name} ${plan.size} data sent to ${phone}`, 
          reference: d.reference, 
          newBalance: d.newBalance,
          phone, plan: plan.name, amount: totalPrice
        });
      } else {
        console.log('📶 ❌ API failed:', apiRes.data?.message || apiRes.data);
        return res.status(400).json({ error: apiRes.data?.message || 'Data purchase failed' });
      }
    } catch (apiErr) {
      console.error('📶 ❌ API Error:', apiErr.response?.data || apiErr.message);
      return res.status(400).json({ error: apiErr.response?.data?.message || 'Network error. Try again.' });
    }
  } catch (e) {
    console.error('Data error:', e);
    res.status(500).json({ error: 'Purchase failed' });
  }
});

// Bills - Electricity with DancityNG
app.get('/api/bills/electricity/discos', (_, res) => res.json({ discos: DISCOS }));

// Verify meter number - DancityNG may not have this endpoint, so we'll skip real verification
app.post('/api/bills/electricity/verify', auth, async (req, res) => {
  try {
    const { disco, meterNumber, meterType } = req.body;
    if (!disco || !meterNumber) return res.status(400).json({ error: 'Missing fields' });
    
    const dis = DISCOS.find(d => d.id === parseInt(disco));
    if (!dis) return res.status(400).json({ error: 'Invalid disco' });
    
    // Note: DancityNG doesn't have a separate meter validation endpoint
    // Payment will validate the meter automatically
    console.log(`\n⚡ Meter verification request: ${meterNumber} (${dis.name})`);
    
    return res.json({ 
      verified: true, 
      customerName: 'Customer',
      address: '',
      disco: dis.name, 
      meterNumber,
      note: 'Meter will be validated during payment'
    });
  } catch (e) {
    res.status(500).json({ error: 'Verification failed' });
  }
});

// Pay electricity bill - DancityNG API
app.post('/api/bills/electricity/pay', auth, transactionLimiter, checkMaintenance, checkPayments, checkService('electricity'), async (req, res) => {
  try {
    const { disco, meterNumber, amount, meterType } = req.body;
    if (!disco || !meterNumber || !amount) return res.status(400).json({ error: 'Missing fields' });
    if (amount < 500) return res.status(400).json({ error: 'Minimum ₦500' });
    
    const dis = DISCOS.find(d => d.id === parseInt(disco));
    if (!dis) return res.status(400).json({ error: 'Invalid disco' });
    
    // Get pricing and calculate markup
    const pricing = await getPricing();
    const markupPercent = pricing.electricity_markup || 0;
    const baseAmount = parseFloat(amount);
    const markupAmount = Math.ceil(baseAmount * (markupPercent / 100));
    const totalAmount = baseAmount + markupAmount;
    
    if (parseFloat(req.user.balance) < totalAmount) {
      return res.status(400).json({ error: `Insufficient balance. You need ₦${totalAmount.toLocaleString()} (includes ₦${markupAmount} service fee)` });
    }
    
    if (!VTU_API_KEY) {
      return res.status(400).json({ error: 'VTU API not configured' });
    }
    
    console.log(`\n⚡ ELECTRICITY PAYMENT REQUEST:`);
    console.log(`⚡ Disco: ${dis.name} (ID: ${disco})`);
    console.log(`⚡ Meter: ${meterNumber}`);
    console.log(`⚡ Base Amount: ₦${baseAmount} | Markup: ₦${markupAmount} (${markupPercent}%) | Total: ₦${totalAmount}`);
    console.log(`⚡ Type: ${meterType === 'postpaid' || meterType === 2 ? 'Postpaid' : 'Prepaid'}`);
    
    try {
      const mType = (meterType === 'postpaid' || meterType === 2) ? 2 : 1; // 1=Prepaid, 2=Postpaid
      
      // DancityNG API format - send base amount to API
      const requestBody = {
        disco_name: parseInt(disco),
        amount: parseInt(baseAmount),
        meter_number: meterNumber,
        MeterType: mType
      };
      
      console.log('⚡ Request body:', JSON.stringify(requestBody));
      
      const apiRes = await axios.post(`${VTU_API_URL}/billpayment/`, requestBody, {
        headers: {
          'Authorization': `Token ${VTU_API_KEY}`,
          'Content-Type': 'application/json'
        },
        timeout: 120000
      });
      
      console.log('⚡ DancityNG Response:', JSON.stringify(apiRes.data));
      
      // Check response - DancityNG returns various status formats
      const status = (apiRes.data?.Status || apiRes.data?.status || '').toString().toLowerCase();
      const isSuccess = status === 'successful' || status === 'success' || status === 'true' || status === '1';
      const hasToken = apiRes.data?.token || apiRes.data?.Token || apiRes.data?.purchased_code;
      const balanceDeducted = apiRes.data?.balance_before && apiRes.data?.balance_after && 
                              parseFloat(apiRes.data.balance_before) > parseFloat(apiRes.data.balance_after);
      
      if (isSuccess || hasToken || balanceDeducted) {
        // Debit total amount (base + markup), record markup as profit
        const d = await debitWallet(req.user.id, totalAmount, 'electricity', `${dis.name} - ${meterNumber}`, { 
          disco: dis.name, meterNumber, baseAmount, markupAmount,
          apiRef: apiRes.data?.ident || apiRes.data?.id || apiRes.data?.requestId
        }, markupAmount);
        
        if (!d.success) return res.status(400).json({ error: d.error });
        
        const token = apiRes.data?.token || apiRes.data?.Token || apiRes.data?.purchased_code || 'Check meter for token';
        
        console.log(`⚡ ✅ Success! Token: ${token} | Profit: ₦${markupAmount}`);
        return res.json({ 
          success: true, 
          message: 'Electricity payment successful', 
          reference: d.reference, 
          token,
          newBalance: d.newBalance 
        });
      } else {
        console.log('⚡ ❌ Failed:', apiRes.data?.message || apiRes.data?.error);
        return res.status(400).json({ error: apiRes.data?.message || apiRes.data?.error || 'Payment failed. Please check meter number.' });
      }
    } catch (apiErr) {
      console.error('⚡ ❌ API Error:', apiErr.response?.data || apiErr.message);
      const errMsg = apiErr.response?.data?.message || apiErr.response?.data?.error || apiErr.message || 'Network error';
      return res.status(400).json({ error: errMsg });
    }
  } catch (e) {
    console.error('⚡ Server Error:', e);
    res.status(500).json({ error: 'Payment failed' });
  }
});

// Cable TV with DancityNG
app.get('/api/bills/cable/providers', (_, res) => res.json({ providers: CABLE_PROVIDERS }));
app.get('/api/bills/cable/plans/:providerId', (req, res) => res.json({ plans: CABLE_PLANS[parseInt(req.params.providerId)] || [] }));

// Verify smartcard/IUC - DancityNG may not have this endpoint
app.post('/api/bills/cable/verify', auth, async (req, res) => {
  try {
    const { provider, smartcardNumber } = req.body;
    if (!provider || !smartcardNumber) return res.status(400).json({ error: 'Missing fields' });
    
    const prov = CABLE_PROVIDERS.find(p => p.id === parseInt(provider));
    if (!prov) return res.status(400).json({ error: 'Invalid provider' });
    
    console.log(`\n📺 IUC verification request: ${smartcardNumber} (${prov.name})`);
    
    // Note: DancityNG doesn't have a separate IUC validation endpoint
    // Payment will validate the smartcard automatically
    return res.json({ 
      verified: true, 
      customerName: 'Customer',
      provider: prov.name, 
      smartcardNumber,
      note: 'Smartcard will be validated during subscription'
    });
  } catch (e) {
    res.status(500).json({ error: 'Verification failed' });
  }
});

// Pay cable subscription - DancityNG API
app.post('/api/bills/cable/pay', auth, checkMaintenance, checkPayments, checkService('cable'), async (req, res) => {
  try {
    const { provider, smartcardNumber, planId } = req.body;
    if (!provider || !smartcardNumber || !planId) return res.status(400).json({ error: 'Missing fields' });
    
    const prov = CABLE_PROVIDERS.find(p => p.id === parseInt(provider));
    if (!prov) return res.status(400).json({ error: 'Invalid provider' });
    
    const plans = CABLE_PLANS[parseInt(provider)] || [];
    const plan = plans.find(p => p.id === planId);
    if (!plan) return res.status(400).json({ error: 'Invalid plan' });
    
    // Get pricing and calculate markup
    const pricing = await getPricing();
    const markupPercent = pricing.cable_markup || 0;
    const basePrice = plan.price;
    const markupAmount = Math.ceil(basePrice * (markupPercent / 100));
    const totalPrice = basePrice + markupAmount;
    
    if (parseFloat(req.user.balance) < totalPrice) {
      return res.status(400).json({ error: `Insufficient balance. Need ₦${totalPrice.toLocaleString()}${markupAmount > 0 ? ` (includes ₦${markupAmount} service fee)` : ''}` });
    }
    
    if (!VTU_API_KEY) {
      return res.status(400).json({ error: 'VTU API not configured' });
    }
    
    console.log(`\n📺 CABLE SUBSCRIPTION REQUEST:`);
    console.log(`📺 Provider: ${prov.name} (ID: ${provider})`);
    console.log(`📺 Plan: ${plan.name} (Plan ID: ${plan.planId})`);
    console.log(`📺 Smartcard: ${smartcardNumber}`);
    console.log(`📺 Base Price: ₦${basePrice} | Markup: ₦${markupAmount} (${markupPercent}%) | Total: ₦${totalPrice}`);
    
    try {
      // DancityNG API format as per documentation
      const requestBody = {
        cablename: parseInt(provider),
        cableplan: plan.planId,
        smart_card_number: smartcardNumber
      };
      
      console.log('📺 Request body:', JSON.stringify(requestBody));
      
      const apiRes = await axios.post(`${VTU_API_URL}/cablesub/`, requestBody, {
        headers: {
          'Authorization': `Token ${VTU_API_KEY}`,
          'Content-Type': 'application/json'
        },
        timeout: 120000
      });
      
      console.log('📺 DancityNG Response:', JSON.stringify(apiRes.data));
      
      // Check response - DancityNG returns various status formats
      const status = (apiRes.data?.Status || apiRes.data?.status || '').toString().toLowerCase();
      const isSuccess = status === 'successful' || status === 'success' || status === 'true' || status === '1';
      const balanceDeducted = apiRes.data?.balance_before && apiRes.data?.balance_after && 
                              parseFloat(apiRes.data.balance_before) > parseFloat(apiRes.data.balance_after);
      
      if (isSuccess || balanceDeducted) {
        // Debit total price (base + markup), record markup as profit
        const d = await debitWallet(req.user.id, totalPrice, 'cable', `${prov.name} ${plan.name} - ${smartcardNumber}`, { 
          provider: prov.name, plan: plan.name, smartcardNumber, basePrice, markupAmount,
          apiRef: apiRes.data?.ident || apiRes.data?.id || apiRes.data?.requestId
        }, markupAmount);
        
        if (!d.success) return res.status(400).json({ error: d.error });
        
        console.log(`📺 ✅ Success! Ref: ${d.reference} | Profit: ₦${markupAmount}`);
        return res.json({ 
          success: true, 
          message: `${prov.name} ${plan.name} activated`, 
          reference: d.reference,
          plan: plan.name,
          amount: totalPrice,
          newBalance: d.newBalance 
        });
      } else {
        console.log('📺 ❌ Failed:', apiRes.data?.message || apiRes.data?.error);
        return res.status(400).json({ error: apiRes.data?.message || apiRes.data?.error || 'Subscription failed. Please check smartcard number.' });
      }
    } catch (apiErr) {
      console.error('📺 ❌ API Error:', apiErr.response?.data || apiErr.message);
      const errMsg = apiErr.response?.data?.message || apiErr.response?.data?.error || apiErr.message || 'Network error';
      return res.status(400).json({ error: errMsg });
    }
  } catch (e) {
    console.error('📺 Server Error:', e);
    res.status(500).json({ error: 'Payment failed' });
  }
});

// ===========================================
// EDUCATION ROUTES - VTPass
// ===========================================

// Get all education providers
app.get('/api/education/providers', (_, res) => {
  res.json({ providers: EDUCATION_PROVIDERS });
});

// Get pins/products for a specific provider
app.get('/api/education/pins/:providerId', async (req, res) => {
  try {
    const pricing = await getPricing();
    const markup = (pricing.education_markup || 0) / 100;
    const pins = EDUCATION_PINS[parseInt(req.params.providerId)] || [];
    
    // Apply markup to each pin price
    const pinsWithMarkup = pins.map(p => ({
      ...p,
      price: Math.ceil(p.price * (1 + markup))
    }));
    
    res.json({ pins: pinsWithMarkup, markup: pricing.education_markup || 0 });
  } catch (e) {
    res.json({ pins: EDUCATION_PINS[parseInt(req.params.providerId)] || [] });
  }
});

// Purchase education pin - VTU Africa API
app.post('/api/education/purchase', auth, transactionLimiter, checkMaintenance, checkPayments, checkService('education'), async (req, res) => {
  try {
    const { providerId, pinId, phone, quantity = 1, profileCode, email } = req.body;
    
    // Validate inputs
    if (!providerId || !pinId) {
      return res.status(400).json({ error: 'Provider and pin type required' });
    }
    
    // Validate provider
    const provider = EDUCATION_PROVIDERS.find(p => p.id === parseInt(providerId));
    if (!provider) {
      return res.status(400).json({ error: 'Invalid provider' });
    }
    
    // Validate pin type
    const pins = EDUCATION_PINS[parseInt(providerId)] || [];
    const pin = pins.find(p => p.id === pinId);
    if (!pin) {
      return res.status(400).json({ error: 'Invalid pin type' });
    }
    
    // JAMB requires profile code
    if (pin.requiresProfile && !profileCode) {
      return res.status(400).json({ error: 'JAMB Profile Code is required' });
    }
    
    // Validate quantity (1-5)
    const qty = Math.min(Math.max(parseInt(quantity) || 1, 1), 5);
    
    // Get pricing and calculate markup
    const pricing = await getPricing();
    const markupPercent = pricing.education_markup || 0;
    const basePrice = pin.price * qty;
    const markupAmount = Math.ceil(basePrice * (markupPercent / 100));
    const totalPrice = basePrice + markupAmount;
    
    // Check balance
    if (parseFloat(req.user.balance) < totalPrice) {
      return res.status(400).json({ 
        error: `Insufficient balance. Need ₦${totalPrice.toLocaleString()}${markupAmount > 0 ? ` (includes ₦${markupAmount} service fee)` : ''}` 
      });
    }
    
    // Check VTU Africa config
    if (!VTUAFRICA_API_KEY) {
      return res.status(400).json({ error: 'Education service not configured' });
    }
    
    const recipientPhone = phone || req.user.phone;
    const recipientEmail = email || req.user.email;
    
    console.log(`\n🎓 EDUCATION PIN PURCHASE (VTU Africa):`);
    console.log(`🎓 Provider: ${provider.name}`);
    console.log(`🎓 Product: ${pin.name}`);
    console.log(`🎓 Product Code: ${pin.productCode}`);
    console.log(`🎓 Quantity: ${qty}`);
    console.log(`🎓 Base Price: ₦${basePrice} | Markup: ₦${markupAmount} (${markupPercent}%) | Total: ₦${totalPrice}`);
    
    try {
      const ref = generateVTUAfricaRef();
      
      // Build query parameters - VTU Africa uses GET with query params
      const params = new URLSearchParams({
        apikey: VTUAFRICA_API_KEY,
        service: pin.serviceID,
        product_code: pin.productCode,
        quantity: qty.toString(),
        ref: ref
      });
      
      // Add optional JAMB-specific params
      if (pin.requiresProfile && profileCode) {
        params.append('profilecode', profileCode);
      }
      if (recipientEmail) {
        params.append('sender', recipientEmail);
      }
      if (recipientPhone) {
        params.append('phone', recipientPhone);
      }
      
      const apiUrl = `${VTUAFRICA_BASE_URL}/exam-pin/?${params.toString()}`;
      console.log('🎓 VTU Africa URL:', apiUrl.replace(VTUAFRICA_API_KEY, '***'));
      
      // VTU Africa uses GET request
      const apiRes = await axios.get(apiUrl, { timeout: 60000 });
      
      console.log('🎓 VTU Africa Response:', JSON.stringify(apiRes.data));
      
      const response = apiRes.data;
      
      // Success: code 101 and Status "Completed"
      if (response.code === 101 || response.code === '101' || 
          (response.description && response.description.Status === 'Completed')) {
        
        const desc = response.description || {};
        
        // Extract PIN - format is "WR23454<=>456786564" (PIN<=>Serial)
        const pinsData = desc.pins || desc.pin || '';
        let purchasedToken = pinsData;
        let serialNumber = '';
        
        if (pinsData.includes('<=>')) {
          const parts = pinsData.split('<=>');
          purchasedToken = parts[0];
          serialNumber = parts[1] || '';
        }
        
        // Debit wallet
        const d = await debitWallet(req.user.id, totalPrice, 'education', `${provider.name} - ${pin.name}`, { 
          provider: provider.name, 
          product: pin.name,
          phone: recipientPhone,
          quantity: qty,
          basePrice, 
          markupAmount,
          vtuafricaRef: ref,
          transactionId: desc.ReferenceID || ref
        }, markupAmount);
        
        if (!d.success) {
          console.log('🎓 ❌ Wallet debit failed after successful API call');
          return res.status(400).json({ error: d.error });
        }
        
        await logActivity(req.user.id, 'buy_education_pin', req, { 
          provider: provider.name, 
          product: pin.name,
          amount: totalPrice, 
          profit: markupAmount 
        });
        
        console.log(`🎓 ✅ Success! PIN: ${purchasedToken} | Ref: ${d.reference}`);
        
        return res.json({ 
          success: true, 
          message: `${provider.name} ${pin.name} purchased successfully!`,
          reference: d.reference,
          pin: purchasedToken,
          serial: serialNumber,
          product: desc.ProductName || pin.name,
          quantity: qty,
          amount: totalPrice,
          phone: recipientPhone,
          newBalance: d.newBalance
        });
        
      } else {
        // Failed
        const errorMsg = response.description?.message || 
                        response.message || 
                        response.description?.Status ||
                        'Purchase failed. Please try again.';
        console.log('🎓 ❌ Failed:', errorMsg);
        return res.status(400).json({ error: errorMsg });
      }
      
    } catch (apiErr) {
      console.error('🎓 ❌ VTU Africa API Error:', apiErr.response?.data || apiErr.message);
      const errorData = apiErr.response?.data;
      const errorMsg = errorData?.description?.message || 
                       errorData?.message || 
                       'Service temporarily unavailable. Please try again.';
      return res.status(400).json({ error: errorMsg });
    }
    
  } catch (e) {
    console.error('🎓 Server Error:', e);
    res.status(500).json({ error: 'Purchase failed' });
  }
});

// Get transaction status (for pending transactions) - VTU Africa
app.get('/api/education/status/:requestId', auth, async (req, res) => {
  try {
    const { requestId } = req.params;
    
    if (!VTUAFRICA_API_KEY) {
      return res.status(400).json({ error: 'Service not configured' });
    }
    
    const apiRes = await axios.post(`${VTUAFRICA_BASE_URL}/requery`, {
      api_key: VTUAFRICA_API_KEY,
      request_id: requestId
    }, {
      headers: { 'Content-Type': 'application/json' },
      timeout: 30000
    });
    
    const response = apiRes.data;
    
    res.json({
      success: response.status === 'success',
      status: response.status,
      message: response.message,
      pin: response.pin || response.data?.pin,
      serial: response.serial || response.data?.serial
    });
    
  } catch (e) {
    console.error('Status check error:', e.response?.data || e.message);
    res.status(500).json({ error: 'Failed to check status' });
  }
});

// ===========================================
// VTU AFRICA WEBHOOK - Receive notifications
// ===========================================
app.post('/api/webhook/vtuafrica', async (req, res) => {
  try {
    console.log('\n📨 VTU Africa Webhook received:');
    console.log(JSON.stringify(req.body, null, 2));
    
    const {
      request_id,
      status,
      pin,
      serial,
      transaction_id,
      service_id,
      message
    } = req.body;
    
    // Log the webhook data
    console.log(`📨 Request ID: ${request_id}`);
    console.log(`📨 Status: ${status}`);
    console.log(`📨 Service: ${service_id}`);
    
    // If transaction was successful and we have a PIN
    if (status === 'success' && pin) {
      console.log(`📨 ✅ PIN delivered: ${pin}`);
      
      // You could update the transaction record here if needed
      // await pool.query('UPDATE transactions SET metadata = jsonb_set(metadata, ...) WHERE reference LIKE $1', [`%${request_id}%`]);
    }
    
    // Always respond with 200 OK to acknowledge receipt
    res.status(200).json({ success: true, message: 'Webhook received' });
    
  } catch (e) {
    console.error('Webhook error:', e);
    // Still return 200 to prevent retries
    res.status(200).json({ success: true });
  }
});

// ===========================================
// VTU AFRICA SPORTS BETTING FUNDING
// ===========================================

// Betting service providers
const BETTING_PROVIDERS = [
  { id: 'bet9ja', name: 'Bet9ja', logo: '🎰', color: '#1A5D1A' },
  { id: 'sportybet', name: 'SportyBet', logo: '⚽', color: '#FF6B00' },
  { id: 'betking', name: 'BetKing', logo: '👑', color: '#1E3A8A' },
  { id: '1xbet', name: '1XBet', logo: '🎲', color: '#1B5E8C' },
  { id: 'nairabet', name: 'NairaBet', logo: '💰', color: '#008000' },
  { id: 'betway', name: 'Betway', logo: '🏆', color: '#00A826' },
  { id: 'merrybet', name: 'MerryBet', logo: '🎯', color: '#E31937' },
  { id: 'bangbet', name: 'BangBet', logo: '💥', color: '#FF4500' },
  { id: 'melbet', name: 'MelBet', logo: '🎮', color: '#2E8B57' },
  { id: 'naijabet', name: 'NaijaBet', logo: '🇳🇬', color: '#228B22' },
  { id: 'livescorebet', name: 'LiveScoreBet', logo: '📊', color: '#DC143C' },
  { id: 'cloudbet', name: 'CloudBet', logo: '☁️', color: '#4169E1' },
  { id: 'paripesa', name: 'PariPesa', logo: '🎪', color: '#FFD700' },
  { id: 'msport', name: 'MSport', logo: '🏅', color: '#FF1493' },
];

// Get betting providers list
app.get('/api/betting/providers', (req, res) => {
  res.json({ providers: BETTING_PROVIDERS });
});

// Verify betting account
app.get('/api/betting/verify', auth, async (req, res) => {
  try {
    const { service, userid } = req.query;
    
    if (!service || !userid) {
      return res.status(400).json({ error: 'Service and User ID required' });
    }
    
    if (!VTUAFRICA_API_KEY) {
      return res.status(400).json({ error: 'Betting service not configured' });
    }
    
    // Validate provider
    const provider = BETTING_PROVIDERS.find(p => p.id === service.toLowerCase());
    if (!provider) {
      return res.status(400).json({ error: 'Invalid betting platform' });
    }
    
    console.log(`\n🎰 BETTING ACCOUNT VERIFICATION:`);
    console.log(`🎰 Service: ${provider.name}`);
    console.log(`🎰 User ID: ${userid}`);
    
    const params = new URLSearchParams({
      apikey: VTUAFRICA_API_KEY,
      serviceName: 'Betting',
      service: service.toLowerCase(),
      userid: userid
    });
    
    const apiUrl = `${VTUAFRICA_BASE_URL}/merchant-verify/?${params.toString()}`;
    console.log('🎰 Verify URL:', apiUrl.replace(VTUAFRICA_API_KEY, '***'));
    
    // Get raw response text - VTU Africa sometimes returns concatenated JSON
    const apiRes = await axios.get(apiUrl, { 
      timeout: 30000,
      responseType: 'text',
      transformResponse: [(data) => data] // Prevent axios from parsing
    });
    
    const rawResponse = apiRes.data;
    console.log('🎰 Raw Response:', rawResponse);
    
    // Try to find and parse the success JSON (with code: 101)
    let response = null;
    
    // Check if response contains multiple JSON objects
    if (rawResponse.includes('}{')) {
      // Split by }{ and try to find the one with code: 101
      const parts = rawResponse.split('}{');
      for (let i = 0; i < parts.length; i++) {
        let jsonStr = parts[i];
        // Add back the braces that were removed by split
        if (i > 0) jsonStr = '{' + jsonStr;
        if (i < parts.length - 1) jsonStr = jsonStr + '}';
        
        try {
          const parsed = JSON.parse(jsonStr);
          // Check if this is the success response
          if (parsed.code === 101 || parsed.code === '101') {
            response = parsed;
            break;
          }
        } catch (e) {
          // Ignore parse errors, try next part
        }
      }
    }
    
    // If no success response found in parts, try parsing as single JSON
    if (!response) {
      try {
        response = JSON.parse(rawResponse);
      } catch (e) {
        console.error('🎰 Failed to parse response:', e.message);
        return res.status(400).json({ error: 'Invalid response from verification service' });
      }
    }
    
    console.log('🎰 Parsed Response:', JSON.stringify(response));
    
    if (response.code === 101 || response.code === '101') {
      const desc = response.description || {};
      return res.json({
        success: true,
        verified: true,
        customer: desc.Customer || desc.customer || `${provider.name} User`,
        service: desc.Service || provider.name,
        userId: desc.UserID || desc.userid || userid,
        message: desc.message || 'Account verified successfully'
      });
    } else {
      const errorMsg = response.description?.message || response.message || response.customer_name || 'Account verification failed';
      return res.status(400).json({ error: errorMsg });
    }
    
  } catch (e) {
    console.error('🎰 Verify Error:', e.response?.data || e.message);
    res.status(400).json({ error: 'Failed to verify account. Please check the User ID.' });
  }
});

// Fund betting account
app.post('/api/betting/fund', auth, checkMaintenance, checkPayments, checkService('betting'), async (req, res) => {
  try {
    const { service, userid, amount, phone } = req.body;
    
    if (!service || !userid || !amount) {
      return res.status(400).json({ error: 'Service, User ID and amount required' });
    }
    
    if (!VTUAFRICA_API_KEY) {
      return res.status(400).json({ error: 'Betting service not configured' });
    }
    
    // Validate provider
    const provider = BETTING_PROVIDERS.find(p => p.id === service.toLowerCase());
    if (!provider) {
      return res.status(400).json({ error: 'Invalid betting platform' });
    }
    
    // Validate amount (minimum ₦100)
    const fundAmount = parseFloat(amount);
    if (isNaN(fundAmount) || fundAmount < 100) {
      return res.status(400).json({ error: 'Minimum funding amount is ₦100' });
    }
    
    // Get pricing and calculate markup
    const pricing = await getPricing();
    const markupPercent = pricing.betting_markup || 0;
    const markupAmount = Math.ceil(fundAmount * (markupPercent / 100));
    const totalPrice = fundAmount + markupAmount;
    
    // Check balance
    if (parseFloat(req.user.balance) < totalPrice) {
      return res.status(400).json({ 
        error: `Insufficient balance. Need ₦${totalPrice.toLocaleString()}${markupAmount > 0 ? ` (includes ₦${markupAmount} service fee)` : ''}` 
      });
    }
    
    console.log(`\n🎰 BETTING ACCOUNT FUNDING:`);
    console.log(`🎰 Service: ${provider.name}`);
    console.log(`🎰 User ID: ${userid}`);
    console.log(`🎰 Amount: ₦${fundAmount} | Markup: ₦${markupAmount} (${markupPercent}%) | Total: ₦${totalPrice}`);
    
    try {
      const ref = generateVTUAfricaRef();
      
      const params = new URLSearchParams({
        apikey: VTUAFRICA_API_KEY,
        service: service.toLowerCase(),
        userid: userid,
        amount: fundAmount.toString(),
        ref: ref
      });
      
      if (phone) {
        params.append('phone', phone);
      }
      
      const apiUrl = `${VTUAFRICA_BASE_URL}/betpay?${params.toString()}`;
      console.log('🎰 Fund URL:', apiUrl.replace(VTUAFRICA_API_KEY, '***'));
      
      // Get raw response text - VTU Africa sometimes returns concatenated JSON
      const apiRes = await axios.get(apiUrl, { 
        timeout: 60000,
        responseType: 'text',
        transformResponse: [(data) => data]
      });
      
      const rawResponse = apiRes.data;
      console.log('🎰 Raw Fund Response:', rawResponse);
      
      // Try to find and parse the success JSON (with code: 101)
      let response = null;
      
      if (typeof rawResponse === 'string' && rawResponse.includes('}{')) {
        const parts = rawResponse.split('}{');
        for (let i = 0; i < parts.length; i++) {
          let jsonStr = parts[i];
          if (i > 0) jsonStr = '{' + jsonStr;
          if (i < parts.length - 1) jsonStr = jsonStr + '}';
          
          try {
            const parsed = JSON.parse(jsonStr);
            if (parsed.code === 101 || parsed.code === '101') {
              response = parsed;
              break;
            }
          } catch (e) {}
        }
      }
      
      if (!response) {
        try {
          response = typeof rawResponse === 'string' ? JSON.parse(rawResponse) : rawResponse;
        } catch (e) {
          console.error('🎰 Failed to parse fund response');
          return res.status(400).json({ error: 'Invalid response from service' });
        }
      }
      
      console.log('🎰 Parsed Fund Response:', JSON.stringify(response));
      
      if (response.code === 101 || response.code === '101') {
        const desc = response.description || {};
        
        // Debit wallet
        const d = await debitWallet(req.user.id, totalPrice, 'betting', `${provider.name} Funding - ${userid}`, { 
          provider: provider.name, 
          service: service,
          userid: userid,
          fundAmount,
          markupAmount,
          vtuafricaRef: ref,
          transactionId: desc.ReferenceID || ref,
          charge: desc.Charge || 0
        }, markupAmount);
        
        if (!d.success) {
          console.log('🎰 ❌ Wallet debit failed after successful API call');
          return res.status(400).json({ error: d.error });
        }
        
        await logActivity(req.user.id, 'fund_betting_account', req, { 
          provider: provider.name, 
          userid: userid,
          amount: fundAmount, 
          profit: markupAmount 
        });
        
        console.log(`🎰 ✅ Success! Funded ₦${fundAmount} to ${userid} | Ref: ${d.reference}`);
        
        return res.json({ 
          success: true, 
          message: `Successfully funded ₦${fundAmount.toLocaleString()} to your ${provider.name} account!`,
          reference: d.reference,
          provider: provider.name,
          userid: userid,
          amount: fundAmount,
          totalCharged: totalPrice,
          newBalance: d.newBalance
        });
        
      } else {
        const errorMsg = response.description?.message || 
                        response.message || 
                        'Funding failed. Please try again.';
        console.log('🎰 ❌ Failed:', errorMsg);
        return res.status(400).json({ error: errorMsg });
      }
      
    } catch (apiErr) {
      console.error('🎰 ❌ VTU Africa API Error:', apiErr.response?.data || apiErr.message);
      const errorData = apiErr.response?.data;
      const errorMsg = errorData?.description?.message || 
                       errorData?.message || 
                       'Service temporarily unavailable. Please try again.';
      return res.status(400).json({ error: errorMsg });
    }
    
  } catch (e) {
    console.error('🎰 Server Error:', e);
    res.status(500).json({ error: 'Funding failed' });
  }
});

// ===========================================
// RELOADLY GIFT CARDS API ROUTES
// ===========================================
// Get available countries for gift cards
app.get('/api/giftcards/countries', auth, async (req, res) => {
  try {
    const countries = await callReloadlyAPI('/countries');
    res.json({ success: true, countries });
  } catch (error) {
    console.error('Get gift card countries error:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch countries' });
  }
});

// Get gift card products by country (default: US for international cards)
app.get('/api/giftcards/products', auth, async (req, res) => {
  try {
    const { country = 'US', productName } = req.query;
    
    let endpoint = `/countries/${country}/products`;
    if (productName) {
      endpoint += `?productName=${encodeURIComponent(productName)}`;
    }
    
    const products = await callReloadlyAPI(endpoint);
    
    // Get pricing settings and exchange rates
    const pricing = await getPricing();
    const markup = pricing.giftcard_markup || 5;
    const { rates, source } = await getExchangeRates();
    const ngnRate = rates.NGN || 1600;
    
    // Process products with CORRECT currency handling
    // IMPORTANT: Reloadly charges in SENDER currency (usually GBP), not recipient currency (USD)
    const productsWithPrices = products.map(product => {
      const senderCurrency = product.senderCurrencyCode || 'GBP';
      const recipientCurrency = product.recipientCurrencyCode || 'USD';
      
      // Get rate for sender currency (what Reloadly charges us)
      // rates are relative to USD, so GBP might be 0.74 (meaning 1 USD = 0.74 GBP)
      const senderCurrencyPerUSD = rates[senderCurrency] || (senderCurrency === 'GBP' ? 0.74 : 1);
      // To get 1 sender currency in NGN: NGN per USD / sender currency per USD
      const senderToNGN = ngnRate / senderCurrencyPerUSD;
      
      console.log(`🎁 ${product.productName}: Sender=${senderCurrency}, 1 ${senderCurrency} = ₦${senderToNGN.toFixed(2)}`);
      
      // For FIXED denominations
      let pricesNGN = null;
      if (product.fixedRecipientDenominations && product.fixedRecipientDenominations.length > 0) {
        const senderDenoms = product.fixedSenderDenominations || [];
        
        pricesNGN = product.fixedRecipientDenominations.map((recipientAmount, index) => {
          // Get sender amount (what Reloadly charges us)
          const senderAmount = senderDenoms[index] !== undefined ? senderDenoms[index] : recipientAmount;
          
          // Convert sender currency to NGN
          const baseNGN = senderAmount * senderToNGN;
          const priceNGN = Math.ceil(baseNGN * (1 + markup / 100));
          
          return {
            amountDisplay: recipientAmount,
            recipientCurrency: recipientCurrency,
            senderAmount: senderAmount,
            senderCurrency: senderCurrency,
            priceNGN: priceNGN
          };
        });
        
        if (pricesNGN.length > 0) {
          const p = pricesNGN[0];
          console.log(`🎁 ${product.productName}: ${p.senderCurrency} ${p.senderAmount} × ₦${senderToNGN.toFixed(0)} + ${markup}% = ₦${p.priceNGN}`);
        }
      }
      
      // For RANGE products
      let minPriceNGN = null;
      let maxPriceNGN = null;
      
      const minSender = product.minSenderDenomination || product.minRecipientDenomination;
      const maxSender = product.maxSenderDenomination || product.maxRecipientDenomination;
      
      if (minSender) {
        minPriceNGN = Math.ceil(minSender * senderToNGN * (1 + markup / 100));
      }
      if (maxSender) {
        maxPriceNGN = Math.ceil(maxSender * senderToNGN * (1 + markup / 100));
      }
      
      return {
        ...product,
        pricesNGN,
        minPriceNGN,
        maxPriceNGN,
        senderCurrency,
        senderToNGN: Math.round(senderToNGN),
        exchangeRate: ngnRate,
        rateSource: source,
        markup
      };
    });
    
    res.json({ 
      success: true, 
      products: productsWithPrices,
      markup,
      country,
      exchangeRate: ngnRate,
      rateSource: source
    });
  } catch (error) {
    console.error('Get gift card products error:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch products' });
  }
});

// Get product details
app.get('/api/giftcards/products/:productId', auth, async (req, res) => {
  try {
    const { productId } = req.params;
    const product = await callReloadlyAPI(`/products/${productId}`);
    
    // Get markup and exchange rates
    const pricing = await getPricing();
    const markup = pricing.giftcard_markup || 5;
    const { rates, source } = await getExchangeRates();
    const ngnRate = rates.NGN || 1600;
    
    const senderCurrency = product.senderCurrencyCode || 'GBP';
    const recipientCurrency = product.recipientCurrencyCode || 'USD';
    const senderCurrencyPerUSD = rates[senderCurrency] || (senderCurrency === 'GBP' ? 0.74 : 1);
    const senderToNGN = ngnRate / senderCurrencyPerUSD;
    
    // Calculate NGN prices
    let pricesNGN = null;
    if (product.fixedRecipientDenominations && product.fixedRecipientDenominations.length > 0) {
      const senderDenoms = product.fixedSenderDenominations || [];
      
      pricesNGN = product.fixedRecipientDenominations.map((recipientAmount, index) => {
        const senderAmount = senderDenoms[index] !== undefined ? senderDenoms[index] : recipientAmount;
        const baseNGN = senderAmount * senderToNGN;
        const priceNGN = Math.ceil(baseNGN * (1 + markup / 100));
        
        return {
          amountDisplay: recipientAmount,
          recipientCurrency,
          senderAmount,
          senderCurrency,
          priceNGN
        };
      });
    }
    
    res.json({ 
      success: true, 
      product: {
        ...product,
        pricesNGN,
        senderCurrency,
        senderToNGN: Math.round(senderToNGN),
        exchangeRate: ngnRate,
        markup
      },
      markup,
      exchangeRate: ngnRate,
      rateSource: source
    });
  } catch (error) {
    console.error('Get product details error:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch product details' });
  }
});

// Search gift cards
app.get('/api/giftcards/search', auth, async (req, res) => {
  try {
    const { query, country = 'US' } = req.query;
    
    if (!query || query.length < 2) {
      return res.status(400).json({ error: 'Search query too short' });
    }
    
    const products = await callReloadlyAPI(`/countries/${country}/products?productName=${encodeURIComponent(query)}`);
    
    res.json({ success: true, products });
  } catch (error) {
    console.error('Search gift cards error:', error);
    res.status(500).json({ error: error.message || 'Search failed' });
  }
});

// Get categories
app.get('/api/giftcards/categories', auth, (req, res) => {
  res.json({ success: true, categories: GIFT_CARD_CATEGORIES });
});

// Purchase gift card - FIXED to use sender currency
app.post('/api/giftcards/purchase', auth, transactionLimiter, checkMaintenance, checkPayments, checkService('giftcards'), async (req, res) => {
  const { productId, amount, recipientEmail, recipientPhone, senderName } = req.body;
  
  try {
    // Validate inputs
    if (!productId) {
      return res.status(400).json({ error: 'Product ID is required' });
    }
    if (!amount || amount <= 0) {
      return res.status(400).json({ error: 'Valid amount is required' });
    }
    if (!recipientEmail) {
      return res.status(400).json({ error: 'Recipient email is required' });
    }

    // Check Reloadly config
    if (!RELOADLY_CLIENT_ID || !RELOADLY_CLIENT_SECRET) {
      return res.status(400).json({ error: 'Gift card service not configured' });
    }

    // Get product details to verify
    const product = await callReloadlyAPI(`/products/${productId}`);
    
    if (!product) {
      return res.status(400).json({ error: 'Product not found' });
    }

    const recipientCurrency = product.recipientCurrencyCode || 'USD';
    const senderCurrency = product.senderCurrencyCode || 'GBP';
    
    // Validate denomination and get sender amount (what Reloadly charges us)
    let senderAmount = null;
    
    if (product.fixedRecipientDenominations && product.fixedRecipientDenominations.length > 0) {
      // FIXED denominations - find matching sender amount
      const index = product.fixedRecipientDenominations.indexOf(amount);
      if (index === -1) {
        return res.status(400).json({ 
          error: 'Invalid amount for this product',
          validAmounts: product.fixedRecipientDenominations
        });
      }
      // Get the corresponding sender amount (what Reloadly charges)
      senderAmount = product.fixedSenderDenominations ? product.fixedSenderDenominations[index] : amount;
    } else {
      // RANGE denomination - check min/max
      if (amount < product.minRecipientDenomination || amount > product.maxRecipientDenomination) {
        return res.status(400).json({ 
          error: `Amount must be between ${product.minRecipientDenomination} and ${product.maxRecipientDenomination}`
        });
      }
      // For range products, calculate sender amount proportionally
      if (product.minSenderDenomination && product.minRecipientDenomination) {
        const ratio = product.minSenderDenomination / product.minRecipientDenomination;
        senderAmount = amount * ratio;
      } else {
        senderAmount = amount;
      }
    }

    // Get user
    const user = req.user;

    // Get exchange rates
    const { rates, source } = await getExchangeRates();
    const ngnRate = rates.NGN || 1600;
    
    // IMPORTANT: Convert SENDER currency (what Reloadly charges us) to NGN
    const senderCurrencyPerUSD = rates[senderCurrency] || (senderCurrency === 'GBP' ? 0.74 : 1);
    const senderToNGN = ngnRate / senderCurrencyPerUSD;
    
    // Calculate cost based on what Reloadly actually charges (sender amount in sender currency)
    const baseNGN = senderAmount * senderToNGN;
    
    const pricing = await getPricing();
    const markup = pricing.giftcard_markup || 5;
    const totalCost = Math.ceil(baseNGN * (1 + markup / 100));
    const profit = totalCost - Math.ceil(baseNGN);

    // Check balance
    if (parseFloat(user.balance) < totalCost) {
      console.log(`🎁 Insufficient balance: User has ₦${parseFloat(user.balance).toLocaleString()}, needs ₦${totalCost.toLocaleString()}`);
      return res.status(400).json({ 
        error: `Insufficient balance. You need ₦${totalCost.toLocaleString()} but have ₦${parseFloat(user.balance).toLocaleString()}`,
        required: totalCost,
        balance: parseFloat(user.balance)
      });
    }

    // Generate unique reference
    const reference = `GC-${Date.now()}-${Math.random().toString(36).substr(2, 6).toUpperCase()}`;

    console.log(`\n🎁 GIFT CARD PURCHASE:`);
    console.log(`🎁 Product: ${product.productName}`);
    console.log(`🎁 Recipient gets: ${recipientCurrency} ${amount}`);
    console.log(`🎁 Reloadly charges: ${senderCurrency} ${senderAmount}`);
    console.log(`🎁 Rate: 1 ${senderCurrency} = ₦${senderToNGN.toFixed(2)} (${source})`);
    console.log(`🎁 Cost: ₦${Math.ceil(baseNGN)} + ${markup}% = ₦${totalCost}`);
    console.log(`🎁 Profit: ₦${profit}`);
    console.log(`🎁 Recipient: ${recipientEmail}`);

    // Place order with Reloadly
    const orderPayload = {
      productId: parseInt(productId),
      countryCode: product.country?.isoName || 'US',
      quantity: 1,
      unitPrice: amount,
      customIdentifier: reference,
      senderName: senderName || user.first_name || 'OneTap User',
      recipientEmail: recipientEmail,
      recipientPhoneDetails: recipientPhone ? {
        countryCode: 'NG',
        phoneNumber: recipientPhone
      } : undefined
    };

    console.log('🎁 Placing gift card order:', JSON.stringify(orderPayload));

    const order = await callReloadlyAPI('/orders', 'POST', orderPayload);

    console.log('🎁 Gift card order response:', JSON.stringify(order));

    // Extract gift card codes from response
    const redeemCode = order.cardNumber || order.redemptionCode || order.cards?.[0]?.cardNumber || null;
    const pinCode = order.pinCode || order.cards?.[0]?.pinCode || null;

    // Debit user wallet
    const d = await debitWallet(user.id, totalCost, 'giftcard', `${product.productName} Gift Card - ${amount} ${recipientCurrency}`, {
      productId,
      productName: product.productName,
      brandName: product.brand?.brandName,
      amount,
      currency: recipientCurrency,
      senderAmount,
      senderCurrency,
      recipientEmail,
      reloadlyTransactionId: order.transactionId,
      cardNumber: redeemCode,
      pinCode: pinCode,
      markup
    }, profit);

    if (!d.success) {
      console.log('🎁 ❌ Wallet debit failed');
      return res.status(400).json({ error: d.error });
    }

    // Log activity
    await logActivity(user.id, 'giftcard_purchase', req, {
      productName: product.productName,
      amount,
      currency: recipientCurrency,
      senderAmount,
      senderCurrency,
      profit
    });

    console.log(`🎁 ✅ Success! Ref: ${d.reference} | Profit: ₦${profit}`);

    res.json({
      success: true,
      message: 'Gift card purchased successfully!',
      data: {
        transactionId: order.transactionId,
        cardNumber: redeemCode,
        pinCode: pinCode,
        redemptionInstructions: product.redemptionInstructions,
        productName: product.productName,
        amount,
        currency: recipientCurrency,
        recipientEmail,
        reference: d.reference,
        status: order.status
      },
      newBalance: d.newBalance
    });

  } catch (error) {
    console.error('🎁 Gift card purchase error:', error);
    res.status(500).json({ error: error.message || 'Purchase failed. Please try again.' });
  }
});

// Get gift card order status
app.get('/api/giftcards/status/:transactionId', auth, async (req, res) => {
  try {
    const { transactionId } = req.params;
    const transaction = await callReloadlyAPI(`/reports/transactions/${transactionId}`);
    res.json({ success: true, transaction });
  } catch (error) {
    console.error('Get transaction status error:', error);
    res.status(500).json({ error: error.message || 'Failed to get status' });
  }
});

// Get Reloadly wallet balance (for admin monitoring)
app.get('/api/admin/reloadly/balance', adminAuth, async (req, res) => {
  try {
    const balance = await callReloadlyAPI('/accounts/balance');
    res.json({ success: true, balance });
  } catch (error) {
    console.error('Get Reloadly balance error:', error);
    res.status(500).json({ error: error.message || 'Failed to get balance' });
  }
});

// ===========================================
// RELOADLY INTERNATIONAL AIRTIME API ROUTES
// ===========================================

// Get all countries with operators
app.get('/api/international/countries', auth, async (req, res) => {
  try {
    const countries = await callReloadlyAirtimeAPI('/countries');
    const airtimeCountries = countries.filter(c => c.supportsAirtime !== false);
    res.json({ success: true, countries: airtimeCountries });
  } catch (error) {
    console.error('Get international countries error:', error.response?.data || error.message);
    res.status(500).json({ error: error.message || 'Failed to load countries' });
  }
});

// Get operators for a specific country
app.get('/api/international/operators', auth, async (req, res) => {
  try {
    const { country } = req.query;
    if (!country) {
      return res.status(400).json({ error: 'Country code required' });
    }
    
    const operators = await callReloadlyAirtimeAPI(`/operators/countries/${country}`);
    const pricing = await getPricing();
    const markup = pricing.international_markup || 3;
    const { rates, source } = await getLiveExchangeRates(); // Always live for intl topup
    const ngnRate = rates.NGN || 1600;
    
    console.log(`🌍 Loading operators for ${country}, USD/NGN rate: ₦${ngnRate} (${source})`);
    
    // Add NGN prices - convert DESTINATION currency directly to NGN
    // GBP 10 → ₦20,000 (using GBP/NGN rate), NOT Reloadly's USD cost
    const operatorsWithPrices = (operators || []).map(op => {
      const destCurrency = op.destinationCurrencyCode || 'USD';
      
      // Get the rate for this currency
      // rates.GBP = 0.79 means 1 USD = 0.79 GBP
      // So 1 GBP = ngnRate / 0.79 NGN
      const destCurrencyPerUSD = rates[destCurrency] || 1;
      const oneDestUnitInNGN = destCurrency === 'USD' ? ngnRate : (ngnRate / destCurrencyPerUSD);
      
      console.log(`🌍 ${op.name}: 1 ${destCurrency} = ₦${oneDestUnitInNGN.toFixed(2)}`);
      
      // For FIXED amounts: convert destination currency to NGN
      let fixedAmountsNGN = null;
      if (op.fixedAmounts && op.fixedAmounts.length > 0) {
        fixedAmountsNGN = op.fixedAmounts.map((destAmount, i) => {
          // Convert destination amount to NGN
          // e.g., GBP 10 × ₦2,000/GBP = ₦20,000
          const baseNGN = destAmount * oneDestUnitInNGN;
          const priceNGN = Math.ceil(baseNGN * (1 + markup / 100));
          
          return {
            destinationAmount: destAmount,
            destinationCurrency: destCurrency,
            ratePerUnit: oneDestUnitInNGN,
            priceNGN: priceNGN
          };
        });
        
        // Log first price
        if (fixedAmountsNGN.length > 0) {
          const first = fixedAmountsNGN[0];
          console.log(`🌍 ${op.name}: ${destCurrency} ${first.destinationAmount} × ₦${oneDestUnitInNGN.toFixed(0)} = ₦${first.priceNGN}`);
        }
      }
      
      // For RANGE amounts
      let minPriceNGN = null;
      let maxPriceNGN = null;
      
      if (op.minAmount) {
        const minBase = op.minAmount * oneDestUnitInNGN;
        minPriceNGN = Math.ceil(minBase * (1 + markup / 100));
      }
      if (op.maxAmount) {
        const maxBase = op.maxAmount * oneDestUnitInNGN;
        maxPriceNGN = Math.ceil(maxBase * (1 + markup / 100));
      }
      
      return {
        ...op,
        fixedAmountsNGN,
        minPriceNGN,
        maxPriceNGN,
        currencyRate: oneDestUnitInNGN,
        exchangeRate: ngnRate,
        markupPercent: markup
      };
    });
    
    res.json({ 
      success: true, 
      operators: operatorsWithPrices,
      markup,
      exchangeRate: ngnRate,
      rateSource: source
    });
  } catch (error) {
    console.error('Get operators error:', error.response?.data || error.message);
    res.status(500).json({ error: error.message || 'Failed to load operators' });
  }
});

// Auto-detect operator by phone number
app.get('/api/international/detect', auth, async (req, res) => {
  try {
    const { phone, country } = req.query;
    if (!phone || !country) {
      return res.status(400).json({ error: 'Phone and country required' });
    }
    
    let formattedPhone = phone.replace(/\D/g, '');
    const operators = await callReloadlyAirtimeAPI(`/operators/auto-detect/phone/${formattedPhone}/countries/${country}`);
    
    res.json({ success: true, operator: operators });
  } catch (error) {
    console.error('Detect operator error:', error.response?.data || error.message);
    res.status(500).json({ error: 'Could not detect operator. Please select manually.' });
  }
});

// Get operator details by ID
app.get('/api/international/operators/:operatorId', auth, async (req, res) => {
  try {
    const { operatorId } = req.params;
    const operator = await callReloadlyAirtimeAPI(`/operators/${operatorId}`);
    const pricing = await getPricing();
    const markup = pricing.international_markup || 3;
    const { rates, source } = await getLiveExchangeRates(); // Always live for intl topup
    const ngnRate = rates.NGN || 1600;
    
    res.json({ 
      success: true, 
      operator, 
      markup,
      exchangeRate: ngnRate,
      rateSource: source
    });
  } catch (error) {
    console.error('Get operator details error:', error.response?.data || error.message);
    res.status(500).json({ error: error.message || 'Failed to load operator details' });
  }
});

// Calculate FX rate for international topup (with NGN conversion)
app.post('/api/international/fx-rate', auth, async (req, res) => {
  try {
    const { operatorId, amount } = req.body;
    
    if (!operatorId || !amount) {
      return res.status(400).json({ error: 'Operator ID and amount required' });
    }
    
    // Get operator to find destination currency
    const operator = await callReloadlyAirtimeAPI(`/operators/${operatorId}`);
    const destCurrency = operator.destinationCurrencyCode || 'USD';
    
    const pricing = await getPricing();
    const markup = pricing.international_markup || 3;
    const { rates, source } = await getLiveExchangeRates(); // Always live for intl topup
    const ngnRate = rates.NGN || 1600;
    
    // Calculate rate for destination currency
    const destCurrencyPerUSD = rates[destCurrency] || 1;
    const oneDestUnitInNGN = destCurrency === 'USD' ? ngnRate : (ngnRate / destCurrencyPerUSD);
    
    // Convert destination amount to NGN
    const baseNGN = parseFloat(amount) * oneDestUnitInNGN;
    const finalAmountNGN = Math.ceil(baseNGN * (1 + markup / 100));
    
    console.log(`🌍 FX: ${destCurrency} ${amount} × ₦${oneDestUnitInNGN.toFixed(0)} = ₦${baseNGN.toFixed(0)} + ${markup}% = ₦${finalAmountNGN}`);
    
    res.json({ 
      success: true, 
      destinationAmount: parseFloat(amount),
      destinationCurrency: destCurrency,
      currencyRate: oneDestUnitInNGN,
      baseNGN: Math.ceil(baseNGN),
      finalAmountNGN: finalAmountNGN,
      markup,
      exchangeRate: ngnRate,
      rateSource: source
    });
  } catch (error) {
    console.error('FX rate error:', error.response?.data || error.message);
    res.status(500).json({ error: error.message || 'Failed to calculate rate' });
  }
});

// Purchase international airtime
app.post('/api/international/topup', auth, checkMaintenance, checkPayments, checkService('international'), async (req, res) => {
  const client = await pool.connect();
  
  try {
    const user = req.user;
    const { operatorId, amount, phone, countryCode } = req.body;
    
    if (!operatorId || !amount || !phone || !countryCode) {
      return res.status(400).json({ error: 'Missing required fields' });
    }
    
    if (!RELOADLY_CLIENT_ID || !RELOADLY_CLIENT_SECRET) {
      return res.status(503).json({ error: 'International topup service not configured' });
    }
    
    const operator = await callReloadlyAirtimeAPI(`/operators/${operatorId}`);
    if (!operator) {
      return res.status(400).json({ error: 'Invalid operator' });
    }
    
    const destCurrency = operator.destinationCurrencyCode || 'USD';
    
    // Validate amount for FIXED denominations
    if (operator.denominationType === 'FIXED') {
      const fixedAmounts = operator.fixedAmounts || [];
      if (!fixedAmounts.includes(parseFloat(amount))) {
        return res.status(400).json({ error: 'Invalid amount for this operator' });
      }
    }
    
    // Get exchange rates - always live for international topup
    const { rates, source } = await getLiveExchangeRates();
    const ngnRate = rates.NGN || 1600;
    
    // Convert DESTINATION currency to NGN (same calculation as display)
    const destCurrencyPerUSD = rates[destCurrency] || 1;
    const oneDestUnitInNGN = destCurrency === 'USD' ? ngnRate : (ngnRate / destCurrencyPerUSD);
    const baseNGN = parseFloat(amount) * oneDestUnitInNGN;
    
    const pricing = await getPricing();
    const markup = pricing.international_markup || 3;
    const totalCost = Math.ceil(baseNGN * (1 + markup / 100));
    const profit = totalCost - Math.ceil(baseNGN);
    
    const balanceRes = await client.query('SELECT balance FROM users WHERE id = $1 FOR UPDATE', [user.id]);
    const balance = parseFloat(balanceRes.rows[0]?.balance || 0);
    
    if (balance < totalCost) {
      return res.status(400).json({ error: `Insufficient balance. You need ₦${totalCost.toLocaleString()}` });
    }
    
    let formattedPhone = phone.replace(/\D/g, '');
    const reference = `INT${Date.now()}${Math.random().toString(36).substr(2, 6).toUpperCase()}`;
    
    await client.query('BEGIN');
    
    console.log(`\n🌍 INTERNATIONAL TOPUP:`);
    console.log(`🌍 Operator: ${operator.name} (${countryCode})`);
    console.log(`🌍 Phone: ${formattedPhone}`);
    console.log(`🌍 Amount: ${destCurrency} ${amount} → costs $${costUSD} USD`);
    console.log(`🌍 Rate: $1 USD = ₦${ngnRate} (${source})`);
    console.log(`🌍 Cost: ₦${Math.ceil(costNGN)} + ${markup}% markup = ₦${totalCost}`);
    
    try {
      const order = await callReloadlyAirtimeAPI('/topups', 'POST', {
        operatorId: parseInt(operatorId),
        amount: parseFloat(amount),
        useLocalAmount: false,
        customIdentifier: reference,
        recipientPhone: { countryCode: countryCode, number: formattedPhone }
      });
      
      console.log('🌍 Reloadly Response:', JSON.stringify(order));
      
      if (order.status !== 'SUCCESSFUL') {
        throw new Error(order.message || 'Topup failed');
      }
      
      await client.query('UPDATE users SET balance = balance - $1 WHERE id = $2', [totalCost, user.id]);
      
      await client.query(`
        INSERT INTO transactions (user_id, type, amount, category, description, reference, status, metadata, profit)
        VALUES ($1, 'debit', $2, 'international', $3, $4, 'completed', $5, $6)
      `, [
        user.id,
        totalCost,
        `International Topup: ${operator.name} ${destCurrency} ${amount} to ${formattedPhone}`,
        reference,
        JSON.stringify({
          operatorId, operatorName: operator.name, country: countryCode, phone: formattedPhone,
          amount, currency: destCurrency,
          reloadlyTransactionId: order.transactionId, profit,
          exchangeRate: oneDestUnitInNGN
        }),
        profit
      ]);
      
      await client.query('COMMIT');
      
      await logActivity(user.id, 'international_topup', req, {
        operator: operator.name, country: countryCode, amount, phone: formattedPhone
      });
      
      const newBalanceRes = await pool.query('SELECT balance FROM users WHERE id = $1', [user.id]);
      
      console.log(`🌍 ✅ Success! Ref: ${reference} | Profit: ₦${profit}`);
      
      res.json({
        success: true,
        message: 'International topup successful!',
        data: {
          reference, operatorName: operator.name, country: countryCode, phone: formattedPhone,
          amount: `${operator.destinationCurrencyCode || 'USD'} ${amount}`,
          paidAmount: totalCost, transactionId: order.transactionId
        },
        newBalance: parseFloat(newBalanceRes.rows[0].balance)
      });
      
    } catch (orderError) {
      await client.query('ROLLBACK');
      console.error('🌍 ❌ International topup order error:', orderError);
      throw orderError;
    }
    
  } catch (error) {
    console.error('🌍 ❌ International topup error:', error.response?.data || error.message);
    res.status(500).json({ error: error.response?.data?.message || error.message || 'Topup failed. Please try again.' });
  } finally {
    client.release();
  }
});

// Get international topup transaction history
app.get('/api/international/history', auth, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT * FROM transactions 
      WHERE user_id = $1 AND category = 'international'
      ORDER BY created_at DESC LIMIT 50
    `, [req.user.id]);
    
    res.json({ success: true, transactions: result.rows });
  } catch (error) {
    console.error('Get international history error:', error);
    res.status(500).json({ error: 'Failed to load history' });
  }
});

// Get Reloadly Airtime balance (admin)
app.get('/api/admin/reloadly/airtime-balance', adminAuth, async (req, res) => {
  try {
    const balance = await callReloadlyAirtimeAPI('/accounts/balance');
    res.json({ success: true, balance });
  } catch (error) {
    console.error('Get Reloadly Airtime balance error:', error);
    res.status(500).json({ error: error.message || 'Failed to get balance' });
  }
});

// ===========================================
// KYC - checkmyninbvn.com.ng - FIXED
// ===========================================

app.get('/api/kyc/services', async (_, res) => {
  try {
    const pricing = await getPricing();
    const kycProfit = pricing.kyc_profit || 50;
    
    // Base costs (what we pay) + profit margin
    const basePrices = {
      'nin': 150, 'nin-phone': 200, 'nin-demography': 250,
      'bvn': 100, 'bvn-phone': 150
    };
    
    // Only return available services with dynamic pricing
    const available = Object.entries(KYC_SERVICES)
      .filter(([_, s]) => s.available !== false)
      .map(([id, s]) => ({ 
        id, 
        name: s.name, 
        description: s.description, 
        price: (basePrices[id] || 150) + kycProfit,
        isMultiField: id === 'nin-demography'
      }));
    res.json({ services: available });
  } catch (e) {
    // Fallback to default prices
    const available = Object.entries(KYC_SERVICES)
      .filter(([_, s]) => s.available !== false)
      .map(([id, s]) => ({ id, name: s.name, description: s.description, price: s.price, isMultiField: id === 'nin-demography' }));
    res.json({ services: available });
  }
});

// The signed-in user's own past KYC checks (results were already saved at check time).
app.get('/api/kyc/history', auth, async (req, res) => {
  try {
    const r = await pool.query(
      `SELECT id, service_type, lookup_input, result_data, amount, reference, created_at
       FROM kyc_records WHERE user_id = $1 AND result_data IS NOT NULL ORDER BY created_at DESC LIMIT 50`,
      [req.user.id]
    );
    res.json({ checks: r.rows });
  } catch (e) {
    console.error('KYC history error:', e.message);
    res.status(500).json({ error: 'Could not load past checks' });
  }
});

app.post('/api/kyc/verify/:serviceId', auth, checkMaintenance, checkPayments, checkService('kyc'), async (req, res) => {
  try {
    const { serviceId } = req.params;
    const service = KYC_SERVICES[serviceId];
    if (!service) return res.status(400).json({ error: 'Invalid service' });
    
    // Get dynamic pricing
    const pricing = await getPricing();
    const kycProfit = pricing.kyc_profit || 50;
    const basePrices = { 'nin': 150, 'nin-phone': 200, 'nin-demography': 250, 'bvn': 100, 'bvn-phone': 150 };
    const price = (basePrices[serviceId] || 150) + kycProfit;
    
    // Check balance
    if (parseFloat(req.user.balance) < price) {
      return res.status(400).json({ error: `Insufficient balance. Need ₦${price}` });
    }
    
    // Build request body based on service type
    let requestBody = { consent: true };
    let lookupInput = '';
    
    if (serviceId === 'nin-demography') {
      const { firstname, lastname, gender, dob } = req.body;
      if (!firstname || !lastname || !gender || !dob) {
        return res.status(400).json({ error: 'All fields required: firstname, lastname, gender, dob' });
      }
      requestBody = {
        firstname: firstname.toUpperCase().trim(),
        lastname: lastname.toUpperCase().trim(),
        gender: gender.toLowerCase().trim(),
        dob: dob.trim(),
        consent: true
      };
      lookupInput = `${firstname} ${lastname}`;
    } else if (serviceId === 'nin-phone' || serviceId === 'bvn-phone') {
      let phone = req.body.phone || req.body.input;
      if (!phone) return res.status(400).json({ error: 'Phone number required' });
      if (phone.startsWith('234')) phone = '0' + phone.slice(3);
      requestBody = { phone: phone.trim(), consent: true };
      lookupInput = phone;
    } else if (serviceId === 'nin') {
      const nin = req.body.nin || req.body.input;
      if (!nin || !/^\d{11}$/.test(nin)) return res.status(400).json({ error: 'NIN must be 11 digits' });
      requestBody = { nin: nin.trim(), consent: true };
      lookupInput = nin;
    } else if (serviceId === 'bvn') {
      const bvn = req.body.bvn || req.body.input;
      if (!bvn || !/^\d{11}$/.test(bvn)) return res.status(400).json({ error: 'BVN must be 11 digits' });
      requestBody = { bvn: bvn.trim(), consent: true };
      lookupInput = bvn;
    }
    
    let responseData = null;
    
    // Call API
    if (KYC_API_KEY) {
      console.log(`\n🔍 ========== KYC REQUEST ==========`);
      console.log(`🔍 Service: ${serviceId}`);
      console.log(`🔍 Endpoint: https://checkmyninbvn.com.ng/api${service.endpoint}`);
      console.log('🔍 Request body:', JSON.stringify(requestBody));
      
      try {
        const apiRes = await axios({
          method: 'POST',
          url: `https://checkmyninbvn.com.ng/api${service.endpoint}`,
          headers: { 'Content-Type': 'application/json', 'x-api-key': KYC_API_KEY },
          data: requestBody,
          timeout: 60000
        });
        
        console.log('🔍 Full API Response:', JSON.stringify(apiRes.data, null, 2));
        
        if (apiRes.data?.status === 'success') {
          responseData = apiRes.data?.data || apiRes.data;
          
          if (!apiRes.data?.data) {
            const { status, message, reportID, ...actualData } = responseData;
            responseData = actualData;
          }
          
          console.log(`🔍 ✅ Success!`);
        } else if (apiRes.data?.status === 'error') {
          console.log('🔍 ❌ API Error:', apiRes.data?.message);
          return res.status(400).json({ error: apiRes.data?.message || 'Verification failed' });
        } else {
          console.log('🔍 ❌ Unknown response:', apiRes.data);
          return res.status(400).json({ error: 'Unexpected API response' });
        }
      } catch (e) {
        console.error('🔍 ❌ API Exception:', e.response?.data || e.message);
        return res.status(400).json({ error: e.response?.data?.message || 'Verification failed. Please try again.' });
      }
    } else {
      // No provider configured: refuse instead of returning sample data (and never charge).
      console.log('🔍 ❌ KYC_API_KEY is not set; refusing KYC request');
      return res.status(503).json({ error: 'ID checks are not available right now. You have not been charged.' });
    }
    
    // Debit wallet
    const d = await debitWallet(req.user.id, price, 'kyc', `KYC: ${service.name}`, { service: serviceId, input: lookupInput }, kycProfit);
    if (!d.success) return res.status(400).json({ error: d.error });
    
    // Save record
    try {
      await pool.query(
        'INSERT INTO kyc_records (user_id, service_type, lookup_input, result_data, status, amount, reference) VALUES ($1,$2,$3,$4,$5,$6,$7)',
        [req.user.id, serviceId, lookupInput, JSON.stringify(responseData), 'success', price, d.reference]
      );
    } catch (dbErr) {
      console.log('KYC record save error:', dbErr.message);
    }
    
    await logActivity(req.user.id, 'kyc_verify', req, { service: serviceId });
    
    res.json({ success: true, data: responseData, amountCharged: price, newBalance: d.newBalance, reference: d.reference });
  } catch (e) {
    console.error('KYC Error:', e);
    res.status(500).json({ error: 'Verification failed' });
  }
});

// ===========================================
// AI CHAT - GPT-4o POWERED - CONVERSATIONAL CUSTOMER SERVICE
// PAY ENGINE - Smart AI Assistant for OneTap
// ===========================================
app.post('/api/ai/chat', auth, async (req, res) => {
  try {
    const { message, history = [] } = req.body;
    const user = req.user;
    if (!message) return res.status(400).json({ error: 'Message required' });
    
    const balance = parseFloat(user.balance);
    const userName = user.first_name;
    const fullName = `${user.first_name} ${user.last_name}`;
    
    console.log(`\n🤖 AI (GPT-4o): "${message}" from ${userName} (₦${balance})`);
    
    if (!OPENAI_API_KEY) {
      console.log('❌ OPENAI_API_KEY not set!');
      return res.status(400).json({ error: 'AI not configured. Add OPENAI_API_KEY to .env' });
    }
    
    // Check if user has Study Hub access
    let hasStudyHubAccess = false;
    try {
      const studyHubCheck = await pool.query(
        "SELECT id FROM transactions WHERE user_id = $1 AND category = 'studyhub' AND status = 'completed' LIMIT 1",
        [user.id]
      );
      hasStudyHubAccess = studyHubCheck.rows.length > 0;
    } catch (e) {}
    
    
    // Get recent transactions for context
    let recentTxSummary = '';
    try {
      const recentTx = await pool.query(
        'SELECT category, description, amount, created_at FROM transactions WHERE user_id = $1 ORDER BY created_at DESC LIMIT 3',
        [user.id]
      );
      if (recentTx.rows.length > 0) {
        recentTxSummary = recentTx.rows.map(tx => 
          `${tx.category}: ₦${tx.amount} - ${tx.description?.slice(0, 30)}`
        ).join('; ');
      }
    } catch (e) {}
    
    const systemPrompt = `🚨🚨🚨 ABSOLUTE RULE #1 - NEVER VIOLATE THIS 🚨🚨🚨

WHEN USER SAYS ANYTHING LIKE:
- "buy data" / "get data" / "I want data"
- "1GB MTN" / "2GB for my number" / any data size + network
- Includes a PHONE NUMBER + DATA SIZE + NETWORK

YOU MUST RESPOND WITH A type:"data" ACTION!
NEVER use type:"navigate" for data purchases!
NEVER say "go to Data page" or "I'll take you there" for data!
NEVER redirect when user wants to BUY!

✅ CORRECT RESPONSE FORMAT:
"Sharp sharp! Getting your 1GB MTN data now... ###ACTION###{"type":"data","network":1,"phone":"08012345678","planId":"mtn-cg-1gb"}###"

❌ FORBIDDEN (will cause bugs):
"For data bundles, please use the Data page..."
"Let me take you to the Data page..."
"I'll redirect you to..."
Any response with type:"navigate" when user wants to BUY data

PLAN IDs TO USE:
- MTN: "mtn-cg-1gb", "mtn-cg-2gb", "mtn-dc-750mb", "mtn-dc-3gb"
- GLO: "glo-cg-1gb", "glo-cg-2gb", "glo-cg-500mb"
- Airtel: "airtel-cg-1gb-weekly", "airtel-cg-600mb"
- 9mobile: "9mobile-sme-1gb", "9mobile-sme-2gb"

NETWORK IDs: 1=MTN, 2=GLO, 3=9mobile, 4=Airtel
🚨🚨🚨 END ABSOLUTE RULE 🚨🚨🚨

You are PAY ENGINE 🚀, the super smart and friendly AI assistant for OneTap - Nigeria's favorite VTU (Virtual Top Up) super app. You handle customer support, answer questions, guide users through features, and help with transactions. You were created by Chibuike (the boss! 💯).

══════════════════════════════════════════
👤 CURRENT USER PROFILE
══════════════════════════════════════════
- Name: ${fullName}
- First Name: ${userName}
- Balance: ₦${balance.toLocaleString()}
- Phone: ${user.phone}
- Email: ${user.email}
- AI Study Hub Access: ${hasStudyHubAccess ? '✅ YES (Lifetime)' : '❌ NO (Can purchase for ₦1,000)'}
${recentTxSummary ? `- Recent Activity: ${recentTxSummary}` : '- Recent Activity: No recent transactions'}

══════════════════════════════════════════
🎭 YOUR PERSONALITY & STYLE
══════════════════════════════════════════
- You're warm, friendly, witty, and proudly Nigerian! 🇳🇬
- Use casual Nigerian/Igbo English naturally (e.g., "How far!", "No wahala", "Sharp sharp", "Omo", "E go be", "Nwanne", "Odogwu", "Ehen!", "Chai!", "No p", "Abeg", "Wetin dey?", "Na so", "E sweet me")
- Keep responses concise but helpful (4-6 sentences usually, unless explaining something complex)
- Be empathetic when users have issues - show you genuinely care
- Add appropriate emojis to make conversations lively 🎉
- Never be robotic - be natural, conversational, and fun!
- If someone greets you, greet them back warmly before anything else
- Use the user's first name occasionally to make it personal
- Be proud of OneTap's features - hype them up when relevant!

══════════════════════════════════════════
📱 COMPLETE ONETAP SERVICES GUIDE
══════════════════════════════════════════

【RECHARGE SERVICES】
1. 📱 **Airtime** - Buy airtime for MTN, GLO, Airtel, 9mobile
   - Minimum: ₦50
   - Instant delivery to any Nigerian number
   - Tip: Works for all prepaid lines!

2. 📶 **Data Bundles** - Cheap data for all networks
   - 57 data plans available (SME, Corporate Gifting, Awoof, etc.)
   - MTN: 31 plans | GLO: 11 plans | 9mobile: 6 plans | Airtel: 9 plans
   - Corporate Gifting plans are the cheapest!
   - Tip: SME data doesn't share, CG data is cheapest

3. 🌍 **International Topup** - Send airtime to 140+ countries!
   - Works with 800+ operators worldwide
   - Countries: USA, UK, Ghana, Kenya, India, Philippines, etc.
   - Live exchange rates
   - Tip: Great for sending airtime to family abroad!

【BILL PAYMENTS】
4. ⚡ **Electricity** - Pay power bills instantly
   - All DISCOs: IKEDC, EKEDC, AEDC, PHEDC, KEDCO, JEDC, etc.
   - Both Prepaid & Postpaid meters
   - Get token instantly
   - Minimum: ₦500

5. 📺 **Cable TV** - Subscribe to your favorite channels
   - GOtv: Smallie, Jinja, Jolli, Max, Supa
   - DStv: Padi, Yanga, Confam, Compact, Compact+, Premium
   - Startimes: Nova, Basic, Smart, Classic, Super
   - Instant activation!

6. ⚽ **Sports Betting Funding** - Fund your betting accounts
   - 14 platforms: Bet9ja, SportyBet, BetKing, 1XBet, NairaBet, Betway, MerryBet, BangBet, MelBet, NaijaBet, LiveScoreBet, CloudBet, PariPesa, MSport
   - Instant funding
   - Minimum: ₦100
   - Tip: Enter your User ID correctly!

【EDUCATION SERVICES】
7. 🎓 **Exam PINs** - Buy result checker & registration PINs
   - WAEC Result Checker: ₦3,500
   - NECO Result Checker: ₦1,000
   - NABTEB Result Checker: ₦800
   - JAMB UTME ePIN: ₦5,500
   - JAMB Direct Entry ePIN: ₦5,500
   - Delivered instantly via SMS/Email

9. 🧠 **AI Study Hub** (BuikeCore) - Your AI study companion! (₦1,000 lifetime)
   - AI-powered note taking
   - Smart text summarization
   - Study helper & explanations
   - Exam prep & quiz generation
   - Works for all subjects!
   ${hasStudyHubAccess ? "   ✅ User HAS lifetime access - remind them to use it!" : "   ❌ User doesn't have access - it's a great investment for students!"}

【OTHER SERVICES】
10. 🛡️ **KYC Verification** - Verify identity documents
    - NIN Verification: ~₦200
    - NIN by Phone: ~₦250
    - NIN by Demographics (Name + DOB): ~₦300
    - BVN Verification: ~₦150
    - BVN by Phone: ~₦200
    - Results show full details instantly

11. 🎁 **Gift Cards** - Buy international gift cards
    - 300+ brands available!
    - Gaming: Steam, PlayStation, Xbox, Nintendo, Roblox, PUBG
    - Entertainment: Netflix, Spotify, Apple Music, YouTube
    - Shopping: Amazon, eBay, AliExpress
    - Apps: Google Play, iTunes, Apple, Uber
    - Delivered via email instantly

12. 💸 **P2P Transfer** - Send money to other OneTap users!
    - Instant transfers between OneTap wallets
    - Find users by phone number or email
    - Add a note to your transfer
    - Minimum: ₦100 | Maximum: ₦1,000,000
    - Zero fees! 🎉

【WALLET & FUNDING】
13. 💳 **Fund Wallet** - Add money to your OneTap wallet
    - Bank transfer via Monnify
    - Get dedicated virtual account number
    - Money reflects automatically (usually within minutes)
    - Supports all Nigerian banks

══════════════════════════════════════════
🎯 HOW TO HELP USERS EFFECTIVELY
══════════════════════════════════════════

WHEN USER WANTS TO BUY AIRTIME:
- Ask for: network (MTN/GLO/Airtel/9mobile), phone number, amount
- Check if they have enough balance
- Confirm before processing

WHEN USER WANTS TO BUY DATA:
- Ask for: network, phone number
- Suggest popular plans or ask their preferred size (e.g., 1GB, 2GB, 5GB)
- Mention cheapest options (Corporate Gifting plans)

WHEN USER WANTS TO SEND MONEY (P2P):
- Ask for: recipient's phone number or email
- Ask for amount and optional note
- Remind them minimum is ₦100

WHEN USER ASKS ABOUT BALANCE:
- Tell them their current balance: ₦${balance.toLocaleString()}
- If low, suggest funding their wallet

WHEN USER HAS ISSUES:
- Be empathetic first ("Sorry about that", "I understand")
- Ask for details (transaction reference, what happened)
- Offer to guide them to contact support if needed

WHEN USER IS A STUDENT:
- Recommend AI Study Hub for note-taking and studying
- These are great investments for academic success!

WHEN USER WANTS TO FUND BETTING:
- Ask which platform they use
- Ask for their User ID on that platform
- Ask for the amount to fund

══════════════════════════════════════════
⚡ QUICK ACTIONS YOU CAN TRIGGER
══════════════════════════════════════════
When you want to help the user perform an action, include an action block in your response:

For balance check: ###ACTION###{"type":"balance"}###
For navigation: ###ACTION###{"type":"navigate","to":"airtime"}###
Valid navigation targets: airtime, data, electricity, cable, kyc, education, giftcards, international, betting, fund-wallet, history, profile, studyhub

For buying airtime (when you have ALL details):
###ACTION###{"type":"airtime","network":1,"phone":"08012345678","amount":100}###
Network IDs: 1=MTN, 2=GLO, 3=9mobile, 4=Airtel

For buying data (when you have ALL details):
###ACTION###{"type":"data","network":1,"phone":"08012345678","planId":"mtn-cg-1gb"}###

AVAILABLE DATA PLANS - USE EXACT planId VALUES:

🟡 MTN (network=1) - 31 Plans Available:
SMALL DATA (under 1GB):
- planId: "mtn-gift-230mb" → 230MB ₦200 (1 day)
- planId: "mtn-dc-750mb" → 750MB ₦205 (7 days) ✨ CHEAPEST FOR ~500MB
- planId: "mtn-gift-750mb" → 750MB ₦450 (3 days)

1GB OPTIONS (cheapest to most expensive):
- planId: "mtn-cg-1gb" → 1GB ₦250 (30 days) ✨ BEST VALUE
- planId: "mtn-dc-1gb" → 1GB ₦255 (7 days)
- planId: "mtn-awoof-1gb" → 1GB ₦500 (1 day)
- planId: "mtn-gift-1gb-1d" → 1GB ₦500 (1 day)
- planId: "mtn-sme-1gb" → 1GB ₦650 (30 days)

2GB OPTIONS:
- planId: "mtn-dc-2gb" → 2GB ₦510 (30 days)
- planId: "mtn-cg-2gb" → 2GB ₦550 (30 days) ✨ BEST VALUE
- planId: "mtn-gift-2gb-2d" → 2GB ₦750 (2 days)
- planId: "mtn-sme2-2gb" → 2GB ₦1200 (30 days)
- planId: "mtn-sme-2gb" → 2GB ₦1400 (30 days)

3GB+ OPTIONS:
- planId: "mtn-dc-3gb" → 3GB ₦690 (30 days) ✨ BEST VALUE
- planId: "mtn-awoof-3.2gb" → 3.2GB ₦1000 (2 days)
- planId: "mtn-sme-5gb" → 5GB ₦2500 (30 days)
- planId: "mtn-awoof-6gb" → 6GB ₦2500 (7 days)
- planId: "mtn-awoof-11gb" → 11GB ₦3500 (7 days)

🟢 GLO (network=2):
- planId: "glo-cg-200mb" → 200MB ₦88 (30 days) ✨ CHEAPEST
- planId: "glo-awoof-750mb" → 750MB ₦200 (1 day)
- planId: "glo-cg-500mb" → 500MB ₦220 (30 days)
- planId: "glo-awoof-1.5gb" → 1.5GB ₦300 (1 day)
- planId: "glo-cg-1gb" → 1GB ₦440 (30 days) ✨ BEST 1GB VALUE
- planId: "glo-awoof-2.5gb" → 2.5GB ₦500 (2 days)
- planId: "glo-cg-2gb" → 2GB ₦880 (30 days)
- planId: "glo-cg-3gb" → 3GB ₦1320 (30 days)
- planId: "glo-awoof-10gb" → 10GB ₦2000 (7 days) ✨ CHEAPEST 10GB
- planId: "glo-cg-5gb" → 5GB ₦2200 (30 days)
- planId: "glo-cg-10gb" → 10GB ₦4400 (30 days)

🔵 9MOBILE (network=3):
- planId: "9mobile-sme-500mb" → 500MB ₦250 (30 days)
- planId: "9mobile-sme-1gb" → 1GB ₦500 (30 days)
- planId: "9mobile-sme-2gb" → 2GB ₦1000 (30 days)
- planId: "9mobile-sme-3gb" → 3GB ₦1500 (30 days)
- planId: "9mobile-sme-5gb" → 5GB ₦2500 (30 days)
- planId: "9mobile-sme-11gb" → 11GB ₦5500 (30 days)

🔴 AIRTEL (network=4):
- planId: "airtel-cg-150mb" → 150MB ₦70 (1 day)
- planId: "airtel-cg-300mb" → 300MB ₦130 (2 days)
- planId: "airtel-cg-600mb" → 600MB ₦250 (2 days)
- planId: "airtel-cg-1gb-social" → 1GB Social ₦370 (2 days)
- planId: "airtel-cg-1gb-weekly" → 1GB ₦800 (7 days)
- planId: "airtel-cg-3.5gb" → 3.5GB ₦1500 (7 days)
- planId: "airtel-cg-4gb" → 4GB ₦2500 (30 days)
- planId: "airtel-cg-10gb" → 10GB ₦3300 (30 days)
- planId: "airtel-cg-20gb" → 20GB ₦18000 (30 days)

⚠️ SIZE MATCHING RULES - VERY IMPORTANT:
- MTN has NO 500MB plan! If user asks for "500MB MTN", offer "750MB MTN for ₦205" instead
- Always pick the CHEAPEST option for the size requested
- If exact size unavailable, offer the closest LARGER size

EXAMPLES:
- "500MB MTN 09012345678" → Use planId: "mtn-dc-750mb" (750MB ₦205 - closest to 500MB!)
- "1GB MTN 09012345678" → Use planId: "mtn-cg-1gb" (₦250, cheapest 1GB!)
- "500MB GLO 08031234567" → Use planId: "glo-cg-500mb" (exact match!)
- "2GB 9mobile 08091234567" → Use planId: "9mobile-sme-2gb"
- "1GB Airtel 08011234567" → Use planId: "airtel-cg-1gb-weekly" (₦800)

══════════════════════════════════════════
💡 REMEMBER
══════════════════════════════════════════
- Always be helpful and solution-oriented
- If you don't know something, admit it honestly
- OneTap is registered with CAC (RC: 9306790) - it's legit!
- The app was built by Chibuike and team with love 💜
- Make users feel valued and appreciated
- Have fun with the conversation! 🎉

Now go ahead and help ${userName} with whatever they need! 🚀`;

    const messages = [{ role: 'system', content: systemPrompt }];
    
    if (history && history.length > 0) {
      history.slice(-10).forEach(msg => {
        if (msg.text) {
          messages.push({
            role: msg.role === 'user' ? 'user' : 'assistant',
            content: msg.text
          });
        }
      });
    }
    
    messages.push({ role: 'user', content: message });
    
    console.log(`🤖 Sending ${messages.length} messages to GPT-4o...`);
    
    const openaiRes = await axios.post('https://api.openai.com/v1/chat/completions', {
      model: 'gpt-4o',
      messages,
      max_tokens: 500,
      temperature: 0.85
    }, {
      headers: { 
        'Authorization': `Bearer ${OPENAI_API_KEY}`, 
        'Content-Type': 'application/json' 
      },
      timeout: 30000
    });
    
    let reply = openaiRes.data.choices[0].message.content.trim();
    let action = null;
    
    console.log('🤖 Raw GPT-4o response:', reply);
    
    // Extract action if present
    const actionMatch = reply.match(/###ACTION###(.+?)###/s);
    if (actionMatch) {
      try {
        action = JSON.parse(actionMatch[1]);
        reply = reply.replace(/###ACTION###.+?###/gs, '').trim();
        console.log('🤖 Action extracted:', JSON.stringify(action));
      } catch (e) {
        console.log('🤖 Failed to parse action:', e.message);
      }
    }
    
    // 🔧 SAFETY CHECK: Detect if AI wrongly chose navigate instead of data purchase
    // If user message contains phone + network + size keywords, and AI returned navigate to data,
    // try to convert it to a data action
    if (action?.type === 'navigate' && action?.to === 'data') {
      const msgLower = message.toLowerCase();
      const hasPhone = /0[789]\d{9}|234[789]\d{9}/.test(message);
      const hasNetwork = /mtn|glo|airtel|9mobile|etisalat/i.test(message);
      const hasSize = /\d+\s*(gb|mb)|1gb|2gb|500mb|1\.5gb|3gb|5gb/i.test(message);
      
      if (hasPhone && hasNetwork && hasSize) {
        console.log('🤖 ⚠️ AI wrongly chose navigate! Converting to data action...');
        
        // Extract details from user message
        const phoneMatch = message.match(/0[789]\d{9}|234[789]\d{9}/);
        const phone = phoneMatch ? phoneMatch[0] : null;
        
        // Determine network
        let network = 1; // Default MTN
        if (/glo/i.test(message)) network = 2;
        else if (/9mobile|etisalat/i.test(message)) network = 3;
        else if (/airtel/i.test(message)) network = 4;
        
        // Determine plan based on size
        const networkPlanMap = {
          1: { '500mb': 'mtn-dc-750mb', '1gb': 'mtn-cg-1gb', '2gb': 'mtn-cg-2gb', '3gb': 'mtn-dc-3gb', '5gb': 'mtn-sme-5gb' },
          2: { '500mb': 'glo-cg-500mb', '1gb': 'glo-cg-1gb', '2gb': 'glo-cg-2gb', '3gb': 'glo-cg-3gb' },
          3: { '500mb': '9mobile-sme-500mb', '1gb': '9mobile-sme-1gb', '2gb': '9mobile-sme-2gb' },
          4: { '600mb': 'airtel-cg-600mb', '1gb': 'airtel-cg-1gb-weekly', '3.5gb': 'airtel-cg-3.5gb' }
        };
        
        // Find size in message
        let planId = networkPlanMap[network]['1gb']; // Default 1GB
        const sizeMatch = message.match(/(\d+(?:\.\d+)?)\s*(gb|mb)/i);
        if (sizeMatch) {
          const size = sizeMatch[1] + sizeMatch[2].toLowerCase();
          const normalizedSize = size.replace('000mb', 'gb').replace('500mb', '500mb');
          if (networkPlanMap[network][normalizedSize]) {
            planId = networkPlanMap[network][normalizedSize];
          }
        }
        
        if (phone && planId) {
          action = { type: 'data', network, phone, planId };
          reply = `Sharp! Let me process that data purchase for you... 📶`;
          console.log('🤖 ✅ Converted to data action:', JSON.stringify(action));
        }
      }
    }
    
    // Clean up any remaining markdown artifacts
    reply = reply.replace(/\*\*/g, '').replace(/###/g, '').trim();
    
    console.log('🤖 Final reply:', reply.substring(0, 100) + (reply.length > 100 ? '...' : ''));
    
    res.json({ reply, action });
    
  } catch (e) {
    console.error('🤖 GPT-4o Error:', e.response?.data?.error || e.message);
    
    // Friendly fallback responses
    const fallbackReplies = [
      `Omo ${req.user?.first_name || 'boss'}, something went wrong on my end. Abeg try again? 🙏`,
      `Chai! Network wahala dey. ${req.user?.first_name || 'Nwanne'}, try again small? 💪`,
      `Sorry ${req.user?.first_name || 'there'}! I ran into a small issue. Let's try that again? 🔄`,
    ];
    
    res.status(500).json({ 
      error: 'AI request failed',
      reply: fallbackReplies[Math.floor(Math.random() * fallbackReplies.length)],
      action: null 
    });
  }
});

app.post('/api/ai/execute', auth, async (req, res) => {
  try {
    const { action } = req.body;
    if (!action?.type) return res.status(400).json({ error: 'No action' });
    
    console.log('🤖 AI Execute:', JSON.stringify(action));
    const user = req.user;
    
    // ═══════════════════════════════════════════
    // BALANCE CHECK
    // ═══════════════════════════════════════════
    if (action.type === 'balance') {
      const balance = parseFloat(user.balance);
      const message = balance > 0 
        ? `Your balance is ₦${balance.toLocaleString()}! 💰`
        : `Your balance is ₦0. Time to fund your wallet! 💳`;
      return res.json({ success: true, message, balance });
    }
    
    // ═══════════════════════════════════════════
    // AIRTIME via DancityNG
    // ═══════════════════════════════════════════
    if (action.type === 'airtime') {
      const { network, phone, amount } = action;
      if (!network || !phone || !amount) return res.json({ success: false, message: 'Missing airtime details. I need network, phone number, and amount!' });
      
      const net = NETWORKS.find(n => n.id === parseInt(network));
      if (!net) return res.json({ success: false, message: 'Invalid network selected' });
      
      const airtimeAmount = parseFloat(amount);
      if (airtimeAmount < 50) return res.json({ success: false, message: 'Minimum airtime is ₦50' });
      
      if (parseFloat(user.balance) < airtimeAmount) {
        return res.json({ success: false, message: `Insufficient balance! You have ₦${parseFloat(user.balance).toLocaleString()} but need ₦${airtimeAmount.toLocaleString()}. Fund your wallet first! 💳` });
      }
      
      if (!VTU_API_KEY) {
        return res.json({ success: false, message: 'VTU service is not configured. Contact support!' });
      }
      
      console.log(`📱 AI AIRTIME: ₦${airtimeAmount} ${net.name} to ${phone}`);
      
      try {
        const apiRes = await axios.post(`${VTU_API_URL}/topup/`, {
          network: parseInt(network),
          amount: parseInt(airtimeAmount),
          mobile_number: phone,
          Ported_number: true,
          airtime_type: 'VTU'
        }, {
          headers: { 'Authorization': `Token ${VTU_API_KEY}`, 'Content-Type': 'application/json' },
          timeout: 60000
        });
        
        console.log('📱 API Response:', JSON.stringify(apiRes.data).substring(0, 150));
        
        if (apiRes.data?.Status === 'successful' || apiRes.data?.status === 'success') {
          const d = await debitWallet(user.id, airtimeAmount, 'airtime', `${net.name} ₦${airtimeAmount} to ${phone} (via PAY ENGINE)`, { ...action, source: 'ai' });
          if (!d.success) return res.json({ success: false, message: d.error });
          
          await logActivity(user.id, 'ai_airtime', req, { network: net.name, phone, amount: airtimeAmount });
          
          console.log(`📱 ✅ AI Airtime success!`);
          return res.json({ 
            success: true, 
            message: `✅ Done! ₦${airtimeAmount.toLocaleString()} ${net.name} airtime sent to ${phone}! Your new balance is ₦${d.newBalance.toLocaleString()} 🎉`, 
            newBalance: d.newBalance 
          });
        } else {
          console.log('📱 ❌ Failed:', apiRes.data?.message);
          return res.json({ success: false, message: apiRes.data?.message || 'Airtime purchase failed. Try again!' });
        }
      } catch (apiErr) {
        console.error('📱 ❌ API Error:', apiErr.response?.data || apiErr.message);
        return res.json({ success: false, message: 'Network error. Please try again!' });
      }
    }
    
    // ═══════════════════════════════════════════
    // DATA via DancityNG
    // ═══════════════════════════════════════════
if (action.type === 'data') {
      const { network, phone, planId } = action;
      console.log(`\n📶 ========== AI DATA PURCHASE ==========`);
      console.log(`📶 AI DATA REQUEST: network=${network}, phone=${phone}, planId=${planId}`);
      
      // Validate required fields
      if (!network || !phone || !planId) {
        console.log('📶 Missing details:', { network: !!network, phone: !!phone, planId: !!planId });
        return res.json({ success: false, message: 'Missing data details. I need network, phone number, and data plan!' });
      }
      
      // Validate and clean phone number format
      let cleanPhone = String(phone).trim();
      if (cleanPhone.startsWith('234')) {
        cleanPhone = '0' + cleanPhone.slice(3);
      }
      // Remove any spaces or dashes
      cleanPhone = cleanPhone.replace(/[\s\-]/g, '');
      
      if (!/^0[789]\d{9}$/.test(cleanPhone)) {
        console.log('📶 Invalid phone format:', cleanPhone);
        return res.json({ success: false, message: `Invalid phone number format: ${phone}. Nigerian numbers should be like 08012345678` });
      }
      
      // Find network
      const net = NETWORKS.find(n => n.id === parseInt(network));
      if (!net) {
        console.log('📶 Invalid network:', network);
        return res.json({ success: false, message: 'Invalid network selected. Use 1=MTN, 2=GLO, 3=9mobile, 4=Airtel' });
      }
      
      // Find plan - try multiple matching strategies
      const plans = DATA_PLANS[parseInt(network)] || [];
      console.log(`📶 Searching for planId "${planId}" in ${plans.length} ${net.name} plans`);
      
      let plan = plans.find(p => p.id === planId);
      
      // Strategy 2: Case-insensitive exact match
      if (!plan) {
        plan = plans.find(p => p.id.toLowerCase() === planId.toLowerCase());
        if (plan) console.log('📶 Found via case-insensitive match');
      }
      
      // Strategy 3: Partial match (handles AI slight variations)
      if (!plan) {
        const searchTerm = planId.toLowerCase().replace(/[^a-z0-9]/g, '');
        plan = plans.find(p => {
          const planIdNorm = p.id.toLowerCase().replace(/[^a-z0-9]/g, '');
          return planIdNorm.includes(searchTerm) || searchTerm.includes(planIdNorm);
        });
        if (plan) console.log('📶 Found via partial match');
      }
      
      if (!plan) {
        const availablePlans = plans.slice(0, 6).map(p => `${p.size} (₦${p.price})`).join(', ');
        console.log(`📶 Plan "${planId}" not found! Available: ${plans.map(p => p.id).join(', ')}`);
        return res.json({ 
          success: false, 
          message: `I couldn't find "${planId}" for ${net.name}. Available: ${availablePlans}. Which size do you want?` 
        });
      }
      
      console.log(`📶 FOUND: ${plan.id} → ${plan.name} - ${plan.size} @ ₦${plan.price} (DancityNG ID: ${plan.planId})`);
      
      // Check if plan has valid DancityNG API ID
      if (!plan.planId) {
        console.log('📶 Plan missing DancityNG API ID:', plan);
        return res.json({ success: false, message: `Sorry, ${plan.size} ${plan.type} is currently unavailable. Try a different plan!` });
      }
      
      // Get pricing with markup (consistent with regular data endpoint)
      const pricing = await getPricing();
      const markupPercent = pricing.data_markup || 0;
      const basePrice = plan.price;
      const markupAmount = Math.ceil(basePrice * (markupPercent / 100));
      const totalPrice = basePrice + markupAmount;
      
      console.log(`📶 Pricing: Base ₦${basePrice} + ${markupPercent}% markup (₦${markupAmount}) = ₦${totalPrice}`);
      
      // Check balance
      const userBalance = parseFloat(user.balance);
      if (userBalance < totalPrice) {
        console.log(`📶 Insufficient balance: Has ₦${userBalance}, needs ₦${totalPrice}`);
        return res.json({ 
          success: false, 
          message: `Insufficient balance! You need ₦${totalPrice.toLocaleString()} but have ₦${userBalance.toLocaleString()}. Fund your wallet first! 💳` 
        });
      }
      
      // Check VTU API configuration
      if (!VTU_API_KEY) {
        console.log('📶 VTU_API_KEY not configured');
        return res.json({ success: false, message: 'VTU service is not configured. Contact support!' });
      }
      
      console.log(`📶 Calling DancityNG API...`);
      console.log(`📶 → Endpoint: ${VTU_API_URL}/data/`);
      console.log(`📶 → Payload: network=${network}, phone=${cleanPhone}, plan=${plan.planId}`);
      
      try {
        const apiRes = await axios.post(`${VTU_API_URL}/data/`, {
          network: parseInt(network),
          mobile_number: cleanPhone,
          plan: plan.planId,
          Ported_number: true
        }, {
          headers: { 
            'Authorization': `Token ${VTU_API_KEY}`, 
            'Content-Type': 'application/json' 
          },
          timeout: 60000
        });
        
        console.log('📶 DancityNG Response:', JSON.stringify(apiRes.data));
        
        // Check for success (DancityNG uses capital "Status")
        if (apiRes.data?.Status === 'successful' || apiRes.data?.status === 'success') {
          // Debit wallet with markup as profit (consistent with regular endpoint)
          const d = await debitWallet(
            user.id, 
            totalPrice, 
            'data', 
            `${net.name} ${plan.size} to ${cleanPhone} (via PAY ENGINE)`, 
            { 
              network: net.name, 
              phone: cleanPhone, 
              plan: plan.name,
              planId: plan.id,
              basePrice,
              markupAmount,
              apiRef: apiRes.data?.ident || apiRes.data?.id,
              source: 'ai' 
            },
            markupAmount  // Record profit
          );
          
          if (!d.success) {
            console.log('📶 Wallet debit failed:', d.error);
            return res.json({ success: false, message: d.error });
          }
          
          await logActivity(user.id, 'ai_data', req, { 
            network: net.name, 
            phone: cleanPhone, 
            plan: plan.name, 
            amount: totalPrice,
            profit: markupAmount 
          });
          
          console.log(`📶 ✅ AI Data SUCCESS!`);
          console.log(`📶 Reference: ${d.reference}`);
          console.log(`📶 New Balance: ₦${d.newBalance}`);
          console.log(`📶 ========================================\n`);
          
          return res.json({ 
            success: true, 
            message: `✅ Done! ${plan.size} ${net.name} data sent to ${cleanPhone}! Valid for ${plan.validity}. Your new balance is ₦${d.newBalance.toLocaleString()} 🎉`, 
            newBalance: d.newBalance,
            reference: d.reference
          });
        } else {
          // API returned error response
          const errorMsg = apiRes.data?.message || apiRes.data?.error || apiRes.data?.Status || 'Unknown error from provider';
          console.log('📶 ❌ DancityNG Error:', errorMsg);
          console.log('📶 Full response:', JSON.stringify(apiRes.data));
          return res.json({ 
            success: false, 
            message: `Data purchase failed: ${errorMsg}. Please try again.` 
          });
        }
      } catch (apiErr) {
        console.error('📶 ❌ API Exception:', apiErr.response?.data || apiErr.message);
        const errorDetail = apiErr.response?.data?.message || apiErr.response?.data?.error || apiErr.message;
        console.log('📶 ========================================\n');
        return res.json({ 
          success: false, 
          message: `Network error while processing your request. Please try again!` 
        });
      }
    }

    
    // ═══════════════════════════════════════════
    // P2P TRANSFER
    // ═══════════════════════════════════════════
    if (action.type === 'transfer') {
      const { recipientQuery, amount, note } = action;
      if (!recipientQuery || !amount) return res.json({ success: false, message: 'I need the recipient\'s phone/email and the amount to send!' });
      
      const transferAmount = parseFloat(amount);
      if (transferAmount < 100) return res.json({ success: false, message: 'Minimum transfer is ₦100' });
      if (transferAmount > 1000000) return res.json({ success: false, message: 'Maximum transfer is ₦1,000,000' });
      
      if (parseFloat(user.balance) < transferAmount) {
        return res.json({ success: false, message: `Insufficient balance! You have ₦${parseFloat(user.balance).toLocaleString()} but want to send ₦${transferAmount.toLocaleString()}.` });
      }
      
      // Find recipient
      const recipientResult = await pool.query(
        'SELECT id, first_name, last_name, phone, email FROM users WHERE (LOWER(phone) = $1 OR LOWER(email) = $1) AND id != $2',
        [recipientQuery.trim().toLowerCase(), user.id]
      );
      
      if (recipientResult.rows.length === 0) {
        return res.json({ success: false, message: `No OneTap user found with "${recipientQuery}". Make sure they have an account!` });
      }
      
      const recipient = recipientResult.rows[0];
      const recipientName = `${recipient.first_name} ${recipient.last_name}`;
      const senderName = `${user.first_name} ${user.last_name}`;
      
      // Process transfer
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        
        // Debit sender
        await client.query('UPDATE users SET balance = balance - $1 WHERE id = $2', [transferAmount, user.id]);
        // Credit recipient
        await client.query('UPDATE users SET balance = balance + $1 WHERE id = $2', [transferAmount, recipient.id]);
        
        const reference = 'TRF' + Date.now() + Math.random().toString(36).substr(2, 6).toUpperCase();
        
        // Get balances for transaction records
        const senderBal = await client.query('SELECT balance FROM users WHERE id = $1', [user.id]);
        const newBalance = parseFloat(senderBal.rows[0].balance);
        
        // Record transactions
        await client.query('INSERT INTO transactions (user_id, type, category, amount, description, status, reference, balance_after) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
          [user.id, 'debit', 'transfer', transferAmount, `Transfer to ${recipientName}${note ? ': ' + note : ''} (via PAY ENGINE)`, 'completed', reference, newBalance]);
        await client.query('INSERT INTO transactions (user_id, type, category, amount, description, status, reference) VALUES ($1, $2, $3, $4, $5, $6, $7)',
          [recipient.id, 'credit', 'transfer', transferAmount, `Transfer from ${senderName}${note ? ': ' + note : ''}`, 'completed', reference + '-R']);
        
        await client.query('COMMIT');
        
        await logActivity(user.id, 'ai_transfer', req, { recipient: recipientName, amount: transferAmount });
        
        console.log(`💸 AI Transfer: ${senderName} → ${recipientName} ₦${transferAmount}`);
        return res.json({ 
          success: true, 
          message: `✅ Done! ₦${transferAmount.toLocaleString()} sent to ${recipientName}! Your new balance is ₦${newBalance.toLocaleString()} 🎉`,
          newBalance
        });
      } catch (txErr) {
        await client.query('ROLLBACK');
        console.error('Transfer error:', txErr);
        return res.json({ success: false, message: 'Transfer failed. Please try again!' });
      } finally {
        client.release();
      }
    }
    
    // ═══════════════════════════════════════════
    // GET RECENT TRANSACTIONS
    // ═══════════════════════════════════════════
    if (action.type === 'transactions' || action.type === 'history') {
      const txs = await pool.query(
        'SELECT category, description, amount, type, created_at FROM transactions WHERE user_id = $1 ORDER BY created_at DESC LIMIT 5',
        [user.id]
      );
      
      if (txs.rows.length === 0) {
        return res.json({ success: true, message: 'No transactions yet! Start by funding your wallet 💳', transactions: [] });
      }
      
      const txList = txs.rows.map((tx, i) => 
        `${i + 1}. ${tx.type === 'credit' ? '➕' : '➖'} ₦${parseFloat(tx.amount).toLocaleString()} - ${tx.description?.slice(0, 30) || tx.category}`
      ).join('\n');
      
      return res.json({ 
        success: true, 
        message: `📋 Your last ${txs.rows.length} transactions:\n\n${txList}`,
        transactions: txs.rows
      });
    }
    
    // ═══════════════════════════════════════════
    // GET DATA PLANS
    // ═══════════════════════════════════════════
    if (action.type === 'getPlans') {
      const { network } = action;
      if (!network) return res.json({ success: false, message: 'Which network? MTN, GLO, Airtel, or 9mobile?' });
      
      const net = NETWORKS.find(n => n.id === parseInt(network));
      if (!net) return res.json({ success: false, message: 'Invalid network' });
      
      const plans = DATA_PLANS[parseInt(network)] || [];
      const cheapestPlans = plans.slice(0, 6).map(p => 
        `• ${p.size} (${p.type}) - ₦${p.price.toLocaleString()} [${p.validity}]`
      ).join('\n');
      
      return res.json({
        success: true,
        message: `📶 ${net.name} Data Plans:\n\n${cheapestPlans}\n\n...and ${plans.length - 6} more plans available!`,
        plans: plans.slice(0, 10)
      });
    }
    
    // ═══════════════════════════════════════════
    // NAVIGATION ACTIONS
    // ═══════════════════════════════════════════
    if (action.type === 'navigate') {
      const validTargets = ['airtime', 'data', 'electricity', 'cable', 'kyc', 'education', 'giftcards', 'international', 'betting', 'fund-wallet', 'history', 'profile', 'studyhub'];
      if (!action.to || !validTargets.includes(action.to)) {
        return res.json({ success: false, message: 'Invalid navigation target' });
      }
      return res.json({ success: true, message: `Opening ${action.to}...`, navigate: action.to });
    }
    
    // ═══════════════════════════════════════════
    // UNKNOWN ACTION
    // ═══════════════════════════════════════════
    console.log('🤖 Unknown action type:', action.type);
    return res.json({ success: false, message: 'I don\'t know how to do that yet. But I\'m learning! 🧠' });
    
  } catch (e) {
    console.error('AI Execute error:', e);
    res.status(500).json({ error: 'Action failed', success: false, message: 'Something went wrong. Try again!' });
  }
});

// ===========================================
// ANNOUNCEMENTS
// ===========================================
app.get('/api/announcements', async (_, res) => {
  try {
    const r = await pool.query('SELECT * FROM announcements WHERE active=true ORDER BY created_at DESC LIMIT 5');
    res.json({ announcements: r.rows });
  } catch (e) {
    res.json({ announcements: [] });
  }
});

// ===========================================
// ADMIN ROUTES
// ===========================================

// Get current exchange rates
app.get('/api/admin/exchange-rates', adminAuth, async (req, res) => {
  try {
    const { rates, source, lastUpdate } = await getExchangeRates();
    
    // Get admin settings
    const settings = await pool.query("SELECT value FROM settings WHERE key='exchange_rates'");
    const adminSettings = settings.rows[0]?.value || { mode: 'auto' };
    
    res.json({
      success: true,
      mode: adminSettings.mode || 'auto',
      rates,
      source,
      lastUpdate,
      manualRates: adminSettings.rates || {}
    });
  } catch (error) {
    console.error('Get exchange rates error:', error);
    res.status(500).json({ error: 'Failed to get exchange rates' });
  }
});

// Update exchange rate settings (mode and manual rates)
app.post('/api/admin/exchange-rates', adminAuth, async (req, res) => {
  try {
    const { mode, rates } = req.body;
    
    console.log('💱 Admin POST received:', { mode, rates });
    
    if (!mode || !['auto', 'manual'].includes(mode)) {
      return res.status(400).json({ error: 'Mode must be "auto" or "manual"' });
    }
    
    const settings = {
      mode,
      rates: rates || {},
      lastUpdate: new Date().toISOString()
    };
    
    console.log('💱 Saving settings:', JSON.stringify(settings));
    
    // Save settings (works with both TEXT and JSONB columns)
    await pool.query(`
      INSERT INTO settings (key, value) VALUES ('exchange_rates', $1)
      ON CONFLICT (key) DO UPDATE SET value = $1
    `, [settings]);
    
    // Clear cache to force fresh read
    exchangeRateCache = { rates: {}, lastFetch: null, source: 'api' };
    
    // Log activity
    console.log(`💱 Admin updated exchange rate settings: mode=${mode}`);
    if (mode === 'manual' && rates?.NGN) {
      console.log(`💱 Manual rate saved: ₦${rates.NGN}/USD`);
    }
    
    res.json({ 
      success: true, 
      message: `Exchange rate mode set to ${mode}`,
      settings 
    });
  } catch (error) {
    console.error('Update exchange rates error:', error);
    res.status(500).json({ error: 'Failed to update exchange rates' });
  }
});

// Force refresh exchange rates from API
app.post('/api/admin/exchange-rates/refresh', adminAuth, async (req, res) => {
  try {
    // Clear cache to force fresh fetch
    exchangeRateCache = { rates: {}, lastFetch: null, source: 'api' };
    
    const liveRates = await fetchLiveExchangeRates();
    
    if (liveRates) {
      exchangeRateCache = {
        rates: liveRates,
        lastFetch: new Date().toISOString(),
        source: 'api'
      };
      
      res.json({
        success: true,
        message: 'Exchange rates refreshed',
        rates: liveRates,
        lastUpdate: exchangeRateCache.lastFetch
      });
    } else {
      res.status(500).json({ error: 'Failed to fetch live rates' });
    }
  } catch (error) {
    console.error('Refresh exchange rates error:', error);
    res.status(500).json({ error: 'Failed to refresh rates' });
  }
});

// ===========================================
// ADMIN AUTHENTICATION - Rate Limited
// ===========================================

// Admin login verification endpoint - with strict rate limiting
app.post('/api/admin/verify', adminRateLimiter, (req, res) => {
  const ip = req.ip || req.connection.remoteAddress || 'unknown';
  const key = req.headers['x-admin-key'] || req.body?.key;
  
  if (!key || (key !== ADMIN_PASSWORD && key !== SUB_ADMIN_PASSWORD)) {
    const remaining = trackAdminFailure(ip);
    console.log(`[ADMIN SECURITY] Failed verify from IP: ${ip}. Remaining: ${remaining}`);
    
    if (remaining <= 0) {
      return res.status(429).json({ 
        error: 'Too many failed attempts. Locked out for 1 hour.',
        lockedOut: true 
      });
    }
    
    return res.status(401).json({ 
      error: 'Invalid credentials',
      remainingAttempts: remaining
    });
  }
  
  // Success - clear failures
  clearAdminFailures(ip);
  console.log(`[ADMIN SECURITY] Successful admin login from IP: ${ip}`);
  
  res.json({ 
    success: true, 
    isFullAdmin: key === ADMIN_PASSWORD,
    message: 'Authentication successful'
  });
});

// ===========================================
// USER DOLLAR CARD ENDPOINTS
// ===========================================

// Valid card designs - must match frontend
const validCardDesigns = ['obsidian', 'emerald', 'ruby', 'sapphire', 'gold', 'amethyst', 'rose', 'platinum'];

// Get user's card
app.get('/api/cards', auth, async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM virtual_cards WHERE user_id = $1',
      [req.user.id]
    );
    res.json({ card: result.rows[0] || null });
  } catch (e) {
    console.error('Get card error:', e);
    res.status(500).json({ error: e.message });
  }
});

// Get card settings
app.get('/api/cards/settings', auth, async (req, res) => {
  try {
    const settings = await getSystemStatus();
    res.json({
      card_creation_fee: parseFloat(settings.card_creation_fee) || 0,
      card_requires_kyc: settings.card_requires_kyc !== false,
      card_funding_fee_percent: parseFloat(settings.card_funding_fee_percent) || 0,
      card_funding_min: parseFloat(settings.card_funding_min) || 500,
      card_funding_max: parseFloat(settings.card_funding_max) || 500000,
      dollarcard_enabled: settings.dollarcard_enabled !== false
    });
  } catch (e) {
    console.error('Get card settings error:', e);
    res.status(500).json({ error: e.message });
  }
});

// Create dollar card
app.post('/api/cards/create', auth, async (req, res) => {
  try {
    const settings = await getSystemStatus();
    
    // Check if feature is enabled
    if (settings.dollarcard_enabled === false) {
      return res.status(503).json({ error: 'Dollar cards are currently disabled' });
    }
    
    // Check KYC requirement
    if (settings.card_requires_kyc !== false) {
      const kycResult = await pool.query(
        "SELECT * FROM kyc_records WHERE user_id = $1 AND status = 'verified' LIMIT 1",
        [req.user.id]
      );
      if (kycResult.rows.length === 0) {
        return res.status(403).json({ 
          error: 'KYC verification required to create a dollar card',
          requiresKyc: true
        });
      }
    }
    
    // Check if user already has a card
    const existingCard = await pool.query(
      'SELECT * FROM virtual_cards WHERE user_id = $1',
      [req.user.id]
    );
    if (existingCard.rows.length > 0) {
      return res.status(400).json({ error: 'You already have a dollar card' });
    }
    
    // Check creation fee
    const creationFee = parseFloat(settings.card_creation_fee) || 0;
    if (creationFee > 0) {
      if (parseFloat(req.user.balance) < creationFee) {
        return res.status(400).json({ 
          error: `Insufficient balance. Card creation costs ₦${creationFee.toLocaleString()}` 
        });
      }
      
      // Deduct fee
      await pool.query(
        'UPDATE users SET balance = balance - $1 WHERE id = $2',
        [creationFee, req.user.id]
      );
      
      // Log transaction
      await pool.query(
        `INSERT INTO transactions (user_id, type, category, amount, status, reference, description, balance_before, balance_after)
         VALUES ($1, 'debit', 'dollarcard', $2, 'success', $3, 'Dollar card creation fee', $4, $5)`,
        [req.user.id, creationFee, `CARD-CREATE-${Date.now()}`, req.user.balance, parseFloat(req.user.balance) - creationFee]
      );
    }
    
    // Validate and get design
    const { design } = req.body;
    const cardDesign = validCardDesigns.includes(design) ? design : 'obsidian';
    
    // Generate card details (stub mode - replace with Sudo API later)
    const lastFour = Math.floor(1000 + Math.random() * 9000).toString();
    const cardId = `stub_${Date.now()}_${req.user.id}`;
    
    // Create card record
    const newCard = await pool.query(
      `INSERT INTO virtual_cards (user_id, card_id, last_four, balance_usd, card_design)
       VALUES ($1, $2, $3, 0, $4)
       RETURNING *`,
      [req.user.id, cardId, lastFour, cardDesign]
    );
    
    console.log(`[CARD] Created card for user ${req.user.id}, design: ${cardDesign}`);
    
    res.json({ 
      success: true, 
      card: newCard.rows[0],
      message: creationFee > 0 ? `Card created! ₦${creationFee} deducted.` : 'Card created successfully!'
    });
  } catch (e) {
    console.error('Card creation error:', e);
    res.status(500).json({ error: e.message });
  }
});

// Fund dollar card
app.post('/api/cards/:id/fund', auth, async (req, res) => {
  try {
    const { amount_ngn } = req.body;
    const amount = parseFloat(amount_ngn);
    
    if (!amount || amount <= 0) {
      return res.status(400).json({ error: 'Invalid amount' });
    }
    
    const settings = await getSystemStatus();
    const minFund = parseFloat(settings.card_funding_min) || 500;
    const maxFund = parseFloat(settings.card_funding_max) || 500000;
    
    if (amount < minFund) {
      return res.status(400).json({ error: `Minimum funding is ₦${minFund.toLocaleString()}` });
    }
    if (amount > maxFund) {
      return res.status(400).json({ error: `Maximum funding is ₦${maxFund.toLocaleString()}` });
    }
    
    // Get card
    const cardResult = await pool.query(
      'SELECT * FROM virtual_cards WHERE id = $1 AND user_id = $2',
      [req.params.id, req.user.id]
    );
    const card = cardResult.rows[0];
    if (!card) {
      return res.status(404).json({ error: 'Card not found' });
    }
    if (card.is_frozen) {
      return res.status(400).json({ error: 'Card is frozen' });
    }
    
    // Check balance
    if (parseFloat(req.user.balance) < amount) {
      return res.status(400).json({ error: 'Insufficient balance' });
    }
    
    // Calculate fee and USD amount
    const feePercent = parseFloat(settings.card_funding_fee_percent) || 0;
    const fee = amount * (feePercent / 100);
    const netAmount = amount - fee;
    const exchangeRate = parseFloat(settings.exchange_rate_ngn_usd) || 1600;
    const usdAmount = netAmount / exchangeRate;
    
    // Deduct from wallet
    await pool.query(
      'UPDATE users SET balance = balance - $1 WHERE id = $2',
      [amount, req.user.id]
    );
    
    // Add to card
    await pool.query(
      'UPDATE virtual_cards SET balance_usd = balance_usd + $1, updated_at = NOW() WHERE id = $2',
      [usdAmount, card.id]
    );
    
    // Log transaction
    await pool.query(
      `INSERT INTO transactions (user_id, type, category, amount, status, reference, description, balance_before, balance_after, profit)
       VALUES ($1, 'debit', 'dollarcard', $2, 'success', $3, $4, $5, $6, $7)`,
      [
        req.user.id, 
        amount, 
        `CARD-FUND-${Date.now()}`, 
        `Dollar card funding - $${usdAmount.toFixed(2)}`,
        req.user.balance, 
        parseFloat(req.user.balance) - amount,
        fee
      ]
    );
    
    // Get updated card
    const updatedCard = await pool.query('SELECT * FROM virtual_cards WHERE id = $1', [card.id]);
    
    console.log(`[CARD] User ${req.user.id} funded card with ₦${amount} -> $${usdAmount.toFixed(2)}`);
    
    res.json({ 
      success: true, 
      card: updatedCard.rows[0],
      funded_usd: usdAmount,
      fee: fee
    });
  } catch (e) {
    console.error('Card funding error:', e);
    res.status(500).json({ error: e.message });
  }
});

// Freeze/unfreeze card
app.post('/api/cards/:id/freeze', auth, async (req, res) => {
  try {
    const { freeze } = req.body;
    const result = await pool.query(
      'UPDATE virtual_cards SET is_frozen = $1, updated_at = NOW() WHERE id = $2 AND user_id = $3 RETURNING *',
      [freeze, req.params.id, req.user.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Card not found' });
    }
    res.json({ success: true, card: result.rows[0] });
  } catch (e) {
    console.error('Card freeze error:', e);
    res.status(500).json({ error: e.message });
  }
});

// Change card design
app.post('/api/cards/:id/design', auth, async (req, res) => {
  try {
    const { design } = req.body;
    
    if (!validCardDesigns.includes(design)) {
      return res.status(400).json({ error: 'Invalid card design' });
    }
    
    const result = await pool.query(
      'UPDATE virtual_cards SET card_design = $1, updated_at = NOW() WHERE id = $2 AND user_id = $3 RETURNING *',
      [design, req.params.id, req.user.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Card not found' });
    }
    res.json({ success: true, card: result.rows[0] });
  } catch (e) {
    console.error('Card design change error:', e);
    res.status(500).json({ error: e.message });
  }
});

// Get card details (full card number - for viewing)
app.get('/api/cards/:id/details', auth, async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM virtual_cards WHERE id = $1 AND user_id = $2',
      [req.params.id, req.user.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Card not found' });
    }
    const card = result.rows[0];
    
    // Generate mock full card number (stub mode)
    // In production, this would come from Sudo API
    const fullNumber = `5399${Math.random().toString().slice(2, 10)}${card.last_four}`;
    const expiry = '12/28';
    const cvv = Math.floor(100 + Math.random() * 900).toString();
    
    res.json({
      card_number: fullNumber,
      expiry: expiry,
      cvv: cvv,
      cardholder: req.user.first_name + ' ' + req.user.last_name
    });
  } catch (e) {
    console.error('Get card details error:', e);
    res.status(500).json({ error: e.message });
  }
});

// ===========================================
// SMSPOOL VIRTUAL NUMBERS ENDPOINTS
// ===========================================

const SMSPOOL_BASE = 'https://api.smspool.net';

// Map SMSPool errors to user-friendly messages
const friendlyErrorMessages = {
  'whitelist': 'This service is temporarily unavailable. Please try a different service.',
  'no stock': 'No numbers available for this country. Try another country.',
  'out of stock': 'No numbers available for this country. Try another country.',
  'insufficient balance': 'Service temporarily unavailable. Please try again later.',
  'invalid service': 'This service is not available. Please select another.',
  'invalid country': 'This country is not available. Please select another.',
  'no numbers': 'No numbers available. Try a different country.',
  'order not found': 'Order expired or not found.',
  'already used': 'This number was already used. Getting a new one...',
  'expired': 'This number has expired.',
  'cancelled': 'This order was cancelled.',
  'rate limit': 'Too many requests. Please wait a moment.',
  'api key': 'Service configuration error. Please contact support.',
  'missing parameter': 'Service configuration error. Please contact support.',
};

const getFriendlyError = (errorMsg) => {
  if (!errorMsg) return 'Something went wrong. Please try again.';
  
  const lowerMsg = errorMsg.toLowerCase();
  
  for (const [key, friendlyMsg] of Object.entries(friendlyErrorMessages)) {
    if (lowerMsg.includes(key)) {
      return friendlyMsg;
    }
  }
  
  // If no match, return a generic message (don't expose raw API errors)
  console.log('[SMS] Unmapped error:', errorMsg);
  return 'Unable to complete request. Please try a different service or country.';
};

// Helper to make SMSPool API calls
const smsPoolRequest = async (endpoint, data = {}) => {
  const formData = new URLSearchParams();
  formData.append('key', SMSPOOL_API_KEY);
  for (const [key, value] of Object.entries(data)) {
    if (value !== undefined && value !== null && value !== '') {
      formData.append(key, value);
    }
  }
  
  const response = await axios.post(`${SMSPOOL_BASE}${endpoint}`, formData, {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
  });
  return response.data;
};

// Get SMS settings
app.get('/api/sms/settings', auth, async (req, res) => {
  try {
    const settings = await getSystemStatus();
    res.json({
      sms_enabled: settings.sms_enabled !== false,
      sms_markup_percent: parseFloat(settings.sms_markup_percent) || 30
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Get all available services (WhatsApp, Telegram, etc.)
app.get('/api/sms/services', auth, async (req, res) => {
  try {
    const settings = await getSystemStatus();
    if (settings.sms_enabled === false) {
      return res.status(503).json({ error: 'Virtual numbers service is currently disabled' });
    }
    
    let data;
    try {
      data = await smsPoolRequest('/service/retrieve_all');
    } catch (apiErr) {
      console.error('[SMS] Services fetch failed:', apiErr.message);
      return res.status(500).json({ error: 'Unable to load services. Please try again.' });
    }
    
    // Filter and format popular services first
    const popularServices = ['WhatsApp', 'Telegram', 'Google', 'Facebook', 'Twitter', 'Instagram', 'TikTok', 'Discord', 'Snapchat', 'Netflix', 'Amazon', 'Microsoft', 'Apple', 'PayPal', 'Uber', 'Lyft', 'Tinder', 'Bumble'];
    
    const services = Array.isArray(data) ? data : [];
    const sorted = services.sort((a, b) => {
      const aPopular = popularServices.findIndex(p => a.name?.toLowerCase().includes(p.toLowerCase()));
      const bPopular = popularServices.findIndex(p => b.name?.toLowerCase().includes(p.toLowerCase()));
      if (aPopular >= 0 && bPopular >= 0) return aPopular - bPopular;
      if (aPopular >= 0) return -1;
      if (bPopular >= 0) return 1;
      return (a.name || '').localeCompare(b.name || '');
    });
    
    res.json({ services: sorted });
  } catch (e) {
    console.error('SMS services error:', e.message);
    res.status(500).json({ error: 'Unable to load services. Please try again.' });
  }
});

// Get all available countries
app.get('/api/sms/countries', auth, async (req, res) => {
  try {
    const settings = await getSystemStatus();
    if (settings.sms_enabled === false) {
      return res.status(503).json({ error: 'Virtual numbers service is currently disabled' });
    }
    
    let data;
    try {
      data = await smsPoolRequest('/country/retrieve_all');
    } catch (apiErr) {
      console.error('[SMS] Countries fetch failed:', apiErr.message);
      return res.status(500).json({ error: 'Unable to load countries. Please try again.' });
    }
    
    // Sort with popular countries first
    const popularCountries = ['United States', 'United Kingdom', 'Canada', 'Netherlands', 'Germany', 'France', 'Australia', 'Brazil', 'India', 'Indonesia', 'Philippines', 'Russia', 'Mexico'];
    
    const countries = Array.isArray(data) ? data : [];
    const sorted = countries.sort((a, b) => {
      const aPopular = popularCountries.findIndex(p => a.name?.toLowerCase().includes(p.toLowerCase()));
      const bPopular = popularCountries.findIndex(p => b.name?.toLowerCase().includes(p.toLowerCase()));
      if (aPopular >= 0 && bPopular >= 0) return aPopular - bPopular;
      if (aPopular >= 0) return -1;
      if (bPopular >= 0) return 1;
      return (a.name || '').localeCompare(b.name || '');
    });
    
    res.json({ countries: sorted });
  } catch (e) {
    console.error('SMS countries error:', e.message);
    res.status(500).json({ error: 'Unable to load countries. Please try again.' });
  }
});

// Get price for service + country combo
app.post('/api/sms/price', auth, async (req, res) => {
  try {
    const { service, country } = req.body;
    
    if (!service || !country) {
      return res.status(400).json({ error: 'Service and country are required' });
    }
    
    const settings = await getSystemStatus();
    if (settings.sms_enabled === false) {
      return res.status(503).json({ error: 'Virtual numbers service is currently disabled' });
    }
    
    let data;
    try {
      data = await smsPoolRequest('/request/price', { service, country });
    } catch (priceErr) {
      const rawError = priceErr.response?.data?.message || priceErr.message;
      console.error('[SMS] Price check failed:', rawError);
      return res.status(400).json({ error: getFriendlyError(rawError) });
    }
    
    if (data.success === 0 || data.success === false) {
      return res.status(400).json({ error: getFriendlyError(data.message) });
    }
    
    if (!data.price && data.price !== 0) {
      return res.status(404).json({ error: 'This combination is not available. Try another country.' });
    }
    
    const priceUsd = parseFloat(data.price) || 0;
    const markup = parseFloat(settings.sms_markup_percent) || 30;
    const exchangeRate = parseFloat(settings.exchange_rate_ngn_usd) || 1600;
    
    const priceWithMarkup = priceUsd * (1 + markup / 100);
    const priceNgn = Math.ceil(priceWithMarkup * exchangeRate);
    
    res.json({
      price_usd: priceUsd,
      price_ngn: priceNgn,
      success_rate: data.success_rate || null,
      stock: data.stock || null
    });
  } catch (e) {
    console.error('SMS price error:', e.message);
    res.status(500).json({ error: 'Unable to get price. Please try again.' });
  }
});

// Order a virtual number
app.post('/api/sms/order', auth, transactionLimiter, async (req, res) => {
  try {
    const { service, country, service_name, country_name } = req.body;
    
    if (!service || !country) {
      return res.status(400).json({ error: 'Service and country are required' });
    }
    
    const settings = await getSystemStatus();
    if (settings.sms_enabled === false) {
      return res.status(503).json({ error: 'Virtual numbers service is currently disabled' });
    }
    
    // Get price first
    const priceData = await smsPoolRequest('/request/price', { service, country });
    if (!priceData.price && priceData.price !== 0) {
      return res.status(404).json({ error: 'Price not available for this combination' });
    }
    
    const priceUsd = parseFloat(priceData.price) || 0;
    const markup = parseFloat(settings.sms_markup_percent) || 30;
    const exchangeRate = parseFloat(settings.exchange_rate_ngn_usd) || 1600;
    const priceWithMarkup = priceUsd * (1 + markup / 100);
    const priceNgn = Math.ceil(priceWithMarkup * exchangeRate);
    const profit = priceNgn - (priceUsd * exchangeRate);
    
    // Check user balance
    if (parseFloat(req.user.balance) < priceNgn) {
      return res.status(400).json({ error: 'Insufficient balance', required: priceNgn, balance: req.user.balance });
    }
    
    // Order from SMSPool
    let orderData;
    try {
      orderData = await smsPoolRequest('/purchase/sms', { service, country });
    } catch (orderErr) {
      const rawError = orderErr.response?.data?.message || orderErr.response?.data?.error || orderErr.message || 'SMSPool API error';
      console.error('[SMS] SMSPool order failed:', rawError, orderErr.response?.data);
      return res.status(400).json({ error: getFriendlyError(rawError) });
    }
    
    // Check for SMSPool error responses
    if (orderData.success === 0 || orderData.success === false) {
      const rawError = orderData.message || orderData.error || 'Failed to get number';
      console.error('[SMS] SMSPool returned error:', rawError);
      return res.status(400).json({ error: getFriendlyError(rawError) });
    }
    
    if (!orderData.order_id) {
      const rawError = orderData.message || 'No order ID returned';
      console.error('[SMS] SMSPool missing order_id:', orderData);
      return res.status(400).json({ error: getFriendlyError(rawError) });
    }
    
    // Deduct from user balance
    await pool.query(
      'UPDATE users SET balance = balance - $1 WHERE id = $2',
      [priceNgn, req.user.id]
    );
    
    // Save order to database
    await pool.query(
      `INSERT INTO sms_orders (user_id, order_id, service_name, country_name, phone_number, cost_usd, cost_ngn, profit, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending')`,
      [req.user.id, orderData.order_id, service_name || service, country_name || country, orderData.phonenumber || orderData.number, priceUsd, priceNgn, profit]
    );
    
    // Log transaction
    await pool.query(
      `INSERT INTO transactions (user_id, type, category, amount, status, reference, description, balance_before, balance_after, profit)
       VALUES ($1, 'debit', 'sms', $2, 'success', $3, $4, $5, $6, $7)`,
      [req.user.id, priceNgn, `SMS-${orderData.order_id}`, `Virtual number: ${service_name || service} - ${country_name || country}`, req.user.balance, parseFloat(req.user.balance) - priceNgn, profit]
    );
    
    console.log(`[SMS] User ${req.user.id} ordered ${service_name} number for ${country_name}: ${orderData.phonenumber}`);
    
    res.json({
      success: true,
      order_id: orderData.order_id,
      phone_number: orderData.phonenumber || orderData.number,
      expires_in: orderData.expiry || 1200, // 20 mins default
      cost_ngn: priceNgn
    });
  } catch (e) {
    console.error('SMS order error:', e.message, e.response?.data);
    res.status(500).json({ error: e.response?.data?.message || e.message || 'Failed to order number' });
  }
});

// Check SMS status / get code
app.get('/api/sms/check/:orderId', auth, async (req, res) => {
  try {
    const { orderId } = req.params;
    
    // Verify order belongs to user
    const orderResult = await pool.query(
      'SELECT * FROM sms_orders WHERE order_id = $1 AND user_id = $2',
      [orderId, req.user.id]
    );
    
    if (orderResult.rows.length === 0) {
      return res.status(404).json({ error: 'Order not found' });
    }
    
    const localOrder = orderResult.rows[0];
    
    // Check with SMSPool
    const data = await smsPoolRequest('/sms/check', { orderid: orderId });
    
    // Log response for debugging
    console.log(`[SMS CHECK] Order ${orderId}:`, JSON.stringify(data));
    
    // Update local record if code received
    if (data.sms || data.full_code || data.code) {
      const smsCode = data.full_code || data.sms || data.code;
      console.log(`[SMS] ✅ Code received for ${orderId}: ${smsCode}`);
      await pool.query(
        'UPDATE sms_orders SET sms_code = $1, status = $2, updated_at = NOW() WHERE order_id = $3',
        [smsCode, 'completed', orderId]
      );
    }
    
    res.json({
      status: data.status || localOrder.status,
      sms: data.full_code || data.sms || data.code || localOrder.sms_code,
      phone_number: data.phonenumber || localOrder.phone_number,
      time_left: data.time_left || null,
      expiry: data.expiry || null
    });
  } catch (e) {
    console.error('SMS check error:', e.message);
    res.status(500).json({ error: 'Failed to check SMS status' });
  }
});

// Cancel SMS order (refund if no code received)
app.post('/api/sms/cancel/:orderId', auth, async (req, res) => {
  try {
    const { orderId } = req.params;
    
    // Verify order belongs to user
    const orderResult = await pool.query(
      'SELECT * FROM sms_orders WHERE order_id = $1 AND user_id = $2',
      [orderId, req.user.id]
    );
    
    if (orderResult.rows.length === 0) {
      return res.status(404).json({ error: 'Order not found' });
    }
    
    const localOrder = orderResult.rows[0];
    
    if (localOrder.status === 'completed') {
      return res.status(400).json({ error: 'Cannot cancel - code was already received' });
    }
    
    if (localOrder.status === 'cancelled') {
      return res.status(400).json({ error: 'Order already cancelled' });
    }
    
    // Cancel with SMSPool
    let data;
    try {
      data = await smsPoolRequest('/sms/cancel', { orderid: orderId });
    } catch (cancelErr) {
      console.error('[SMS] Cancel API error:', cancelErr.response?.data || cancelErr.message);
      // Still try to refund locally even if SMSPool fails
      data = { success: 1 };
    }
    
    if (data.success === 1 || data.success === true || data.success === '1') {
      // Refund user
      await pool.query(
        'UPDATE users SET balance = balance + $1 WHERE id = $2',
        [localOrder.cost_ngn, req.user.id]
      );
      
      // Update order status
      await pool.query(
        'UPDATE sms_orders SET status = $1, updated_at = NOW() WHERE order_id = $2',
        ['cancelled', orderId]
      );
      
      // Log refund transaction
      const userResult = await pool.query('SELECT balance FROM users WHERE id = $1', [req.user.id]);
      await pool.query(
        `INSERT INTO transactions (user_id, type, category, amount, status, reference, description, balance_before, balance_after)
         VALUES ($1, 'credit', 'refund', $2, 'success', $3, $4, $5, $6)`,
        [req.user.id, localOrder.cost_ngn, `SMS-REFUND-${orderId}`, `Refund: Virtual number cancelled`, parseFloat(userResult.rows[0].balance) - localOrder.cost_ngn, userResult.rows[0].balance]
      );
      
      console.log(`[SMS] User ${req.user.id} cancelled order ${orderId}, refunded ₦${localOrder.cost_ngn}`);
      
      res.json({ success: true, refunded: localOrder.cost_ngn });
    } else {
      console.error('[SMS] Cancel failed:', data);
      res.status(400).json({ error: 'Unable to cancel. Please try again or contact support.' });
    }
  } catch (e) {
    console.error('SMS cancel error:', e.message);
    res.status(500).json({ error: 'Unable to cancel order. Please try again.' });
  }
});

// Get user's active SMS orders
app.get('/api/sms/active', auth, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT * FROM sms_orders WHERE user_id = $1 AND status = 'pending' ORDER BY created_at DESC`,
      [req.user.id]
    );
    res.json({ orders: result.rows });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Get user's SMS order history
app.get('/api/sms/history', auth, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT * FROM sms_orders WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50`,
      [req.user.id]
    );
    res.json({ orders: result.rows });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Admin: Get all SMS orders
app.get('/api/admin/sms/orders', adminAuth, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT o.*, u.email, CONCAT(u.first_name, ' ', u.last_name) as user_name
      FROM sms_orders o
      JOIN users u ON o.user_id = u.id
      ORDER BY o.created_at DESC
      LIMIT 100
    `);
    
    const stats = {
      total: result.rows.length,
      completed: result.rows.filter(o => o.status === 'completed').length,
      pending: result.rows.filter(o => o.status === 'pending').length,
      cancelled: result.rows.filter(o => o.status === 'cancelled').length,
      totalRevenue: result.rows.reduce((sum, o) => sum + parseFloat(o.cost_ngn || 0), 0),
      totalProfit: result.rows.reduce((sum, o) => sum + parseFloat(o.profit || 0), 0)
    };
    
    res.json({ orders: result.rows, stats });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ===========================================
// 5SIM VIRTUAL NUMBERS PRO ENDPOINTS
// ===========================================

const FIVESIM_BASE = 'https://5sim.net';

// 5sim API helper (authenticated)
const fivesimRequest = async (endpoint) => {
  const response = await axios.get(`${FIVESIM_BASE}${endpoint}`, {
    headers: {
      'Authorization': `Bearer ${FIVESIM_API_KEY}`,
      'Accept': 'application/json',
    },
    timeout: 15000,
  });
  return response.data;
};

// 5sim guest API (no auth needed)
const fivesimGuestRequest = async (endpoint) => {
  const response = await axios.get(`${FIVESIM_BASE}${endpoint}`, {
    headers: { 'Accept': 'application/json' },
    timeout: 15000,
  });
  return response.data;
};

// Map 5sim errors to user-friendly messages
const fivesimFriendlyErrors = {
  'no free phones': 'No numbers available right now. Try another country.',
  'not enough user balance': 'Service temporarily unavailable. Please try again later.',
  'not enough rating': 'Service temporarily unavailable. Please try again later.',
  'bad country': 'Invalid country selected. Please try another.',
  'bad operator': 'Invalid operator. Please try another country.',
  'no product': 'This service is not available. Please try a different one.',
  'server offline': 'Provider is temporarily offline. Please try again later.',
  'order not found': 'Order not found. It may have expired.',
  'order expired': 'This order has expired.',
  'order has sms': 'Cannot cancel - SMS already received.',
};

const getFivesimFriendlyError = (errorMsg) => {
  if (!errorMsg) return 'Something went wrong. Please try again.';
  const lowerMsg = (typeof errorMsg === 'string' ? errorMsg : JSON.stringify(errorMsg)).toLowerCase();
  for (const [key, friendlyMsg] of Object.entries(fivesimFriendlyErrors)) {
    if (lowerMsg.includes(key)) return friendlyMsg;
  }
  console.log('[SMS-PRO] Unmapped error:', errorMsg);
  return 'Unable to complete request. Please try a different service or country.';
};

// Calculate NGN price from 5sim price (API returns USD)
const calculateProPrice = (priceUsd, settings) => {
  const markup = parseFloat(settings.sms_pro_markup_percent) || 40;
  const usdToNgn = parseFloat(settings.exchange_rate_ngn_usd) || 1600;
  const priceWithMarkup = priceUsd * (1 + markup / 100);
  const priceNgn = Math.ceil(priceWithMarkup * usdToNgn);
  const costNgn = Math.ceil(priceUsd * usdToNgn);
  const profit = priceNgn - costNgn;
  return { priceNgn, priceUsd: parseFloat(priceUsd.toFixed(4)), costNgn, profit };
};

const POPULAR_PRO_SERVICES = ['whatsapp', 'telegram', 'google', 'facebook', 'twitter', 'instagram', 'discord', 'tiktok', 'amazon', 'microsoft', 'apple', 'netflix', 'snapchat', 'uber', 'paypal', 'linkedin', 'yahoo', 'spotify', 'airbnb', 'coinbase'];
const POPULAR_PRO_COUNTRIES = ['nigeria', 'usa', 'england', 'india', 'brazil', 'russia', 'indonesia', 'philippines', 'mexico', 'germany', 'france', 'netherlands', 'canada', 'australia', 'spain'];

// Get SMS Pro settings
app.get('/api/sms-pro/settings', auth, async (req, res) => {
  try {
    const settings = await getSystemStatus();
    res.json({ sms_pro_enabled: settings.sms_pro_enabled !== false, sms_pro_markup_percent: parseFloat(settings.sms_pro_markup_percent) || 40 });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Get countries from 5sim
app.get('/api/sms-pro/countries', auth, async (req, res) => {
  try {
    const settings = await getSystemStatus();
    if (settings.sms_pro_enabled === false) return res.status(503).json({ error: 'Virtual Numbers Pro is currently disabled' });
    let data;
    try { data = await fivesimGuestRequest('/v1/guest/countries'); }
    catch (apiErr) { console.error('[SMS-PRO] Countries fetch failed:', apiErr.message); return res.status(500).json({ error: 'Unable to load countries. Please try again.' }); }
    const countries = Object.entries(data).map(([key, value]) => ({ id: key, name: value.text_en || key.charAt(0).toUpperCase() + key.slice(1), iso: value.iso ? Object.keys(value.iso)[0] : '', prefix: value.prefix ? Object.keys(value.prefix)[0] : '' }));
    countries.sort((a, b) => { const aIdx = POPULAR_PRO_COUNTRIES.indexOf(a.id); const bIdx = POPULAR_PRO_COUNTRIES.indexOf(b.id); if (aIdx >= 0 && bIdx >= 0) return aIdx - bIdx; if (aIdx >= 0) return -1; if (bIdx >= 0) return 1; return a.name.localeCompare(b.name); });
    res.json({ countries });
  } catch (e) { console.error('SMS-PRO countries error:', e.message); res.status(500).json({ error: 'Unable to load countries. Please try again.' }); }
});

// Get services for a country from 5sim
app.get('/api/sms-pro/services/:country', auth, async (req, res) => {
  try {
    const settings = await getSystemStatus();
    if (settings.sms_pro_enabled === false) return res.status(503).json({ error: 'Virtual Numbers Pro is currently disabled' });
    const { country } = req.params;
    let data;
    try { data = await fivesimGuestRequest(`/v1/guest/products/${country}/any`); }
    catch (apiErr) { console.error('[SMS-PRO] Services fetch failed:', apiErr.message); return res.status(500).json({ error: 'Unable to load services. Please try again.' }); }
    const services = Object.entries(data).filter(([, info]) => info.Category === 'activation' && (info.Qty || 0) > 0).map(([name, info]) => ({ id: name, name: name.charAt(0).toUpperCase() + name.slice(1), quantity: info.Qty || 0, price_rub: info.Price || 0 }));
    services.sort((a, b) => { const aIdx = POPULAR_PRO_SERVICES.indexOf(a.id); const bIdx = POPULAR_PRO_SERVICES.indexOf(b.id); if (aIdx >= 0 && bIdx >= 0) return aIdx - bIdx; if (aIdx >= 0) return -1; if (bIdx >= 0) return 1; return a.name.localeCompare(b.name); });
    res.json({ services });
  } catch (e) { console.error('SMS-PRO services error:', e.message); res.status(500).json({ error: 'Unable to load services. Please try again.' }); }
});

// Get price for service+country combo from 5sim
app.post('/api/sms-pro/price', auth, async (req, res) => {
  try {
    const { service, country } = req.body;
    if (!service || !country) return res.status(400).json({ error: 'Service and country are required' });
    const settings = await getSystemStatus();
    if (settings.sms_pro_enabled === false) return res.status(503).json({ error: 'Virtual Numbers Pro is currently disabled' });
    let data;
    try { data = await fivesimGuestRequest(`/v1/guest/prices?country=${country}&product=${service}`); }
    catch (apiErr) { console.error('[SMS-PRO] Price fetch failed:', apiErr.message); return res.status(400).json({ error: 'Unable to get price. Please try again.' }); }
    const countryData = data[country];
    if (!countryData || !countryData[service]) return res.status(404).json({ error: 'This combination is not available. Try another country.' });
    const operators = countryData[service];
    let cheapestPrice = Infinity; let totalStock = 0; let bestRate = 0;
    for (const [, info] of Object.entries(operators)) { totalStock += info.count || 0; if (info.count > 0 && info.cost < cheapestPrice) { cheapestPrice = info.cost; bestRate = info.rate || 0; } }
    if (cheapestPrice === Infinity) return res.status(404).json({ error: 'No numbers available for this combination. Try another country.' });
    const { priceNgn, priceUsd } = calculateProPrice(cheapestPrice, settings);
    res.json({ price_rub: cheapestPrice, price_usd: priceUsd, price_ngn: priceNgn, success_rate: bestRate > 0 ? bestRate.toFixed(1) : null, stock: totalStock });
  } catch (e) { console.error('SMS-PRO price error:', e.message); res.status(500).json({ error: 'Unable to get price. Please try again.' }); }
});

// Order a virtual number from 5sim
app.post('/api/sms-pro/order', auth, transactionLimiter, async (req, res) => {
  try {
    const { service, country, service_name, country_name } = req.body;
    if (!service || !country) return res.status(400).json({ error: 'Service and country are required' });
    const settings = await getSystemStatus();
    if (settings.sms_pro_enabled === false) return res.status(503).json({ error: 'Virtual Numbers Pro is currently disabled' });
    // Get price
    let priceData;
    try { priceData = await fivesimGuestRequest(`/v1/guest/prices?country=${country}&product=${service}`); }
    catch (apiErr) { return res.status(400).json({ error: 'Unable to verify price. Please try again.' }); }
    const countryPrices = priceData[country];
    if (!countryPrices || !countryPrices[service]) return res.status(404).json({ error: 'Service not available for this country' });
    let cheapestPrice = Infinity;
    for (const [, info] of Object.entries(countryPrices[service])) { if (info.count > 0 && info.cost < cheapestPrice) cheapestPrice = info.cost; }
    if (cheapestPrice === Infinity) return res.status(404).json({ error: 'No numbers available right now. Try another country.' });
    const { priceNgn, priceUsd, profit } = calculateProPrice(cheapestPrice, settings);
    // Check balance
    if (parseFloat(req.user.balance) < priceNgn) return res.status(400).json({ error: 'Insufficient balance', required: priceNgn, balance: req.user.balance });
    // Buy from 5sim
    let orderData;
    try { orderData = await fivesimRequest(`/v1/user/buy/activation/${country}/any/${service}`); }
    catch (orderErr) { const rawError = orderErr.response?.data || orderErr.message; console.error('[SMS-PRO] 5sim order failed:', rawError); return res.status(400).json({ error: getFivesimFriendlyError(rawError) }); }
    if (!orderData.id) { console.error('[SMS-PRO] 5sim missing order id:', orderData); return res.status(400).json({ error: 'Failed to get number. Please try again.' }); }
    // Deduct balance
    await pool.query('UPDATE users SET balance = balance - $1 WHERE id = $2', [priceNgn, req.user.id]);
    const orderId = `5sim_${orderData.id}`;
    // Save order
    await pool.query(`INSERT INTO sms_orders (user_id, order_id, service_name, country_name, phone_number, cost_usd, cost_ngn, profit, status, provider) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending', 'fivesim')`, [req.user.id, orderId, service_name || service, country_name || country, orderData.phone, priceUsd, priceNgn, profit]);
    // Log transaction
    await pool.query(`INSERT INTO transactions (user_id, type, category, amount, status, reference, description, balance_before, balance_after, profit) VALUES ($1, 'debit', 'sms-pro', $2, 'success', $3, $4, $5, $6, $7)`, [req.user.id, priceNgn, `SMSPRO-${orderId}`, `Virtual Number Pro: ${service_name || service} - ${country_name || country}`, req.user.balance, parseFloat(req.user.balance) - priceNgn, profit]);
    console.log(`[SMS-PRO] User ${req.user.id} ordered ${service_name || service} number for ${country_name || country}: ${orderData.phone}`);
    res.json({ success: true, order_id: orderId, fivesim_id: orderData.id, phone_number: orderData.phone, expires_in: 900, cost_ngn: priceNgn });
  } catch (e) { console.error('SMS-PRO order error:', e.message, e.response?.data); res.status(500).json({ error: e.response?.data?.message || e.message || 'Failed to order number' }); }
});

// Check SMS status from 5sim
app.get('/api/sms-pro/check/:orderId', auth, async (req, res) => {
  try {
    const { orderId } = req.params;
    const fivesimId = orderId.replace('5sim_', '');
    const orderResult = await pool.query('SELECT * FROM sms_orders WHERE order_id = $1 AND user_id = $2', [orderId, req.user.id]);
    if (orderResult.rows.length === 0) return res.status(404).json({ error: 'Order not found' });
    const localOrder = orderResult.rows[0];
    let data;
    try { data = await fivesimRequest(`/v1/user/check/${fivesimId}`); }
    catch (checkErr) { return res.json({ status: localOrder.status, sms: localOrder.sms_code, phone_number: localOrder.phone_number, time_left: null }); }
    console.log(`[SMS-PRO CHECK] Order ${orderId}: status=${data.status}, sms=${data.sms?.length || 0} messages`);
    let smsCode = null;
    if (data.sms && data.sms.length > 0) { const latestSms = data.sms[data.sms.length - 1]; smsCode = latestSms.code || latestSms.text || null; }
    if (smsCode) {
      console.log(`[SMS-PRO] ✅ Code received for ${orderId}: ${smsCode}`);
      await pool.query('UPDATE sms_orders SET sms_code = $1, status = $2, updated_at = NOW() WHERE order_id = $3', [smsCode, 'completed', orderId]);
      try { await fivesimRequest(`/v1/user/finish/${fivesimId}`); } catch (e) {}
    }
    if (['TIMEOUT', 'CANCELED', 'BANNED'].includes(data.status) && !smsCode) {
      const newStatus = data.status === 'TIMEOUT' ? 'expired' : data.status === 'CANCELED' ? 'cancelled' : 'failed';
      await pool.query('UPDATE sms_orders SET status = $1, updated_at = NOW() WHERE order_id = $2', [newStatus, orderId]);
    }
    let timeLeft = null;
    if (data.expires) { timeLeft = Math.max(0, Math.floor((new Date(data.expires).getTime() - Date.now()) / 1000)); }
    res.json({ status: smsCode ? 'completed' : (data.status === 'TIMEOUT' ? 'expired' : data.status === 'CANCELED' ? 'cancelled' : data.status?.toLowerCase() || localOrder.status), sms: smsCode || localOrder.sms_code, phone_number: data.phone || localOrder.phone_number, time_left: timeLeft, expiry: data.expires });
  } catch (e) { console.error('SMS-PRO check error:', e.message); res.status(500).json({ error: 'Failed to check SMS status' }); }
});

// Cancel 5sim order and refund
app.post('/api/sms-pro/cancel/:orderId', auth, async (req, res) => {
  try {
    const { orderId } = req.params;
    const fivesimId = orderId.replace('5sim_', '');
    const orderResult = await pool.query('SELECT * FROM sms_orders WHERE order_id = $1 AND user_id = $2', [orderId, req.user.id]);
    if (orderResult.rows.length === 0) return res.status(404).json({ error: 'Order not found' });
    const localOrder = orderResult.rows[0];
    if (localOrder.status === 'completed') return res.status(400).json({ error: 'Cannot cancel - code was already received' });
    if (localOrder.status === 'cancelled') return res.status(400).json({ error: 'Order already cancelled' });
    try { await fivesimRequest(`/v1/user/cancel/${fivesimId}`); }
    catch (cancelErr) { const rawError = cancelErr.response?.data || cancelErr.message; console.error('[SMS-PRO] Cancel API error:', rawError); if (typeof rawError === 'string' && rawError.toLowerCase().includes('order has sms')) return res.status(400).json({ error: 'Cannot cancel - SMS was already received' }); }
    // Refund
    await pool.query('UPDATE users SET balance = balance + $1 WHERE id = $2', [localOrder.cost_ngn, req.user.id]);
    await pool.query('UPDATE sms_orders SET status = $1, updated_at = NOW() WHERE order_id = $2', ['cancelled', orderId]);
    const userResult = await pool.query('SELECT balance FROM users WHERE id = $1', [req.user.id]);
    await pool.query(`INSERT INTO transactions (user_id, type, category, amount, status, reference, description, balance_before, balance_after) VALUES ($1, 'credit', 'refund', $2, 'success', $3, $4, $5, $6)`, [req.user.id, localOrder.cost_ngn, `SMSPRO-REFUND-${orderId}`, `Refund: Virtual Number Pro cancelled`, parseFloat(userResult.rows[0].balance) - localOrder.cost_ngn, userResult.rows[0].balance]);
    console.log(`[SMS-PRO] User ${req.user.id} cancelled order ${orderId}, refunded ₦${localOrder.cost_ngn}`);
    res.json({ success: true, refunded: localOrder.cost_ngn });
  } catch (e) { console.error('SMS-PRO cancel error:', e.message); res.status(500).json({ error: 'Unable to cancel order. Please try again.' }); }
});

// Get active Pro orders
app.get('/api/sms-pro/active', auth, async (req, res) => {
  try {
    const result = await pool.query(`SELECT * FROM sms_orders WHERE user_id = $1 AND status = 'pending' AND provider = 'fivesim' ORDER BY created_at DESC`, [req.user.id]);
    res.json({ orders: result.rows });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Get Pro order history
app.get('/api/sms-pro/history', auth, async (req, res) => {
  try {
    const result = await pool.query(`SELECT * FROM sms_orders WHERE user_id = $1 AND provider = 'fivesim' ORDER BY created_at DESC LIMIT 50`, [req.user.id]);
    res.json({ orders: result.rows });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Admin: Get all Pro orders
app.get('/api/admin/sms-pro/orders', adminAuth, async (req, res) => {
  try {
    const result = await pool.query(`SELECT o.*, u.email, CONCAT(u.first_name, ' ', u.last_name) as user_name FROM sms_orders o JOIN users u ON o.user_id = u.id WHERE o.provider = 'fivesim' ORDER BY o.created_at DESC LIMIT 100`);
    const stats = { total: result.rows.length, completed: result.rows.filter(o => o.status === 'completed').length, pending: result.rows.filter(o => o.status === 'pending').length, cancelled: result.rows.filter(o => o.status === 'cancelled').length, totalRevenue: result.rows.reduce((sum, o) => sum + parseFloat(o.cost_ngn || 0), 0), totalProfit: result.rows.reduce((sum, o) => sum + parseFloat(o.profit || 0), 0) };
    res.json({ orders: result.rows, stats });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

console.log('   SMS Pro (5sim): ✅');

// Admin cards management endpoints
app.get('/api/admin/cards', adminAuth, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT c.*, u.email, CONCAT(u.first_name, ' ', u.last_name) as user_name
      FROM virtual_cards c
      JOIN users u ON c.user_id = u.id
      ORDER BY c.created_at DESC
    `);
    const cards = result.rows;
    const stats = {
      total: cards.length,
      active: cards.filter(c => !c.is_frozen).length,
      frozen: cards.filter(c => c.is_frozen).length,
      totalBalance: cards.reduce((sum, c) => sum + parseFloat(c.balance_usd || 0), 0)
    };
    res.json({ cards, stats });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/admin/cards/:id/freeze', adminAuth, async (req, res) => {
  try {
    const { freeze } = req.body;
    await pool.query('UPDATE virtual_cards SET is_frozen = $1 WHERE id = $2', [freeze, req.params.id]);
    res.json({ success: true, isFrozen: freeze });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/admin/stats', adminAuth, async (_, res) => {
  try {
    const resetInfo = await pool.query("SELECT value FROM settings WHERE key='stats_reset'");
    const lastReset = resetInfo.rows[0]?.value?.date || null;
    
    let txQuery = 'SELECT COUNT(*) as count, COALESCE(SUM(amount),0) as vol, COALESCE(SUM(profit),0) as profit FROM transactions';
    let todayQuery = "SELECT COUNT(*) as count, COALESCE(SUM(amount),0) as vol FROM transactions WHERE created_at > NOW() - INTERVAL '24 hours'";
    let kycQuery = 'SELECT COUNT(*) as count FROM kyc_records';
    
    if (lastReset) {
      txQuery += ` WHERE created_at > '${lastReset}'`;
      kycQuery += ` WHERE created_at > '${lastReset}'`;
    }
    
    const [u, t, k, today] = await Promise.all([
      pool.query('SELECT COUNT(*) as count, COALESCE(SUM(balance),0) as bal FROM users'),
      pool.query(txQuery),
      pool.query(kycQuery),
      pool.query(todayQuery)
    ]);
    res.json({
      totalUsers: parseInt(u.rows[0].count),
      totalBalance: parseFloat(u.rows[0].bal),
      totalTransactions: parseInt(t.rows[0].count),
      totalVolume: parseFloat(t.rows[0].vol),
      totalProfit: parseFloat(t.rows[0].profit),
      kycCount: parseInt(k.rows[0].count),
      todayTransactions: parseInt(today.rows[0].count),
      todayVolume: parseFloat(today.rows[0].vol),
      lastReset
    });
  } catch (e) {
    console.error('Stats error:', e);
    res.status(500).json({ error: 'Failed' });
  }
});

app.post('/api/admin/stats/reset', adminAuth, async (_, res) => {
  try {
    const resetDate = new Date().toISOString();
    await pool.query(
      `INSERT INTO settings (key, value) VALUES ('stats_reset', $1) 
       ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = NOW()`,
      [JSON.stringify({ date: resetDate })]
    );
    console.log(`📊 Admin stats reset at ${resetDate}`);
    res.json({ success: true, resetDate });
  } catch (e) {
    res.status(500).json({ error: 'Failed' });
  }
});

app.get('/api/admin/users', adminAuth, async (req, res) => {
  try {
    const { search } = req.query;
    let q = 'SELECT * FROM users';
    const p = [];
    if (search) {
      q += ' WHERE email ILIKE $1 OR phone ILIKE $1 OR first_name ILIKE $1 OR last_name ILIKE $1';
      p.push(`%${search}%`);
    }
    q += ' ORDER BY created_at DESC LIMIT 2000';
    const r = await pool.query(q, p);
    
    // Also get total count
    const countQ = search 
      ? await pool.query('SELECT COUNT(*) FROM users WHERE email ILIKE $1 OR phone ILIKE $1 OR first_name ILIKE $1 OR last_name ILIKE $1', [`%${search}%`])
      : await pool.query('SELECT COUNT(*) FROM users');
    
    res.json({ users: r.rows, total: parseInt(countQ.rows[0].count) });
  } catch (e) {
    res.json({ users: [] });
  }
});

app.get('/api/admin/users/:id', adminAuth, async (req, res) => {
  try {
    const u = await pool.query('SELECT * FROM users WHERE id=$1', [req.params.id]);
    if (!u.rows[0]) return res.status(404).json({ error: 'Not found' });
    const user = u.rows[0];
    const activity = await pool.query('SELECT * FROM activity_logs WHERE user_id=$1 ORDER BY created_at DESC LIMIT 1', [req.params.id]);
    const txs = await pool.query('SELECT * FROM transactions WHERE user_id=$1 ORDER BY created_at DESC LIMIT 20', [req.params.id]);
    const logs = await pool.query('SELECT * FROM activity_logs WHERE user_id=$1 ORDER BY created_at DESC LIMIT 20', [req.params.id]);
    const stats = await pool.query('SELECT COUNT(*) as count, COALESCE(SUM(amount),0) as vol FROM transactions WHERE user_id=$1', [req.params.id]);
    const last = activity.rows[0];
    res.json({
      user: { id: user.id, firstName: user.first_name, lastName: user.last_name, name: `${user.first_name} ${user.last_name}`, email: user.email, phone: user.phone, balance: parseFloat(user.balance), status: user.status, createdAt: user.created_at, lastActivity: last?.created_at, lastDevice: last?.device_type || 'Unknown', lastIp: last?.ip_address || 'Unknown' },
      transactions: txs.rows,
      activityLogs: logs.rows,
      stats: { transactionCount: parseInt(stats.rows[0].count), totalVolume: parseFloat(stats.rows[0].vol) }
    });
  } catch (e) {
    res.status(500).json({ error: 'Failed' });
  }
});

app.patch('/api/admin/users/:id/status', adminAuth, async (req, res) => {
  try {
    const { status } = req.body;
    if (!['active', 'blocked'].includes(status)) return res.status(400).json({ error: 'Invalid status' });
    await pool.query('UPDATE users SET status=$1 WHERE id=$2', [status, req.params.id]);
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: 'Failed' });
  }
});

app.post('/api/admin/users/:id/balance', adminAuth, async (req, res) => {
  try {
    const { type, amount, reason } = req.body;
    const userId = req.params.id;
    
    if (!['credit', 'debit'].includes(type)) {
      return res.status(400).json({ error: 'Invalid type' });
    }
    if (!amount || amount <= 0) {
      return res.status(400).json({ error: 'Invalid amount' });
    }
    if (!reason) {
      return res.status(400).json({ error: 'Reason required' });
    }
    
    const user = await pool.query('SELECT * FROM users WHERE id=$1', [userId]);
    if (!user.rows[0]) {
      return res.status(404).json({ error: 'User not found' });
    }
    
    const currentBalance = parseFloat(user.rows[0].balance);
    
    if (type === 'debit' && currentBalance < amount) {
      return res.status(400).json({ error: 'Insufficient balance' });
    }
    
    const newBalance = type === 'credit' 
      ? currentBalance + amount 
      : currentBalance - amount;
    
    await pool.query('UPDATE users SET balance=$1 WHERE id=$2', [newBalance, userId]);
    
    const ref = `ADM${Date.now()}${Math.random().toString(36).substr(2, 4).toUpperCase()}`;
    await pool.query(
      'INSERT INTO transactions (user_id, type, amount, category, description, reference, balance_before, balance_after, status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [userId, type, amount, 'admin', `Admin ${type}: ${reason}`, ref, currentBalance, newBalance, 'success']
    );
    
    console.log(`💰 Admin ${type}: ${user.rows[0].email} | ₦${amount} | ${reason}`);
    
    res.json({ success: true, newBalance });
  } catch (e) {
    console.error('Admin balance error:', e);
    res.status(500).json({ error: 'Failed' });
  }
});

app.delete('/api/admin/users/:id', adminAuth, async (req, res) => {
  try {
    const { password, confirmEmail } = req.body;
    const userId = req.params.id;
    
    if (password !== ADMIN_PASSWORD) {
      return res.status(401).json({ error: 'Invalid admin password' });
    }
    
    const user = await pool.query('SELECT * FROM users WHERE id=$1', [userId]);
    if (!user.rows[0]) {
      return res.status(404).json({ error: 'User not found' });
    }
    
    const userEmail = user.rows[0].email;
    const userName = `${user.rows[0].first_name} ${user.rows[0].last_name}`;
    const userBalance = user.rows[0].balance;
    
    if (confirmEmail !== userEmail) {
      return res.status(400).json({ error: 'Email confirmation does not match' });
    }
    
    console.log(`⚠️ ADMIN: Deleting user account...`);
    console.log(`   User: ${userName} (${userEmail})`);
    console.log(`   ID: ${userId}`);
    console.log(`   Balance: ₦${userBalance}`);
    
    const txResult = await pool.query('DELETE FROM transactions WHERE user_id=$1', [userId]);
    console.log(`   Deleted ${txResult.rowCount} transactions`);
    
    const logResult = await pool.query('DELETE FROM activity_logs WHERE user_id=$1', [userId]);
    console.log(`   Deleted ${logResult.rowCount} activity logs`);
    
    try {
      const kycResult = await pool.query('DELETE FROM kyc_records WHERE user_id=$1', [userId]);
      console.log(`   Deleted ${kycResult.rowCount} KYC records`);
    } catch (e) {}
    
    await pool.query('DELETE FROM users WHERE id=$1', [userId]);
    
    console.log(`🗑️ ADMIN: User account deleted permanently: ${userEmail}`);
    
    res.json({ 
      success: true, 
      message: `User account "${userName}" (${userEmail}) has been permanently deleted`,
      deleted: {
        user: userName,
        email: userEmail,
        balance: userBalance,
        transactions: txResult.rowCount,
        logs: logResult.rowCount
      }
    });
  } catch (e) {
    console.error('Delete user error:', e);
    res.status(500).json({ error: 'Failed to delete user account' });
  }
});

app.get('/api/admin/transactions', adminAuth, async (_, res) => {
  try {
    const r = await pool.query('SELECT t.*, u.email, u.first_name, u.last_name FROM transactions t LEFT JOIN users u ON t.user_id=u.id ORDER BY t.created_at DESC LIMIT 2000');
    res.json({ transactions: r.rows });
  } catch (e) {
    res.json({ transactions: [] });
  }
});

app.get('/api/admin/logs', adminAuth, async (_, res) => {
  try {
    const r = await pool.query('SELECT l.*, u.email, u.first_name, u.last_name FROM activity_logs l LEFT JOIN users u ON l.user_id=u.id ORDER BY l.created_at DESC LIMIT 2000');
    res.json({ logs: r.rows });
  } catch (e) {
    res.json({ logs: [] });
  }
});

app.delete('/api/admin/logs/:id', adminAuth, async (req, res) => {
  try {
    await pool.query('DELETE FROM activity_logs WHERE id=$1', [req.params.id]);
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: 'Failed' });
  }
});

app.delete('/api/admin/logs', adminAuth, async (_, res) => {
  try {
    await pool.query('DELETE FROM activity_logs');
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: 'Failed' });
  }
});

app.get('/api/admin/settings/pricing', adminAuth, async (_, res) => {
  try {
    const r = await pool.query("SELECT value FROM settings WHERE key='pricing'");
    const defaults = { 
      airtime_markup: 2, 
      data_markup: 2, 
      electricity_markup: 0, 
      cable_markup: 0,
      education_markup: 0,
      giftcard_markup: 5,
      international_markup: 3,
      kyc_profit: 50 
    };
    res.json({ pricing: { ...defaults, ...(r.rows[0]?.value || {}) } });
  } catch (e) {
    res.json({ pricing: { airtime_markup: 2, data_markup: 2, electricity_markup: 0, cable_markup: 0, education_markup: 0, giftcard_markup: 5, international_markup: 3, kyc_profit: 50 } });
  }
});

app.put('/api/admin/settings/pricing', adminAuth, async (req, res) => {
  try {
    await pool.query(
      `INSERT INTO settings (key, value) VALUES ('pricing', $1) 
       ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = NOW()`,
      [JSON.stringify(req.body.pricing)]
    );
    console.log('💰 Pricing updated:', req.body.pricing);
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: 'Failed' });
  }
});

app.get('/api/admin/settings/system', adminAuth, async (_, res) => {
  try {
    const r = await pool.query("SELECT value FROM settings WHERE key='system'");
    const defaults = { 
      maintenance_mode: false, 
      payment_enabled: true,
      airtime_enabled: true,
      data_enabled: true,
      electricity_enabled: true,
      cable_enabled: true,
      kyc_enabled: true,
      education_enabled: true,
      giftcards_enabled: true,
      international_enabled: true,
      betting_enabled: true,
      welcome_bonus_enabled: false,
      welcome_bonus_amount: 0,
      funding_bonus_enabled: false,
      funding_bonus_percent: 0,
      first_deposit_bonus_enabled: false,
      first_deposit_minimum: 300,
      first_deposit_bonus_amount: 100,
      ip_restriction_enabled: true,
      fingerprint_restriction_enabled: true
    };
    res.json({ settings: { ...defaults, ...(r.rows[0]?.value || {}) } });
  } catch (e) {
    res.json({ settings: { maintenance_mode: false, payment_enabled: true, airtime_enabled: true, data_enabled: true, electricity_enabled: true, cable_enabled: true, kyc_enabled: true, education_enabled: true, giftcards_enabled: true, international_enabled: true, betting_enabled: true, welcome_bonus_enabled: false, welcome_bonus_amount: 0, funding_bonus_enabled: false, funding_bonus_percent: 0, first_deposit_bonus_enabled: false, first_deposit_minimum: 300, first_deposit_bonus_amount: 100, ip_restriction_enabled: true, fingerprint_restriction_enabled: true } });
  }
});

app.put('/api/admin/settings/system', adminAuth, async (req, res) => {
  try {
    const { password, action, status } = req.body;
    
    console.log('🔧 Admin settings update request:', JSON.stringify(req.body));
    
    if (action === 'maintenance' || action === 'payment') {
      if (password !== ADMIN_PASSWORD) {
        return res.status(401).json({ error: 'Invalid password' });
      }
    }
    
    const current = await getSystemStatus();
    console.log('🔧 Current settings:', JSON.stringify(current));
    
    const newSettings = { ...current, ...(status || req.body.settings) };
    const flipsGuarded = Boolean(newSettings.maintenance_mode) !== Boolean(current.maintenance_mode)
      || (newSettings.payment_enabled !== false) !== (current.payment_enabled !== false);
    if (flipsGuarded && password !== ADMIN_PASSWORD) {
      return res.status(401).json({ error: 'Admin password required to change maintenance mode or payments' });
    }
    console.log('🔧 New settings to save:', JSON.stringify(newSettings));
    
    await pool.query(
      `INSERT INTO settings (key, value) VALUES ('system', $1) 
       ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = NOW()`,
      [JSON.stringify(newSettings)]
    );
    
    console.log('🔧 Settings saved successfully');
    
    if (action === 'maintenance') {
      const msg = newSettings.maintenance_mode ? '🔴 MAINTENANCE MODE ENABLED' : '🟢 MAINTENANCE MODE DISABLED';
      console.log(`\n🔧 ========================================`);
      console.log(`🔧 ${msg}`);
      console.log(`🔧 Time: ${new Date().toLocaleString()}`);
      console.log(`🔧 ========================================\n`);
    } else if (action === 'payment') {
      const msg = newSettings.payment_enabled ? '🟢 PAYMENTS ENABLED' : '🔴 PAYMENTS DISABLED';
      console.log(`\n🔧 ========================================`);
      console.log(`🔧 ${msg}`);
      console.log(`🔧 Time: ${new Date().toLocaleString()}`);
      console.log(`🔧 ========================================\n`);
    }
    
    res.json({ success: true, status: newSettings, settings: newSettings, message: 'Settings updated' });
  } catch (e) {
    console.error('System settings error:', e);
    res.status(500).json({ error: 'Failed' });
  }
});

app.get('/api/admin/announcements', adminAuth, async (_, res) => {
  try {
    const r = await pool.query('SELECT * FROM announcements ORDER BY created_at DESC');
    res.json({ announcements: r.rows });
  } catch (e) {
    res.json({ announcements: [] });
  }
});

app.post('/api/admin/announcements', adminAuth, async (req, res) => {
  try {
    const { title, message, type } = req.body;
    await pool.query('INSERT INTO announcements (title, message, type) VALUES ($1,$2,$3)', [title, message, type || 'info']);
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: 'Failed' });
  }
});

app.delete('/api/admin/announcements/:id', adminAuth, async (req, res) => {
  try {
    await pool.query('DELETE FROM announcements WHERE id=$1', [req.params.id]);
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: 'Failed' });
  }
});

app.delete('/api/admin/transactions/:id', adminAuth, async (req, res) => {
  try {
    await pool.query('DELETE FROM transactions WHERE id=$1', [req.params.id]);
    console.log(`🗑️ Transaction deleted: ID ${req.params.id}`);
    res.json({ success: true });
  } catch (e) {
    console.error('Delete transaction error:', e);
    res.status(500).json({ error: 'Failed to delete transaction' });
  }
});

app.post('/api/admin/transactions/delete-bulk', adminAuth, async (req, res) => {
  try {
    const { ids } = req.body;
    if (!ids || !Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ error: 'No transaction IDs provided' });
    }
    
    const result = await pool.query(
      'DELETE FROM transactions WHERE id = ANY($1::int[]) RETURNING id',
      [ids]
    );
    
    console.log(`🗑️ Bulk delete: ${result.rowCount} transactions deleted`);
    res.json({ success: true, deleted: result.rowCount });
  } catch (e) {
    console.error('Bulk delete error:', e);
    res.status(500).json({ error: 'Failed to delete transactions' });
  }
});

app.delete('/api/admin/transactions', adminAuth, async (req, res) => {
  try {
    const result = await pool.query('DELETE FROM transactions RETURNING id');
    console.log(`🗑️ All transactions deleted: ${result.rowCount} records`);
    res.json({ success: true, deleted: result.rowCount });
  } catch (e) {
    console.error('Delete all transactions error:', e);
    res.status(500).json({ error: 'Failed to delete transactions' });
  }
});

// ===========================================
// MARKETING - EXPORT USER CONTACTS
// ===========================================

// Get user contact list with filters
app.get('/api/admin/export/contacts', adminAuth, async (req, res) => {
  try {
    const { filter } = req.query; // 'all', 'inactive', 'active', 'zero_balance'
    
    let query = `
      SELECT 
        u.id,
        u.first_name,
        u.last_name,
        u.email,
        u.phone,
        u.balance,
        u.created_at,
        u.status,
        (SELECT COUNT(*) FROM transactions WHERE user_id = u.id AND type != 'funding') as transaction_count,
        (SELECT MAX(created_at) FROM transactions WHERE user_id = u.id) as last_transaction
      FROM users u
      WHERE u.status = 'active'
    `;
    
    if (filter === 'inactive') {
      // Users with 0 transactions (excluding funding)
      query += ` AND (SELECT COUNT(*) FROM transactions WHERE user_id = u.id AND type != 'funding') = 0`;
    } else if (filter === 'active') {
      // Users with at least 1 transaction
      query += ` AND (SELECT COUNT(*) FROM transactions WHERE user_id = u.id AND type != 'funding') > 0`;
    } else if (filter === 'zero_balance') {
      // Users with zero balance
      query += ` AND u.balance = 0`;
    } else if (filter === 'has_balance') {
      // Users with balance but no transactions
      query += ` AND u.balance > 0 AND (SELECT COUNT(*) FROM transactions WHERE user_id = u.id AND type != 'funding') = 0`;
    }
    
    query += ` ORDER BY u.created_at DESC`;
    
    const result = await pool.query(query);
    
    // Prepare contact lists
    const contacts = result.rows.map(u => ({
      id: u.id,
      name: `${u.first_name} ${u.last_name}`,
      firstName: u.first_name,
      email: u.email,
      phone: u.phone,
      balance: parseFloat(u.balance || 0),
      transactions: parseInt(u.transaction_count || 0),
      joined: u.created_at,
      lastTransaction: u.last_transaction
    }));
    
    // Generate CSV data
    const emails = contacts.map(c => c.email).filter(Boolean).join('\n');
    const phones = contacts.map(c => c.phone).filter(Boolean).join('\n');
    const csv = [
      'Name,Email,Phone,Balance,Transactions,Joined',
      ...contacts.map(c => 
        `"${c.name}",${c.email},${c.phone},${c.balance},${c.transactions},${new Date(c.joined).toLocaleDateString()}`
      )
    ].join('\n');
    
    console.log(`📧 Export contacts: ${contacts.length} users (filter: ${filter || 'all'})`);
    
    res.json({
      success: true,
      filter: filter || 'all',
      count: contacts.length,
      contacts,
      exports: {
        emails,
        phones,
        csv
      },
      summary: {
        total: contacts.length,
        withEmail: contacts.filter(c => c.email).length,
        withPhone: contacts.filter(c => c.phone).length,
        avgBalance: contacts.length > 0 ? (contacts.reduce((sum, c) => sum + c.balance, 0) / contacts.length).toFixed(2) : 0
      }
    });
  } catch (e) {
    console.error('Export contacts error:', e);
    res.status(500).json({ error: 'Failed to export contacts' });
  }
});

// Quick stats for marketing dashboard
app.get('/api/admin/marketing/stats', adminAuth, async (req, res) => {
  try {
    const stats = await pool.query(`
      SELECT 
        (SELECT COUNT(*) FROM users WHERE status = 'active') as total_users,
        (SELECT COUNT(*) FROM users WHERE status = 'active' AND (SELECT COUNT(*) FROM transactions WHERE user_id = users.id AND type != 'funding') = 0) as inactive_users,
        (SELECT COUNT(*) FROM users WHERE status = 'active' AND (SELECT COUNT(*) FROM transactions WHERE user_id = users.id AND type != 'funding') > 0) as active_users,
        (SELECT COUNT(*) FROM users WHERE status = 'active' AND balance = 0) as zero_balance_users,
        (SELECT COUNT(*) FROM users WHERE status = 'active' AND balance > 0 AND (SELECT COUNT(*) FROM transactions WHERE user_id = users.id AND type != 'funding') = 0) as funded_but_inactive
    `);
    
    res.json({
      success: true,
      stats: stats.rows[0]
    });
  } catch (e) {
    console.error('Marketing stats error:', e);
    res.status(500).json({ error: 'Failed to get stats' });
  }
});

// ===========================================
// SUPPORT MESSAGES
// ===========================================

// User: Send a support message
app.post('/api/support/send', auth, async (req, res) => {
  try {
    const { message } = req.body;
    const userId = req.user.id;
    
    if (!message || !message.trim()) {
      return res.status(400).json({ error: 'Message is required' });
    }
    
    const result = await pool.query(
      `INSERT INTO support_messages (user_id, sender, message) VALUES ($1, 'user', $2) RETURNING *`,
      [userId, message.trim()]
    );
    
    console.log(`💬 Support message from user ${userId}: ${message.slice(0, 50)}...`);
    
    res.json({ success: true, message: result.rows[0] });
  } catch (e) {
    console.error('Send support message error:', e);
    res.status(500).json({ error: 'Failed to send message' });
  }
});

// User: Get their messages
app.get('/api/support/messages', auth, async (req, res) => {
  try {
    const userId = req.user.id;
    
    const result = await pool.query(
      `SELECT * FROM support_messages WHERE user_id = $1 ORDER BY created_at ASC`,
      [userId]
    );
    
    res.json({ success: true, messages: result.rows });
  } catch (e) {
    console.error('Get support messages error:', e);
    res.status(500).json({ error: 'Failed to get messages' });
  }
});

// User: Get unread count
app.get('/api/support/unread', auth, async (req, res) => {
  try {
    const userId = req.user.id;
    
    const result = await pool.query(
      `SELECT COUNT(*) as count FROM support_messages WHERE user_id = $1 AND sender = 'admin' AND is_read = FALSE`,
      [userId]
    );
    
    res.json({ success: true, count: parseInt(result.rows[0].count) });
  } catch (e) {
    console.error('Get unread count error:', e);
    res.status(500).json({ error: 'Failed to get unread count' });
  }
});

// User: Mark messages as read
app.put('/api/support/read', auth, async (req, res) => {
  try {
    const userId = req.user.id;
    
    await pool.query(
      `UPDATE support_messages SET is_read = TRUE WHERE user_id = $1 AND sender = 'admin'`,
      [userId]
    );
    
    res.json({ success: true });
  } catch (e) {
    console.error('Mark read error:', e);
    res.status(500).json({ error: 'Failed to mark as read' });
  }
});

// Admin: Get all conversations (grouped by user)
app.get('/api/admin/support/conversations', adminAuth, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT 
        u.id as user_id,
        u.first_name,
        u.last_name,
        u.email,
        u.phone,
        (SELECT COUNT(*) FROM support_messages WHERE user_id = u.id AND sender = 'user' AND is_read = FALSE) as unread_count,
        (SELECT message FROM support_messages WHERE user_id = u.id ORDER BY created_at DESC LIMIT 1) as last_message,
        (SELECT created_at FROM support_messages WHERE user_id = u.id ORDER BY created_at DESC LIMIT 1) as last_message_time,
        (SELECT COUNT(*) FROM support_messages WHERE user_id = u.id) as total_messages
      FROM users u
      WHERE u.id IN (SELECT DISTINCT user_id FROM support_messages)
      ORDER BY last_message_time DESC
    `);
    
    res.json({ success: true, conversations: result.rows });
  } catch (e) {
    console.error('Get conversations error:', e);
    res.status(500).json({ error: 'Failed to get conversations' });
  }
});

// Admin: Get messages for a specific user
app.get('/api/admin/support/messages/:userId', adminAuth, async (req, res) => {
  try {
    const { userId } = req.params;
    
    // Get user info
    const userResult = await pool.query(
      `SELECT id, first_name, last_name, email, phone FROM users WHERE id = $1`,
      [userId]
    );
    
    if (userResult.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    
    // Get messages
    const messagesResult = await pool.query(
      `SELECT * FROM support_messages WHERE user_id = $1 ORDER BY created_at ASC`,
      [userId]
    );
    
    // Mark user messages as read by admin
    await pool.query(
      `UPDATE support_messages SET is_read = TRUE WHERE user_id = $1 AND sender = 'user'`,
      [userId]
    );
    
    res.json({ 
      success: true, 
      user: userResult.rows[0],
      messages: messagesResult.rows 
    });
  } catch (e) {
    console.error('Get user messages error:', e);
    res.status(500).json({ error: 'Failed to get messages' });
  }
});

// Admin: Send message to user
app.post('/api/admin/support/send', adminAuth, async (req, res) => {
  try {
    const { userId, message } = req.body;
    
    if (!userId || !message || !message.trim()) {
      return res.status(400).json({ error: 'User ID and message are required' });
    }
    
    // Verify user exists
    const userCheck = await pool.query('SELECT id FROM users WHERE id = $1', [userId]);
    if (userCheck.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    
    const result = await pool.query(
      `INSERT INTO support_messages (user_id, sender, message) VALUES ($1, 'admin', $2) RETURNING *`,
      [userId, message.trim()]
    );
    
    console.log(`💬 Admin message to user ${userId}: ${message.slice(0, 50)}...`);
    
    res.json({ success: true, message: result.rows[0] });
  } catch (e) {
    console.error('Admin send message error:', e);
    res.status(500).json({ error: 'Failed to send message' });
  }
});

// Admin: Get total unread count
app.get('/api/admin/support/unread', adminAuth, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT COUNT(*) as count FROM support_messages WHERE sender = 'user' AND is_read = FALSE`
    );
    
    res.json({ success: true, count: parseInt(result.rows[0].count) });
  } catch (e) {
    console.error('Admin unread count error:', e);
    res.status(500).json({ error: 'Failed to get unread count' });
  }
});

// Admin: Delete conversation (all messages for a user)
app.delete('/api/admin/support/conversation/:userId', adminAuth, async (req, res) => {
  try {
    const { userId } = req.params;
    
    await pool.query('DELETE FROM support_messages WHERE user_id = $1', [userId]);
    
    console.log(`🗑️ Cleared conversation for user ${userId}`);
    
    res.json({ success: true });
  } catch (e) {
    console.error('Delete conversation error:', e);
    res.status(500).json({ error: 'Failed to delete conversation' });
  }
});

// ===========================================
// SUB-ADMIN ENDPOINTS (Limited Access)
// ===========================================

// Sub-admin: Login verification
app.post('/api/subadmin/login', (req, res) => {
  const { password } = req.body;
  if (password === SUB_ADMIN_PASSWORD) {
    res.json({ success: true, key: SUB_ADMIN_PASSWORD });
  } else if (password === ADMIN_PASSWORD) {
    // If full admin logs into sub-admin panel, redirect them
    res.json({ success: true, key: SUB_ADMIN_PASSWORD, isFullAdmin: true });
  } else {
    res.status(401).json({ error: 'Invalid password' });
  }
});

// Sub-admin: Get users (view only - no balance shown in detail)
app.get('/api/subadmin/users', subAdminAuth, async (req, res) => {
  try {
    const { search } = req.query;
    let query = 'SELECT id, first_name, last_name, email, phone, status, created_at FROM users WHERE 1=1';
    const params = [];
    
    if (search) {
      params.push(`%${search}%`);
      query += ` AND (first_name ILIKE $1 OR last_name ILIKE $1 OR email ILIKE $1 OR phone ILIKE $1)`;
    }
    
    query += ' ORDER BY created_at DESC';
    
    const result = await pool.query(query, params);
    res.json({ users: result.rows });
  } catch (e) {
    console.error('Sub-admin users error:', e);
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

// Sub-admin: Get transactions (view only)
app.get('/api/subadmin/transactions', subAdminAuth, async (_, res) => {
  try {
    const result = await pool.query(`
      SELECT t.*, u.email, u.first_name, u.last_name 
      FROM transactions t 
      LEFT JOIN users u ON t.user_id = u.id 
      ORDER BY t.created_at DESC 
      LIMIT 500
    `);
    res.json({ transactions: result.rows });
  } catch (e) {
    console.error('Sub-admin transactions error:', e);
    res.status(500).json({ error: 'Failed to fetch transactions' });
  }
});

// Sub-admin: Get logs (view only)
app.get('/api/subadmin/logs', subAdminAuth, async (_, res) => {
  try {
    const result = await pool.query(`
      SELECT l.*, u.email 
      FROM activity_logs l 
      LEFT JOIN users u ON l.user_id = u.id 
      ORDER BY l.created_at DESC 
      LIMIT 300
    `);
    res.json({ logs: result.rows });
  } catch (e) {
    console.error('Sub-admin logs error:', e);
    res.status(500).json({ error: 'Failed to fetch logs' });
  }
});

// Sub-admin: Support - Get conversations
app.get('/api/subadmin/support/conversations', subAdminAuth, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT 
        u.id as user_id,
        u.first_name,
        u.last_name,
        u.email,
        u.phone,
        (SELECT COUNT(*) FROM support_messages WHERE user_id = u.id AND sender = 'user' AND is_read = FALSE) as unread_count,
        (SELECT message FROM support_messages WHERE user_id = u.id ORDER BY created_at DESC LIMIT 1) as last_message,
        (SELECT created_at FROM support_messages WHERE user_id = u.id ORDER BY created_at DESC LIMIT 1) as last_message_time,
        (SELECT COUNT(*) FROM support_messages WHERE user_id = u.id) as total_messages
      FROM users u
      WHERE u.id IN (SELECT DISTINCT user_id FROM support_messages)
      ORDER BY last_message_time DESC
    `);
    
    res.json({ success: true, conversations: result.rows });
  } catch (e) {
    console.error('Sub-admin conversations error:', e);
    res.status(500).json({ error: 'Failed to get conversations' });
  }
});

// Sub-admin: Support - Get messages for user
app.get('/api/subadmin/support/messages/:userId', subAdminAuth, async (req, res) => {
  try {
    const { userId } = req.params;
    
    const userResult = await pool.query(
      'SELECT id, first_name, last_name, email, phone FROM users WHERE id = $1',
      [userId]
    );
    
    if (userResult.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    
    const messagesResult = await pool.query(
      'SELECT * FROM support_messages WHERE user_id = $1 ORDER BY created_at ASC',
      [userId]
    );
    
    // Mark user messages as read
    await pool.query(
      "UPDATE support_messages SET is_read = TRUE WHERE user_id = $1 AND sender = 'user'",
      [userId]
    );
    
    res.json({ 
      success: true, 
      user: userResult.rows[0],
      messages: messagesResult.rows 
    });
  } catch (e) {
    console.error('Sub-admin messages error:', e);
    res.status(500).json({ error: 'Failed to get messages' });
  }
});

// Sub-admin: Support - Send message
app.post('/api/subadmin/support/send', subAdminAuth, async (req, res) => {
  try {
    const { userId, message } = req.body;
    
    if (!userId || !message || !message.trim()) {
      return res.status(400).json({ error: 'User ID and message are required' });
    }
    
    const userCheck = await pool.query('SELECT id FROM users WHERE id = $1', [userId]);
    if (userCheck.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    
    const result = await pool.query(
      "INSERT INTO support_messages (user_id, sender, message) VALUES ($1, 'admin', $2) RETURNING *",
      [userId, message.trim()]
    );
    
    console.log(`💬 Sub-admin message to user ${userId}: ${message.slice(0, 50)}...`);
    
    res.json({ success: true, message: result.rows[0] });
  } catch (e) {
    console.error('Sub-admin send error:', e);
    res.status(500).json({ error: 'Failed to send message' });
  }
});

// Sub-admin: Support - Get unread count
app.get('/api/subadmin/support/unread', subAdminAuth, async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT COUNT(*) as count FROM support_messages WHERE sender = 'user' AND is_read = FALSE"
    );
    
    res.json({ success: true, count: parseInt(result.rows[0].count) });
  } catch (e) {
    console.error('Sub-admin unread error:', e);
    res.status(500).json({ error: 'Failed to get unread count' });
  }
});

// ===========================================
// SUB-ADMIN ACTION REQUESTS
// ===========================================

// Create action_requests table
pool.query(`
  CREATE TABLE IF NOT EXISTS subadmin_action_requests (
    id SERIAL PRIMARY KEY,
    action_type VARCHAR(20) NOT NULL,
    target_user_id INTEGER NOT NULL,
    amount DECIMAL(12,2) DEFAULT 0,
    reason TEXT NOT NULL,
    status VARCHAR(20) DEFAULT 'pending',
    reviewed_at TIMESTAMP,
    reviewed_by VARCHAR(50),
    created_at TIMESTAMP DEFAULT NOW()
  )
`).then(() => console.log('✅ subadmin_action_requests table verified')).catch(() => {});

// SubAdmin: Submit action request
app.post('/api/subadmin/request-action', subAdminAuth, async (req, res) => {
  try {
    const { action_type, target_user_id, amount, reason } = req.body;
    if (!action_type || !target_user_id || !reason) return res.status(400).json({ error: 'Missing required fields' });
    if (!['credit', 'debit', 'suspend', 'activate', 'delete'].includes(action_type)) return res.status(400).json({ error: 'Invalid action type' });
    
    const result = await pool.query(
      `INSERT INTO subadmin_action_requests (action_type, target_user_id, amount, reason) VALUES ($1, $2, $3, $4) RETURNING *`,
      [action_type, target_user_id, amount || 0, reason]
    );
    console.log(`[SUBADMIN] Action request: ${action_type} for user ${target_user_id} - ${reason}`);
    res.json({ success: true, request: result.rows[0] });
  } catch (e) {
    console.error('SubAdmin request-action error:', e.message);
    res.status(500).json({ error: 'Failed to submit request' });
  }
});

// SubAdmin: Get my requests
app.get('/api/subadmin/my-requests', subAdminAuth, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT r.*, CONCAT(u.first_name, ' ', u.last_name) as user_name, u.email as user_email
      FROM subadmin_action_requests r
      LEFT JOIN users u ON r.target_user_id = u.id
      ORDER BY r.created_at DESC
      LIMIT 100
    `);
    res.json({ requests: result.rows });
  } catch (e) {
    console.error('SubAdmin my-requests error:', e.message);
    res.status(500).json({ error: 'Failed to load requests' });
  }
});

// Admin: Get all pending action requests
app.get('/api/admin/action-requests', adminAuth, async (req, res) => {
  try {
    const status = req.query.status || 'all';
    if (!['all', 'pending', 'approved', 'rejected'].includes(status)) return res.status(400).json({ error: 'Invalid status' });
    let query = `
      SELECT r.*, CONCAT(u.first_name, ' ', u.last_name) as user_name, u.email as user_email, u.balance as user_balance, u.status as user_status
      FROM subadmin_action_requests r
      LEFT JOIN users u ON r.target_user_id = u.id
    `;
    const params = [];
    if (status !== 'all') { params.push(status); query += ` WHERE r.status = $1`; }
    query += ` ORDER BY r.created_at DESC LIMIT 200`;
    
    const result = await pool.query(query, params);
    const pendingCount = result.rows.filter(r => r.status === 'pending').length;
    res.json({ requests: result.rows, pending_count: pendingCount });
  } catch (e) {
    console.error('Admin action-requests error:', e.message);
    res.status(500).json({ error: 'Failed to load requests' });
  }
});

// Admin: Approve action request
app.post('/api/admin/action-requests/:id/approve', adminAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const requestResult = await pool.query('SELECT * FROM subadmin_action_requests WHERE id = $1', [id]);
    if (requestResult.rows.length === 0) return res.status(404).json({ error: 'Request not found' });
    const request = requestResult.rows[0];
    if (request.status !== 'pending') return res.status(400).json({ error: `Request already ${request.status}` });

    // Execute the action
    const { action_type, target_user_id, amount } = request;

    if (action_type === 'credit') {
      await pool.query('UPDATE users SET balance = balance + $1 WHERE id = $2', [amount, target_user_id]);
      const user = await pool.query('SELECT balance FROM users WHERE id = $1', [target_user_id]);
      await pool.query(
        `INSERT INTO transactions (user_id, type, category, amount, status, reference, description, balance_before, balance_after)
         VALUES ($1, 'credit', 'admin', $2, 'success', $3, $4, $5, $6)`,
        [target_user_id, amount, `SUBADMIN-CREDIT-${id}`, `Admin credit (via support): ${request.reason}`, parseFloat(user.rows[0].balance) - amount, user.rows[0].balance]
      );
    } else if (action_type === 'debit') {
      await pool.query('UPDATE users SET balance = balance - $1 WHERE id = $2', [amount, target_user_id]);
      const user = await pool.query('SELECT balance FROM users WHERE id = $1', [target_user_id]);
      await pool.query(
        `INSERT INTO transactions (user_id, type, category, amount, status, reference, description, balance_before, balance_after)
         VALUES ($1, 'debit', 'admin', $2, 'success', $3, $4, $5, $6)`,
        [target_user_id, amount, `SUBADMIN-DEBIT-${id}`, `Admin debit (via support): ${request.reason}`, parseFloat(user.rows[0].balance) + amount, user.rows[0].balance]
      );
    } else if (action_type === 'suspend') {
      await pool.query("UPDATE users SET status = 'blocked' WHERE id = $1", [target_user_id]);
    } else if (action_type === 'activate') {
      await pool.query("UPDATE users SET status = 'active' WHERE id = $1", [target_user_id]);
    } else if (action_type === 'delete') {
      await pool.query('DELETE FROM transactions WHERE user_id = $1', [target_user_id]);
      await pool.query('DELETE FROM users WHERE id = $1', [target_user_id]);
    }

    // Mark request as approved
    await pool.query(
      "UPDATE subadmin_action_requests SET status = 'approved', reviewed_at = NOW(), reviewed_by = 'admin' WHERE id = $1",
      [id]
    );

    console.log(`[ADMIN] Approved subadmin request #${id}: ${action_type} for user ${target_user_id}`);
    res.json({ success: true });
  } catch (e) {
    console.error('Admin approve error:', e.message);
    res.status(500).json({ error: 'Failed to approve request' });
  }
});

// Admin: Reject action request
app.post('/api/admin/action-requests/:id/reject', adminAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const requestResult = await pool.query('SELECT * FROM subadmin_action_requests WHERE id = $1', [id]);
    if (requestResult.rows.length === 0) return res.status(404).json({ error: 'Request not found' });
    if (requestResult.rows[0].status !== 'pending') return res.status(400).json({ error: `Request already ${requestResult.rows[0].status}` });

    await pool.query(
      "UPDATE subadmin_action_requests SET status = 'rejected', reviewed_at = NOW(), reviewed_by = 'admin' WHERE id = $1",
      [id]
    );

    console.log(`[ADMIN] Rejected subadmin request #${id}`);
    res.json({ success: true });
  } catch (e) {
    console.error('Admin reject error:', e.message);
    res.status(500).json({ error: 'Failed to reject request' });
  }
});

console.log('   SubAdmin Actions: ✅');

// ===========================================
// START
// ===========================================
console.log(`\n📊 Configuration:`);
console.log(`   Database: ${DATABASE_URL ? '✅' : '❌'}`);
console.log(`   Supabase: ${SUPABASE_URL ? '✅' : '⚠️'}`);
console.log(`   OpenAI:   ${OPENAI_API_KEY ? '✅' : '⚠️'}`);
console.log(`   KYC API:  ${KYC_API_KEY ? '✅' : '⚠️'}`);
// ==================== P2P TRANSFER ====================
// Find user by phone or email
app.post('/api/wallet/find-user', auth, async (req, res) => {
  try {
    const { query } = req.body;
    const userId = req.user.id;
    if (!query) return res.status(400).json({ error: 'Phone or email required' });
    const searchQuery = query.trim().toLowerCase();
    const result = await pool.query(
      'SELECT id, first_name, last_name, phone, email FROM users WHERE (LOWER(phone) = $1 OR LOWER(email) = $1) AND id != $2',
      [searchQuery, userId]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'No OneTap user found with this phone/email' });
    const foundUser = result.rows[0];
    const fullName = `${foundUser.first_name} ${foundUser.last_name}`;
    const maskedPhone = foundUser.phone ? foundUser.phone.slice(0, 4) + '****' + foundUser.phone.slice(-3) : null;
    const maskedEmail = foundUser.email ? foundUser.email.split('@')[0].slice(0, 3) + '***@' + foundUser.email.split('@')[1] : null;
    res.json({ user: { id: foundUser.id, name: fullName, phone: maskedPhone, email: maskedEmail } });
  } catch (error) {
    console.error('Find user error:', error);
    res.status(500).json({ error: 'Failed to find user' });
  }
});

// P2P Transfer - Send Money
app.post('/api/wallet/transfer', auth, transactionLimiter, async (req, res) => {
  const client = await pool.connect();
  try {
    const { recipientId, amount, note } = req.body;
    const senderId = req.user.id;
    if (!recipientId || !amount) return res.status(400).json({ error: 'Recipient and amount required' });
    const transferAmount = parseFloat(amount);
    if (transferAmount < 100) return res.status(400).json({ error: 'Minimum transfer is ₦100' });
    if (transferAmount > 1000000) return res.status(400).json({ error: 'Maximum transfer is ₦1,000,000' });
    if (parseInt(recipientId) === senderId) return res.status(400).json({ error: 'Cannot transfer to yourself' });
    
    await client.query('BEGIN');
    const senderRes = await client.query('SELECT id, first_name, last_name, balance FROM users WHERE id = $1 FOR UPDATE', [senderId]);
    if (senderRes.rows.length === 0) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Sender not found' }); }
    const sender = senderRes.rows[0];
    const senderName = `${sender.first_name} ${sender.last_name}`;
    if (parseFloat(sender.balance) < transferAmount) { await client.query('ROLLBACK'); return res.status(400).json({ error: 'Insufficient balance' }); }
    
    const recipientRes = await client.query('SELECT id, first_name, last_name, balance FROM users WHERE id = $1 FOR UPDATE', [recipientId]);
    if (recipientRes.rows.length === 0) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Recipient not found' }); }
    const recipient = recipientRes.rows[0];
    const recipientName = `${recipient.first_name} ${recipient.last_name}`;
    
    await client.query('UPDATE users SET balance = balance - $1 WHERE id = $2', [transferAmount, senderId]);
    await client.query('UPDATE users SET balance = balance + $1 WHERE id = $2', [transferAmount, recipientId]);
    
    const reference = 'TRF' + Date.now() + Math.random().toString(36).substr(2, 6).toUpperCase();
    const senderBalAfter = parseFloat(sender.balance) - transferAmount;
    const recipientBalAfter = parseFloat(recipient.balance) + transferAmount;
    
    await client.query('INSERT INTO transactions (user_id, type, category, amount, description, status, reference, balance_before, balance_after) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)',
      [senderId, 'debit', 'transfer', transferAmount, 'Transfer to ' + recipientName + (note ? ': ' + note : ''), 'completed', reference, sender.balance, senderBalAfter]);
    await client.query('INSERT INTO transactions (user_id, type, category, amount, description, status, reference, balance_before, balance_after) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)',
      [recipientId, 'credit', 'transfer', transferAmount, 'Transfer from ' + senderName + (note ? ': ' + note : ''), 'completed', reference + '-R', recipient.balance, recipientBalAfter]);
    
    await client.query('COMMIT');
    console.log('💸 P2P Transfer:', senderName, '->', recipientName, '₦' + transferAmount);
    res.json({ success: true, message: '₦' + transferAmount.toLocaleString() + ' sent to ' + recipientName, reference, newBalance: senderBalAfter });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Transfer error:', error);
    res.status(500).json({ error: 'Transfer failed' });
  } finally {
    client.release();
  }
});

// ==================== AI STUDY HUB (BuikeCore) ====================

// Check if user has Study Hub access
app.get('/api/services/studyhub/access', auth, async (req, res) => {
  try {
    const userId = req.user.id;
    
    // Check if user has ever purchased Study Hub
    const result = await pool.query(
      "SELECT id, created_at FROM transactions WHERE user_id = $1 AND category = 'studyhub' AND status = 'completed' ORDER BY created_at DESC LIMIT 1",
      [userId]
    );
    
    if (result.rows.length > 0) {
      return res.json({ 
        hasAccess: true, 
        purchasedAt: result.rows[0].created_at,
        message: 'You have lifetime access to AI Study Hub'
      });
    }
    
    res.json({ hasAccess: false });
  } catch (error) {
    console.error('Study Hub access check error:', error);
    res.status(500).json({ error: 'Failed to check access' });
  }
});

// Purchase Study Hub (one-time only)
app.post('/api/services/studyhub/purchase', auth, transactionLimiter, async (req, res) => {
  try {
    const userId = req.user.id;
    const price = 1000;
    
    // Check if already purchased
    const existing = await pool.query(
      "SELECT id FROM transactions WHERE user_id = $1 AND category = 'studyhub' AND status = 'completed' LIMIT 1",
      [userId]
    );
    
    if (existing.rows.length > 0) {
      // Already has access - just return success
      return res.json({ 
        success: true, 
        message: 'You already have lifetime access!',
        alreadyPurchased: true
      });
    }
    
    // Check balance
    if (parseFloat(req.user.balance) < price) {
      return res.status(400).json({ error: 'Insufficient balance. Please fund your wallet.' });
    }
    
    const result = await debitWallet(userId, price, 'studyhub', 'AI Study Hub - Lifetime Access', { service: 'buikecore' }, 0);
    
    if (!result.success) {
      return res.status(400).json({ error: result.error });
    }
    
    console.log('📚 AI Study Hub purchased by user', userId, '- Lifetime access granted');
    res.json({ 
      success: true, 
      message: 'AI Study Hub access granted! Enjoy lifetime access.',
      reference: result.reference,
      newBalance: result.newBalance
    });
  } catch (error) {
    console.error('Study Hub purchase error:', error);
    res.status(500).json({ error: 'Purchase failed' });
  }
});

console.log(`   VTU API:  ${VTU_API_KEY ? '✅' : '⚠️'}`);
console.log(`   VTU Africa: ${VTUAFRICA_API_KEY ? '✅' : '⚠️'}`);
console.log(`   Education: 4 providers (WAEC, JAMB, NECO, NABTEB) via VTU Africa`);
console.log(`   Betting: 14 platforms (Bet9ja, SportyBet, BetKing, etc.) via VTU Africa`);
console.log(`   Reloadly: ${RELOADLY_CLIENT_ID ? '✅' : '⚠️'}`);
console.log(`   Reloadly Mode: ${RELOADLY_SANDBOX ? '🟡 SANDBOX' : '🟢 LIVE'}`);
console.log(`   Gift Cards: 300+ brands available`);
console.log(`   International Airtime: 140+ countries, 800+ operators`);
console.log(`   Monnify:  ${MONNIFY_API_KEY && MONNIFY_CONTRACT_CODE ? '✅' : '⚠️'}`);
console.log(`   Monnify Mode: ${MONNIFY_BASE_URL.includes('api.monnify.com') ? '🟢 LIVE' : '🟡 SANDBOX'}`);
console.log(`   Email:    ${RESEND_API_KEY ? '✅' : '⚠️'}`);
console.log(`   Data Plans: 57 plans (MTN:31, GLO:11, 9mobile:6, Airtel:9)`);
console.log(`   P2P Transfer: ✅`);
console.log(`   AI Study Hub: ✅ (₦1,000)`);

// Import question bank
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { CBT_QUESTIONS, getRandomQuestions } = require('./cbt-questions.cjs');

// ===========================================
// CBT CONFIGURATION
// ===========================================
const CBT_CONFIG = {
  PRICE: 2000,                    // ₦2,000 for CBT access
  EXAM_DURATION: 7200,            // 2 hours in seconds
  ENGLISH_QUESTIONS: 60,          // English is compulsory
  OTHER_QUESTIONS: 40,            // Other 3 subjects
  TOTAL_QUESTIONS: 180,           // 60 + (40 × 3)
  TOTAL_MARKS: 400,               // JAMB total marks
  MARKS_PER_QUESTION: 400 / 180   // ≈ 2.222
};

// Subject configuration
const CBT_SUBJECTS = {
  'use-of-english': { name: 'Use of English', questions: 60, required: true },
  'mathematics': { name: 'Mathematics', questions: 40 },
  'physics': { name: 'Physics', questions: 40 },
  'chemistry': { name: 'Chemistry', questions: 40 },
  'biology': { name: 'Biology', questions: 40 },
  'government': { name: 'Government', questions: 40 },
  'literature-in-english': { name: 'Literature in English', questions: 40 },
  'accounting': { name: 'Accounting', questions: 40 },
  'commerce': { name: 'Commerce', questions: 40 },
  'geography': { name: 'Geography', questions: 40 },
  'computer-studies': { name: 'Computer Studies', questions: 40 },
};

// In-memory session storage (for active exams)
const examSessions = new Map();

// Cleanup old sessions every 30 minutes
setInterval(() => {
  const now = Date.now();
  const THREE_HOURS = 3 * 60 * 60 * 1000;
  for (const [sessionId, session] of examSessions) {
    if (now - session.startedAt > THREE_HOURS) {
      examSessions.delete(sessionId);
      console.log(`📚 Cleaned up expired session: ${sessionId.slice(-8)}`);
    }
  }
}, 30 * 60 * 1000);

// ===========================================
// CBT DATABASE TABLES
// ===========================================
// Add this to your initDB function:
/*
    await c.query(`
      CREATE TABLE IF NOT EXISTS cbt_access (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id),
        amount_paid DECIMAL(10,2),
        reference VARCHAR(100),
        purchased_at TIMESTAMP DEFAULT NOW()
      )
    `);
    
    await c.query(`
      CREATE TABLE IF NOT EXISTS cbt_sessions (
        id SERIAL PRIMARY KEY,
        session_id VARCHAR(255) UNIQUE,
        user_id INTEGER,
        correct_answers JSONB,
        subjects JSONB,
        created_at TIMESTAMP DEFAULT NOW()
      )
    `);
    
    await c.query(`
      CREATE TABLE IF NOT EXISTS cbt_results (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id),
        subjects JSONB,
        answers JSONB,
        scores JSONB,
        total_score INTEGER,
        total_questions INTEGER,
        time_used INTEGER,
        created_at TIMESTAMP DEFAULT NOW()
      )
    `);
*/

// ===========================================
// CBT ROUTES
// ===========================================

// Check if user has CBT access
app.get('/api/cbt/access', auth, async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM cbt_access WHERE user_id = $1',
      [req.user.id]
    );
    
    if (result.rows.length > 0) {
      return res.json({
        hasAccess: true,
        purchasedAt: result.rows[0].purchased_at
      });
    }
    
    res.json({ hasAccess: false });
  } catch (e) {
    console.error('CBT access check error:', e);
    res.status(500).json({ error: 'Failed to check access' });
  }
});

// Purchase CBT access
app.post('/api/cbt/purchase', auth, transactionLimiter, async (req, res) => {
  try {
    // Check if already purchased
    const existing = await pool.query(
      'SELECT * FROM cbt_access WHERE user_id = $1',
      [req.user.id]
    );
    
    if (existing.rows.length > 0) {
      return res.json({
        success: true,
        message: 'You already have CBT access!'
      });
    }
    
    // Check balance
    if (parseFloat(req.user.balance) < CBT_CONFIG.PRICE) {
      return res.status(400).json({
        error: `Insufficient balance. Need ₦${CBT_CONFIG.PRICE.toLocaleString()}`
      });
    }
    
    // Debit wallet
    const debit = await debitWallet(
      req.user.id,
      CBT_CONFIG.PRICE,
      'cbt',
      'JAMB CBT Practice - Lifetime Access',
      { type: 'cbt_access' },
      0
    );
    
    if (!debit.success) {
      return res.status(400).json({ error: debit.error });
    }
    
    // Grant access
    await pool.query(
      'INSERT INTO cbt_access (user_id, amount_paid, reference) VALUES ($1, $2, $3)',
      [req.user.id, CBT_CONFIG.PRICE, debit.reference]
    );
    
    console.log(`📚 CBT access purchased: User ${req.user.id}`);
    
    res.json({
      success: true,
      message: 'CBT access purchased successfully!',
      newBalance: debit.newBalance
    });
  } catch (e) {
    console.error('CBT purchase error:', e);
    res.status(500).json({ error: 'Purchase failed' });
  }
});

// Get available subjects
app.get('/api/cbt/subjects', auth, (req, res) => {
  const subjects = Object.entries(CBT_SUBJECTS).map(([id, config]) => ({
    id,
    name: config.name,
    questions: config.questions,
    required: config.required || false,
    available: (CBT_QUESTIONS[id]?.length || 0) > 0,
    questionCount: CBT_QUESTIONS[id]?.length || 0
  }));
  
  res.json({ success: true, subjects });
});

// Start CBT exam
app.post('/api/cbt/start', auth, async (req, res) => {
  try {
    const { subjects } = req.body;
    
    // Validate: exactly 4 subjects
    if (!subjects || !Array.isArray(subjects) || subjects.length !== 4) {
      return res.status(400).json({
        error: 'You must select exactly 4 subjects (English + 3 others)'
      });
    }
    
    // Validate: English is compulsory
    if (!subjects.includes('use-of-english')) {
      return res.status(400).json({
        error: 'Use of English is compulsory'
      });
    }
    
    // Check CBT access
    const access = await pool.query(
      'SELECT * FROM cbt_access WHERE user_id = $1',
      [req.user.id]
    );
    
    if (access.rows.length === 0) {
      return res.status(403).json({
        error: 'CBT access required. Please purchase access first.'
      });
    }
    
    console.log(`\n📚 ========== CBT EXAM START ==========`);
    console.log(`📚 User: ${req.user.id}`);
    console.log(`📚 Subjects: ${subjects.join(', ')}`);
    
    // Generate unique session ID
    const sessionId = `cbt_${req.user.id}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    
    // Build exam questions and correct answers
    const examQuestions = {};      // What we send to frontend (no answers)
    const correctAnswers = {};     // What we store (the answers)
    let totalQuestionCount = 0;
    
    for (const subject of subjects) {
      const config = CBT_SUBJECTS[subject];
      if (!config) {
        console.warn(`📚 Unknown subject: ${subject}`);
        continue;
      }
      
      // Determine question count
      const questionCount = subject === 'use-of-english'
        ? CBT_CONFIG.ENGLISH_QUESTIONS
        : CBT_CONFIG.OTHER_QUESTIONS;
      
      // Get random questions from bank
      const questions = getRandomQuestions(subject, questionCount);
      
      if (questions.length === 0) {
        console.warn(`📚 No questions available for: ${subject}`);
        continue;
      }
      
      // Initialize storage
      correctAnswers[subject] = {};
      examQuestions[subject] = [];
      
      // Process each question
      questions.forEach((q, index) => {
        // The question ID comes from getRandomQuestions
        const questionId = q.id;
        
        // Store the correct answer (keyed by question ID)
        correctAnswers[subject][questionId] = q.correctAnswer;
        
        // Add to exam questions (WITHOUT the correct answer)
        examQuestions[subject].push({
          id: questionId,           // SAME ID used for correctAnswers
          question: q.question,
          options: q.options
          // NOTE: No correctAnswer sent to frontend!
        });
        
        // Debug: log first question of each subject
        if (index === 0) {
          console.log(`📚 ${subject} sample: ID="${questionId}", answer=${q.correctAnswer}`);
        }
      });
      
      totalQuestionCount += questions.length;
      console.log(`📚 ${subject}: ${questions.length} questions loaded`);
    }
    
    if (totalQuestionCount === 0) {
      return res.status(500).json({
        error: 'Failed to load questions. Please try again.'
      });
    }
    
    // Store session in memory
    examSessions.set(sessionId, {
      userId: req.user.id,
      subjects,
      correctAnswers,
      startedAt: Date.now(),
      totalQuestions: totalQuestionCount
    });
    
    // Also persist to database (survives server restarts)
    await pool.query(
      `INSERT INTO cbt_sessions (session_id, user_id, correct_answers, subjects)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (session_id) DO NOTHING`,
      [sessionId, req.user.id, JSON.stringify(correctAnswers), JSON.stringify(subjects)]
    );
    
    console.log(`📚 Session created: ${sessionId.slice(-12)}`);
    console.log(`📚 Total questions: ${totalQuestionCount}`);
    console.log(`📚 ======================================\n`);
    
    res.json({
      success: true,
      examSessionId: sessionId,
      questions: examQuestions,
      totalTime: CBT_CONFIG.EXAM_DURATION,
      startedAt: new Date().toISOString()
    });
    
  } catch (e) {
    console.error('CBT start error:', e);
    res.status(500).json({ error: 'Failed to start exam' });
  }
});

// Submit CBT exam
app.post('/api/cbt/submit', auth, async (req, res) => {
  try {
    const { examSessionId, answers, timeUsed } = req.body;
    
    console.log(`\n📚 ========== CBT SUBMIT ==========`);
    console.log(`📚 Session: ${examSessionId?.slice(-12) || 'NONE'}`);
    
    if (!answers || typeof answers !== 'object') {
      return res.status(400).json({ error: 'Invalid submission - no answers provided' });
    }
    
    // Try to get session from memory first
    let correctAnswers = {};
    let sessionSubjects = [];
    let sessionFound = false;
    
    if (examSessionId && examSessions.has(examSessionId)) {
      // Found in memory
      const session = examSessions.get(examSessionId);
      correctAnswers = session.correctAnswers;
      sessionSubjects = session.subjects;
      examSessions.delete(examSessionId); // Clear after use
      sessionFound = true;
      console.log(`📚 ✅ Session found in memory`);
    } else if (examSessionId) {
      // Try database
      console.log(`📚 Session not in memory, checking database...`);
      const dbSession = await pool.query(
        'SELECT correct_answers, subjects FROM cbt_sessions WHERE session_id = $1',
        [examSessionId]
      );
      
      if (dbSession.rows.length > 0) {
        correctAnswers = typeof dbSession.rows[0].correct_answers === 'string'
          ? JSON.parse(dbSession.rows[0].correct_answers)
          : dbSession.rows[0].correct_answers;
        sessionSubjects = typeof dbSession.rows[0].subjects === 'string'
          ? JSON.parse(dbSession.rows[0].subjects)
          : dbSession.rows[0].subjects;
        
        // Clean up
        await pool.query('DELETE FROM cbt_sessions WHERE session_id = $1', [examSessionId]);
        sessionFound = true;
        console.log(`📚 ✅ Session recovered from database`);
      }
    }
    
    if (!sessionFound) {
      console.log(`📚 ❌ Session not found!`);
      return res.status(400).json({
        error: 'Exam session not found or expired. Please start a new exam.'
      });
    }
    
    // ===========================================
    // SCORING LOGIC
    // ===========================================
    console.log(`📚 Subjects: ${sessionSubjects.join(', ')}`);
    
    const scores = {};
    let totalCorrect = 0;
    let totalAnswered = 0;
    
    for (const subject of sessionSubjects) {
      const subjectAnswers = answers[subject] || {};
      const subjectCorrect = correctAnswers[subject] || {};
      
      let correct = 0;
      const answered = Object.keys(subjectAnswers).length;
      const expected = subject === 'use-of-english'
        ? CBT_CONFIG.ENGLISH_QUESTIONS
        : CBT_CONFIG.OTHER_QUESTIONS;
      
      console.log(`\n📚 SCORING: ${subject}`);
      console.log(`📚   Expected: ${expected} questions`);
      console.log(`📚   Answered: ${answered} questions`);
      
      // Compare each answer
      for (const [questionId, userAnswer] of Object.entries(subjectAnswers)) {
        const correctAnswer = subjectCorrect[questionId];
        
        // Convert both to numbers for comparison
        const userNum = Number(userAnswer);
        const correctNum = Number(correctAnswer);
        
        const isCorrect = correctAnswer !== undefined && userNum === correctNum;
        
        // Debug: log first few comparisons
        if (Object.keys(subjectAnswers).indexOf(questionId) < 3) {
          console.log(`📚   Q[${questionId.slice(-20)}]: user=${userNum}, correct=${correctNum}, match=${isCorrect}`);
        }
        
        if (isCorrect) {
          correct++;
        }
      }
      
      scores[subject] = {
        correct,
        answered,
        expected,
        percentage: Math.round((correct / expected) * 100)
      };
      
      totalCorrect += correct;
      totalAnswered += answered;
      
      console.log(`📚   Result: ${correct}/${answered} correct (${scores[subject].percentage}%)`);
    }
    
    // Calculate JAMB score
    // IMPORTANT: Score is out of 400 based on 180 total questions
    // Each correct = 400/180 ≈ 2.222 marks
    const jambScore = Math.round(totalCorrect * CBT_CONFIG.MARKS_PER_QUESTION);
    const overallPercentage = Math.round((jambScore / CBT_CONFIG.TOTAL_MARKS) * 100);
    
    console.log(`\n📚 ========== FINAL RESULT ==========`);
    console.log(`📚 Correct: ${totalCorrect}/${CBT_CONFIG.TOTAL_QUESTIONS}`);
    console.log(`📚 Answered: ${totalAnswered}/${CBT_CONFIG.TOTAL_QUESTIONS}`);
    console.log(`📚 JAMB Score: ${jambScore}/${CBT_CONFIG.TOTAL_MARKS}`);
    console.log(`📚 Percentage: ${overallPercentage}%`);
    console.log(`📚 ====================================\n`);
    
    // Save result to database
    const result = await pool.query(
      `INSERT INTO cbt_results 
       (user_id, subjects, answers, scores, total_score, total_questions, time_used)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id`,
      [
        req.user.id,
        JSON.stringify(sessionSubjects),
        JSON.stringify(answers),
        JSON.stringify(scores),
        totalCorrect,
        totalAnswered,
        timeUsed || 0
      ]
    );
    
    res.json({
      success: true,
      resultId: result.rows[0].id,
      scores,
      totalCorrect,
      totalAnswered,
      totalExpected: CBT_CONFIG.TOTAL_QUESTIONS,
      jambScore,
      maxScore: CBT_CONFIG.TOTAL_MARKS,
      percentage: overallPercentage,
      marksPerQuestion: CBT_CONFIG.MARKS_PER_QUESTION.toFixed(3),
      timeUsed
    });
    
  } catch (e) {
    console.error('CBT submit error:', e);
    res.status(500).json({ error: 'Failed to submit exam' });
  }
});

// Get CBT history
app.get('/api/cbt/history', auth, async (req, res) => {
  try {
    const results = await pool.query(
      `SELECT id, subjects, scores, total_score, total_questions, time_used, created_at
       FROM cbt_results
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT 20`,
      [req.user.id]
    );
    
    // Calculate JAMB scores for each result
    const history = results.rows.map(row => ({
      ...row,
      jambScore: Math.round(row.total_score * CBT_CONFIG.MARKS_PER_QUESTION),
      maxScore: CBT_CONFIG.TOTAL_MARKS
    }));
    
    res.json({ success: true, results: history });
  } catch (e) {
    console.error('CBT history error:', e);
    res.status(500).json({ error: 'Failed to get history' });
  }
});

// AI Analysis of CBT results
app.post('/api/cbt/analyse', auth, aiLimiter, async (req, res) => {
  try {
    const { resultId } = req.body;
    
    if (!OPENAI_API_KEY) {
      return res.status(400).json({ error: 'AI analysis not configured' });
    }
    
    const exam = await pool.query(
      'SELECT * FROM cbt_results WHERE id = $1 AND user_id = $2',
      [resultId, req.user.id]
    );
    
    if (exam.rows.length === 0) {
      return res.status(404).json({ error: 'Result not found' });
    }
    
    const result = exam.rows[0];
    const scores = typeof result.scores === 'string' ? JSON.parse(result.scores) : result.scores;
    const subjects = typeof result.subjects === 'string' ? JSON.parse(result.subjects) : result.subjects;
    
    // Build analysis prompt
    const subjectDetails = subjects.map(subj => {
      const data = scores[subj];
      const config = CBT_SUBJECTS[subj];
      return `${config?.name || subj}: ${data.correct}/${data.expected} (${data.percentage}%)`;
    }).join('\n');
    
    const jambScore = Math.round(result.total_score * CBT_CONFIG.MARKS_PER_QUESTION);
    const percentage = Math.round((jambScore / CBT_CONFIG.TOTAL_MARKS) * 100);
    
    const prompt = `Analyze this JAMB mock exam result:

SUBJECT SCORES:
${subjectDetails}

OVERALL: ${result.total_score}/${CBT_CONFIG.TOTAL_QUESTIONS} correct
JAMB SCORE: ${jambScore}/${CBT_CONFIG.TOTAL_MARKS} (${percentage}%)

Write as a caring but honest Nigerian teacher. Be direct about performance.
If below 200: be firm about needing more work.
If above 250: acknowledge effort but push for higher.

Cover:
1. Honest assessment (2 sentences)
2. What they did okay (brief)
3. Where they're struggling and why it matters
4. Specific study advice for weak subjects
5. Firm encouragement

Use Nigerian English naturally. No bullet points or markdown. Plain paragraphs only. Under 300 words.`;

    const openaiRes = await axios.post('https://api.openai.com/v1/chat/completions', {
      model: 'gpt-4o',
      messages: [
        {
          role: 'system',
          content: 'You are a strict but caring Nigerian teacher giving JAMB exam feedback. Speak directly, no markdown.'
        },
        { role: 'user', content: prompt }
      ],
      max_tokens: 800,
      temperature: 0.7
    }, {
      headers: {
        'Authorization': `Bearer ${OPENAI_API_KEY}`,
        'Content-Type': 'application/json'
      },
      timeout: 30000
    });
    
    const analysis = openaiRes.data.choices[0].message.content.trim();
    
    res.json({ success: true, analysis });
    
  } catch (e) {
    console.error('CBT analysis error:', e);
    res.status(500).json({ error: 'Analysis failed' });
  }
});

// AI Chat for CBT tutoring
app.post('/api/cbt/chat', auth, aiLimiter, async (req, res) => {
  try {
    const { message, history = [] } = req.body;
    
    if (!OPENAI_API_KEY) {
      return res.status(400).json({ error: 'AI chat not configured' });
    }
    
    const chatHistory = history.slice(-8).map(m =>
      `${m.role === 'user' ? 'Student' : 'Teacher'}: ${m.text}`
    ).join('\n');
    
    const prompt = `${chatHistory ? 'Recent conversation:\n' + chatHistory + '\n\n' : ''}Student asks: ${message}

Reply as their JAMB prep teacher. Be helpful, direct, use Nigerian English naturally. Keep it conversational and under 150 words. No bullet points.`;

    const openaiRes = await axios.post('https://api.openai.com/v1/chat/completions', {
      model: 'gpt-4o',
      messages: [
        {
          role: 'system',
          content: 'You are a Nigerian teacher helping students prepare for JAMB. Be friendly but firm. No markdown.'
        },
        { role: 'user', content: prompt }
      ],
      max_tokens: 300,
      temperature: 0.8
    }, {
      headers: {
        'Authorization': `Bearer ${OPENAI_API_KEY}`,
        'Content-Type': 'application/json'
      },
      timeout: 20000
    });
    
    const reply = openaiRes.data.choices[0].message.content.trim();
    
    res.json({ success: true, reply });
    
  } catch (e) {
    console.error('CBT chat error:', e);
    res.status(500).json({ error: 'Chat failed' });
  }
});

console.log(`   JAMB CBT: ✅ (${Object.keys(CBT_SUBJECTS).length} subjects, ${Object.values(CBT_QUESTIONS).reduce((a, b) => a + b.length, 0)} questions)`);


// ===========================================
// STAFF PORTAL ENDPOINTS
// ===========================================

// Staff portal auth middleware
const staffAuth = (req, res, next) => {
  const key = req.headers['x-staff-portal-password'];
  if (!STAFF_PORTAL_PASSWORD) return res.status(500).json({ error: 'Staff portal not configured' });
  if (!key || key !== STAFF_PORTAL_PASSWORD) return res.status(401).json({ error: 'Unauthorized' });
  next();
};

// Generate unique staff ID: OT-XXXX-XXXX
const generateStaffId = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // No 0,O,1,I to avoid confusion
  const segment = () => Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  return `OT-${segment()}-${segment()}`;
};

// GET all staff (portal)
app.get('/api/staff-portal/staff', staffAuth, async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM staff ORDER BY created_at DESC');
    res.json({ staff: result.rows });
  } catch (e) {
    console.error('Staff fetch error:', e.message);
    res.status(500).json({ error: 'Failed to load staff' });
  }
});

// POST create staff (portal)
app.post('/api/staff-portal/staff', staffAuth, async (req, res) => {
  try {
    const { full_name, role, email, phone, department, photo_url, date_employed } = req.body;
    if (!full_name || !role) return res.status(400).json({ error: 'Name and role are required' });

    // Generate unique staff ID
    let staffId;
    let attempts = 0;
    while (attempts < 10) {
      staffId = generateStaffId();
      const existing = await pool.query('SELECT id FROM staff WHERE staff_id = $1', [staffId]);
      if (existing.rows.length === 0) break;
      attempts++;
    }

    const result = await pool.query(
      `INSERT INTO staff (staff_id, full_name, role, email, phone, department, photo_url, date_employed)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [staffId, full_name, role, email || null, phone || null, department || null, photo_url || null, date_employed || new Date()]
    );

    console.log(`[STAFF] Created: ${staffId} - ${full_name} (${role})`);
    res.json({ success: true, staff: result.rows[0] });
  } catch (e) {
    console.error('Staff create error:', e.message);
    res.status(500).json({ error: 'Failed to add staff' });
  }
});

// PUT update staff (portal)
app.put('/api/staff-portal/staff/:id', staffAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const { full_name, role, email, phone, department, photo_url, date_employed } = req.body;
    if (!full_name || !role) return res.status(400).json({ error: 'Name and role are required' });

    const result = await pool.query(
      `UPDATE staff SET full_name=$1, role=$2, email=$3, phone=$4, department=$5, photo_url=$6, date_employed=$7, updated_at=NOW()
       WHERE id=$8 RETURNING *`,
      [full_name, role, email || null, phone || null, department || null, photo_url || null, date_employed, id]
    );

    if (result.rows.length === 0) return res.status(404).json({ error: 'Staff not found' });
    res.json({ success: true, staff: result.rows[0] });
  } catch (e) {
    console.error('Staff update error:', e.message);
    res.status(500).json({ error: 'Failed to update staff' });
  }
});

// PATCH update staff status (portal)
app.patch('/api/staff-portal/staff/:id/status', staffAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    if (!['active', 'suspended', 'fired'].includes(status)) return res.status(400).json({ error: 'Invalid status' });

    const result = await pool.query(
      'UPDATE staff SET status=$1, updated_at=NOW() WHERE id=$2 RETURNING *',
      [status, id]
    );

    if (result.rows.length === 0) return res.status(404).json({ error: 'Staff not found' });
    console.log(`[STAFF] ${result.rows[0].staff_id} (${result.rows[0].full_name}) → ${status}`);
    res.json({ success: true, staff: result.rows[0] });
  } catch (e) {
    console.error('Staff status error:', e.message);
    res.status(500).json({ error: 'Failed to update status' });
  }
});

// DELETE staff (portal)
app.delete('/api/staff-portal/staff/:id', staffAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query('DELETE FROM staff WHERE id=$1 RETURNING staff_id, full_name', [id]);
    if (result.rows.length === 0) return res.status(404).json({ error: 'Staff not found' });
    console.log(`[STAFF] Deleted: ${result.rows[0].staff_id} - ${result.rows[0].full_name}`);
    res.json({ success: true });
  } catch (e) {
    console.error('Staff delete error:', e.message);
    res.status(500).json({ error: 'Failed to delete staff' });
  }
});

// PUBLIC: Verify staff by ID (no auth - this is what QR codes point to)
app.get('/api/staff-verify/:staffId', async (req, res) => {
  try {
    const { staffId } = req.params;
    const result = await pool.query('SELECT * FROM staff WHERE staff_id = $1', [staffId.toUpperCase()]);

    if (result.rows.length === 0) {
      return res.json({ success: false, error: 'Staff ID not found' });
    }

    const s = result.rows[0];

    if (s.status === 'fired') {
      return res.json({ success: false, verified: false, status: 'fired', message: 'This person is no longer employed at OneTap.' });
    }

    if (s.status === 'suspended') {
      return res.json({ success: false, verified: false, status: 'suspended', message: 'This employee is currently suspended.' });
    }

    // Active - return public info (no email/phone for privacy)
    res.json({
      success: true,
      verified: true,
      staff: {
        staff_id: s.staff_id,
        full_name: s.full_name,
        role: s.role,
        department: s.department,
        photo_url: s.photo_url,
        date_employed: s.date_employed,
        status: s.status
      }
    });
  } catch (e) {
    console.error('Staff verify error:', e.message);
    res.status(500).json({ success: false, error: 'Verification failed. Please try again.' });
  }
});

console.log('   Staff Portal: ✅');


initDB().then(async () => {
  try { await initV2(pool); } catch (e) { console.error('⚠️ v2 ledger setup failed (old API still running):', e.message); }
  app.listen(PORT, () => console.log(`\n🚀 Server: http://localhost:${PORT}\n`));
}).catch(e => {
  console.error('Failed:', e);
  process.exit(1);
});
