/**
 * Bhorsha (ভরসা) - Professional Backend Server
 * Node.js + Express + JWT Authentication + SQLite (sql.js)
 * Features: Auth, Admin Panel, 25+ Crop Benchmark, Live Search,
 *           Middleman Calculator, Escrow, Notifications & Analytics
 */

const express = require('express');
const cors = require('cors');
const path = require('path');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const { initDB, col, resetDB, getNextId, nowISO } = require('./database');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'bhorsha_secure_token_secret_2026';

// ─── Middleware ─────────────────────────────────────────────────────────────
app.use(cors());
app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true, limit: '25mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Authentication Middleware
function authMiddleware(req, res, next) {
  const authHeader = req.headers['authorization'];
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, error: 'অনুগ্রহ করে লগইন করুন' });
  }
  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ success: false, error: 'সেশন মেয়াদোত্তীর্ণ বা অবৈধ টোকেন' });
  }
}

// Optional Auth (for public routes that can personalize if user is logged in)
function optionalAuth(req, res, next) {
  const authHeader = req.headers['authorization'];
  if (authHeader && authHeader.startsWith('Bearer ')) {
    try {
      const token = authHeader.split(' ')[1];
      req.user = jwt.verify(token, JWT_SECRET);
    } catch (e) {
      // Ignore invalid token on optional routes
    }
  }
  next();
}

// Admin-only Guard
function adminOnly(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ success: false, error: 'শুধুমাত্র অ্যাডমিন এক্সেস অনুমোদিত' });
  }
  next();
}

// ─── Health Check ───────────────────────────────────────────────────────────
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    app: 'Bhorsha (ভরসা) v2.0 Pro',
    message: 'সার্ভার ও ডেটাবেস সফলভাবে চলছে 🌾',
    timestamp: new Date().toISOString()
  });
});

// ─── Authentication Routes ──────────────────────────────────────────────────

// Register
app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, phone, password, role, location } = req.body;
    if (!name || !phone || !password) {
      return res.status(400).json({ success: false, error: 'নাম, মোবাইল নম্বর ও পাসওয়ার্ড আবশ্যক' });
    }

    const cleanPhone = phone.trim();
    const existing = await col('users').findOne({ phone: cleanPhone }, { projection: { id: 1 } });
    if (existing) {
      return res.status(400).json({ success: false, error: 'এই মোবাইল নম্বরে ইতোমধ্যে অ্যাকাউন্ট রয়েছে' });
    }

    const userId = 'usr_' + uuidv4().substr(0, 10);
    const hash = bcrypt.hashSync(password, 8);
    const userRole = role === 'admin' ? 'farmer' : (role || 'farmer'); // Prevent self-register as admin
    const avatar = userRole === 'farmer' ? '👨‍🌾' : '🏪';

    await col('users').insertOne({
      id: userId,
      name: name.trim(),
      phone: cleanPhone,
      password_hash: hash,
      role: userRole,
      reputation_score: 100,
      total_deals: 0,
      location: location || 'বাংলাদেশ',
      avatar,
      created_at: nowISO()
    });

    const token = jwt.sign({ id: userId, name: name.trim(), phone: cleanPhone, role: userRole }, JWT_SECRET, { expiresIn: '7d' });

    res.json({
      success: true,
      message: 'রেজিস্ট্রেশন সফল হয়েছে!',
      token,
      user: { id: userId, name: name.trim(), phone: cleanPhone, role: userRole, avatar }
    });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ success: false, error: 'সার্ভার ত্রুটি: ' + err.message });
  }
});

