/**
 * Bhorsha (ভরসা) Database Module
 * MongoDB via official mongodb driver
 * Collections: users, crops, dam_prices, crop_grades, disputes,
 *              middleman_scores, weather_settings, listings, offers,
 *              transactions, notifications, home_orders
 */

const { MongoClient } = require('mongodb');
const bcrypt = require('bcryptjs');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/bhorsha';
let client = null;
let db = null;

// Initial 25+ real-world crops with current DAM market benchmarks (BDT)
const SEED_CROPS = [
  { name_bn: 'টমেটো', name_en: 'Tomato', category: 'সবজি', is_perishable: 1, icon: '🍅', wholesale: 35, retail: 55, trend: 'up' },
  { name_bn: 'গোল আলু', name_en: 'Potato', category: 'সবজি', is_perishable: 0, icon: '🥔', wholesale: 28, retail: 40, trend: 'stable' },
  { name_bn: 'দেশি পেঁয়াজ', name_en: 'Onion (Local)', category: 'মসলা', is_perishable: 0, icon: '🧅', wholesale: 65, retail: 85, trend: 'down' },
  { name_bn: 'আমদানি পেঁয়াজ', name_en: 'Onion (Imported)', category: 'মসলা', is_perishable: 0, icon: '🧅', wholesale: 55, retail: 75, trend: 'down' },
  { name_bn: 'রসুন (দেশি)', name_en: 'Garlic (Local)', category: 'মসলা', is_perishable: 0, icon: '🧄', wholesale: 160, retail: 210, trend: 'up' },
  { name_bn: 'কাঁচা মরিচ', name_en: 'Green Chili', category: 'মসলা', is_perishable: 1, icon: '🌶️', wholesale: 90, retail: 140, trend: 'up' },
  { name_bn: 'বেগুন (গোল)', name_en: 'Eggplant (Round)', category: 'সবজি', is_perishable: 1, icon: '🍆', wholesale: 42, retail: 65, trend: 'stable' },
  { name_bn: 'বেগুন (লম্বা)', name_en: 'Eggplant (Long)', category: 'সবজি', is_perishable: 1, icon: '🍆', wholesale: 38, retail: 60, trend: 'stable' },
  { name_bn: 'শসা', name_en: 'Cucumber', category: 'সবজি', is_perishable: 1, icon: '🥒', wholesale: 32, retail: 50, trend: 'down' },
  { name_bn: 'করলা', name_en: 'Bitter Gourd', category: 'সবজি', is_perishable: 1, icon: '🥒', wholesale: 48, retail: 75, trend: 'up' },
  { name_bn: 'পটল', name_en: 'Pointed Gourd', category: 'সবজি', is_perishable: 1, icon: '🥬', wholesale: 36, retail: 55, trend: 'stable' },
  { name_bn: 'লাউ (প্রতি পিস)', name_en: 'Bottle Gourd', category: 'সবজি', is_perishable: 1, icon: '🫑', wholesale: 40, retail: 65, trend: 'down' },
  { name_bn: 'ফুলকপি (প্রতি পিস)', name_en: 'Cauliflower', category: 'সবজি', is_perishable: 1, icon: '🥦', wholesale: 25, retail: 45, trend: 'up' },
  { name_bn: 'বাঁধাকপি (প্রতি পিস)', name_en: 'Cabbage', category: 'সবজি', is_perishable: 1, icon: '🥬', wholesale: 22, retail: 40, trend: 'stable' },
  { name_bn: 'গাজর', name_en: 'Carrot', category: 'সবজি', is_perishable: 0, icon: '🥕', wholesale: 50, retail: 75, trend: 'stable' },
  { name_bn: 'কাঁচা পেঁপে', name_en: 'Green Papaya', category: 'সবজি', is_perishable: 1, icon: '🍈', wholesale: 24, retail: 40, trend: 'down' },
  { name_bn: 'মিষ্টি কুমড়া', name_en: 'Sweet Pumpkin', category: 'সবজি', is_perishable: 0, icon: '🎃', wholesale: 26, retail: 45, trend: 'stable' },
  { name_bn: 'ঢেঁড়স', name_en: 'Okra (Ladyfinger)', category: 'সবজি', is_perishable: 1, icon: '🫛', wholesale: 38, retail: 60, trend: 'up' },
  { name_bn: 'মুলা', name_en: 'Radish', category: 'সবজি', is_perishable: 1, icon: '🥕', wholesale: 20, retail: 35, trend: 'down' },
  { name_bn: 'লাল শাক (আঁটি)', name_en: 'Red Amaranth', category: 'শাকসবজি', is_perishable: 1, icon: '🥬', wholesale: 12, retail: 25, trend: 'up' },
  { name_bn: 'পালং শাক (আঁটি)', name_en: 'Spinach', category: 'শাকসবজি', is_perishable: 1, icon: '🥬', wholesale: 15, retail: 30, trend: 'stable' },
  { name_bn: 'ধান (ব্রি-২৮)', name_en: 'Paddy (BR-28)', category: 'শস্য', is_perishable: 0, icon: '🌾', wholesale: 32, retail: 42, trend: 'stable' },
  { name_bn: 'ধান (মিনিকেট)', name_en: 'Paddy (Miniket)', category: 'শস্য', is_perishable: 0, icon: '🌾', wholesale: 38, retail: 48, trend: 'up' },
  { name_bn: 'কলা (সবরি, ডজন)', name_en: 'Banana (Sabri)', category: 'ফল', is_perishable: 1, icon: '🍌', wholesale: 75, retail: 120, trend: 'stable' },
  { name_bn: 'লেবু (প্রতি হালি)', name_en: 'Lemon (4 pcs)', category: 'ফল', is_perishable: 1, icon: '🍋', wholesale: 20, retail: 35, trend: 'up' }
];

