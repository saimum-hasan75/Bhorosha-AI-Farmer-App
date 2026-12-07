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
const { initDB, queryAll, queryOne, runSQL, resetDB } = require('./database');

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
app.post('/api/auth/register', (req, res) => {
  try {
    const { name, phone, password, role, location } = req.body;
    if (!name || !phone || !password) {
      return res.status(400).json({ success: false, error: 'নাম, মোবাইল নম্বর ও পাসওয়ার্ড আবশ্যক' });
    }

    const cleanPhone = phone.trim();
    const existing = queryOne('SELECT id FROM users WHERE phone = ?', [cleanPhone]);
    if (existing) {
      return res.status(400).json({ success: false, error: 'এই মোবাইল নম্বরে ইতোমধ্যে অ্যাকাউন্ট রয়েছে' });
    }

    const userId = 'usr_' + uuidv4().substr(0, 10);
    const hash = bcrypt.hashSync(password, 8);
    const userRole = role === 'admin' ? 'farmer' : (role || 'farmer'); // Prevent self-register as admin
    const avatar = userRole === 'farmer' ? '👨‍🌾' : '🏪';

    runSQL(
      `INSERT INTO users (id, name, phone, password_hash, role, location, avatar, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))`,
      [userId, name.trim(), cleanPhone, hash, userRole, location || 'বাংলাদেশ', avatar]
    );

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
app.post('/api/auth/login', (req, res) => {
  try {
    const { phone, password } = req.body;
    if (!phone || !password) {
      return res.status(400).json({ success: false, error: 'মোবাইল নম্বর ও পাসওয়ার্ড দিন' });
    }

    const cleanPhone = phone.trim();
    const user = queryOne('SELECT * FROM users WHERE phone = ?', [cleanPhone]);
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
app.post('/api/auth/demo-login', (req, res) => {
  try {
    const role = req.body.role || 'farmer';
    let phone = '01800000000';
    if (role === 'admin') phone = '01700000000';
    if (role === 'buyer') phone = '01900000000';

    const user = queryOne('SELECT * FROM users WHERE phone = ?', [phone]);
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
app.get('/api/auth/me', authMiddleware, (req, res) => {
  const user = queryOne('SELECT id, name, phone, role, reputation_score, total_deals, location, avatar, created_at FROM users WHERE id = ?', [req.user.id]);
  if (!user) return res.status(404).json({ success: false, error: 'ইউজার পাওয়া যায়নি' });
  res.json({ success: true, user });
});

// ─── Crops & DAM Price Database ─────────────────────────────────────────────

// Get all available crops
app.get('/api/crops', (req, res) => {
  const crops = queryAll('SELECT * FROM crops ORDER BY name_bn ASC');
  res.json({ success: true, data: crops });
});

// Live Price Ticker (Wholesale & Retail for header marquee)
app.get('/api/prices/ticker', (req, res) => {
  const items = queryAll(`
    SELECT c.name_bn, c.icon, c.unit, p.wholesale, p.retail, p.trend, p.market
    FROM crops c
    JOIN dam_prices p ON c.id = p.crop_id
    GROUP BY c.id
    ORDER BY p.id DESC
    LIMIT 15
  `);
  res.json({ success: true, data: items });
});

// Get prices with filter & detailed breakdown
app.get('/api/prices', (req, res) => {
  const cropFilter = req.query.crop;
  let sql = `
    SELECT c.id as crop_id, c.name_bn, c.name_en, c.category, c.icon, c.is_perishable, c.unit,
           p.id as price_id, p.wholesale, p.retail, p.date_bn, p.market, p.trend, p.source
    FROM crops c
    JOIN dam_prices p ON c.id = p.crop_id
  `;
  const params = [];
  if (cropFilter) {
    sql += ` WHERE c.name_bn LIKE ? OR c.name_en LIKE ? `;
    params.push(`%${cropFilter}%`, `%${cropFilter}%`);
  }
  sql += ` GROUP BY c.id ORDER BY c.category, c.name_bn ASC`;

  const prices = queryAll(sql, params);
  res.json({ success: true, count: prices.length, data: prices });
});

// Instant Search Crop & Auto-match Price
app.get('/api/prices/search', (req, res) => {
  const query = (req.query.q || '').trim();
  if (!query) {
    return res.json({ success: true, data: [] });
  }

  const results = queryAll(`
    SELECT c.id as crop_id, c.name_bn, c.name_en, c.category, c.icon, c.is_perishable, c.unit,
           p.wholesale, p.retail, p.date_bn, p.trend, p.market, p.source,
           ROUND((p.retail - p.wholesale) / p.wholesale * 100, 1) as spread_percent
    FROM crops c
    JOIN dam_prices p ON c.id = p.crop_id
    WHERE c.name_bn LIKE ? OR c.name_en LIKE ? OR c.category LIKE ?
    GROUP BY c.id
    ORDER BY c.name_bn ASC
    LIMIT 10
  `, [`%${query}%`, `%${query}%`, `%${query}%`]);

  res.json({ success: true, query, data: results });
});

// Price Compare between Wholesale & Retail with Grade Adjustments
app.get('/api/prices/compare/:cropId', (req, res) => {
  const crop = queryOne(`
    SELECT c.*, p.wholesale, p.retail, p.trend, p.date_bn, p.market
    FROM crops c
    JOIN dam_prices p ON c.id = p.crop_id
    WHERE c.id = ?
    ORDER BY p.id DESC LIMIT 1
  `, [req.params.cropId]);

  if (!crop) return res.status(404).json({ success: false, error: 'ফসল পাওয়া যায়নি' });

  // Grade adjustment calculations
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
});

// ─── Crop Grading (AI Vision Results Saved) ─────────────────────────────────
app.post('/api/grades', optionalAuth, (req, res) => {
  try {
    const { crop_id, crop_name, grade, confidence, reasons, fair_price, grade_adjusted_price } = req.body;
    const id = 'grd_' + uuidv4().substr(0, 10);
    const userId = req.user ? req.user.id : 'guest_farmer';

    runSQL(
      `INSERT INTO crop_grades (id, user_id, crop_id, crop_name, grade, confidence, reasons, fair_price, grade_adjusted_price, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`,
      [id, userId, crop_id || 1, crop_name || 'টমেটো', grade, confidence, JSON.stringify(reasons || []), fair_price || 35, grade_adjusted_price || 40.25]
    );

    res.json({ success: true, id, message: 'গ্রেডিং ফলাফল সংরক্ষিত হয়েছে' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/grades', (req, res) => {
  const grades = queryAll('SELECT * FROM crop_grades ORDER BY created_at DESC LIMIT 25');
  res.json({ success: true, data: grades });
});

// ─── Disputes ───────────────────────────────────────────────────────────────
app.post('/api/disputes', optionalAuth, (req, res) => {
  try {
    const { grade_id, crop_name, reason } = req.body;
    const id = 'dsp_' + uuidv4().substr(0, 10);
    const userId = req.user ? req.user.id : 'guest_farmer';
    const userName = req.user ? req.user.name : 'বেনামী কৃষক';

    runSQL(
      `INSERT INTO disputes (id, grade_id, user_id, user_name, crop_name, reason, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'open', datetime('now'))`,
      [id, grade_id || '', userId, userName, crop_name || 'টমেটো', reason || 'AI গ্রেড নিয়ে আপত্তি']
    );

    res.json({ success: true, id, message: 'আপত্তি নথিভুক্ত হয়েছে! অ্যাডমিন প্যানেল পর্যালোচনা করবে।' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/disputes', (req, res) => {
  const disputes = queryAll('SELECT * FROM disputes ORDER BY created_at DESC');
  res.json({ success: true, data: disputes });
});

// ─── Middleman Score Engine (দালাল ধরা স্কোর) ────────────────────────────────
app.post('/api/middleman-score', optionalAuth, (req, res) => {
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

    runSQL(
      `INSERT INTO middleman_scores (id, user_id, crop_id, crop_name, grade, fair_price, offer_price, quantity, gap_percent, total_loss, is_fair, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`,
      [id, userId, crop_id || 1, crop_name || 'টমেটো', grade || 'A', fair, offer, qty, gap_percent, total_loss, is_fair ? 1 : 0]
    );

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

app.post('/api/weather', (req, res) => {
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
    runSQL(
      `INSERT INTO weather_settings (id, day1_prob, day2_prob, day3_prob, is_perishable, alert_triggered, created_at)
       VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`,
      [id, days[0].probability, days[1].probability, days[2].probability, is_perishable ? 1 : 0, alert ? 1 : 0]
    );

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
app.get('/api/listings', (req, res) => {
  try {
    const status = req.query.status || 'open';
    let sql = `SELECT l.*, u.phone AS farmer_phone FROM listings l LEFT JOIN users u ON l.user_id = u.id`;
    const params = [];

    if (status !== 'all') {
      sql += ` WHERE l.status = ?`;
      params.push(status);
    }
    sql += ` ORDER BY l.created_at DESC`;

    const listings = queryAll(sql, params);
    const withOffers = listings.map(l => ({
      ...l,
      offers: queryAll('SELECT * FROM offers WHERE listing_id = ? ORDER BY created_at DESC', [l.id])
    }));

    res.json({ success: true, count: withOffers.length, data: withOffers });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/listings', optionalAuth, (req, res) => {
  try {
    const { crop_id, crop_name, quantity, expected_price, location, grade } = req.body;
    if (!crop_name || !quantity || !expected_price) {
      return res.status(400).json({ success: false, error: 'ফসলের নাম, পরিমাণ এবং প্রত্যাশিত দর দিন' });
    }

    const id = 'lst_' + uuidv4().substr(0, 10);
    const farmerName = req.user ? req.user.name : (req.body.farmer_name || 'স্থানীয় কৃষক');
    const userId = req.user ? req.user.id : 'guest_farmer';

    runSQL(
      `INSERT INTO listings (id, user_id, farmer_name, crop_id, crop_name, quantity, expected_price, location, grade, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', datetime('now'))`,
      [id, userId, farmerName, crop_id || 1, crop_name, parseFloat(quantity), parseFloat(expected_price), location || 'নিকটস্থ আড়ত', grade || 'A']
    );

    const saved = queryOne('SELECT * FROM listings WHERE id = ?', [id]);
    res.json({ success: true, message: 'সফলভাবে নতুন ফসলের তালিকা যুক্ত হয়েছে!', data: saved });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── Direct Home Fresh Vegetable Pre-Orders (বাসা-বাড়ির জন্য ফ্রেশ সবজি অর্ডার) ──
app.get('/api/home-orders', (req, res) => {
  try {
    const phone = (req.query.phone || '').trim();
    let rows;
    if (phone) {
      rows = queryAll('SELECT * FROM home_orders WHERE buyer_phone = ? ORDER BY created_at DESC', [phone]);
    } else {
      rows = queryAll('SELECT * FROM home_orders ORDER BY created_at DESC LIMIT 50');
    }
    res.json({ success: true, count: rows.length, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/home-orders', optionalAuth, (req, res) => {
  try {
    const { listing_id, buyer_name, buyer_phone, quantity_kg, delivery_address, delivery_date, note } = req.body;
    const qty = parseFloat(quantity_kg);
    if (!listing_id || !buyer_name || !buyer_phone || !delivery_address || !qty || qty <= 0) {
      return res.status(400).json({
        success: false,
        error: 'নাম, মোবাইল নম্বর, ডেলিভারি ঠিকানা এবং সঠিক পরিমাণ (কেজি) দিন'
      });
    }

    const listing = queryOne(
      `SELECT l.*, u.phone AS farmer_phone FROM listings l LEFT JOIN users u ON l.user_id = u.id WHERE l.id = ?`,
      [listing_id]
    );
    if (!listing) {
      return res.status(404).json({ success: false, error: 'ফসলের তালিকাটি পাওয়া যায়নি' });
    }

    const unitPrice = parseFloat(listing.expected_price) || 0;
    const totalPrice = parseFloat((unitPrice * qty).toFixed(2));
    const id = 'ord_' + uuidv4().substr(0, 10);

    runSQL(
      `INSERT INTO home_orders (id, listing_id, crop_name, farmer_name, farmer_phone, buyer_name, buyer_phone, quantity_kg, unit_price, total_price, delivery_address, delivery_date, note, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', datetime('now'))`,
      [
        id,
        listing_id,
        listing.crop_name,
        listing.farmer_name || 'স্থানীয় কৃষক',
        listing.farmer_phone || null,
        buyer_name.trim(),
        buyer_phone.trim(),
        qty,
        unitPrice,
        totalPrice,
        delivery_address.trim(),
        delivery_date || '',
        (note || '').trim()
      ]
    );

    const saved = queryOne('SELECT * FROM home_orders WHERE id = ?', [id]);
    res.json({
      success: true,
      message: `🌾 আপনার ${qty} কেজি ${listing.crop_name} অর্ডার সফলভাবে কৃষকের কাছে পাঠানো হয়েছে!`,
      data: saved
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.patch('/api/home-orders/:id', optionalAuth, (req, res) => {
  try {
    const { status } = req.body;
    if (!['pending', 'confirmed', 'delivered', 'cancelled'].includes(status)) {
      return res.status(400).json({ success: false, error: 'অবৈধ স্ট্যাটাস' });
    }
    runSQL('UPDATE home_orders SET status = ? WHERE id = ?', [status, req.params.id]);
    const updated = queryOne('SELECT * FROM home_orders WHERE id = ?', [req.params.id]);
    res.json({ success: true, data: updated });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── Marketplace: Buyer Offers ──────────────────────────────────────────────
app.post('/api/offers', optionalAuth, (req, res) => {
  try {
    const { listing_id, offer_price, buyer_name, buyer_phone } = req.body;
    if (!listing_id || !offer_price) {
      return res.status(400).json({ success: false, error: 'তালিকা আইডি ও অফারের মূল্য আবশ্যক' });
    }

    const listing = queryOne('SELECT * FROM listings WHERE id = ?', [listing_id]);
    if (!listing) return res.status(404).json({ success: false, error: 'তালিকা পাওয়া যায়নি' });

    // Lookup crop wholesale price from DAM
    const cropPrice = queryOne(`
      SELECT p.wholesale FROM dam_prices p
      JOIN crops c ON c.id = p.crop_id
      WHERE c.name_bn = ? OR c.id = ?
      ORDER BY p.id DESC LIMIT 1
    `, [listing.crop_name, listing.crop_id]);

    const basePrice = cropPrice ? cropPrice.wholesale : listing.expected_price;
    const gradeMult = listing.grade === 'A' ? 1.15 : (listing.grade === 'C' ? 0.85 : 1.0);
    const fairPrice = parseFloat((basePrice * gradeMult).toFixed(2));

    const offer = parseFloat(offer_price);
    const gap_percent = ((fairPrice - offer) / fairPrice) * 100;
    const is_fair = offer >= fairPrice;

    const id = 'ofr_' + uuidv4().substr(0, 10);
    const buyerId = req.user ? req.user.id : 'guest_buyer';
    const bName = req.user ? req.user.name : (buyer_name || 'পাইকারি ক্রেতা');

    runSQL(
      `INSERT INTO offers (id, listing_id, buyer_id, buyer_name, buyer_phone, offer_price, fair_price, gap_percent, is_fair, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', datetime('now'))`,
      [id, listing_id, buyerId, bName, buyer_phone || '', offer, fairPrice, gap_percent, is_fair ? 1 : 0]
    );

    // Notify farmer
    if (listing.user_id) {
      runSQL(
        `INSERT INTO notifications (id, user_id, title, message, type, created_at)
         VALUES (?, ?, 'নতুন অফার এসেছে!', ?, 'info', datetime('now'))`,
        [uuidv4(), listing.user_id, `${bName} আপনার ${listing.crop_name} (${listing.quantity} কেজি) এর জন্য ৳${offer}/কেজি অফার করেছেন।`]
      );
    }

    const saved = queryOne('SELECT * FROM offers WHERE id = ?', [id]);
    res.json({ success: true, message: 'আপনার অফার কৃষকের কাছে পাঠানো হয়েছে!', data: saved });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Update Offer (Accept, Decline, Counter)
app.patch('/api/offers/:id', optionalAuth, (req, res) => {
  try {
    const { status, counter_price } = req.body;
    const offer = queryOne('SELECT * FROM offers WHERE id = ?', [req.params.id]);
    if (!offer) return res.status(404).json({ success: false, error: 'অফার পাওয়া যায়নি' });

    if (counter_price) {
      runSQL('UPDATE offers SET status = ?, counter_price = ? WHERE id = ?', [status || 'countered', parseFloat(counter_price), req.params.id]);
    } else {
      runSQL('UPDATE offers SET status = ? WHERE id = ?', [status, req.params.id]);
    }

    // If accepted -> automatically initialize Escrow Transaction
    if (status === 'accepted') {
      runSQL('UPDATE listings SET status = ? WHERE id = ?', ['accepted', offer.listing_id]);
      const listing = queryOne('SELECT * FROM listings WHERE id = ?', [offer.listing_id]);
      if (listing) {
        const txId = 'tx_' + uuidv4().substr(0, 10);
        const finalPrice = offer.counter_price || offer.offer_price;
        const intermediaryPrice = parseFloat((finalPrice * 1.30).toFixed(2));
        const consumerPrice = parseFloat((intermediaryPrice * 1.25).toFixed(2));
        const farmerShare = parseFloat(((finalPrice / consumerPrice) * 100).toFixed(2));
        const txHash = 'TX-BN-' + Math.random().toString(36).substr(2, 9).toUpperCase();

        runSQL(
          `INSERT INTO transactions (id, listing_id, offer_id, farmer_id, farmer_name, buyer_id, buyer_name,
            crop_name, quantity, farmer_price, intermediary_price, consumer_price, farmer_share_percent,
            fair_price, escrow_step, escrow_log, tx_hash, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, datetime('now'), datetime('now'))`,
          [
            txId, listing.id, offer.id, listing.user_id, listing.farmer_name, offer.buyer_id, offer.buyer_name,
            listing.crop_name, listing.quantity, finalPrice, intermediaryPrice, consumerPrice, farmerShare,
            offer.fair_price || finalPrice,
            JSON.stringify([{ step: 1, label: 'টাকা এসক্রোতে জমা', hash: txHash, timestamp: new Date().toLocaleString('bn-BD') }]),
            txHash
          ]
        );
      }
    }

    res.json({ success: true, message: `অফার স্ট্যাটাস: ${status} সফল হয়েছে` });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── Transactions & Escrow Pipeline ─────────────────────────────────────────
app.get('/api/transactions', (req, res) => {
  const transactions = queryAll('SELECT * FROM transactions ORDER BY created_at DESC');
  res.json({ success: true, count: transactions.length, data: transactions });
});

app.get('/api/transactions/:id', (req, res) => {
  const tx = queryOne('SELECT * FROM transactions WHERE id = ?', [req.params.id]);
  if (!tx) return res.status(404).json({ success: false, error: 'লেনদেন পাওয়া যায়নি' });
  try {
    tx.escrow_log = JSON.parse(tx.escrow_log || '[]');
  } catch (e) {
    tx.escrow_log = [];
  }
  res.json({ success: true, data: tx });
});

// Advance Escrow Step
app.patch('/api/transactions/:id/escrow', (req, res) => {
  try {
    const { step } = req.body;
    const tx = queryOne('SELECT * FROM transactions WHERE id = ?', [req.params.id]);
    if (!tx) return res.status(404).json({ success: false, error: 'লেনদেন পাওয়া যায়নি' });

    let log = [];
    try { log = JSON.parse(tx.escrow_log || '[]'); } catch (e) { log = []; }

    const stepLabels = ['টাকা এসক্রোতে জমা', 'ফসল পরিবহন/রওয়ানা', 'ক্রেতা ফসল বুঝে পেয়েছেন', 'কৃষকের অ্যাকাউন্টে টাকা ছাড় সম্পন্ন'];
    const currentStepLabel = stepLabels[step - 1] || 'ধাপ সম্পন্ন';
    const hash = 'BK-' + Math.random().toString(36).substr(2, 8).toUpperCase();
    const timestamp = new Date().toLocaleString('bn-BD', { timeZone: 'Asia/Dhaka' });

    log.push({ step, label: currentStepLabel, hash, timestamp });

    runSQL(
      `UPDATE transactions
       SET escrow_step = ?, escrow_log = ?, updated_at = datetime('now')
       WHERE id = ?`,
      [step, JSON.stringify(log), req.params.id]
    );

    // If step 4 (Funds Released) -> Increase Farmer & Buyer reputation
    if (step >= 4) {
      if (tx.farmer_id) runSQL('UPDATE users SET reputation_score = reputation_score + 2, total_deals = total_deals + 1 WHERE id = ?', [tx.farmer_id]);
      if (tx.buyer_id) runSQL('UPDATE users SET reputation_score = reputation_score + 2, total_deals = total_deals + 1 WHERE id = ?', [tx.buyer_id]);
      runSQL('UPDATE listings SET status = ? WHERE id = ?', ['completed', tx.listing_id]);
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
app.get('/api/notifications', optionalAuth, (req, res) => {
  const userId = req.user ? req.user.id : null;
  let sql = 'SELECT * FROM notifications';
  const params = [];
  if (userId) {
    sql += ' WHERE user_id = ? OR user_id IS NULL';
    params.push(userId);
  }
  sql += ' ORDER BY created_at DESC LIMIT 20';
  const list = queryAll(sql, params);
  res.json({ success: true, data: list });
});

// ─── Admin Management Panel ─────────────────────────────────────────────────

// Admin Analytics Overview
app.get('/api/admin/stats', authMiddleware, adminOnly, (req, res) => {
  try {
    const userCount = queryOne('SELECT COUNT(*) as c FROM users').c;
    const cropCount = queryOne('SELECT COUNT(*) as c FROM crops').c;
    const listingCount = queryOne('SELECT COUNT(*) as c FROM listings').c;
    const activeListings = queryOne("SELECT COUNT(*) as c FROM listings WHERE status = 'open'").c;
    const txCount = queryOne('SELECT COUNT(*) as c FROM transactions').c;
    const disputeCount = queryOne('SELECT COUNT(*) as c FROM disputes').c;

    const totalVolume = queryAll('SELECT farmer_price, quantity FROM transactions')
      .reduce((acc, t) => acc + (t.farmer_price * t.quantity), 0);

    const priceAlerts = queryAll(`
      SELECT c.name_bn, c.icon, p.wholesale, p.retail, p.trend, p.market, p.date_bn
      FROM crops c
      JOIN dam_prices p ON c.id = p.crop_id
      ORDER BY p.id DESC
      LIMIT 8
    `);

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
app.get('/api/admin/users', authMiddleware, adminOnly, (req, res) => {
  const users = queryAll('SELECT id, name, phone, role, reputation_score, total_deals, location, created_at FROM users ORDER BY created_at DESC');
  res.json({ success: true, data: users });
});

app.delete('/api/admin/users/:id', authMiddleware, adminOnly, (req, res) => {
  if (req.params.id === 'usr_admin') {
    return res.status(400).json({ success: false, error: 'সুপার অ্যাডমিন ডিলিট করা সম্ভব নয়' });
  }
  runSQL('DELETE FROM users WHERE id = ?', [req.params.id]);
  res.json({ success: true, message: 'ইউজার মুছে ফেলা হয়েছে' });
});

// Admin: Add / Update Crop Benchmark Prices
app.post('/api/admin/prices', authMiddleware, adminOnly, (req, res) => {
  try {
    const { crop_id, wholesale, retail, date_bn, market, trend } = req.body;
    if (!crop_id || !wholesale || !retail) {
      return res.status(400).json({ success: false, error: 'ফসলের আইডি, পাইকারি ও খুচরা দর দিন' });
    }

    runSQL(
      `INSERT INTO dam_prices (crop_id, wholesale, retail, date_bn, date_en, market, trend, source, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'DAM (অ্যাডমিন আপডেট)', datetime('now'))`,
      [
        parseInt(crop_id),
        parseFloat(wholesale),
        parseFloat(retail),
        date_bn || '২০২৪-১১-১৭',
        new Date().toISOString().split('T')[0],
        market || 'কারওয়ান বাজার',
        trend || 'stable'
      ]
    );

    res.json({ success: true, message: 'সরকারি বাজার দর আপডেট সম্পন্ন হয়েছে!' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin: Add New Crop
app.post('/api/admin/crops', authMiddleware, adminOnly, (req, res) => {
  try {
    const { name_bn, name_en, category, is_perishable, icon, unit, wholesale, retail } = req.body;
    if (!name_bn || !wholesale || !retail) {
      return res.status(400).json({ success: false, error: 'ফসলের নাম ও প্রাথমিক দর দিন' });
    }

    runSQL(
      `INSERT INTO crops (name_bn, name_en, category, is_perishable, icon, unit, created_at)
       VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`,
      [name_bn, name_en || name_bn, category || 'সবজি', is_perishable ? 1 : 0, icon || '🌿', unit || 'কেজি']
    );

    const newCrop = queryOne('SELECT id FROM crops WHERE name_bn = ? ORDER BY id DESC LIMIT 1', [name_bn]);
    if (newCrop) {
      runSQL(
        `INSERT INTO dam_prices (crop_id, wholesale, retail, date_bn, date_en, market, trend, source)
         VALUES (?, ?, ?, '২০২৪-১১-১৭', '2024-11-17', 'কারওয়ান বাজার', 'stable', 'DAM')`,
        [newCrop.id, parseFloat(wholesale), parseFloat(retail)]
      );
    }

    res.json({ success: true, message: 'নতুন ফসল ও মূল্য তালিকায় সফলভাবে যোগ হয়েছে!' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── KPI & Global Analytics ─────────────────────────────────────────────────
app.get('/api/kpi', (req, res) => {
  try {
    const transactions = queryAll('SELECT * FROM transactions');
    const scores = queryAll('SELECT * FROM middleman_scores');
    const listings = queryAll('SELECT * FROM listings');
    const disputes = queryAll('SELECT * FROM disputes');

    const completed = transactions.filter(t => t.escrow_step >= 4);
    const avg_farmer_share = completed.length
      ? completed.reduce((s, t) => s + (t.farmer_share_percent || 0), 0) / completed.length
      : 61.5; // Benchmark default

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
        total_disputes: disputes.length,
        supported_crops: queryOne('SELECT COUNT(*) as c FROM crops').c
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Demo Data Seed
app.post('/api/demo-seed', (req, res) => {
  try {
    // Delete existing demo records if present to avoid unique constraint collision
    runSQL("DELETE FROM listings WHERE id = 'lst_demo_01'");
    runSQL("DELETE FROM offers WHERE id IN ('ofr_demo_01', 'ofr_demo_02')");
    runSQL("DELETE FROM middleman_scores WHERE id = 'mms_demo_01'");

    // 1. Seed demo listing
    const listingId = 'lst_demo_01';
    runSQL(
      `INSERT INTO listings (id, user_id, farmer_name, crop_id, crop_name, quantity, expected_price, location, grade, status, created_at)
       VALUES (?, 'usr_farmer', 'রহিম মিয়া', 1, 'টমেটো', 120, 36, 'নরসিংদী বাজার', 'A', 'open', datetime('now'))`,
      [listingId]
    );

    // 2. Seed 2 offers (one unfair, one fair)
    runSQL(
      `INSERT INTO offers (id, listing_id, buyer_id, buyer_name, buyer_phone, offer_price, fair_price, gap_percent, is_fair, status, created_at)
       VALUES (?, ?, 'usr_buyer_bad', 'স্থানীয় ফড়িয়া / দালাল', '01711111111', 25, 40.25, 37.89, 0, 'pending', datetime('now'))`,
      ['ofr_demo_01', listingId]
    );

    runSQL(
      `INSERT INTO offers (id, listing_id, buyer_id, buyer_name, buyer_phone, offer_price, fair_price, gap_percent, is_fair, status, created_at)
       VALUES (?, ?, 'usr_buyer', 'ঢাকা কারওয়ান বাজার আড়ত', '01900000000', 41, 40.25, -1.86, 1, 'pending', datetime('now'))`,
      ['ofr_demo_02', listingId]
    );

    // 3. Seed middleman calculation
    runSQL(
      `INSERT INTO middleman_scores (id, user_id, crop_id, crop_name, grade, fair_price, offer_price, quantity, gap_percent, total_loss, is_fair, created_at)
       VALUES ('mms_demo_01', 'usr_farmer', 1, 'টমেটো', 'A', 40.25, 25, 120, 37.89, 1830.00, 0, datetime('now'))`
    );

    res.json({ success: true, message: 'ডেমো ডেটা সফলভাবে লোড হয়েছে!' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Reset
app.post('/api/reset', (req, res) => {
  resetDB();
  res.json({ success: true, message: 'সব ডেটা সফলভাবে রিসেট হয়েছে' });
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
    console.log(`📊 ডেটাবেস     : SQLite (sql.js) - bhorsha.db`);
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
