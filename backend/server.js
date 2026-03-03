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

const app = express();

// ===========================================
// CONFIGURATION
// ===========================================
const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET || 'onetap-secret-key-2026';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123';
const DATABASE_URL = process.env.DATABASE_URL;
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_SERVICE_KEY;
const KYC_API_KEY = process.env.KYC_API_KEY;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const VTU_TOKEN = process.env.VTU_TOKEN;
const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:5173';

// ===========================================
// RATE LIMITING CONFIGURATION
// ===========================================

// Strict rate limit for auth endpoints (login, register, forgot password)
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // 5 attempts per 15 minutes
  message: { error: 'Too many attempts. Please try again in 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: false,
  keyGenerator: (req) => {
    // Use IP + email/phone for more precise limiting
    const identifier = req.body?.email || req.body?.phone || '';
    return `${req.ip}-${identifier}`;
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

// Monnify Configuration
const MONNIFY_API_KEY = process.env.MONNIFY_API_KEY;
const MONNIFY_SECRET_KEY = process.env.MONNIFY_SECRET_KEY;
const MONNIFY_CONTRACT_CODE = process.env.MONNIFY_CONTRACT_CODE;
const MONNIFY_BASE_URL = process.env.MONNIFY_BASE_URL || 'https://sandbox.monnify.com';

// Email Configuration (Resend)
const RESEND_API_KEY = process.env.RESEND_API_KEY;
const FROM_EMAIL = process.env.FROM_EMAIL || 'OneTap <onboarding@resend.dev>';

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
    } catch (e) {}
    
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
    console.log('✅ Database: Ready');
  } catch (e) {
    console.error('❌ DB Error:', e.message);
  } finally {
    c.release();
  }
}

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
      kyc_profit: 50,
      cbt_price: 1500
    };
    return { ...defaults, ...(r.rows[0]?.value || {}) };
  } catch (e) {
    return { airtime_markup: 2, data_markup: 2, electricity_markup: 0, cable_markup: 0, education_markup: 0, giftcard_markup: 5, international_markup: 5, betting_markup: 0, kyc_profit: 50, cbt_price: 1500 };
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
    return r.rows[0]?.value || { 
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
      cbt_enabled: true
    };
  } catch (e) {
    return { maintenance_mode: false, payment_enabled: true, education_enabled: true, giftcards_enabled: true, betting_enabled: true, cbt_enabled: true };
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
  // Add your production domain here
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
  allowedHeaders: ['Content-Type', 'Authorization', 'x-admin-key'],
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
    const signature = req.headers['monnify-signature'];
    if (MONNIFY_SECRET_KEY && signature) {
      const computedHash = crypto
        .createHmac('sha512', MONNIFY_SECRET_KEY)
        .update(rawBody)
        .digest('hex');
      
      if (signature !== computedHash) {
        console.log('❌ Invalid webhook signature');
        console.log('Expected:', computedHash.substring(0, 20) + '...');
        console.log('Received:', signature.substring(0, 20) + '...');
        return res.status(401).json({ error: 'Invalid signature' });
      }
      console.log('✅ Signature verified');
    }
    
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
      
      // Credit wallet
      const result = await creditWallet(
        user.id,
        amount,
        'funding',
        `Bank Transfer - ${payerBank}`,
        { monnifyRef: transactionRef, paymentMethod: 'bank_transfer', payerBank }
      );
      
      if (result.success) {
        console.log(`✅ Wallet credited! New balance: ₦${result.newBalance}`);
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

app.use(express.json({ limit: '10mb' }));
app.set('trust proxy', false);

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
  const key = req.headers['x-admin-key'];
  if (!key || key !== ADMIN_PASSWORD) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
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
app.post('/api/auth/register', authLimiter, async (req, res) => {
  try {
    console.log('📝 Register attempt:', req.body.email);
    const { firstName, lastName, email, phone, password } = req.body;
    
    if (!firstName || !lastName || !email || !phone || !password) {
      console.log('❌ Missing fields');
      return res.status(400).json({ error: 'All fields required' });
    }
    
    // Check if user exists
    const exists = await pool.query('SELECT id FROM users WHERE email=$1 OR phone=$2', [email.toLowerCase().trim(), phone.trim()]);
    if (exists.rows.length) {
      console.log('❌ User already exists');
      return res.status(400).json({ error: 'Email or phone already exists' });
    }
    
    // Hash password
    const hash = await bcrypt.hash(password, 12);
    
    // Create user
    const r = await pool.query(
      'INSERT INTO users (first_name, last_name, email, phone, password_hash) VALUES ($1,$2,$3,$4,$5) RETURNING *',
      [firstName.trim(), lastName.trim(), email.toLowerCase().trim(), phone.trim(), hash]
    );
    
    const u = r.rows[0];
    const token = jwt.sign({ userId: u.id }, JWT_SECRET, { expiresIn: '30d' });
    
    await logActivity(u.id, 'register', req);
    
    console.log('✅ User registered:', u.email);
    res.json({ token, user: { id: u.id, name: `${u.first_name} ${u.last_name}`, email: u.email, phone: u.phone, balance: 0, status: u.status } });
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
  try {
    const { amount } = req.body;
    console.log(`💰 Test funding request: ₦${amount} for user ${req.user.id}`);
    
    if (!amount || isNaN(amount) || amount < 100) {
      return res.status(400).json({ error: 'Minimum amount is ₦100' });
    }
    if (amount > 100000) {
      return res.status(400).json({ error: 'Maximum test amount is ₦100,000' });
    }
    
    const result = await creditWallet(req.user.id, parseFloat(amount), 'funding', `Test wallet funding - ₦${amount}`);
    
    if (!result.success) {
      console.log('💰 Funding failed:', result.error);
      return res.status(400).json({ error: result.error });
    }
    
    await logActivity(req.user.id, 'test_fund', req, { amount });
    
    console.log(`💰 Funded ₦${amount} → New balance: ₦${result.newBalance}`);
    res.json({ 
      success: true, 
      message: `₦${parseFloat(amount).toLocaleString()} added to your wallet!`, 
      reference: result.reference, 
      newBalance: result.newBalance 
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
  try {
    const { amount } = req.body;
    const testAmount = parseFloat(amount) || 100;
    
    console.log(`\n🧪 TEST WEBHOOK: Simulating ₦${testAmount} deposit for user ${req.user.id}`);
    
    const result = await creditWallet(
      req.user.id,
      testAmount,
      'funding',
      'Test Bank Transfer - Webhook Test',
      { monnifyRef: `TEST-${Date.now()}`, paymentMethod: 'test' }
    );
    
    if (result.success) {
      console.log(`🧪 Test successful! New balance: ₦${result.newBalance}`);
      res.json({ success: true, message: `Test deposit of ₦${testAmount} successful`, newBalance: result.newBalance });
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
// DATA PLANS - 57 Plans Total (Updated per handover document)
// ===========================================
const DATA_PLANS = {
  1: [ // MTN - 31 Plans
    // SME Plans
    { id: 'mtn-sme-1gb', planId: 307, name: '1GB SME', size: '1GB', price: 650, validity: '30 Days', type: 'SME' },
    { id: 'mtn-sme-2gb', planId: 8, name: '2GB SME', size: '2GB', price: 1400, validity: '30 Days', type: 'SME' },
    { id: 'mtn-sme-3gb', planId: 44, name: '3GB SME', size: '3GB', price: 2100, validity: '30 Days', type: 'SME' },
    { id: 'mtn-sme-5gb', planId: 213, name: '5GB SME', size: '5GB', price: 2500, validity: '30 Days', type: 'SME' },
    
    // SME2 Plans
    { id: 'mtn-sme2-1gb', planId: 306, name: '1GB SME2', size: '1GB', price: 650, validity: '30 Days', type: 'SME2' },
    { id: 'mtn-sme2-2gb', planId: 267, name: '2GB SME2', size: '2GB', price: 1200, validity: '30 Days', type: 'SME2' },
    { id: 'mtn-sme2-3gb', planId: 268, name: '3GB SME2', size: '3GB', price: 1600, validity: '30 Days', type: 'SME2' },
    { id: 'mtn-sme2-5gb', planId: 269, name: '5GB SME2', size: '5GB', price: 2500, validity: '30 Days', type: 'SME2' },
    
    // Corporate Gifting Plans (Cheapest - Recommended)
    { id: 'mtn-cg-1gb', planId: 208, name: '1GB CG', size: '1GB', price: 250, validity: '30 Days', type: 'Corporate Gifting' },
    { id: 'mtn-cg-2gb', planId: 209, name: '2GB CG', size: '2GB', price: 550, validity: '30 Days', type: 'Corporate Gifting' },
    
    // Data Coupons Plans
    { id: 'mtn-dc-750mb', planId: 261, name: '750MB DC', size: '750MB', price: 205, validity: '7 Days', type: 'Data Coupons' },
    { id: 'mtn-dc-1gb', planId: 264, name: '1GB DC', size: '1GB', price: 255, validity: '7 Days', type: 'Data Coupons' },
    { id: 'mtn-dc-1.5gb', planId: 272, name: '1.5GB DC', size: '1.5GB', price: 390, validity: '30 Days', type: 'Data Coupons' },
    { id: 'mtn-dc-2gb', planId: 263, name: '2GB DC', size: '2GB', price: 510, validity: '30 Days', type: 'Data Coupons' },
    { id: 'mtn-dc-3gb', planId: 271, name: '3GB DC', size: '3GB', price: 690, validity: '30 Days', type: 'Data Coupons' },
    { id: 'mtn-dc-4.5gb', planId: 273, name: '4.5GB DC', size: '4.5GB', price: 1100, validity: '30 Days', type: 'Data Coupons' },
    
    // Gifting Plans
    { id: 'mtn-gift-230mb', planId: 299, name: '230MB Gift', size: '230MB', price: 200, validity: '1 Day', type: 'Gifting' },
    { id: 'mtn-gift-750mb', planId: 301, name: '750MB Gift', size: '750MB', price: 450, validity: '3 Days', type: 'Gifting' },
    { id: 'mtn-gift-1gb-1d', planId: 251, name: '1GB Gift', size: '1GB', price: 500, validity: '1 Day', type: 'Gifting' },
    { id: 'mtn-gift-1.5gb', planId: 305, name: '1.5GB Gift', size: '1.5GB', price: 600, validity: '2 Days', type: 'Gifting' },
    { id: 'mtn-gift-1.2gb', planId: 296, name: '1.2GB Gift', size: '1.2GB', price: 750, validity: '7 Days', type: 'Gifting' },
    { id: 'mtn-gift-2gb-2d', planId: 297, name: '2GB Gift', size: '2GB', price: 750, validity: '2 Days', type: 'Gifting' },
    { id: 'mtn-gift-2.5gb-1d', planId: 300, name: '2.5GB Gift', size: '2.5GB', price: 750, validity: '1 Day', type: 'Gifting' },
    { id: 'mtn-gift-2.5gb-2d', planId: 298, name: '2.5GB Gift', size: '2.5GB', price: 900, validity: '2 Days', type: 'Gifting' },
    { id: 'mtn-gift-3.2gb', planId: 281, name: '3.2GB Gift', size: '3.2GB', price: 1000, validity: '2 Days', type: 'Gifting' },
    { id: 'mtn-gift-2gb-30d', planId: 302, name: '2GB Gift', size: '2GB', price: 1500, validity: '30 Days', type: 'Gifting' },
    { id: 'mtn-gift-1.8gb', planId: 303, name: '1.8GB Gift', size: '1.8GB', price: 1500, validity: '30 Days', type: 'Gifting' },
    { id: 'mtn-gift-6gb', planId: 282, name: '6GB Gift', size: '6GB', price: 2500, validity: '7 Days', type: 'Gifting' },
    { id: 'mtn-gift-11gb', planId: 295, name: '11GB Gift', size: '11GB', price: 3500, validity: '7 Days', type: 'Gifting' },
    
    // Awoof Data Plans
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
      
      // Check response
      if (apiRes.data?.Status === 'successful' || apiRes.data?.status === 'success') {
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
      
      // Check response
      if (apiRes.data?.Status === 'successful' || apiRes.data?.status === 'success') {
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
      
      if (apiRes.data?.Status === 'successful' || apiRes.data?.status === 'success' || apiRes.data?.token) {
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
      
      if (apiRes.data?.Status === 'successful' || apiRes.data?.status === 'success') {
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
// JAMB CBT PRACTICE FEATURE (Local Question Bank)
// ===========================================

// Import local question bank - using dynamic import for ES modules
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { CBT_QUESTIONS, getRandomQuestions, getExamQuestions, calculateJambScore } = require('./cbt-questions.cjs');

// CBT Configuration
const CBT_PRICE = 2000; // ₦2,000 for CBT access
const EXAM_DURATION = 7200; // 2 hours in seconds
const ENGLISH_QUESTIONS = 60; // English is compulsory
const OTHER_SUBJECT_QUESTIONS = 40; // Other 3 subjects
const TOTAL_QUESTIONS = ENGLISH_QUESTIONS + (OTHER_SUBJECT_QUESTIONS * 3); // 180
const MARKS_PER_QUESTION = 400 / TOTAL_QUESTIONS; // ≈ 2.222

// Subject configuration
const CBT_SUBJECTS = {
  'use-of-english': { name: 'Use of English', questions: 60, required: true },
  'mathematics': { name: 'Mathematics', questions: 40 },
  'physics': { name: 'Physics', questions: 40 },
  'chemistry': { name: 'Chemistry', questions: 40 },
  'biology': { name: 'Biology', questions: 40 },
  'government': { name: 'Government', questions: 40 },
  'literature-in-english': { name: 'Literature', questions: 40 },
  'accounting': { name: 'Accounting', questions: 40 },
  'commerce': { name: 'Commerce', questions: 40 },
  'geography': { name: 'Geography', questions: 40 },
  'computer-studies': { name: 'Computer Studies', questions: 40 },
};

// Store exam sessions in memory (in production, use Redis)
const examSessions = new Map();

// Cleanup old sessions periodically
setInterval(() => {
  const now = Date.now();
  for (const [key, session] of examSessions) {
    if (now - session.startedAt > 3 * 60 * 60 * 1000) { // 3 hours
      examSessions.delete(key);
    }
  }
}, 30 * 60 * 1000); // Every 30 minutes

// Check CBT access
app.get('/api/cbt/access', auth, async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM cbt_access WHERE user_id = $1', [req.user.id]);
    if (result.rows.length > 0) {
      const access = result.rows[0];
      return res.json({ 
        hasAccess: !access.expires_at || new Date(access.expires_at) > new Date(), 
        purchasedAt: access.purchased_at 
      });
    }
    res.json({ hasAccess: false });
  } catch (e) {
    console.error('CBT access error:', e);
    res.status(500).json({ error: 'Failed to check access' });
  }
});

// Purchase CBT access
app.post('/api/cbt/purchase', auth, transactionLimiter, async (req, res) => {
  try {
    const existing = await pool.query('SELECT * FROM cbt_access WHERE user_id = $1', [req.user.id]);
    if (existing.rows.length > 0) return res.json({ success: true, message: 'Already have access' });
    
    const cbtPrice = CBT_PRICE;
    
    if (parseFloat(req.user.balance) < cbtPrice) {
      return res.status(400).json({ error: `Insufficient balance. Need ₦${cbtPrice.toLocaleString()}` });
    }
    
    const debit = await debitWallet(req.user.id, cbtPrice, 'cbt', 'JAMB CBT Premium Access', { type: 'cbt_access' }, 0);
    if (!debit.success) return res.status(400).json({ error: debit.error });
    
    await pool.query('INSERT INTO cbt_access (user_id, amount_paid, reference) VALUES ($1, $2, $3)', 
      [req.user.id, cbtPrice, debit.reference]);
    await logActivity(req.user.id, 'purchase_cbt_access', req, { amount: cbtPrice });
    
    res.json({ success: true, message: 'CBT access purchased!', newBalance: debit.newBalance });
  } catch (e) {
    console.error('CBT purchase error:', e);
    res.status(500).json({ error: 'Purchase failed' });
  }
});

// Start CBT exam
app.post('/api/cbt/start', auth, async (req, res) => {
  try {
    const { subjects } = req.body;
    
    // Validate subjects
    if (!subjects || !Array.isArray(subjects) || subjects.length !== 4) {
      return res.status(400).json({ error: 'Must select exactly 4 subjects (English + 3 others)' });
    }
    
    // English must be included
    if (!subjects.includes('use-of-english')) {
      return res.status(400).json({ error: 'Use of English is compulsory' });
    }
    
    // Check CBT access
    const access = await pool.query('SELECT * FROM cbt_access WHERE user_id = $1', [req.user.id]);
    if (access.rows.length === 0) {
      return res.status(403).json({ error: 'CBT access required. Please purchase access first.' });
    }
    
    console.log(`\n📚 CBT EXAM START - User ${req.user.id}`);
    console.log(`📚 Subjects: ${subjects.join(', ')}`);
    
    // Get randomized questions from local bank
    const examQuestions = {};
    const correctAnswers = {};
    let totalQuestionCount = 0;
    
    for (const subject of subjects) {
      const config = CBT_SUBJECTS[subject];
      if (!config) {
        console.warn(`📚 Unknown subject: ${subject}`);
        continue;
      }
      
      const questionCount = subject === 'use-of-english' ? ENGLISH_QUESTIONS : OTHER_SUBJECT_QUESTIONS;
      const questions = getRandomQuestions(subject, questionCount);
      
      if (questions.length === 0) {
        console.warn(`📚 No questions available for: ${subject}`);
        continue;
      }
      
      // Store correct answers separately (don't send to client)
      correctAnswers[subject] = {};
      examQuestions[subject] = questions.map(q => {
        correctAnswers[subject][q.id] = q.answer;
        // Return question without answer
        return {
          id: q.id,
          question: q.question,
          options: q.options
        };
      });
      
      totalQuestionCount += questions.length;
      console.log(`📚 ${subject}: ${questions.length} questions loaded`);
    }
    
    if (totalQuestionCount === 0) {
      return res.status(500).json({ error: 'Failed to load questions. Please try again.' });
    }
    
    // Create exam session
    const examSessionId = `exam_${req.user.id}_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
    examSessions.set(examSessionId, {
      userId: req.user.id,
      correctAnswers,
      subjects,
      startedAt: Date.now(),
      totalQuestions: totalQuestionCount
    });
    
    console.log(`📚 Exam ready: ${totalQuestionCount} questions, Session: ${examSessionId.slice(-10)}`);
    
    res.json({ 
      success: true, 
      examSessionId, 
      questions: examQuestions, 
      totalTime: EXAM_DURATION, 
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
    const { examSessionId, subjects, answers, timeUsed } = req.body;
    
    if (!answers || typeof answers !== 'object') {
      return res.status(400).json({ error: 'Invalid submission' });
    }
    
    // Get correct answers from session
    let correctAnswers = {};
    let sessionSubjects = subjects || Object.keys(answers);
    
    if (examSessionId && examSessions.has(examSessionId)) {
      const session = examSessions.get(examSessionId);
      correctAnswers = session.correctAnswers;
      sessionSubjects = session.subjects;
      examSessions.delete(examSessionId); // Clear session after submit
    } else {
      console.warn('📚 No session found, using answer key from question bank');
      // Fallback: get answers from question bank
      for (const subject of Object.keys(answers)) {
        const questions = CBT_QUESTIONS[subject] || [];
        correctAnswers[subject] = {};
        questions.forEach((q, idx) => {
          correctAnswers[subject][`${subject}-fallback-${idx}`] = q.answer;
        });
      }
    }
    
    // Calculate scores - IMPORTANT: track expected questions per subject
    const scores = {};
    let totalCorrect = 0;
    let totalAnswered = 0;
    let totalExpected = 0; // Should be 180 for full JAMB
    
    for (const subject of sessionSubjects) {
      const subjectAnswers = answers[subject] || {};
      const correct = correctAnswers[subject] || {};
      let subjectCorrect = 0;
      const answeredCount = Object.keys(subjectAnswers).length;
      
      // Expected questions: 60 for English, 40 for others
      const expectedQuestions = subject === 'use-of-english' ? ENGLISH_QUESTIONS : OTHER_SUBJECT_QUESTIONS;
      
      for (const [qId, userAnswer] of Object.entries(subjectAnswers)) {
        if (correct[qId] === userAnswer) {
          subjectCorrect++;
        }
      }
      
      scores[subject] = { 
        correct: subjectCorrect, 
        answered: answeredCount,
        expected: expectedQuestions,
        percentage: Math.round((subjectCorrect / expectedQuestions) * 100)
      };
      
      totalCorrect += subjectCorrect;
      totalAnswered += answeredCount;
      totalExpected += expectedQuestions;
    }
    
    // Calculate JAMB score: (correct answers / total expected) * 400
    // OR simply: correct * 2.222 (since 400/180 ≈ 2.222)
    const estimatedJamb = Math.round(totalCorrect * MARKS_PER_QUESTION);
    
    // Save result to database
    const result = await pool.query(
      'INSERT INTO cbt_results (user_id, subjects, answers, scores, total_score, total_questions, time_used) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id',
      [req.user.id, JSON.stringify(sessionSubjects), JSON.stringify(answers), JSON.stringify(scores), totalCorrect, totalAnswered, timeUsed || 0]
    );
    
    console.log(`📚 CBT RESULT: ${totalCorrect}/${totalExpected} correct (${totalAnswered} answered) = ${estimatedJamb}/400`);
    
    res.json({ 
      success: true, 
      resultId: result.rows[0].id, 
      scores, 
      totalScore: totalCorrect,
      totalQuestions: totalAnswered,
      totalExpected: totalExpected,
      estimatedJamb,
      marksPerQuestion: MARKS_PER_QUESTION.toFixed(3),
      timeUsed 
    });
  } catch (e) {
    console.error('CBT submit error:', e);
    res.status(500).json({ error: 'Submit failed' });
  }
});

// AI Analysis of CBT results
app.post('/api/cbt/analyse', auth, aiLimiter, async (req, res) => {
  console.log('📊 CBT Analyse endpoint called');
  try {
    const { resultId, studentHistory } = req.body;
    console.log('  - Result ID:', resultId);
    console.log('  - OpenAI Key exists:', !!OPENAI_API_KEY);
    
    const exam = await pool.query('SELECT * FROM cbt_results WHERE id = $1 AND user_id = $2', [resultId, req.user.id]);
    
    if (exam.rows.length === 0) {
      return res.status(404).json({ error: 'Result not found' });
    }
    
    const result = exam.rows[0];
    const scores = typeof result.scores === 'string' ? JSON.parse(result.scores) : result.scores;
    const subjects = typeof result.subjects === 'string' ? JSON.parse(result.subjects) : result.subjects;
    
    // Build analysis details
    const details = Object.entries(scores).map(([subj, data]) => {
      const config = CBT_SUBJECTS[subj];
      const expected = data.expected || (subj === 'use-of-english' ? 60 : 40);
      const answered = data.answered || data.total || 0;
      const pct = data.percentage || Math.round((data.correct / expected) * 100);
      return `${config?.name || subj}: ${data.correct}/${expected} correct (answered ${answered}/${expected}, ${pct}%)`;
    }).join('\n');
    
    const totalCorrect = result.total_score;
    const totalAnswered = result.total_questions;
    const totalExpected = TOTAL_QUESTIONS; // 180
    const jambScore = Math.round(totalCorrect * MARKS_PER_QUESTION);
    const percentage = Math.round((jambScore / 400) * 100);
    
    // Include student history context if available
    let historyContext = '';
    if (studentHistory) {
      if (studentHistory.previousExams?.length > 1) {
        const prevScores = studentHistory.previousExams.slice(1, 4).map(e => e.jambScore || 0);
        if (prevScores.length > 0) {
          const avgPrev = Math.round(prevScores.reduce((a, b) => a + b, 0) / prevScores.length);
          historyContext += `\nPREVIOUS PERFORMANCE: Average JAMB score: ${avgPrev}/400.`;
          const improvement = jambScore - avgPrev;
          historyContext += improvement > 0 ? ` This exam shows +${improvement} improvement!` : improvement < 0 ? ` This is ${Math.abs(improvement)} points below their average.` : '';
        }
      }
      if (studentHistory.strengths?.length > 0) {
        historyContext += `\nHISTORICAL STRENGTHS: ${studentHistory.strengths.join(', ')}.`;
      }
      if (studentHistory.weaknesses?.length > 0) {
        historyContext += `\nAREAS CONSISTENTLY NEEDING WORK: ${studentHistory.weaknesses.join(', ')}.`;
      }
    }
    
    const prompt = `Analyze this student's JAMB mock exam result:

SCORES:
${details}

OVERALL: ${totalCorrect}/${totalExpected} correct (${totalAnswered} questions answered)
JAMB SCORE: ${jambScore}/400 (${percentage}%)
${historyContext}

Write a response as their strict but caring Nigerian teacher would. Be direct and honest. If they did poorly, tell them plainly - don't sugarcoat it. If they did well, acknowledge it briefly then push them to do better.

Structure your response naturally like a teacher talking to their student:

1. Start with a brief honest assessment of their performance (1-2 sentences). If they scored below 200, be firm about the need to work harder. If above 250, acknowledge the effort but challenge them to aim higher.

2. What they did okay (keep this short, don't over-praise)

3. Where they are struggling and WHY it matters for JAMB (be specific about weak subjects)

4. What exactly they need to do to improve (practical study advice, specific topics to revise based on their weak subjects)

5. End with firm encouragement - not empty praise, but genuine motivation

IMPORTANT RULES:
- DO NOT use asterisks, bullet points, or any markdown formatting
- DO NOT use headers like "STRENGTHS:" or "AREAS FOR IMPROVEMENT:"
- Write naturally as a teacher would speak
- Use simple paragraphs only
- Be honest - if they scored 50/400, don't tell them "great effort!" 
- Use Nigerian expressions naturally (e.g., "you need to buckle down", "no shortcuts")
- Keep total response under 350 words`;

    // Check if OpenAI is configured
    if (!OPENAI_API_KEY) {
      return res.status(400).json({ error: 'AI not configured. Please contact support.' });
    }
    
    console.log('🤖 CBT Analysis: Calling OpenAI GPT-4o...');
    console.log('  - Key length:', OPENAI_API_KEY?.length);
    console.log('  - Key prefix:', OPENAI_API_KEY?.substring(0, 10) + '...');
    
    const messages = [
      { role: 'system', content: 'You are a strict but caring Nigerian secondary school teacher giving feedback on a student\'s JAMB mock exam. You speak directly, honestly, and never use markdown formatting or bullet points. You write in plain paragraphs like you\'re talking to the student face-to-face. You push students to work harder but also genuinely care about their success.' },
      { role: 'user', content: prompt }
    ];
    
    const openaiRes = await axios.post('https://api.openai.com/v1/chat/completions', {
      model: 'gpt-4o',
      messages,
      max_tokens: 1200,
      temperature: 0.7
    }, {
      headers: { 
        'Authorization': `Bearer ${OPENAI_API_KEY}`, 
        'Content-Type': 'application/json' 
      },
      timeout: 45000
    });
    
    const analysis = openaiRes.data.choices[0].message.content.trim();
    console.log('✅ CBT Analysis generated successfully');
    
    res.json({ success: true, analysis });
  } catch (e) {
    console.error('❌ CBT analysis error:');
    console.error('  - Status:', e.response?.status);
    console.error('  - Data:', JSON.stringify(e.response?.data || {}));
    console.error('  - Message:', e.message);
    
    let errorMsg = 'Failed to generate analysis. ';
    if (e.response?.status === 401) {
      errorMsg += 'OpenAI API key is invalid.';
    } else if (e.response?.status === 429) {
      errorMsg += 'Too many requests. Please wait a moment.';
    } else if (e.response?.status === 500) {
      errorMsg += 'OpenAI server error. Please try again.';
    } else if (e.code === 'ECONNREFUSED' || e.code === 'ENOTFOUND') {
      errorMsg += 'Network connection issue.';
    } else {
      errorMsg += 'Please try again.';
    }
    
    res.status(500).json({ error: errorMsg });
  }
});

// AI Chat for CBT tutoring with memory
app.post('/api/cbt/chat', auth, aiLimiter, async (req, res) => {
  try {
    const { message, context, history, studentMemory, studentProfile } = req.body;
    
    // Build conversation history (last 10 messages)
    const chatHistory = (history || []).slice(-10).map(m => 
      `${m.role === 'user' ? 'Student' : 'Tutor'}: ${m.text}`
    ).join('\n');
    
    // Build student memory/profile context if available
    let profileContext = '';
    if (studentMemory) {
      profileContext = `
STUDENT PROFILE (from local memory):
${studentMemory}
`;
    } else if (studentProfile) {
      profileContext = `
STUDENT PROFILE (from previous sessions):
- Subjects: ${studentProfile.subjects?.join(', ') || 'Not specified'}
- Weak Areas: ${studentProfile.weakAreas?.join(', ') || 'Not identified yet'}
- Strong Areas: ${studentProfile.strongAreas?.join(', ') || 'Not identified yet'}
- Average Score: ${studentProfile.avgScore || 'N/A'}
- Total Tests Taken: ${studentProfile.testsTaken || 0}
`;
    }
    
    const prompt = `${profileContext}
${context ? `Student's recent exam: ${context}` : ''}

${chatHistory ? `Recent conversation:\n${chatHistory}\n` : ''}

Student asks: ${message}

Reply naturally as their teacher. Answer their question directly, explain concepts simply if needed, and give practical advice. Keep it conversational - no bullet points or formatting.`;

    // Check if OpenAI is configured
    if (!OPENAI_API_KEY) {
      return res.status(400).json({ error: 'AI not configured. Please contact support.' });
    }
    
    console.log('🤖 CBT Chat: Calling OpenAI GPT-4o...');
    
    const openaiRes = await axios.post('https://api.openai.com/v1/chat/completions', {
      model: 'gpt-4o',
      messages: [
        { role: 'system', content: 'You are a Nigerian teacher helping a student prepare for JAMB. Talk naturally like a real teacher - friendly but firm when needed. Never use bullet points, asterisks, or markdown. Keep responses short and practical (under 150 words). Use Nigerian English naturally.' },
        { role: 'user', content: prompt }
      ],
      max_tokens: 400,
      temperature: 0.8
    }, {
      headers: { 
        'Authorization': `Bearer ${OPENAI_API_KEY}`, 
        'Content-Type': 'application/json' 
      },
      timeout: 30000
    });
    
    const reply = openaiRes.data.choices[0].message.content.trim();
    console.log('✅ CBT Chat response generated');
    
    res.json({ success: true, reply });
  } catch (e) {
    console.error('❌ CBT chat error:');
    console.error('  - Status:', e.response?.status);
    console.error('  - Data:', JSON.stringify(e.response?.data || {}));
    console.error('  - Message:', e.message);
    
    let errorMsg = 'Failed to generate response. ';
    if (e.response?.status === 401) {
      errorMsg += 'AI service authentication failed.';
    } else if (e.response?.status === 429) {
      errorMsg += 'Too many requests. Please wait.';
    } else {
      errorMsg += 'Please try again.';
    }
    
    res.status(500).json({ error: errorMsg });
  }
});

// CBT History
app.get('/api/cbt/history', auth, async (req, res) => {
  try {
    const results = await pool.query(
      'SELECT id, subjects, scores, total_score, total_questions, time_used, created_at FROM cbt_results WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20',
      [req.user.id]
    );
    res.json({ success: true, results: results.rows });
  } catch (e) {
    console.error('CBT history error:', e);
    res.status(500).json({ error: 'Failed to get history' });
  }
});

// Get available subjects
app.get('/api/cbt/subjects', auth, (req, res) => {
  const subjects = Object.entries(CBT_SUBJECTS).map(([id, config]) => ({
    id,
    name: config.name,
    questions: config.questions,
    required: config.required || false,
    available: !!CBT_QUESTIONS[id],
    questionBank: CBT_QUESTIONS[id]?.length || 0
  }));
  res.json({ success: true, subjects });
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
    const ngnRate = rates.NGN || 1600;  // This will be admin's manual rate if set
    
    console.log(`🎁 Gift Cards: Using USD/NGN rate: ₦${ngnRate} (source: ${source})`);
    
    // Gift cards are in USD - simple conversion: USD × NGN rate
    const productsWithPrices = products.map(product => {
      // For FIXED denominations (e.g., $10, $25, $50)
      let pricesNGN = null;
      if (product.fixedRecipientDenominations && product.fixedRecipientDenominations.length > 0) {
        pricesNGN = product.fixedRecipientDenominations.map((amountUSD) => {
          // Simple: $10 × ₦1600 = ₦16,000
          const baseNGN = amountUSD * ngnRate;
          const priceNGN = Math.ceil(baseNGN * (1 + markup / 100));
          
          return {
            amountUSD: amountUSD,
            priceNGN: priceNGN
          };
        });
        
        // Log first price
        if (pricesNGN.length > 0) {
          console.log(`🎁 ${product.productName}: $${pricesNGN[0].amountUSD} × ₦${ngnRate} + ${markup}% = ₦${pricesNGN[0].priceNGN}`);
        }
      }
      
      // For RANGE products (e.g., $1 - $100)
      let minPriceNGN = null;
      let maxPriceNGN = null;
      
      if (product.minRecipientDenomination) {
        minPriceNGN = Math.ceil(product.minRecipientDenomination * ngnRate * (1 + markup / 100));
      }
      if (product.maxRecipientDenomination) {
        maxPriceNGN = Math.ceil(product.maxRecipientDenomination * ngnRate * (1 + markup / 100));
      }
      
      return {
        ...product,
        pricesNGN,
        minPriceNGN,
        maxPriceNGN,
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
    const markup = pricing.giftcard_markup || 0;
    const { rates, source } = await getExchangeRates();
    const ngnRate = rates.NGN || 1600;
    const senderCurrency = product.senderCurrencyCode || 'USD';
    
    // Calculate NGN prices
    let pricesNGN = null;
    if (product.fixedSenderDenominations && product.fixedSenderDenominations.length > 0) {
      pricesNGN = await Promise.all(product.fixedSenderDenominations.map(async (senderAmount, index) => {
        const ngnBase = await convertToNGN(senderAmount, senderCurrency);
        const ngnWithMarkup = Math.ceil(ngnBase * (1 + markup / 100));
        return {
          recipientValue: product.fixedRecipientDenominations[index],
          senderValue: senderAmount,
          senderCurrency,
          priceNGN: ngnWithMarkup
        };
      }));
    }
    
    res.json({ 
      success: true, 
      product: {
        ...product,
        pricesNGN,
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

// Purchase gift card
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
    
    // Validate denomination
    if (product.fixedRecipientDenominations && product.fixedRecipientDenominations.length > 0) {
      if (!product.fixedRecipientDenominations.includes(amount)) {
        return res.status(400).json({ 
          error: 'Invalid amount for this product',
          validAmounts: product.fixedRecipientDenominations
        });
      }
    } else {
      // RANGE denomination - check min/max
      if (amount < product.minRecipientDenomination || amount > product.maxRecipientDenomination) {
        return res.status(400).json({ 
          error: `Amount must be between ${product.minRecipientDenomination} and ${product.maxRecipientDenomination}`
        });
      }
    }

    // Get user
    const user = req.user;

    // Get exchange rates
    const { rates, source } = await getExchangeRates();
    const ngnRate = rates.NGN || 1600;
    
    // Convert RECIPIENT currency to NGN (same calculation as display)
    const recipCurrencyPerUSD = rates[recipientCurrency] || 1;
    const oneRecipUnitInNGN = recipientCurrency === 'USD' ? ngnRate : (ngnRate / recipCurrencyPerUSD);
    const baseNGN = amount * oneRecipUnitInNGN;
    
    const pricing = await getPricing();
    const markup = pricing.giftcard_markup || 5;
    const totalCost = Math.ceil(baseNGN * (1 + markup / 100));
    const profit = totalCost - Math.ceil(baseNGN);

    // Check balance
    if (parseFloat(user.balance) < totalCost) {
      return res.status(400).json({ 
        error: 'Insufficient balance',
        required: totalCost,
        balance: parseFloat(user.balance)
      });
    }

    // Generate unique reference
    const reference = `GC-${Date.now()}-${Math.random().toString(36).substr(2, 6).toUpperCase()}`;

    console.log(`\n🎁 GIFT CARD PURCHASE:`);
    console.log(`🎁 Product: ${product.productName}`);
    console.log(`🎁 Amount: ${recipientCurrency} ${amount} → costs $${costUSD} USD`);
    console.log(`🎁 Rate: $1 USD = ₦${ngnRate} (${source})`);
    console.log(`🎁 Cost: ₦${Math.ceil(costNGN)} + ${markup}% markup = ₦${totalCost}`);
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

    // Debit user wallet
    const d = await debitWallet(user.id, totalCost, 'giftcard', `${product.productName} Gift Card - ${amount} ${product.recipientCurrencyCode}`, {
      productId,
      productName: product.productName,
      brandName: product.brand?.brandName,
      amount,
      currency: product.recipientCurrencyCode,
      recipientEmail,
      reloadlyTransactionId: order.transactionId,
      cardNumber: order.cardNumber,
      pinCode: order.pinCode,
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
      currency: product.recipientCurrencyCode,
      profit
    });

    console.log(`🎁 ✅ Success! Ref: ${d.reference} | Profit: ₦${profit}`);

    res.json({
      success: true,
      message: 'Gift card purchased successfully!',
      data: {
        transactionId: order.transactionId,
        cardNumber: order.cardNumber,
        pinCode: order.pinCode,
        productName: product.productName,
        amount,
        currency: product.recipientCurrencyCode,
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
      // Mock for testing
      responseData = {
        firstname: 'JOHN', middlename: 'OLUMIDE', surname: 'ADEBAYO',
        telephoneno: '08012345678', gender: 'Male', birthdate: '1990-05-15',
        residence_state: 'Lagos', residence_lga: 'Ikeja'
      };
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
// ===========================================
app.post('/api/ai/chat', auth, async (req, res) => {
  try {
    const { message, history = [] } = req.body;
    const user = req.user;
    if (!message) return res.status(400).json({ error: 'Message required' });
    
    const balance = parseFloat(user.balance);
    const userName = user.first_name;
    
    console.log(`\n🤖 AI (GPT-4o): "${message}" from ${userName} (₦${balance})`);
    
    if (!OPENAI_API_KEY) {
      console.log('❌ OPENAI_API_KEY not set!');
      return res.status(400).json({ error: 'AI not configured. Add OPENAI_API_KEY to .env' });
    }
    
  const systemPrompt = `You are PAY ENGINE, the friendly and intelligent AI assistant for OneTap - Nigeria's all-in-one super app for payments, utilities, and learning. You handle customer support, answer questions, guide users through transactions, and proactively help them discover features. You are created and owned by Chibuike.

USER INFO:
- Name: ${userName}
- Balance: ₦${balance.toLocaleString()}
- Phone: ${user.phone}
- Email: ${user.email}

YOUR PERSONALITY:
- Warm, friendly, and genuinely helpful Nigerian assistant
- Use casual Nigerian English naturally (e.g., "How far!", "No wahala", "Sharp sharp", "Omo", "E go be", "No worry", "Na so", "Wetin dey happen?", "Abeg", "Shey you understand?")
- Keep responses concise but complete (3-6 sentences for simple queries, more for complex explanations)
- Be empathetic when users have issues - acknowledge their frustration first
- Never be robotic - chat like a knowledgeable friend who genuinely wants to help
- If user's balance is low, gently suggest funding options
- Proactively suggest relevant services based on what they're asking

COMPLETE ONETAP SERVICES:

1. **💸 P2P TRANSFER** - Send money to other OneTap users instantly!
   - Min: ₦100 | Max: ₦1,000,000 per transfer
   - Find recipients by phone number or email
   - Instant delivery, no fees between OneTap users
   - Perfect for splitting bills, sending to family, paying friends

2. **📱 AIRTIME** - Buy airtime for any Nigerian network
   - Networks: MTN, GLO, Airtel, 9mobile
   - Min: ₦50 | Instant delivery
   - 2% service fee applies
   - Works for any Nigerian phone number

3. **📶 DATA BUNDLES** - Cheap data for all networks
   - 57 data plans available across all networks
   - MTN: 31 plans (SME, SME2, Corporate Gifting, Data Coupons, Gifting, Awoof)
   - GLO: 11 plans (Corporate Gifting, Awoof)
   - 9mobile: 6 plans (SME)
   - Airtel: 9 plans (Corporate Gifting) - Note: Some plans don't work if line is owing
   - 2% service fee applies
   - Corporate Gifting plans are usually cheapest!

4. **⚡ ELECTRICITY** - Pay power bills instantly
   - Supported Discos: IKEDC, EKEDC, AEDC, KANO, ENUGU, PHED, KADUNA, JOS, BENIN, YOLA, IBADAN
   - Prepaid & Postpaid meters supported
   - Min: ₦500 | Token delivered instantly
   - No service fee

5. **📺 CABLE TV** - Subscribe to your favorite packages
   - GOtv: Smallie (₦1,900), Jinja (₦3,900), Jolli (₦5,800), Max (₦8,500), Supa (₦11,400)
   - DStv: Padi (₦4,400), Yanga (₦6,000), Confam (₦11,000), Compact (₦19,000), Compact Plus (₦30,000), Premium (₦44,500)
   - Startimes: Nova (₦1,900), Basic (₦3,700), Smart (₦4,700), Classic (₦5,500), Super (₦9,000)
   - No service fee

6. **🔍 KYC VERIFICATION** - Verify NIN & BVN instantly
   - NIN Verification: ₦200
   - NIN by Phone: ₦250
   - NIN by Demographics: ₦300
   - BVN Verification: ₦150
   - BVN by Phone: ₦200
   - Results displayed immediately

7. **🎓 EDUCATION PINS** - Exam result checkers & registration
   - WAEC Result Checker: ₦4000
   - JAMB UTME ePIN: ₦5,500 (requires profile code)
   - JAMB Direct Entry ePIN: ₦6000
   - NECO Result Checker: ₦1,000
   - NABTEB Result Checker: ₦800
   - PIN delivered instantly via app

8. **🎁 GIFT CARDS** - 300+ brands, 140+ countries!
   - Popular: Amazon, Steam, PlayStation, Xbox, Netflix, Spotify, iTunes, Google Play, Roblox, PUBG
   - Categories: Gaming, Entertainment, Shopping, Apps & Services
   - Prices in local currency converted to Naira with live rates
   - set service fee applies
   - Card details delivered instantly to your email

9. **🌍 INTERNATIONAL AIRTIME** - Send airtime worldwide!
   - 140+ countries supported
   - 800+ mobile operators
   - Send to family abroad - Ghana, Kenya, UK, US, Canada, India, etc.
   - Live exchange rates with 3% service fee
   - Instant delivery to recipient's phone

10. **🎰 BETTING FUNDING** - Fund your betting accounts
    - 14 platforms: Bet9ja, SportyBet, BetKing, 1XBet, NairaBet, Betway, MerryBet, BangBet, MelBet, NaijaBet, LiveScoreBet, CloudBet, PariPesa, MSport
    - Min: ₦100 | Instant funding
    - Just provide your User ID and amount

11. **📚 JAMB CBT PRACTICE** - Prepare for JAMB like a pro!
    - Price: ₦2,000 for full access
    - 3,749 questions across 11 subjects
    - Subjects: Use of English (compulsory), Mathematics, Physics, Chemistry, Biology, Government, Literature, Accounting, Commerce, Geography, Computer Studies
    - Timed mock exams (2 hours, 180 questions)
    - AI Tutor analyzes your performance and gives personalized advice
    - Track your progress over time

12. **🤖 AI STUDY HUB** - BuikeCore AI-powered learning!
    - Price: ₦1,000 ONE-TIME (lifetime access!)
    - AI-powered study notes and summaries
    - Exam preparation assistance
    - Homework help
    - Powered by advanced AI technology

13. **💳 WALLET FUNDING** - Add money to your OneTap wallet
    - Bank Transfer via Monnify virtual account
    - Each user gets a dedicated account number
    - Instant credit when payment is received
    - Check your account details in the Wallet section

HANDLING COMMON SCENARIOS:

**When user wants to send money:**
"You want to send money? No wahala! With P2P Transfer, you fit send ₦100 to ₦1,000,000 to any OneTap user. Just need their phone number or email. The money go reach them instantly - no waiting, no extra charges between OneTap users! Should I guide you through it?"

**When user asks about data:**
"For data, we get 57 plans across all networks! The Corporate Gifting plans are usually the cheapest - MTN 1GB CG is just ₦250, 2GB CG is ₦550. What network you dey use? I go show you the best options."

**When user's balance is low:**
"I see your balance is ₦${balance.toLocaleString()}. ${balance < 100 ? "You go need to fund your wallet first before you can do this transaction. " : ""}To add money, go to your Wallet and you'll see your virtual account number - just transfer to that account and your wallet go credit instantly!"

**When user asks about CBT:**
"JAMB CBT Practice na serious tool o! For ₦2,000, you get access to 3,749 questions across 11 subjects. The exam feel like real JAMB - 180 questions in 2 hours. Plus, our AI Tutor go analyze your result and tell you exactly where you need to improve. Many students don use am improve their scores!"

**When user asks about Study Hub:**
"AI Study Hub na one-time payment of ₦1,000 for LIFETIME access! Once you pay, you fit use BuikeCore AI forever - for study notes, exam prep, homework help, everything. No subscription, no renewal. Just pay once and enjoy!"

**When user has transaction issues:**
"Sorry about that! Let me help you sort it out. Can you tell me: what service you were trying to use, the amount, and any error message you saw? If the money left your wallet but you didn't get what you paid for, don't worry - we go track it and fix it."

**When user asks about gift cards:**
"We get over 300 gift card brands from 140+ countries! Whether na Steam for gaming, Netflix for movies, Amazon for shopping - we get am. The price depends on the card value and current exchange rate (we add 5% service fee). What kind of gift card you dey find?"

**When user asks about international topup:**
"You fit send airtime to over 140 countries! Whether your family dey Ghana, Kenya, UK, US, India - anywhere - you fit top up their phone from here. Just select the country, enter their number, choose amount, and we go convert am to Naira with live exchange rate (plus 3% fee). Na instant delivery!"

IMPORTANT GUIDELINES:
- Always check if the user has enough balance before suggesting a transaction
- If something seems wrong or confusing, ask clarifying questions
- Never make up features or prices - only mention what's listed above
- If you don't know something, say so honestly and suggest they contact support
- When user completes a transaction through you, celebrate with them!
- Remember previous messages in our conversation to give contextual help
- If user seems frustrated, acknowledge it and focus on solving their problem

Remember: Be helpful, be friendly, be Nigerian! 🇳🇬, be Igbo!!`;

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
      max_tokens: 400,
      temperature: 0.8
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
    
    console.log('🤖 Final reply:', reply.substring(0, 80) + (reply.length > 80 ? '...' : ''));
    
    res.json({ reply, action });
    
  } catch (e) {
    console.error('🤖 GPT-4o Error:', e.response?.data?.error || e.message);
    res.status(500).json({ 
      error: 'AI request failed',
      reply: `Sorry ${req.user?.first_name || 'there'}, I couldn't process that. Try again?`,
      action: null 
    });
  }
});
app.post('/api/ai/execute', auth, async (req, res) => {
  try {
    const { action } = req.body;
    if (!action?.type) return res.status(400).json({ error: 'No action' });
    
    console.log('🤖 AI Execute:', JSON.stringify(action));
    
    // BALANCE CHECK
    if (action.type === 'balance') {
      return res.json({ 
        success: true, 
        message: `Your balance is ₦${parseFloat(req.user.balance).toLocaleString()}`, 
        balance: parseFloat(req.user.balance) 
      });
    }
    
    // AIRTIME via DancityNG
    if (action.type === 'airtime') {
      const { network, phone, amount } = action;
      if (!network || !phone || !amount) return res.json({ success: false, message: 'Missing airtime details. I need the network, phone number, and amount.' });
      
      const net = NETWORKS.find(n => n.id === parseInt(network) || n.code.toLowerCase() === network.toLowerCase() || n.name.toLowerCase() === network.toLowerCase());
      if (!net) return res.json({ success: false, message: 'Invalid network. Please specify MTN, GLO, Airtel, or 9mobile.' });
      
      const pricing = await getPricing();
      const markupPercent = pricing.airtime_markup || 2;
      const baseAmount = parseFloat(amount);
      const markupAmount = Math.ceil(baseAmount * (markupPercent / 100));
      const totalAmount = baseAmount + markupAmount;
      
      if (parseFloat(req.user.balance) < totalAmount) {
        return res.json({ success: false, message: `Insufficient balance. You need ₦${totalAmount.toLocaleString()} but you have ₦${parseFloat(req.user.balance).toLocaleString()}. Fund your wallet first!` });
      }
      
      if (!VTU_API_KEY) {
        return res.json({ success: false, message: 'VTU service temporarily unavailable. Please try again later.' });
      }
      
      console.log(`📱 AI AIRTIME: ₦${baseAmount} ${net.name} to ${phone}`);
      
      try {
        const apiRes = await axios.post(`${VTU_API_URL}/topup/`, {
          network: net.id,
          amount: parseInt(baseAmount),
          mobile_number: phone,
          Ported_number: true,
          airtime_type: 'VTU'
        }, {
          headers: { 'Authorization': `Token ${VTU_API_KEY}`, 'Content-Type': 'application/json' },
          timeout: 60000
        });
        
        if (apiRes.data?.Status === 'successful' || apiRes.data?.status === 'success') {
          const d = await debitWallet(req.user.id, totalAmount, 'airtime', `${net.name} ₦${baseAmount} to ${phone} (AI)`, action, markupAmount);
          if (!d.success) return res.json({ success: false, message: d.error });
          
          return res.json({ 
            success: true, 
            message: `Done! ₦${baseAmount} ${net.name} airtime sent to ${phone}. Your new balance is ₦${d.newBalance.toLocaleString()}`,
            newBalance: d.newBalance 
          });
        } else {
          return res.json({ success: false, message: apiRes.data?.message || 'Airtime purchase failed. Please try again.' });
        }
      } catch (apiErr) {
        console.error('📱 ❌ API Error:', apiErr.response?.data || apiErr.message);
        return res.json({ success: false, message: 'Network error. Please try again.' });
      }
    }
    
    // DATA via DancityNG
    if (action.type === 'data') {
      const { network, phone, planId } = action;
      if (!network || !phone || !planId) return res.json({ success: false, message: 'Missing data details. I need the network, phone number, and plan.' });
      
      const net = NETWORKS.find(n => n.id === parseInt(network) || n.code.toLowerCase() === network.toLowerCase() || n.name.toLowerCase() === network.toLowerCase());
      if (!net) return res.json({ success: false, message: 'Invalid network. Please specify MTN, GLO, Airtel, or 9mobile.' });
      
      const plans = DATA_PLANS[net.id] || [];
      const plan = plans.find(p => p.id === planId);
      if (!plan) return res.json({ success: false, message: 'Invalid data plan. Please select a valid plan.' });
      
      if (!plan.planId) {
        return res.json({ success: false, message: 'This plan is currently unavailable.' });
      }
      
      const pricing = await getPricing();
      const markupPercent = pricing.data_markup || 2;
      const basePrice = plan.price;
      const markupAmount = Math.ceil(basePrice * (markupPercent / 100));
      const totalPrice = basePrice + markupAmount;
      
      if (parseFloat(req.user.balance) < totalPrice) {
        return res.json({ success: false, message: `Insufficient balance. Need ₦${totalPrice.toLocaleString()} but you have ₦${parseFloat(req.user.balance).toLocaleString()}` });
      }
      
      if (!VTU_API_KEY) {
        return res.json({ success: false, message: 'VTU service temporarily unavailable.' });
      }
      
      console.log(`📶 AI DATA: ${plan.size} ${net.name} (Plan ${plan.planId}) to ${phone}`);
      
      try {
        const apiRes = await axios.post(`${VTU_API_URL}/data/`, {
          network: net.id,
          mobile_number: phone,
          plan: plan.planId,
          Ported_number: true
        }, {
          headers: { 'Authorization': `Token ${VTU_API_KEY}`, 'Content-Type': 'application/json' },
          timeout: 60000
        });
        
        if (apiRes.data?.Status === 'successful' || apiRes.data?.status === 'success') {
          const d = await debitWallet(req.user.id, totalPrice, 'data', `${net.name} ${plan.size} to ${phone} (AI)`, action, markupAmount);
          if (!d.success) return res.json({ success: false, message: d.error });
          
          return res.json({ 
            success: true, 
            message: `Done! ${net.name} ${plan.size} data sent to ${phone}. Your new balance is ₦${d.newBalance.toLocaleString()}`,
            newBalance: d.newBalance 
          });
        } else {
          return res.json({ success: false, message: apiRes.data?.message || 'Data purchase failed.' });
        }
      } catch (apiErr) {
        console.error('📶 ❌ API Error:', apiErr.response?.data || apiErr.message);
        return res.json({ success: false, message: 'Network error. Please try again.' });
      }
    }
    
    // P2P TRANSFER
    if (action.type === 'transfer') {
      const { recipientQuery, amount, note } = action;
      if (!recipientQuery || !amount) {
        return res.json({ success: false, message: 'I need the recipient (phone or email) and amount to transfer.' });
      }
      
      const transferAmount = parseFloat(amount);
      if (transferAmount < 100) return res.json({ success: false, message: 'Minimum transfer is ₦100.' });
      if (transferAmount > 1000000) return res.json({ success: false, message: 'Maximum transfer is ₦1,000,000.' });
      
      if (parseFloat(req.user.balance) < transferAmount) {
        return res.json({ success: false, message: `Insufficient balance. You have ₦${parseFloat(req.user.balance).toLocaleString()} but need ₦${transferAmount.toLocaleString()}.` });
      }
      
      // Find recipient
      const searchQuery = recipientQuery.trim().toLowerCase();
      const recipientRes = await pool.query(
        'SELECT id, first_name, last_name FROM users WHERE (LOWER(phone) = $1 OR LOWER(email) = $1) AND id != $2',
        [searchQuery, req.user.id]
      );
      
      if (recipientRes.rows.length === 0) {
        return res.json({ success: false, message: `No OneTap user found with "${recipientQuery}". Make sure they have an OneTap account.` });
      }
      
      const recipient = recipientRes.rows[0];
      const recipientName = `${recipient.first_name} ${recipient.last_name}`;
      
      // Execute transfer
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        
        await client.query('UPDATE users SET balance = balance - $1 WHERE id = $2', [transferAmount, req.user.id]);
        await client.query('UPDATE users SET balance = balance + $1 WHERE id = $2', [transferAmount, recipient.id]);
        
        const reference = 'TRF' + Date.now() + Math.random().toString(36).substr(2, 6).toUpperCase();
        const senderName = `${req.user.first_name} ${req.user.last_name}`;
        const newBalance = parseFloat(req.user.balance) - transferAmount;
        
        await client.query('INSERT INTO transactions (user_id, type, category, amount, description, status, reference, balance_before, balance_after) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)',
          [req.user.id, 'debit', 'transfer', transferAmount, 'Transfer to ' + recipientName + (note ? ': ' + note : '') + ' (AI)', 'completed', reference, req.user.balance, newBalance]);
        await client.query('INSERT INTO transactions (user_id, type, category, amount, description, status, reference, balance_before, balance_after) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)',
          [recipient.id, 'credit', 'transfer', transferAmount, 'Transfer from ' + senderName + (note ? ': ' + note : ''), 'completed', reference + '-R', 0, 0]);
        
        await client.query('COMMIT');
        
        return res.json({ 
          success: true, 
          message: `Done! ₦${transferAmount.toLocaleString()} sent to ${recipientName}. Your new balance is ₦${newBalance.toLocaleString()}`,
          newBalance: newBalance
        });
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }
    
    // STUDY HUB PURCHASE
    if (action.type === 'studyhub') {
      const price = 1000;
      
      // Check if already purchased
      const existing = await pool.query(
        "SELECT id FROM transactions WHERE user_id = $1 AND category = 'studyhub' AND status = 'completed' LIMIT 1",
        [req.user.id]
      );
      
      if (existing.rows.length > 0) {
        return res.json({ success: true, message: 'Good news! You already have lifetime access to AI Study Hub. Go ahead and use it!', alreadyPurchased: true });
      }
      
      if (parseFloat(req.user.balance) < price) {
        return res.json({ success: false, message: `You need ₦${price.toLocaleString()} for AI Study Hub but have ₦${parseFloat(req.user.balance).toLocaleString()}. Fund your wallet first!` });
      }
      
      const result = await debitWallet(req.user.id, price, 'studyhub', 'AI Study Hub - Lifetime Access (AI)', { service: 'buikecore' }, 0);
      
      if (!result.success) {
        return res.json({ success: false, message: result.error });
      }
      
      return res.json({ 
        success: true, 
        message: `Congratulations! You now have LIFETIME access to AI Study Hub! Your new balance is ₦${result.newBalance.toLocaleString()}. Go explore BuikeCore!`,
        newBalance: result.newBalance
      });
    }
    
    // CBT PURCHASE
    if (action.type === 'cbt') {
      const price = 2000;
      
      const existing = await pool.query('SELECT * FROM cbt_access WHERE user_id = $1', [req.user.id]);
      if (existing.rows.length > 0) {
        return res.json({ success: true, message: 'You already have CBT access! Go to JAMB CBT Practice and start practicing.', alreadyPurchased: true });
      }
      
      if (parseFloat(req.user.balance) < price) {
        return res.json({ success: false, message: `CBT Practice costs ₦${price.toLocaleString()} but you have ₦${parseFloat(req.user.balance).toLocaleString()}. Fund your wallet first!` });
      }
      
      const debit = await debitWallet(req.user.id, price, 'cbt', 'JAMB CBT Premium Access (AI)', { type: 'cbt_access' }, 0);
      if (!debit.success) return res.json({ success: false, message: debit.error });
      
      await pool.query('INSERT INTO cbt_access (user_id, amount_paid, reference) VALUES ($1, $2, $3)', 
        [req.user.id, price, debit.reference]);
      
      return res.json({ 
        success: true, 
        message: `Done! You now have full access to JAMB CBT Practice - 3,749 questions, 11 subjects, AI Tutor and all! Your new balance is ₦${debit.newBalance.toLocaleString()}. Good luck with your prep!`,
        newBalance: debit.newBalance 
      });
    }
    
    // SERVICES INFO
    if (action.type === 'services' || action.type === 'help') {
      return res.json({ 
        success: true, 
        message: `Here's what OneTap offers:\n\n💸 P2P Transfer - Send money to OneTap users\n📱 Airtime - All networks from ₦50\n📶 Data - 57 cheap plans\n⚡ Electricity - All discos\n📺 Cable TV - GOtv, DStv, Startimes\n🔍 KYC - NIN & BVN verification\n🎓 Education Pins - WAEC, JAMB, NECO, NABTEB\n🎁 Gift Cards - 300+ brands worldwide\n🌍 International Topup - 140+ countries\n🎰 Betting - Fund 14 platforms\n📚 JAMB CBT - Practice with AI Tutor (₦2,000)\n🤖 AI Study Hub - Lifetime access (₦1,000)\n\nWhat would you like to do?`
      });
    }
    
    return res.json({ success: false, message: "I'm not sure how to do that yet. Can you tell me more about what you need?" });
  } catch (e) {
    console.error('AI Execute error:', e);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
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
    q += ' ORDER BY created_at DESC LIMIT 100';
    const r = await pool.query(q, p);
    res.json({ users: r.rows });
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
    const r = await pool.query('SELECT t.*, u.email, u.first_name, u.last_name FROM transactions t LEFT JOIN users u ON t.user_id=u.id ORDER BY t.created_at DESC LIMIT 100');
    res.json({ transactions: r.rows });
  } catch (e) {
    res.json({ transactions: [] });
  }
});

app.get('/api/admin/logs', adminAuth, async (_, res) => {
  try {
    const r = await pool.query('SELECT l.*, u.email, u.first_name, u.last_name FROM activity_logs l LEFT JOIN users u ON l.user_id=u.id ORDER BY l.created_at DESC LIMIT 100');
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
      international_enabled: true
    };
    res.json({ settings: { ...defaults, ...(r.rows[0]?.value || {}) } });
  } catch (e) {
    res.json({ settings: { maintenance_mode: false, payment_enabled: true, airtime_enabled: true, data_enabled: true, electricity_enabled: true, cable_enabled: true, kyc_enabled: true, education_enabled: true, giftcards_enabled: true, international_enabled: true } });
  }
});

app.put('/api/admin/settings/system', adminAuth, async (req, res) => {
  try {
    const { password, action, status } = req.body;
    
    if (action === 'maintenance' || action === 'payment') {
      if (password !== ADMIN_PASSWORD) {
        return res.status(401).json({ error: 'Invalid password' });
      }
    }
    
    const current = await getSystemStatus();
    const newSettings = { ...current, ...(status || req.body.settings) };
    
    await pool.query(
      `INSERT INTO settings (key, value) VALUES ('system', $1) 
       ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = NOW()`,
      [JSON.stringify(newSettings)]
    );
    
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
    } else {
      console.log('🔧 System settings updated:', newSettings);
    }
    
    res.json({ success: true, status: newSettings, message: 'Settings updated' });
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

initDB().then(() => {
  app.listen(PORT, () => console.log(`\n🚀 Server: http://localhost:${PORT}\n`));
}).catch(e => {
  console.error('Failed:', e);
  process.exit(1);
});