function nowISO() {
  return new Date().toISOString().replace('T', ' ').slice(0, 19);
}

function col(name) {
  if (!db) throw new Error('MongoDB এখনও কানেক্ট হয়নি');
  return db.collection(name);
}

async function getNextId(collectionName) {
  const last = await col(collectionName).find({}, { projection: { id: 1 } }).sort({ id: -1 }).limit(1).toArray();
  const maxId = last.length && typeof last[0].id === 'number' ? last[0].id : 0;
  return maxId + 1;
}

async function initDB() {
  client = new MongoClient(MONGODB_URI, { serverSelectionTimeoutMS: 8000 });
  await client.connect();
  db = client.db();
  console.log(`✅ MongoDB সফলভাবে কানেক্ট হয়েছে: ${db.databaseName}`);

  await col('users').createIndex({ phone: 1 }, { unique: true });
  await col('users').createIndex({ id: 1 }, { unique: true });
  await col('crops').createIndex({ id: 1 }, { unique: true });

  await seedDefaultUsers();
  await seedCropsAndPrices();
  return db;
}

async function seedDefaultUsers() {
  const adminCheck = await col('users').findOne({ phone: '01700000000' });
  if (!adminCheck) {
    const adminPass = bcrypt.hashSync('admin123', 8);
    const farmerPass = bcrypt.hashSync('farmer123', 8);
    const buyerPass = bcrypt.hashSync('buyer123', 8);
    const created = nowISO();

    await col('users').insertMany([
      {
        id: 'usr_admin',
        name: 'সিস্টেম অ্যাডমিন',
        phone: '01700000000',
        password_hash: adminPass,
        role: 'admin',
        reputation_score: 100,
        total_deals: 0,
        location: 'ঢাকা হেডকোয়ার্টার্স',
        avatar: '🛡️',
        created_at: created
      },
      {
        id: 'usr_farmer',
        name: 'রহিম মিয়া (কৃষক)',
        phone: '01800000000',
        password_hash: farmerPass,
        role: 'farmer',
        reputation_score: 98,
        total_deals: 0,
        location: 'নরসিংদী সদর',
        avatar: '👨‍🌾',
        created_at: created
      },
      {
        id: 'usr_buyer',
        name: 'ঢাকা পাইকারি আড়ত (করিম)',
        phone: '01900000000',
        password_hash: buyerPass,
        role: 'buyer',
        reputation_score: 95,
        total_deals: 0,
        location: 'কারওয়ান বাজার, ঢাকা',
        avatar: '🏪',
        created_at: created
      }
    ]);
    console.log('✅ ডিফল্ট অ্যাডমিন এবং ডেমো ইউজার তৈরি সম্পন্ন হয়েছে');
  }
}

async function seedCropsAndPrices() {
  const cropCount = await col('crops').countDocuments();
  if (cropCount === 0) {
    console.log('🌱 ২৫+ ফসলের পাইকারি ও খুচরা তথ্য MongoDB-তে সিড করা হচ্ছে...');
    const created = nowISO();
    const cropDocs = [];
    const priceDocs = [];
    SEED_CROPS.forEach((crop, idx) => {
      const id = idx + 1;
      cropDocs.push({
        id,
        name_bn: crop.name_bn,
        name_en: crop.name_en,
        category: crop.category,
        is_perishable: crop.is_perishable,
        icon: crop.icon,
        unit: 'কেজি',
        created_at: created
      });
      priceDocs.push({
        id,
        crop_id: id,
        wholesale: crop.wholesale,
        retail: crop.retail,
        date_bn: '২০২৪-১১-১৭',
        date_en: '2024-11-17',
        market: 'কারওয়ান বাজার ও শ্যামবাজার',
        trend: crop.trend,
        source: 'DAM (কৃষি বিপণন অধিদপ্তর)',
        created_at: created
      });
    });
    await col('crops').insertMany(cropDocs);
    await col('dam_prices').insertMany(priceDocs);
    console.log('✅ ২৫+ ফসলের বাজার দর সিড সম্পন্ন হয়েছে');
  }
}

async function resetDB() {
  await Promise.all([
    col('crop_grades').deleteMany({}),
    col('middleman_scores').deleteMany({}),
    col('disputes').deleteMany({}),
    col('offers').deleteMany({}),
    col('listings').deleteMany({}),
    col('transactions').deleteMany({}),
    col('weather_settings').deleteMany({}),
    col('notifications').deleteMany({}),
    col('home_orders').deleteMany({})
  ]);
}

module.exports = {
  initDB,
  col,
  resetDB,
  getNextId,
  nowISO,
  SEED_CROPS
};