// Login
app.post('/api/auth/login', async (req, res) => {
  try {
    const { phone, password } = req.body;
    if (!phone || !password) {
      return res.status(400).json({ success: false, error: 'মোবাইল নম্বর ও পাসওয়ার্ড দিন' });
    }

    const cleanPhone = phone.trim();
    const user = await col('users').findOne({ phone: cleanPhone });
    if (!user) {
      return res.status(401).json({ success: false, error: 'মোবাইল নম্বর বা পাসওয়ার্ড সঠিক নয়' });
    }

    const valid = bcrypt.compareSync(password, user.password_hash);
    if (!valid) {
      return res.status(401).json({ success: false, error: 'মোবাইল নম্বর বা পাসওয়ার্ড সঠিক নয়' });
    }

    const token = jwt.sign(
      { id: user.id, name: user.name, phone: user.phone, role: user.role },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.json({
      success: true,
      message: 'লগইন সফল হয়েছে!',
      token,
      user: {
        id: user.id,
        name: user.name,
        phone: user.phone,
        role: user.role,
        avatar: user.avatar,
        reputation: user.reputation_score,
        location: user.location
      }
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ success: false, error: 'সার্ভার ত্রুটি' });
  }
});

// Quick Demo Login (for judging / hassle-free evaluation)
app.post('/api/auth/demo-login', async (req, res) => {
  try {
    const role = req.body.role || 'farmer';
    let phone = '01800000000';
    if (role === 'admin') phone = '01700000000';
    if (role === 'buyer') phone = '01900000000';

    const user = await col('users').findOne({ phone });
    if (!user) return res.status(404).json({ success: false, error: 'ডেমো অ্যাকাউন্ট তৈরি হয়নি' });

    const token = jwt.sign(
      { id: user.id, name: user.name, phone: user.phone, role: user.role },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.json({
      success: true,
      token,
      user: {
        id: user.id,
        name: user.name,
        phone: user.phone,
        role: user.role,
        avatar: user.avatar,
        reputation: user.reputation_score,
        location: user.location
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Current User Profile
app.get('/api/auth/me', authMiddleware, async (req, res) => {
  try {
    const user = await col('users').findOne(
      { id: req.user.id },
      { projection: { _id: 0, password_hash: 0 } }
    );
    if (!user) return res.status(404).json({ success: false, error: 'ইউজার পাওয়া যায়নি' });
    res.json({ success: true, user });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── Crops & DAM Price Database ─────────────────────────────────────────────

async function getLatestPriceMap() {
  const allPrices = await col('dam_prices').find({}, { projection: { _id: 0 } }).sort({ id: -1 }).toArray();
  const map = new Map();
  for (const p of allPrices) {
    if (!map.has(p.crop_id)) map.set(p.crop_id, p);
  }
  return map;
}

// Get all available crops
app.get('/api/crops', async (req, res) => {
  try {
    const crops = await col('crops').find({}, { projection: { _id: 0 } }).sort({ name_bn: 1 }).toArray();
    res.json({ success: true, data: crops });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Live Price Ticker (Wholesale & Retail for header marquee)
app.get('/api/prices/ticker', async (req, res) => {
  try {
    const [crops, priceMap] = await Promise.all([
      col('crops').find({}, { projection: { _id: 0 } }).toArray(),
      getLatestPriceMap()
    ]);
    const items = crops
      .map(c => {
        const p = priceMap.get(c.id);
        if (!p) return null;
        return {
          name_bn: c.name_bn,
          icon: c.icon,
          unit: c.unit,
          wholesale: p.wholesale,
          retail: p.retail,
          trend: p.trend,
          market: p.market,
          _pid: p.id || 0
        };
      })
      .filter(Boolean)
      .sort((a, b) => b._pid - a._pid)
      .slice(0, 15)
      .map(({ _pid, ...rest }) => rest);
    res.json({ success: true, data: items });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Get prices with filter & detailed breakdown
app.get('/api/prices', async (req, res) => {
  try {
    const cropFilter = (req.query.crop || '').trim();
    const filter = cropFilter
      ? { $or: [{ name_bn: { $regex: cropFilter, $options: 'i' } }, { name_en: { $regex: cropFilter, $options: 'i' } }] }
      : {};
    const [crops, priceMap] = await Promise.all([
      col('crops').find(filter, { projection: { _id: 0 } }).sort({ category: 1, name_bn: 1 }).toArray(),
      getLatestPriceMap()
    ]);
    const prices = crops
      .map(c => {
        const p = priceMap.get(c.id);
        if (!p) return null;
        return {
          crop_id: c.id,
          name_bn: c.name_bn,
          name_en: c.name_en,
          category: c.category,
          icon: c.icon,
          is_perishable: c.is_perishable,
          unit: c.unit,
          price_id: p.id,
          wholesale: p.wholesale,
          retail: p.retail,
          date_bn: p.date_bn,
          market: p.market,
          trend: p.trend,
          source: p.source
        };
      })
      .filter(Boolean);
    res.json({ success: true, count: prices.length, data: prices });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Instant Search Crop & Auto-match Price
app.get('/api/prices/search', async (req, res) => {
  try {
    const query = (req.query.q || '').trim();
    if (!query) return res.json({ success: true, data: [] });

    const regex = { $regex: query, $options: 'i' };
    const [crops, priceMap] = await Promise.all([
      col('crops')
        .find({ $or: [{ name_bn: regex }, { name_en: regex }, { category: regex }] }, { projection: { _id: 0 } })
        .sort({ name_bn: 1 })
        .limit(10)
        .toArray(),
      getLatestPriceMap()
    ]);

    const results = crops
      .map(c => {
        const p = priceMap.get(c.id);
        if (!p) return null;
        return {
          crop_id: c.id,
          name_bn: c.name_bn,
          name_en: c.name_en,
          category: c.category,
          icon: c.icon,
          is_perishable: c.is_perishable,
          unit: c.unit,
          wholesale: p.wholesale,
          retail: p.retail,
          date_bn: p.date_bn,
          trend: p.trend,
          market: p.market,
          source: p.source,
          spread_percent: p.wholesale ? parseFloat((((p.retail - p.wholesale) / p.wholesale) * 100).toFixed(1)) : 0
        };
      })
      .filter(Boolean);

    res.json({ success: true, query, data: results });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Price Compare between Wholesale & Retail with Grade Adjustments
app.get('/api/prices/compare/:cropId', async (req, res) => {
  try {
    const cropIdNum = parseInt(req.params.cropId, 10);
    const cropDoc = await col('crops').findOne({ id: cropIdNum }, { projection: { _id: 0 } });
    const latestPrice = await col('dam_prices').findOne({ crop_id: cropIdNum }, { sort: { id: -1 }, projection: { _id: 0 } });
    if (!cropDoc || !latestPrice) return res.status(404).json({ success: false, error: 'ফসল পাওয়া যায়নি' });

    const crop = {
      ...cropDoc,
      wholesale: latestPrice.wholesale,
      retail: latestPrice.retail,
      trend: latestPrice.trend,
      date_bn: latestPrice.date_bn,
      market: latestPrice.market
    };

    const gradeA = parseFloat((crop.wholesale * 1.15).toFixed(2));
    const gradeB = parseFloat((crop.wholesale * 1.00).toFixed(2));
    const gradeC = parseFloat((crop.wholesale * 0.85).toFixed(2));
    const middlemanMargin = parseFloat((crop.retail - crop.wholesale).toFixed(2));
    const middlemanMarginPct = parseFloat(((middlemanMargin / crop.wholesale) * 100).toFixed(1));

    res.json({
      success: true,
      crop,
      grades: {
        A: { price: gradeA, label: 'সেরা মান (A)', formula: 'পাইকারি + ১৫%' },
        B: { price: gradeB, label: 'মাঝারি মান (B)', formula: 'পাইকারি ভিত্তি দর' },
        C: { price: gradeC, label: 'কম মান (C)', formula: 'পাইকারি - ১৫%' }
      },
      spread: {
        gap_bdt: middlemanMargin,
        gap_pct: middlemanMarginPct,
        summary: `পাইকারি থেকে খুচরা বাজারে মধ্যস্বত্বভোগীদের মোট মুনাফা প্রায় ${middlemanMarginPct}% (৳${middlemanMargin}/কেজি)`
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── Crop Grading (AI Vision Results Saved) ─────────────────────────────────
app.post('/api/grades', optionalAuth, async (req, res) => {
  try {
    const { crop_id, crop_name, grade, confidence, reasons, fair_price, grade_adjusted_price } = req.body;
    const id = 'grd_' + uuidv4().substr(0, 10);
    const userId = req.user ? req.user.id : 'guest_farmer';

    await col('crop_grades').insertOne({
      id,
      user_id: userId,
      crop_id: crop_id || 1,
      crop_name: crop_name || 'টমেটো',
      grade,
      confidence,
      reasons: JSON.stringify(reasons || []),
      fair_price: fair_price || 35,
      grade_adjusted_price: grade_adjusted_price || 40.25,
      created_at: nowISO()
    });

    res.json({ success: true, id, message: 'গ্রেডিং ফলাফল সংরক্ষিত হয়েছে' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/grades', async (req, res) => {
  try {
    const grades = await col('crop_grades').find({}, { projection: { _id: 0 } }).sort({ created_at: -1 }).limit(25).toArray();
    res.json({ success: true, data: grades });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── Disputes ───────────────────────────────────────────────────────────────
app.post('/api/disputes', optionalAuth, async (req, res) => {
  try {
    const { grade_id, crop_name, reason } = req.body;
    const id = 'dsp_' + uuidv4().substr(0, 10);
    const userId = req.user ? req.user.id : 'guest_farmer';
    const userName = req.user ? req.user.name : 'বেনামী কৃষক';

    await col('disputes').insertOne({
      id,
      grade_id: grade_id || '',
      user_id: userId,
      user_name: userName,
      crop_name: crop_name || 'টমেটো',
      reason: reason || 'AI গ্রেড নিয়ে আপত্তি',
      status: 'open',
      created_at: nowISO()
    });

    res.json({ success: true, id, message: 'আপত্তি নথিভুক্ত হয়েছে! অ্যাডমিন প্যানেল পর্যালোচনা করবে।' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/disputes', async (req, res) => {
  try {
    const disputes = await col('disputes').find({}, { projection: { _id: 0 } }).sort({ created_at: -1 }).toArray();
    res.json({ success: true, data: disputes });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── Middleman Score Engine (দালাল ধরা স্কোর) ────────────────────────────────
app.post('/api/middleman-score', optionalAuth, async (req, res) => {
  try {
    const { crop_id, crop_name, grade, fair_price, offer_price, quantity } = req.body;
    if (!fair_price || !offer_price || !quantity) {
      return res.status(400).json({ success: false, error: 'ন্যায্য দর, দালালের দাম ও পরিমাণ আবশ্যক' });
    }

    const fair = parseFloat(fair_price);
    const offer = parseFloat(offer_price);
    const qty = parseFloat(quantity);
    const gap_percent = ((fair - offer) / fair) * 100;
    const total_loss = (fair - offer) * qty;
    const is_fair = offer >= fair;

    const id = 'mms_' + uuidv4().substr(0, 10);
    const userId = req.user ? req.user.id : 'guest_farmer';

    await col('middleman_scores').insertOne({
      id,
      user_id: userId,
      crop_id: crop_id || 1,
      crop_name: crop_name || 'টমেটো',
      grade: grade || 'A',
      fair_price: fair,
      offer_price: offer,
      quantity: qty,
      gap_percent,
      total_loss,
      is_fair: is_fair ? 1 : 0,
      created_at: nowISO()
    });

    res.json({
      success: true,
      id,
      gap_percent: parseFloat(gap_percent.toFixed(2)),
      total_loss: parseFloat(total_loss.toFixed(2)),
      is_fair,
      calculation_steps: [
        `১. সরকারি DAM সমন্বিত রেফারেন্স দর = ৳${fair}/কেজি`,
        `২. মধ্যস্বত্বভোগী/দালালের অফার = ৳${offer}/কেজি`,
        `৩. প্রতি কেজিতে মূল্য ঘাটতি = ৳${fair} - ৳${offer} = ৳${(fair - offer).toFixed(2)}/কেজি`,
        `৪. বঞ্চনার হার (Gap %) = (৳${(fair - offer).toFixed(2)} ÷ ৳${fair}) × ১০০ = ${gap_percent.toFixed(2)}%`,
        `৫. মোট ফসলের পরিমাণ = ${qty} কেজি`,
        `৬. সম্ভাব্য মোট আর্থিক ক্ষতি = ৳${(fair - offer).toFixed(2)} × ${qty} = ৳${total_loss.toFixed(2)}`
      ]
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── Weather Alert & Live Weather (আবহাওয়া সতর্কতা ও লাইভ পূর্বাভাস) ──────────
const BD_DISTRICTS = {
  bagerhat: { name_bn: 'বাগেরহাট', lat: 22.6516, lon: 89.7859 },
  bandarban: { name_bn: 'বান্দরবান', lat: 22.1953, lon: 92.2184 },
  barguna: { name_bn: 'বরগুনা', lat: 22.1591, lon: 90.1255 },
  barishal: { name_bn: 'বরিশাল', lat: 22.7010, lon: 90.3535 },
  bhola: { name_bn: 'ভোলা', lat: 22.6859, lon: 90.6482 },
  bogura: { name_bn: 'বগুড়া', lat: 24.8465, lon: 89.3773 },
  brahmanbaria: { name_bn: 'ব্রাহ্মণবাড়িয়া', lat: 23.9608, lon: 91.1115 },
  chandpur: { name_bn: 'চাঁদপুর', lat: 23.2333, lon: 90.6713 },
  chapainawabganj: { name_bn: 'চাঁপাইনবাবগঞ্জ', lat: 24.5965, lon: 88.2775 },
  chattogram: { name_bn: 'চট্টগ্রাম', lat: 22.3569, lon: 91.7832 },
  chuadanga: { name_bn: 'চুয়াডাঙ্গা', lat: 23.6402, lon: 88.8418 },
  comilla: { name_bn: 'কুমিল্লা', lat: 23.4607, lon: 91.1809 },
  coxsbazar: { name_bn: 'কক্সবাজার', lat: 21.4272, lon: 92.0058 },
  dhaka: { name_bn: 'ঢাকা', lat: 23.8103, lon: 90.4125 },
  dinajpur: { name_bn: 'দিনাজপুর', lat: 25.6279, lon: 88.6332 },
  faridpur: { name_bn: 'ফরিদপুর', lat: 23.6071, lon: 89.8429 },
  feni: { name_bn: 'ফেনী', lat: 23.0159, lon: 91.3976 },
  gaibandha: { name_bn: 'গাইবান্ধা', lat: 25.3288, lon: 89.5281 },
  gazipur: { name_bn: 'গাজীপুর', lat: 23.9999, lon: 90.4203 },
  gopalganj: { name_bn: 'গোপালগঞ্জ', lat: 23.0051, lon: 89.8266 },
  habiganj: { name_bn: 'হবিগঞ্জ', lat: 24.3749, lon: 91.4155 },
  jamalpur: { name_bn: 'জামালপুর', lat: 24.9375, lon: 89.9378 },
  jessore: { name_bn: 'যশোর', lat: 23.1664, lon: 89.2081 },
  jhalokati: { name_bn: 'ঝালকাঠি', lat: 22.6406, lon: 90.1987 },
  jhenaidah: { name_bn: 'ঝিনাইদহ', lat: 23.5450, lon: 89.1726 },
  joypurhat: { name_bn: 'জয়পুরহাট', lat: 25.0968, lon: 89.0227 },
  khagrachhari: { name_bn: 'খাগড়াছড়ি', lat: 23.1193, lon: 91.9847 },
  khulna: { name_bn: 'খুলনা', lat: 22.8456, lon: 89.5403 },
  kishoreganj: { name_bn: 'কিশোরগঞ্জ', lat: 24.4449, lon: 90.7766 },
  kurigram: { name_bn: 'কুড়িগ্রাম', lat: 25.8054, lon: 89.6362 },
  kushtia: { name_bn: 'কুষ্টিয়া', lat: 23.9013, lon: 89.1205 },
  lakshmipur: { name_bn: 'লক্ষ্মীপুর', lat: 22.9447, lon: 90.8282 },
  lalmonirhat: { name_bn: 'লালমনিরহাট', lat: 25.9923, lon: 89.2847 },
  madaripur: { name_bn: 'মাদারীপুর', lat: 23.1641, lon: 90.1897 },
  magura: { name_bn: 'মাগুরা', lat: 23.4873, lon: 89.4199 },
  manikganj: { name_bn: 'মানিকগঞ্জ', lat: 23.8617, lon: 90.0003 },
  meherpur: { name_bn: 'মেহেরপুর', lat: 23.7622, lon: 88.6318 },
  moulvibazar: { name_bn: 'মৌলভীবাজার', lat: 24.4829, lon: 91.7774 },
  munshiganj: { name_bn: 'মুন্সীগঞ্জ', lat: 23.5422, lon: 90.5305 },
  mymensingh: { name_bn: 'ময়মনসিংহ', lat: 24.7471, lon: 90.4203 },
  naogaon: { name_bn: 'নওগাঁ', lat: 24.7936, lon: 88.9318 },
  narail: { name_bn: 'নড়াইল', lat: 23.1725, lon: 89.5127 },
  narayanganj: { name_bn: 'নারায়ণগঞ্জ', lat: 23.6238, lon: 90.5000 },
  narsingdi: { name_bn: 'নরসিংদী', lat: 23.9230, lon: 90.7177 },
  natore: { name_bn: 'নাটোর', lat: 24.4206, lon: 89.0003 },
  netrokona: { name_bn: 'নেত্রকোনা', lat: 24.8709, lon: 90.7279 },
  nilphamari: { name_bn: 'নীলফামারী', lat: 25.9318, lon: 88.8560 },
  noakhali: { name_bn: 'নোয়াখালী', lat: 22.8696, lon: 91.0994 },
  pabna: { name_bn: 'পাবনা', lat: 24.0064, lon: 89.2372 },
  panchagarh: { name_bn: 'পঞ্চগড়', lat: 26.3411, lon: 88.5542 },
  patuakhali: { name_bn: 'পটুয়াখালী', lat: 22.3596, lon: 90.3299 },
  pirojpur: { name_bn: 'পিরোজপুর', lat: 22.5841, lon: 89.9720 },
  rajbari: { name_bn: 'রাজবাড়ী', lat: 23.7574, lon: 89.6445 },
  rajshahi: { name_bn: 'রাজশাহী', lat: 24.3745, lon: 88.6042 },
  rangamati: { name_bn: 'রাঙ্গামাটি', lat: 22.7324, lon: 92.2985 },
  rangpur: { name_bn: 'রংপুর', lat: 25.7439, lon: 89.2752 },
  satkhira: { name_bn: 'সাতক্ষীরা', lat: 22.7185, lon: 89.0705 },
  shariatpur: { name_bn: 'শরীয়তপুর', lat: 23.2423, lon: 90.4348 },
  sherpur: { name_bn: 'শেরপুর', lat: 25.0205, lon: 90.0153 },
  sirajganj: { name_bn: 'সিরাজগঞ্জ', lat: 24.4534, lon: 89.7007 },
  sunamganj: { name_bn: 'সুনামগঞ্জ', lat: 25.0658, lon: 91.3950 },
  sylhet: { name_bn: 'সিলেট', lat: 24.8949, lon: 91.8687 },
  tangail: { name_bn: 'টাঙ্গাইল', lat: 24.2513, lon: 89.9167 },
  thakurgaon: { name_bn: 'ঠাকুরগাঁও', lat: 26.0337, lon: 88.4617 }
};

function mapWmoWeatherBn(code) {
  if (code === 0) return { icon: '☀️', text: 'পরিষ্কার আকাশ' };
  if (code >= 1 && code <= 3) return { icon: '⛅', text: 'আংশিক মেঘলা' };
  if (code === 45 || code === 48) return { icon: '🌫️', text: 'কুয়াশাচ্ছন্ন' };
  if (code >= 51 && code <= 57) return { icon: '🌦️', text: 'গুঁড়ি গুঁড়ি বৃষ্টি' };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { icon: '🌧️', text: 'বৃষ্টিপাত' };
  if (code >= 71 && code <= 77) return { icon: '🌨️', text: 'হালকা তুষার/শিলা' };
  if (code >= 95 && code <= 99) return { icon: '⛈️', text: 'বজ্রসহ বৃষ্টি' };
  return { icon: '🌤️', text: 'স্বাভাবিক আবহাওয়া' };
}

const weatherCache = new Map();
const WEATHER_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

function bnToLatin(text) {
  const map = {
    'অ': 'o', 'আ': 'a', 'ই': 'i', 'ঈ': 'i', 'উ': 'u', 'ঊ': 'u', 'ঋ': 'ri',
    'এ': 'e', 'ঐ': 'oi', 'ও': 'o', 'ঔ': 'ou',
    'ক': 'k', 'খ': 'kh', 'গ': 'g', 'ঘ': 'gh', 'ঙ': 'ng',
    'চ': 'ch', 'ছ': 'chh', 'জ': 'j', 'ঝ': 'jh', 'ঞ': 'n',
    'ট': 't', 'ঠ': 'th', 'ড': 'd', 'ঢ': 'dh', 'ণ': 'n',
    'ত': 't', 'থ': 'th', 'দ': 'd', 'ধ': 'dh', 'ন': 'n',
    'প': 'p', 'ফ': 'f', 'ব': 'b', 'ভ': 'bh', 'ম': 'm',
    'য': 'j', 'র': 'r', 'ল': 'l', 'শ': 'sh', 'ষ': 'sh', 'স': 's', 'হ': 'h',
    'ড়': 'r', 'ঢ়': 'rh', 'য়': 'y', 'ৎ': 't', 'ং': 'ng', 'ঃ': 'h', 'ঁ': '',
    'া': 'a', 'ি': 'i', 'ী': 'i', 'ু': 'u', 'ূ': 'u', 'ৃ': 'ri',
    'ে': 'e', 'ৈ': 'oi', 'ো': 'o', 'ৌ': 'ou', '্': ''
  };
  let out = '';
  for (const ch of (text || '')) {
    out += map[ch] !== undefined ? map[ch] : ch;
  }
  return out.replace(/\s+/g, ' ').trim();
}

function editDistance(a, b) {
  if (!a || !b) return 99;
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = a[i - 1] === b[j - 1]
        ? dp[i - 1][j - 1]
        : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[m][n];
}

async function queryNominatimBD(queryStr) {
  const nomUrl = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(queryStr)}&countrycodes=bd&format=json&addressdetails=1&limit=10&accept-language=bn,en`;
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), 6000);
  try {
    const nomRes = await fetch(nomUrl, {
      signal: controller.signal,
      headers: { 'User-Agent': 'BhorshaAI/2.0 (Bangladesh Farmer App)' }
    });
    clearTimeout(t);
    if (!nomRes.ok) return [];
    const nomData = await nomRes.json();
    return nomData.map(item => {
      const addr = item.address || {};
      const localSpot = addr.hamlet || addr.village || addr.neighbourhood || addr.quarter || addr.suburb || addr.town || addr.city || item.name;
      const upazila = addr.county || addr.municipality;
      const district = addr.state_district;
      const postcode = addr.postcode ? `পোস্ট: ${addr.postcode}` : '';
      const parts = [localSpot, upazila, district, postcode, !district ? addr.state : ''].filter(Boolean);
      const label = [...new Set(parts)].join(', ') || item.display_name.split(',').slice(0, 3).join(', ');
      return {
        name: label,
        lat: parseFloat(item.lat),
        lon: parseFloat(item.lon),
        osmType: item.osm_type,
        osmId: item.osm_id,
        osmClass: item.class,
        boundingbox: item.boundingbox || null,
        upazilaName: upazila || item.name || '',
        districtName: district || ''
      };
    });
  } catch (e) {
    clearTimeout(t);
    return [];
  }
}

async function queryOpenMeteoGeoBD(queryStr) {
  const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(queryStr)}&count=8&language=en&format=json`;
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), 5000);
  try {
    const geoRes = await fetch(geoUrl, { signal: controller.signal });
    clearTimeout(t);
    if (!geoRes.ok) return [];
    const geoData = await geoRes.json();
    const items = (geoData.results || []).filter(r => r.country_code === 'BD');
    return items.map(r => {
      const parts = [r.name, r.admin2, r.admin1].filter(Boolean);
      return { name: [...new Set(parts)].join(', '), lat: r.latitude, lon: r.longitude };
    });
  } catch (e) {
    clearTimeout(t);
    return [];
  }
}

const upazilaVillagesCache = new Map();

async function queryUpazilaVillages(lat, lon, upazilaName, districtName, boundingbox) {
  if (!lat || !lon) return [];
  const cacheKey = `${Number(lat).toFixed(2)},${Number(lon).toFixed(2)}`;
  const cached = upazilaVillagesCache.get(cacheKey);
  if (cached && (Date.now() - cached.fetchedAt < 60 * 60 * 1000)) {
    return cached.items;
  }

  let viewbox;
  if (Array.isArray(boundingbox) && boundingbox.length === 4) {
    // Nominatim boundingbox is [south, north, west, east] -> viewbox is left,top,right,bottom or west,south,east,north
    viewbox = `${boundingbox[2]},${boundingbox[0]},${boundingbox[3]},${boundingbox[1]}`;
  } else {
    const d = 0.12;
    viewbox = `${(lon - d).toFixed(4)},${(lat - d).toFixed(4)},${(lon + d).toFixed(4)},${(lat + d).toFixed(4)}`;
  }

  const terms = ['para', 'pur', 'bazar', 'union', 'gram'];
  const batches = await Promise.all(terms.map(async term => {
    const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(term)}&countrycodes=bd&bounded=1&viewbox=${viewbox}&format=json&addressdetails=1&limit=15&accept-language=bn,en`;
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 5000);
    try {
      const r = await fetch(url, {
        signal: controller.signal,
        headers: { 'User-Agent': 'BhorshaAI/2.0 (Bangladesh Farmer App)' }
      });
      clearTimeout(t);
      if (!r.ok) return [];
      return await r.json();
    } catch (e) {
      clearTimeout(t);
      return [];
    }
  }));

  const items = [];
  const seen = new Set();
  for (const item of batches.flat()) {
    const addr = item.address || {};
    const village = addr.hamlet || addr.village || addr.neighbourhood || addr.quarter || addr.suburb || addr.locality || addr.town;
    if (!village) continue;
    const itemUpazila = addr.county || addr.municipality || upazilaName;
    const itemDistrict = addr.state_district || districtName;
    // Prefer items actually inside the target upazila if upazilaName is known
    if (upazilaName && itemUpazila && !itemUpazila.includes(upazilaName) && !upazilaName.includes(itemUpazila)) {
      continue;
    }
    const label = [...new Set([village, itemUpazila, itemDistrict].filter(Boolean))].join(', ');
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({
      name: label,
      lat: parseFloat(item.lat),
      lon: parseFloat(item.lon)
    });
  }

  upazilaVillagesCache.set(cacheKey, { fetchedAt: Date.now(), items });
  return items;
}

app.get('/api/weather/search', async (req, res) => {
  try {
    const q = (req.query.q || '').trim();
    if (!q || q.length < 2) {
      return res.json({ success: true, results: [] });
    }

    const results = [];
    const seenNames = new Set();

    function addUniqueResult(name, lat, lon) {
      const cleanName = (name || '').replace(/\s+/g, ' ').trim();
      if (!cleanName || isNaN(lat) || isNaN(lon)) return;
      const key = cleanName.toLowerCase();
      if (seenNames.has(key)) return;
      seenNames.add(key);
      results.push({ name: cleanName, lat, lon });
    }

    // 1. Exact full query on Nominatim + Open-Meteo (original & transliterated)
    const latinQ = bnToLatin(q);
    const [nomExact, omExact, omLatin] = await Promise.all([
      queryNominatimBD(q),
      queryOpenMeteoGeoBD(q),
      latinQ && latinQ !== q ? queryOpenMeteoGeoBD(latinQ) : Promise.resolve([])
    ]);
    [...nomExact, ...omExact, ...omLatin].forEach(r => addUniqueResult(r.name, r.lat, r.lon));

    // 1b. Fetch nearby villages/hamlets/unions inside the matched Upazila via bounded Nominatim viewbox
    const primaryMatch = nomExact.find(r => r.osmType === 'relation' || r.osmClass === 'boundary') || nomExact[0] || omExact[0] || omLatin[0];
    if (primaryMatch) {
      const villages = await queryUpazilaVillages(
        primaryMatch.lat,
        primaryMatch.lon,
        primaryMatch.upazilaName || primaryMatch.name.split(',')[0],
        primaryMatch.districtName || '',
        primaryMatch.boundingbox
      );
      villages.forEach(v => addUniqueResult(v.name, v.lat, v.lon));
    }

    // 2. If few results and multi-word query (e.g. "গাটাল টাঙ্গাইল আঞ্জরকা"), try individual tokens & transliterated tokens
    const tokens = q.split(/[\s,]+/).map(s => s.trim()).filter(s => s.length >= 2);
    if (results.length < 3 && tokens.length > 1) {
      const tokenQueries = [];
      for (const tok of tokens) {
        tokenQueries.push(queryNominatimBD(tok));
        const latTok = bnToLatin(tok);
        if (latTok && latTok !== tok) {
          tokenQueries.push(queryNominatimBD(latTok));
          tokenQueries.push(queryOpenMeteoGeoBD(latTok));
        }
      }
      const tokenBatches = await Promise.all(tokenQueries);
      tokenBatches.flat().forEach(r => addUniqueResult(r.name, r.lat, r.lon));
    } else if (results.length === 0 && latinQ && latinQ !== q) {
      // Single Bangla word fallback with transliterated Nominatim
      const nomLat = await queryNominatimBD(latinQ);
      nomLat.forEach(r => addUniqueResult(r.name, r.lat, r.lon));
    }

    // 3. Always supplement with matching 64 Bangladesh districts (exact substring or fuzzy match)
    const qLower = q.toLowerCase();
    const latinTokens = [latinQ.toLowerCase(), ...tokens.map(t => bnToLatin(t).toLowerCase())];
    for (const [key, d] of Object.entries(BD_DISTRICTS)) {
      const bnMatch = q.includes(d.name_bn) || tokens.some(t => d.name_bn.includes(t) || editDistance(t, d.name_bn) <= 2);
      const enMatch = qLower.includes(key) || latinTokens.some(lt => lt.length >= 3 && (key.includes(lt) || editDistance(lt, key) <= 2));
      if (bnMatch || enMatch) {
        addUniqueResult(`${d.name_bn} জেলা (কেন্দ্রীয়)`, d.lat, d.lon);
      }
    }

    res.json({ success: true, results: results.slice(0, 35) });
  } catch (err) {
    res.status(500).json({ success: false, error: 'এলাকা খুঁজতে সমস্যা হয়েছে', details: err.message });
  }
});

app.get('/api/weather/live', async (req, res) => {
  try {
    const districtKey = (req.query.district || 'dhaka').toLowerCase();
    const preset = BD_DISTRICTS[districtKey] || BD_DISTRICTS.dhaka;
    const lat = parseFloat(req.query.lat) || preset.lat;
    const lon = parseFloat(req.query.lon) || preset.lon;
    const customName = (req.query.name || '').trim();
    const locationName = customName
      || (req.query.lat && req.query.lon && !req.query.district ? 'আপনার বর্তমান অবস্থান' : preset.name_bn);

    const cacheKey = `${lat.toFixed(3)},${lon.toFixed(3)}`;
    const cached = weatherCache.get(cacheKey);
    const forceRefresh = req.query.refresh === '1';

    if (!forceRefresh && cached && (Date.now() - cached.fetchedAt < WEATHER_CACHE_TTL_MS)) {
      return res.json({
        ...cached.data,
        location: { ...cached.data.location, name_bn: locationName },
        cached: true
      });
    }

    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m` +
      `&hourly=temperature_2m,precipitation_probability,precipitation,soil_moisture_0_to_7cm,dew_point_2m` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum` +
      `&timezone=Asia%2FDhaka&forecast_days=4`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);

    const response = await fetch(url, { signal: controller.signal });
    clearTimeout(timeoutId);

    if (!response.ok) {
      throw new Error(`Open-Meteo HTTP ${response.status}`);
    }

    const raw = await response.json();
    const cur = raw.current || {};
    const daily = raw.daily || {};
    const hourly = raw.hourly || {};
    const curWmo = mapWmoWeatherBn(cur.weather_code);

    // Extract next 6 hours & current soil moisture / dew point from hourly
    const nowDhakaMs = Date.now();
    const nextHours = [];
    const hTimes = hourly.time || [];
    let currentSoilMoisture = null;
    let currentDewPoint = null;
    for (let i = 0; i < hTimes.length; i++) {
      // Open-Meteo returns Asia/Dhaka local ISO string without offset, e.g. "2026-12-05T15:00"
      const slotMs = new Date(`${hTimes[i]}+06:00`).getTime();
      if (slotMs >= nowDhakaMs - 60 * 60 * 1000 && currentSoilMoisture === null) {
        const sm = (hourly.soil_moisture_0_to_7cm || [])[i];
        const dp = (hourly.dew_point_2m || [])[i];
        if (sm !== undefined && sm !== null) currentSoilMoisture = Math.round(sm * 100);
        if (dp !== undefined && dp !== null) currentDewPoint = Math.round(dp);
      }
      if (slotMs >= nowDhakaMs - 30 * 60 * 1000 && nextHours.length < 6) {
        nextHours.push({
          time: hTimes[i].slice(11, 16),
          temp: Math.round((hourly.temperature_2m || [])[i] ?? 0),
          rainProb: Math.round((hourly.precipitation_probability || [])[i] ?? 0),
          precipMm: (hourly.precipitation || [])[i] ?? 0
        });
      }
    }

    const dayLabels = ['আজ', 'আগামীকাল', 'পরশু', '৩য় দিন'];
    const forecast = (daily.time || []).slice(0, 4).map((dateStr, idx) => {
      const wmo = mapWmoWeatherBn((daily.weather_code || [])[idx]);
      return {
        dayIndex: idx,
        date: dateStr,
        label: dayLabels[idx] || `দিন ${idx + 1}`,
        rainProb: Math.round((daily.precipitation_probability_max || [])[idx] ?? 0),
        tempMax: Math.round((daily.temperature_2m_max || [])[idx] ?? 0),
        tempMin: Math.round((daily.temperature_2m_min || [])[idx] ?? 0),
        precipSum: (daily.precipitation_sum || [])[idx] ?? 0,
        icon: wmo.icon,
        condition: wmo.text
      };
    });

    const payload = {
      success: true,
      live: true,
      location: {
        district: districtKey,
        name_bn: locationName,
        lat,
        lon
      },
      current: {
        temp: Math.round(cur.temperature_2m ?? 0),
        feelsLike: Math.round(cur.apparent_temperature ?? cur.temperature_2m ?? 0),
        humidity: Math.round(cur.relative_humidity_2m ?? 0),
        windSpeed: Math.round(cur.wind_speed_10m ?? 0),
        precipitation: cur.precipitation ?? 0,
        soilMoisturePct: currentSoilMoisture,
        dewPoint: currentDewPoint,
        weatherCode: cur.weather_code ?? 0,
        icon: curWmo.icon,
        condition: curWmo.text
      },
      today: forecast[0] || null,
      days: forecast.slice(1, 4), // আগামীকাল, পরশু, ৩য় দিন
      nextHours,
      updatedAt: new Date().toISOString()
    };

    weatherCache.set(cacheKey, { fetchedAt: Date.now(), data: payload });
    res.json(payload);
  } catch (err) {
    // Return stale cache if available on network error
    const districtKey = (req.query.district || 'dhaka').toLowerCase();
    const preset = BD_DISTRICTS[districtKey] || BD_DISTRICTS.dhaka;
    const lat = parseFloat(req.query.lat) || preset.lat;
    const lon = parseFloat(req.query.lon) || preset.lon;
    const cacheKey = `${lat.toFixed(2)},${lon.toFixed(2)}`;
    const stale = weatherCache.get(cacheKey);
    if (stale) {
      return res.json({ ...stale.data, cached: true, stale: true });
    }
    res.status(502).json({
      success: false,
      error: 'লাইভ আবহাওয়া তথ্য সংগ্রহ করা যায়নি। অনুগ্রহ করে পরে আবার চেষ্টা করুন।',
      details: err.message
    });
  }
});

app.post('/api/weather', async (req, res) => {
  try {
    const { day1, day2, day3, is_perishable } = req.body;
    const days = [
      { day: 1, probability: parseFloat(day1) || 0, label: 'আগামীকাল' },
      { day: 2, probability: parseFloat(day2) || 0, label: 'পরশু' },
      { day: 3, probability: parseFloat(day3) || 0, label: '৩য় দিন' }
    ];

    const high_rain_days = days.filter(d => d.probability > 60);
    const alert = (is_perishable !== false) && high_rain_days.length > 0;
    const first_alert_day = alert ? high_rain_days[0].day : null;

    const id = 'wth_' + uuidv4().substr(0, 10);
    await col('weather_settings').insertOne({
      id,
      day1_prob: days[0].probability,
      day2_prob: days[1].probability,
      day3_prob: days[2].probability,
      is_perishable: is_perishable ? 1 : 0,
      alert_triggered: alert ? 1 : 0,
      created_at: nowISO()
    });

    res.json({
      success: true,
      alert,
      first_alert_day,
      days,
      message: alert
        ? `⚠️ আগামী ${first_alert_day} দিনের মধ্যে বৃষ্টির সম্ভাবনা ${high_rain_days[0].probability}%! ফসল পচনশীল হওয়ায় দ্রুত বিক্রি নিশ্চিত করুন।`
        : `✅ আবহাওয়া অনুকূল। ফসলের কোনো বৃষ্টির ঝুঁকি নেই।`
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── Marketplace: Listings ──────────────────────────────────────────────────
app.get('/api/listings', async (req, res) => {
  try {
    const status = req.query.status || 'open';
    const filter = status !== 'all' ? { status } : {};
    const listings = await col('listings').find(filter, { projection: { _id: 0 } }).sort({ created_at: -1 }).toArray();

    const userIds = [...new Set(listings.map(l => l.user_id).filter(Boolean))];
    const users = userIds.length
      ? await col('users').find({ id: { $in: userIds } }, { projection: { _id: 0, id: 1, phone: 1 } }).toArray()
      : [];
    const phoneMap = new Map(users.map(u => [u.id, u.phone]));

    const listingIds = listings.map(l => l.id);
    const allOffers = listingIds.length
      ? await col('offers').find({ listing_id: { $in: listingIds } }, { projection: { _id: 0 } }).sort({ created_at: -1 }).toArray()
      : [];
    const offerMap = new Map();
    for (const o of allOffers) {
      if (!offerMap.has(o.listing_id)) offerMap.set(o.listing_id, []);
      offerMap.get(o.listing_id).push(o);
    }

    const withOffers = listings.map(l => ({
      ...l,
      farmer_phone: phoneMap.get(l.user_id) || null,
      offers: offerMap.get(l.id) || []
    }));

    res.json({ success: true, count: withOffers.length, data: withOffers });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/listings', optionalAuth, async (req, res) => {
  try {
    const { crop_id, crop_name, quantity, expected_price, location, grade } = req.body;
    if (!crop_name || !quantity || !expected_price) {
      return res.status(400).json({ success: false, error: 'ফসলের নাম, পরিমাণ এবং প্রত্যাশিত দর দিন' });
    }

    const id = 'lst_' + uuidv4().substr(0, 10);
    const farmerName = req.user ? req.user.name : (req.body.farmer_name || 'স্থানীয় কৃষক');
    const userId = req.user ? req.user.id : 'guest_farmer';

    const doc = {
      id,
      user_id: userId,
      farmer_name: farmerName,
      crop_id: crop_id || 1,
      crop_name,
      quantity: parseFloat(quantity),
      expected_price: parseFloat(expected_price),
      location: location || 'নিকটস্থ আড়ত',
      grade: grade || 'A',
      status: 'open',
      created_at: nowISO()
    };
    await col('listings').insertOne({ ...doc });
    res.json({ success: true, message: 'সফলভাবে নতুন ফসলের তালিকা যুক্ত হয়েছে!', data: doc });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── Direct Home Fresh Vegetable Pre-Orders (বাসা-বাড়ির জন্য ফ্রেশ সবজি অর্ডার) ──
app.get('/api/home-orders', async (req, res) => {
  try {
    const phone = (req.query.phone || '').trim();
    const filter = phone ? { buyer_phone: phone } : {};
    const rows = await col('home_orders').find(filter, { projection: { _id: 0 } }).sort({ created_at: -1 }).limit(50).toArray();
    res.json({ success: true, count: rows.length, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/home-orders', optionalAuth, async (req, res) => {
  try {
    const { listing_id, buyer_name, buyer_phone, quantity_kg, delivery_address, delivery_date, note } = req.body;
    const qty = parseFloat(quantity_kg);
    if (!listing_id || !buyer_name || !buyer_phone || !delivery_address || !qty || qty <= 0) {
      return res.status(400).json({
        success: false,
        error: 'নাম, মোবাইল নম্বর, ডেলিভারি ঠিকানা এবং সঠিক পরিমাণ (কেজি) দিন'
      });
    }

    const listing = await col('listings').findOne({ id: listing_id }, { projection: { _id: 0 } });
    if (!listing) {
      return res.status(404).json({ success: false, error: 'ফসলের তালিকাটি পাওয়া যায়নি' });
    }
    const farmer = listing.user_id ? await col('users').findOne({ id: listing.user_id }, { projection: { phone: 1 } }) : null;

    const unitPrice = parseFloat(listing.expected_price) || 0;
    const totalPrice = parseFloat((unitPrice * qty).toFixed(2));
    const id = 'ord_' + uuidv4().substr(0, 10);

    const doc = {
      id,
      listing_id,
      crop_name: listing.crop_name,
      farmer_name: listing.farmer_name || 'স্থানীয় কৃষক',
      farmer_phone: farmer ? farmer.phone : null,
      buyer_name: buyer_name.trim(),
      buyer_phone: buyer_phone.trim(),
      quantity_kg: qty,
      unit_price: unitPrice,
      total_price: totalPrice,
      delivery_address: delivery_address.trim(),
      delivery_date: delivery_date || '',
      note: (note || '').trim(),
      status: 'pending',
      created_at: nowISO()
    };
    await col('home_orders').insertOne({ ...doc });

    res.json({
      success: true,
      message: `🌾 আপনার ${qty} কেজি ${listing.crop_name} অর্ডার সফলভাবে কৃষকের কাছে পাঠানো হয়েছে!`,
      data: doc
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.patch('/api/home-orders/:id', optionalAuth, async (req, res) => {
  try {
    const { status } = req.body;
    if (!['pending', 'confirmed', 'delivered', 'cancelled'].includes(status)) {
      return res.status(400).json({ success: false, error: 'অবৈধ স্ট্যাটাস' });
    }
    await col('home_orders').updateOne({ id: req.params.id }, { $set: { status } });
    const updated = await col('home_orders').findOne({ id: req.params.id }, { projection: { _id: 0 } });
    res.json({ success: true, data: updated });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── Marketplace: Buyer Offers ──────────────────────────────────────────────
app.post('/api/offers', optionalAuth, async (req, res) => {
  try {
    const { listing_id, offer_price, buyer_name, buyer_phone } = req.body;
    if (!listing_id || !offer_price) {
      return res.status(400).json({ success: false, error: 'তালিকা আইডি ও অফারের মূল্য আবশ্যক' });
    }

    const listing = await col('listings').findOne({ id: listing_id }, { projection: { _id: 0 } });
    if (!listing) return res.status(404).json({ success: false, error: 'তালিকা পাওয়া যায়নি' });

    const cropDoc = await col('crops').findOne(
      { $or: [{ name_bn: listing.crop_name }, { id: listing.crop_id }] },
      { projection: { id: 1 } }
    );
    const cropPrice = cropDoc
      ? await col('dam_prices').findOne({ crop_id: cropDoc.id }, { sort: { id: -1 }, projection: { wholesale: 1 } })
      : null;

    const basePrice = cropPrice ? cropPrice.wholesale : listing.expected_price;
    const gradeMult = listing.grade === 'A' ? 1.15 : (listing.grade === 'C' ? 0.85 : 1.0);
    const fairPrice = parseFloat((basePrice * gradeMult).toFixed(2));

    const offer = parseFloat(offer_price);
    const gap_percent = ((fairPrice - offer) / fairPrice) * 100;
    const is_fair = offer >= fairPrice;

    const id = 'ofr_' + uuidv4().substr(0, 10);
    const buyerId = req.user ? req.user.id : 'guest_buyer';
    const bName = req.user ? req.user.name : (buyer_name || 'পাইকারি ক্রেতা');

    const offerDoc = {
      id,
      listing_id,
      buyer_id: buyerId,
      buyer_name: bName,
      buyer_phone: buyer_phone || '',
      offer_price: offer,
      fair_price: fairPrice,
      gap_percent,
      is_fair: is_fair ? 1 : 0,
      status: 'pending',
      counter_price: null,
      created_at: nowISO()
    };
    await col('offers').insertOne({ ...offerDoc });

    if (listing.user_id) {
      await col('notifications').insertOne({
        id: uuidv4(),
        user_id: listing.user_id,
        title: 'নতুন অফার এসেছে!',
        message: `${bName} আপনার ${listing.crop_name} (${listing.quantity} কেজি) এর জন্য ৳${offer}/কেজি অফার করেছেন।`,
        type: 'info',
        is_read: 0,
        created_at: nowISO()
      });
    }

    res.json({ success: true, message: 'আপনার অফার কৃষকের কাছে পাঠানো হয়েছে!', data: offerDoc });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Update Offer (Accept, Decline, Counter)
app.patch('/api/offers/:id', optionalAuth, async (req, res) => {
  try {
    const { status, counter_price } = req.body;
    const offer = await col('offers').findOne({ id: req.params.id }, { projection: { _id: 0 } });
    if (!offer) return res.status(404).json({ success: false, error: 'অফার পাওয়া যায়নি' });

    if (counter_price) {
      await col('offers').updateOne(
        { id: req.params.id },
        { $set: { status: status || 'countered', counter_price: parseFloat(counter_price) } }
      );
    } else {
      await col('offers').updateOne({ id: req.params.id }, { $set: { status } });
    }

    if (status === 'accepted') {
      await col('listings').updateOne({ id: offer.listing_id }, { $set: { status: 'accepted' } });
      const listing = await col('listings').findOne({ id: offer.listing_id }, { projection: { _id: 0 } });
      if (listing) {
        const txId = 'tx_' + uuidv4().substr(0, 10);
        const finalPrice = offer.counter_price || offer.offer_price;
        const intermediaryPrice = parseFloat((finalPrice * 1.30).toFixed(2));
        const consumerPrice = parseFloat((intermediaryPrice * 1.25).toFixed(2));
        const farmerShare = parseFloat(((finalPrice / consumerPrice) * 100).toFixed(2));
        const txHash = 'TX-BN-' + Math.random().toString(36).substr(2, 9).toUpperCase();
        const ts = nowISO();

        await col('transactions').insertOne({
          id: txId,
          listing_id: listing.id,
          offer_id: offer.id,
          farmer_id: listing.user_id,
          farmer_name: listing.farmer_name,
          buyer_id: offer.buyer_id,
          buyer_name: offer.buyer_name,
          crop_name: listing.crop_name,
          quantity: listing.quantity,
          farmer_price: finalPrice,
          intermediary_price: intermediaryPrice,
          consumer_price: consumerPrice,
          farmer_share_percent: farmerShare,
          fair_price: offer.fair_price || finalPrice,
          escrow_step: 1,
          escrow_log: JSON.stringify([{ step: 1, label: 'টাকা এসক্রোতে জমা', hash: txHash, timestamp: new Date().toLocaleString('bn-BD') }]),
          tx_hash: txHash,
          created_at: ts,
          updated_at: ts
        });
      }
    }

    res.json({ success: true, message: `অফার স্ট্যাটাস: ${status} সফল হয়েছে` });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── Transactions & Escrow Pipeline ─────────────────────────────────────────
app.get('/api/transactions', async (req, res) => {
  try {
    const transactions = await col('transactions').find({}, { projection: { _id: 0 } }).sort({ created_at: -1 }).toArray();
    res.json({ success: true, count: transactions.length, data: transactions });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/transactions/:id', async (req, res) => {
  try {
    const tx = await col('transactions').findOne({ id: req.params.id }, { projection: { _id: 0 } });
    if (!tx) return res.status(404).json({ success: false, error: 'লেনদেন পাওয়া যায়নি' });
    try {
      tx.escrow_log = typeof tx.escrow_log === 'string' ? JSON.parse(tx.escrow_log || '[]') : (tx.escrow_log || []);
    } catch (e) {
      tx.escrow_log = [];
    }
    res.json({ success: true, data: tx });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Advance Escrow Step
app.patch('/api/transactions/:id/escrow', async (req, res) => {
  try {
    const { step } = req.body;
    const tx = await col('transactions').findOne({ id: req.params.id }, { projection: { _id: 0 } });
    if (!tx) return res.status(404).json({ success: false, error: 'লেনদেন পাওয়া যায়নি' });

    let log = [];
    try { log = typeof tx.escrow_log === 'string' ? JSON.parse(tx.escrow_log || '[]') : (tx.escrow_log || []); } catch (e) { log = []; }

    const stepLabels = ['টাকা এসক্রোতে জমা', 'ফসল পরিবহন/রওয়ানা', 'ক্রেতা ফসল বুঝে পেয়েছেন', 'কৃষকের অ্যাকাউন্টে টাকা ছাড় সম্পন্ন'];
    const currentStepLabel = stepLabels[step - 1] || 'ধাপ সম্পন্ন';
    const hash = 'BK-' + Math.random().toString(36).substr(2, 8).toUpperCase();
    const timestamp = new Date().toLocaleString('bn-BD', { timeZone: 'Asia/Dhaka' });

    log.push({ step, label: currentStepLabel, hash, timestamp });

    await col('transactions').updateOne(
      { id: req.params.id },
      { $set: { escrow_step: step, escrow_log: JSON.stringify(log), updated_at: nowISO() } }
    );

    if (step >= 4) {
      if (tx.farmer_id) {
        await col('users').updateOne({ id: tx.farmer_id }, { $inc: { reputation_score: 2, total_deals: 1 } });
      }
      if (tx.buyer_id) {
        await col('users').updateOne({ id: tx.buyer_id }, { $inc: { reputation_score: 2, total_deals: 1 } });
      }
      await col('listings').updateOne({ id: tx.listing_id }, { $set: { status: 'completed' } });
    }

    res.json({
      success: true,
      step,
      label: currentStepLabel,
      hash,
      timestamp,
      is_complete: step >= 4
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── Notifications ──────────────────────────────────────────────────────────
app.get('/api/notifications', optionalAuth, async (req, res) => {
  try {
    const userId = req.user ? req.user.id : null;
    const filter = userId ? { $or: [{ user_id: userId }, { user_id: null }] } : {};
    const list = await col('notifications').find(filter, { projection: { _id: 0 } }).sort({ created_at: -1 }).limit(20).toArray();
    res.json({ success: true, data: list });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── Admin Management Panel ─────────────────────────────────────────────────

// Admin Analytics Overview
app.get('/api/admin/stats', authMiddleware, adminOnly, async (req, res) => {
  try {
    const [userCount, cropCount, listingCount, activeListings, txCount, disputeCount, allTx, latestPrices, allCrops] = await Promise.all([
      col('users').countDocuments(),
      col('crops').countDocuments(),
      col('listings').countDocuments(),
      col('listings').countDocuments({ status: 'open' }),
      col('transactions').countDocuments(),
      col('disputes').countDocuments(),
      col('transactions').find({}, { projection: { farmer_price: 1, quantity: 1 } }).toArray(),
      col('dam_prices').find({}, { projection: { _id: 0 } }).sort({ id: -1 }).limit(8).toArray(),
      col('crops').find({}, { projection: { _id: 0 } }).toArray()
    ]);

    const totalVolume = allTx.reduce((acc, t) => acc + ((t.farmer_price || 0) * (t.quantity || 0)), 0);
    const cropMap = new Map(allCrops.map(c => [c.id, c]));
    const priceAlerts = latestPrices.map(p => {
      const c = cropMap.get(p.crop_id) || {};
      return {
        name_bn: c.name_bn,
        icon: c.icon,
        wholesale: p.wholesale,
        retail: p.retail,
        trend: p.trend,
        market: p.market,
        date_bn: p.date_bn
      };
    });

    res.json({
      success: true,
      stats: {
        total_users: userCount,
        total_crops: cropCount,
        total_listings: listingCount,
        active_listings: activeListings,
        completed_transactions: txCount,
        total_volume_bdt: Math.round(totalVolume),
        active_disputes: disputeCount
      },
      recent_prices: priceAlerts
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin: Manage Users
app.get('/api/admin/users', authMiddleware, adminOnly, async (req, res) => {
  try {
    const users = await col('users')
      .find({}, { projection: { _id: 0, password_hash: 0 } })
      .sort({ created_at: -1 })
      .toArray();
    res.json({ success: true, data: users });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/admin/users/:id', authMiddleware, adminOnly, async (req, res) => {
  try {
    if (req.params.id === 'usr_admin') {
      return res.status(400).json({ success: false, error: 'সুপার অ্যাডমিন ডিলিট করা সম্ভব নয়' });
    }
    await col('users').deleteOne({ id: req.params.id });
    res.json({ success: true, message: 'ইউজার মুছে ফেলা হয়েছে' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin: Add / Update Crop Benchmark Prices
app.post('/api/admin/prices', authMiddleware, adminOnly, async (req, res) => {
  try {
    const { crop_id, wholesale, retail, date_bn, market, trend } = req.body;
    if (!crop_id || !wholesale || !retail) {
      return res.status(400).json({ success: false, error: 'ফসলের আইডি, পাইকারি ও খুচরা দর দিন' });
    }

    const nextId = await getNextId('dam_prices');
    await col('dam_prices').insertOne({
      id: nextId,
      crop_id: parseInt(crop_id, 10),
      wholesale: parseFloat(wholesale),
      retail: parseFloat(retail),
      date_bn: date_bn || '২০২৪-১১-১৭',
      date_en: new Date().toISOString().split('T')[0],
      market: market || 'কারওয়ান বাজার',
      trend: trend || 'stable',
      source: 'DAM (অ্যাডমিন আপডেট)',
      created_at: nowISO()
    });

    res.json({ success: true, message: 'সরকারি বাজার দর আপডেট সম্পন্ন হয়েছে!' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin: Add New Crop
app.post('/api/admin/crops', authMiddleware, adminOnly, async (req, res) => {
  try {
    const { name_bn, name_en, category, is_perishable, icon, unit, wholesale, retail } = req.body;
    if (!name_bn || !wholesale || !retail) {
      return res.status(400).json({ success: false, error: 'ফসলের নাম ও প্রাথমিক দর দিন' });
    }

    const cropId = await getNextId('crops');
    await col('crops').insertOne({
      id: cropId,
      name_bn,
      name_en: name_en || name_bn,
      category: category || 'সবজি',
      is_perishable: is_perishable ? 1 : 0,
      icon: icon || '🌿',
      unit: unit || 'কেজি',
      created_at: nowISO()
    });

    const priceId = await getNextId('dam_prices');
    await col('dam_prices').insertOne({
      id: priceId,
      crop_id: cropId,
      wholesale: parseFloat(wholesale),
      retail: parseFloat(retail),
      date_bn: '২০২৪-১১-১৭',
      date_en: '2024-11-17',
      market: 'কারওয়ান বাজার',
      trend: 'stable',
      source: 'DAM',
      created_at: nowISO()
    });

    res.json({ success: true, message: 'নতুন ফসল ও মূল্য তালিকায় সফলভাবে যোগ হয়েছে!' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── KPI & Global Analytics ─────────────────────────────────────────────────
app.get('/api/kpi', async (req, res) => {
  try {
    const [transactions, scores, listings, disputesCount, cropsCount] = await Promise.all([
      col('transactions').find({}, { projection: { escrow_step: 1, farmer_share_percent: 1 } }).toArray(),
      col('middleman_scores').find({}, { projection: { is_fair: 1, total_loss: 1 } }).toArray(),
      col('listings').find({}, { projection: { status: 1 } }).toArray(),
      col('disputes').countDocuments(),
      col('crops').countDocuments()
    ]);

    const completed = transactions.filter(t => t.escrow_step >= 4);
    const avg_farmer_share = completed.length
      ? completed.reduce((s, t) => s + (t.farmer_share_percent || 0), 0) / completed.length
      : 61.5;

    const total_underpayment = scores.filter(s => !s.is_fair)
      .reduce((s, m) => s + (m.total_loss || 0), 0);

    res.json({
      success: true,
      kpi: {
        avg_farmer_share_percent: parseFloat(avg_farmer_share.toFixed(1)),
        total_transactions: transactions.length,
        completed_transactions: completed.length,
        total_offers_checked: scores.length,
        fair_offers: scores.filter(s => s.is_fair).length,
        total_underpayment_identified: parseFloat(total_underpayment.toFixed(2)),
        total_listings: listings.length,
        open_listings: listings.filter(l => l.status === 'open').length,
        total_disputes: disputesCount,
        supported_crops: cropsCount
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Demo Data Seed
app.post('/api/demo-seed', async (req, res) => {
  try {
    await Promise.all([
      col('listings').deleteOne({ id: 'lst_demo_01' }),
      col('offers').deleteMany({ id: { $in: ['ofr_demo_01', 'ofr_demo_02'] } }),
      col('middleman_scores').deleteOne({ id: 'mms_demo_01' })
    ]);

    const listingId = 'lst_demo_01';
    const ts = nowISO();
    await col('listings').insertOne({
      id: listingId,
      user_id: 'usr_farmer',
      farmer_name: 'রহিম মিয়া',
      crop_id: 1,
      crop_name: 'টমেটো',
      quantity: 120,
      expected_price: 36,
      location: 'নরসিংদী বাজার',
      grade: 'A',
      status: 'open',
      created_at: ts
    });

    await col('offers').insertMany([
      {
        id: 'ofr_demo_01',
        listing_id: listingId,
        buyer_id: 'usr_buyer_bad',
        buyer_name: 'স্থানীয় ফড়িয়া / দালাল',
        buyer_phone: '01711111111',
        offer_price: 25,
        fair_price: 40.25,
        gap_percent: 37.89,
        is_fair: 0,
        status: 'pending',
        counter_price: null,
        created_at: ts
      },
      {
        id: 'ofr_demo_02',
        listing_id: listingId,
        buyer_id: 'usr_buyer',
        buyer_name: 'ঢাকা কারওয়ান বাজার আড়ত',
        buyer_phone: '01900000000',
        offer_price: 41,
        fair_price: 40.25,
        gap_percent: -1.86,
        is_fair: 1,
        status: 'pending',
        counter_price: null,
        created_at: ts
      }
    ]);

    await col('middleman_scores').insertOne({
      id: 'mms_demo_01',
      user_id: 'usr_farmer',
      crop_id: 1,
      crop_name: 'টমেটো',
      grade: 'A',
      fair_price: 40.25,
      offer_price: 25,
      quantity: 120,
      gap_percent: 37.89,
      total_loss: 1830.00,
      is_fair: 0,
      created_at: ts
    });

    res.json({ success: true, message: 'ডেমো ডেটা সফলভাবে লোড হয়েছে!' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Reset
app.post('/api/reset', async (req, res) => {
  try {
    await resetDB();
    res.json({ success: true, message: 'সব ডেটা সফলভাবে রিসেট হয়েছে' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Download full project zip
app.get('/api/download-zip', (req, res) => {
  const zipPath = path.join(__dirname, 'Bhorosha_AI_Updated.zip');
  res.download(zipPath, 'Bhorosha_AI_Updated.zip', (err) => {
    if (err && !res.headersSent) {
      res.status(404).json({ success: false, error: 'জিপ ফাইলটি পাওয়া যায়নি' });
    }
  });
});

// ─── Single Page Application Fallback ───────────────────────────────────────
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ─── Server Startup ─────────────────────────────────────────────────────────
async function startServer() {
  await initDB();
  app.listen(PORT, () => {
    console.log(`\n======================================================`);
    console.log(`🌾 ভরসা (Bhorsha) v2.0 Pro সার্ভার সফলভাবে চালু হয়েছে`);
    console.log(`🔗 লোকাল লিঙ্ক : http://localhost:${PORT}`);
    console.log(`📊 ডেটাবেস     : MongoDB`);
    console.log(`🛡️  অ্যাডমিন লগইন: 01700000000 (পাসওয়ার্ড: admin123)`);
    console.log(`👨‍🌾 কৃষক লগইন   : 01800000000 (পাসওয়ার্ড: farmer123)`);
    console.log(`🏪 ক্রেতা লগইন   : 01900000000 (পাসওয়ার্ড: buyer123)`);
    console.log(`======================================================\n`);
  });
}

startServer().catch(err => {
  console.error('সার্ভার রান করতে ব্যর্থ:', err);
  process.exit(1);
});
