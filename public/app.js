/**
 * Bhorsha (ভরসা) v2.0 Pro - Frontend Application Logic
 * Pure Vanilla JavaScript (Modular, Clean, High-Performance)
 * Features: JWT Auth, Admin Dashboard, 25+ Crop Pricing & Auto-Match,
 *           Claude Vision AI Grading, Middleman Detector, Escrow & QR
 */

// ─── GLOBAL APPLICATION STATE ───────────────────────────────────────────────
const AppState = {
  currentUser: null,
  token: localStorage.getItem('bhorsha_token') || null,
  crops: [],
  prices: [],
  selectedCropForGrading: null,
  selectedCropForMM: null,
  uploadedImageBase64: null,
  currentGradingResult: null,
  activeEscrowTxId: null,
  activeEscrowTx: null,
  weatherSettings: { day1: 70, day2: 45, day3: 30, is_perishable: true }
};

// ─── INITIALIZATION ON DOM LOAD ─────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  loadSavedSettings();
  await checkUserSession();
  await loadPriceTicker();
  await loadCropsAndPrices();
  await loadMarketplaceListings();

  // Polling for live ticker every 60s
  setInterval(loadPriceTicker, 60000);

  // Load live weather immediately and auto-refresh every 5 minutes
  loadSavedWeatherLocation();
  loadLiveWeather(false);
  setInterval(() => loadLiveWeather(false), 5 * 60 * 1000);
});

// ─── AUTHENTICATION HELPERS & WRAPPER ───────────────────────────────────────
async function authFetch(url, options = {}) {
  const headers = options.headers ? { ...options.headers } : {};
  if (AppState.token) {
    headers['Authorization'] = `Bearer ${AppState.token}`;
  }
  if (!headers['Content-Type'] && !(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }
  const response = await fetch(url, { ...options, headers });
  if (response.status === 401) {
    // Session expired
    logoutUser(false);
    showToast('আপনার সেশনের মেয়াদ শেষ হয়েছে, পুনরায় লগইন করুন', 'warning');
  }
  return response;
}

async function checkUserSession() {
  if (!AppState.token) {
    renderUserNavState(null);
    return;
  }
  try {
    const res = await authFetch('/api/auth/me');
    const data = await res.json();
    if (data.success && data.user) {
      AppState.currentUser = data.user;
      renderUserNavState(data.user);
    } else {
      logoutUser(false);
    }
  } catch (err) {
    console.error('Session verify failed:', err);
  }
}

function renderUserNavState(user) {
  const userPill = document.getElementById('nav-user-pill');
  const loginBtn = document.getElementById('nav-login-btn');
  const adminNavBtn = document.getElementById('admin-bottom-nav-btn');

  if (user) {
    userPill.classList.remove('hidden');
    loginBtn.classList.add('hidden');
    document.getElementById('nav-user-name').textContent = user.name.split(' ')[0];
    document.getElementById('nav-user-avatar').textContent = user.avatar || '👨‍🌾';
    
    const roleBadge = document.getElementById('nav-role-badge');
    if (user.role === 'admin') {
      roleBadge.textContent = 'অ্যাডমিন';
      roleBadge.className = 'nav-role-badge role-admin';
      adminNavBtn.classList.remove('hidden');
    } else if (user.role === 'buyer') {
      roleBadge.textContent = 'ক্রেতা';
      roleBadge.className = 'nav-role-badge role-buyer';
      adminNavBtn.classList.add('hidden');
    } else {
      roleBadge.textContent = 'কৃষক';
      roleBadge.className = 'nav-role-badge role-farmer';
      adminNavBtn.classList.add('hidden');
    }
  } else {
    userPill.classList.add('hidden');
    loginBtn.classList.remove('hidden');
    adminNavBtn.classList.add('hidden');
  }
}

function showAuthView() {
  document.getElementById('auth-screen').classList.remove('hidden');
  document.getElementById('app-main-content').classList.add('hidden');
}

function hideAuthView() {
  document.getElementById('auth-screen').classList.add('hidden');
  document.getElementById('app-main-content').classList.remove('hidden');
}

function switchAuthTab(tab) {
  const loginForm = document.getElementById('login-form');
  const regForm = document.getElementById('register-form');
  const loginTabBtn = document.getElementById('tab-auth-login-btn');
  const regTabBtn = document.getElementById('tab-auth-reg-btn');

  if (tab === 'login') {
    loginForm.classList.remove('hidden');
    regForm.classList.add('hidden');
    loginTabBtn.className = 'btn btn-sm btn-primary';
    regTabBtn.className = 'btn btn-sm btn-outline';
  } else {
    loginForm.classList.add('hidden');
    regForm.classList.remove('hidden');
    loginTabBtn.className = 'btn btn-sm btn-outline';
    regTabBtn.className = 'btn btn-sm btn-primary';
  }
}

async function handleLoginSubmit(event) {
  event.preventDefault();
  const phone = document.getElementById('login-phone').value.trim();
  const password = document.getElementById('login-password').value;

  showLoading('যাচাই করা হচ্ছে...');
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone, password })
    });
    const data = await res.json();
    hideLoading();

    if (data.success) {
      AppState.token = data.token;
      AppState.currentUser = data.user;
      localStorage.setItem('bhorsha_token', data.token);
      renderUserNavState(data.user);
      hideAuthView();
      showToast(`স্বাগতম, ${data.user.name}! ✅`, 'success');
      if (data.user.role === 'admin') {
        switchMainTab('admin');
      } else {
        switchMainTab('home');
      }
    } else {
      showToast(data.error || 'লগইন ব্যর্থ হয়েছে', 'error');
    }
  } catch (err) {
    hideLoading();
    showToast('সার্ভারের সাথে সংযোগ স্থাপন করা যায়নি', 'error');
  }
}

async function handleRegisterSubmit(event) {
  event.preventDefault();
  const name = document.getElementById('reg-name').value.trim();
  const phone = document.getElementById('reg-phone').value.trim();
  const password = document.getElementById('reg-password').value;
  const role = document.getElementById('reg-role').value;
  const location = document.getElementById('reg-location').value.trim();

  showLoading('অ্যাকাউন্ট তৈরি হচ্ছে...');
  try {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, phone, password, role, location })
    });
    const data = await res.json();
    hideLoading();

    if (data.success) {
      AppState.token = data.token;
      AppState.currentUser = data.user;
      localStorage.setItem('bhorsha_token', data.token);
      renderUserNavState(data.user);
      hideAuthView();
      showToast('অ্যাকাউন্ট তৈরি সফল হয়েছে! 🎉', 'success');
      switchMainTab('home');
    } else {
      showToast(data.error || 'রেজিস্ট্রেশন ব্যর্থ', 'error');
    }
  } catch (err) {
    hideLoading();
    showToast('সার্ভার ত্রুটি', 'error');
  }
}

async function quickDemoLogin(role) {
  showLoading('ডেমো অ্যাকাউন্টে প্রবেশ করা হচ্ছে...');
  try {
    const res = await fetch('/api/auth/demo-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role })
    });
    const data = await res.json();
    hideLoading();

    if (data.success) {
      AppState.token = data.token;
      AppState.currentUser = data.user;
      localStorage.setItem('bhorsha_token', data.token);
      renderUserNavState(data.user);
      hideAuthView();
      showToast(`ডেমো ${data.user.name} হিসেবে লগইন সম্পন্ন! 🚀`, 'success');
      if (role === 'admin') {
        switchMainTab('admin');
      } else {
        switchMainTab('home');
      }
    }
  } catch (err) {
    hideLoading();
    showToast('ডেমো লগইন ব্যর্থ', 'error');
  }
}

function logoutUser(notify = true) {
  AppState.token = null;
  AppState.currentUser = null;
  localStorage.removeItem('bhorsha_token');
  renderUserNavState(null);
  switchMainTab('home');
  if (notify) showToast('সফলভাবে লগআউট হয়েছে', 'info');
}

function toggleProfileMenu() {
  if (confirm(`আপনি ${AppState.currentUser ? AppState.currentUser.name : 'ইউজার'} হিসেবে লগইন আছেন। লগআউট করতে চান?`)) {
    logoutUser(true);
  }
}

// ─── NAVIGATION & TAB SWITCHER ──────────────────────────────────────────────
function switchMainTab(tabName) {
  hideAuthView();
  // Hide all panes
  document.querySelectorAll('.tab-pane').forEach(el => el.classList.remove('active'));
  // Update bottom nav items
  document.querySelectorAll('.bottom-nav-item').forEach(el => el.classList.remove('active'));

  const targetPane = document.getElementById(`tab-${tabName}`);
  if (targetPane) {
    targetPane.classList.add('active');
  }

  // Highlight bottom nav icon
  const navBtns = document.querySelectorAll('.bottom-nav-item');
  const tabIndexMap = { 'home': 0, 'grading': 1, 'middleman': 2, 'marketplace': 3, 'weather': 4, 'admin': 5 };
  const idx = tabIndexMap[tabName];
  if (idx !== undefined && navBtns[idx]) {
    navBtns[idx].classList.add('active');
  }

  // Load specific data when switching
  if (tabName === 'admin') loadAdminData();
  if (tabName === 'marketplace') loadMarketplaceListings();
  if (tabName === 'weather') loadLiveWeather(false);

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function navigateHome() {
  switchMainTab('home');
}

// ─── LIVE PRICE TICKER ──────────────────────────────────────────────────────
async function loadPriceTicker() {
  try {
    const res = await fetch('/api/prices/ticker');
    const data = await res.json();
    if (data.success && data.data) {
      const track = document.getElementById('market-ticker-track');
      let html = '';
      // Duplicate for smooth seamless loop
      const list = [...data.data, ...data.data];
      list.forEach(item => {
        const trendSymbol = item.trend === 'up' ? '▲' : (item.trend === 'down' ? '▼' : '▬');
        const trendClass = `trend-${item.trend}`;
        html += `
          <span class="ticker-item" onclick="quickSelectCropByName('${item.name_bn}')">
            <span>${item.icon} ${item.name_bn}:</span>
            <span>পাইকারি ৳${item.wholesale}</span>
            <span>|</span>
            <span>খুচরা ৳${item.retail}</span>
            <span class="${trendClass}">${trendSymbol}</span>
          </span>
        `;
      });
      track.innerHTML = html;
    }
  } catch (err) {
    console.error('Ticker error:', err);
  }
}

// ─── CROPS & PRICES BENCHMARK ───────────────────────────────────────────────
async function loadCropsAndPrices() {
  try {
    const res = await fetch('/api/prices');
    const data = await res.json();
    if (data.success && data.data) {
      AppState.prices = data.data;
      renderCropsPriceGrid(data.data);
      populateCropDropdowns(data.data);
    }
  } catch (err) {
    console.error('Prices fetch error:', err);
  }
}

function renderCropsPriceGrid(cropsList) {
  const container = document.getElementById('crops-price-grid');
  if (!cropsList.length) {
    container.innerHTML = `<div style="text-align: center; color: var(--text-muted); padding: 30px; grid-column: 1/-1;">কোনো ফসলের তথ্য পাওয়া যায়নি।</div>`;
    return;
  }

  let html = '';
  cropsList.forEach(c => {
    const spreadBdt = (c.retail - c.wholesale).toFixed(0);
    const spreadPct = (((c.retail - c.wholesale) / c.wholesale) * 100).toFixed(0);
    const trendIcon = c.trend === 'up' ? '🟢 উর্ধ্বমুখী' : (c.trend === 'down' ? '🔴 নিম্নমুখী' : '⚪ স্থিতিশীল');

    html += `
      <div class="crop-price-card" onclick="selectCropFromCard('${c.crop_id}')">
        <div class="crop-card-top">
          <div>
            <div class="crop-meta-name">${c.name_bn}</div>
            <div class="crop-meta-cat">${c.category} · ${c.unit}</div>
          </div>
          <div class="crop-icon-lg">${c.icon}</div>
        </div>
        <div class="crop-price-rows">
          <div class="price-pair wholesale">
            <span>পাইকারি দর:</span>
            <span class="price-val">৳${c.wholesale}/${c.unit}</span>
          </div>
          <div class="price-pair retail">
            <span>খুচরা বাজার:</span>
            <span class="price-val">৳${c.retail}/${c.unit}</span>
          </div>
          <div class="price-pair spread">
            <span>বাজার ব্যবধান:</span>
            <span>+৳${spreadBdt} (${spreadPct}%)</span>
          </div>
        </div>
        <div style="font-size: 0.72rem; color: var(--text-muted); margin-top: 6px; display: flex; justify-content: space-between;">
          <span>${trendIcon}</span>
          <span style="color: var(--brand); font-weight: 700;">যাচাই করুন →</span>
        </div>
      </div>
    `;
  });
  container.innerHTML = html;
}

function filterCropsByCategory(category, btnElement) {
  // Update button active state
  if (btnElement && btnElement.parentElement) {
    btnElement.parentElement.querySelectorAll('button').forEach(b => {
      b.className = 'btn btn-sm btn-outline';
    });
    btnElement.className = 'btn btn-sm btn-primary';
  }

  if (category === 'all') {
    renderCropsPriceGrid(AppState.prices);
  } else {
    const filtered = AppState.prices.filter(c => c.category === category);
    renderCropsPriceGrid(filtered);
  }
}

function populateCropDropdowns(cropsList) {
  const gradingSelect = document.getElementById('grading-crop-select');
  const mmSelect = document.getElementById('mm-crop-select');
  const listingSelect = document.getElementById('listing-crop-select');

  let mmOptionsHtml = '';
  cropsList.forEach(c => {
    mmOptionsHtml += `<option value="${c.crop_id}">${c.icon} ${c.name_bn} (পাইকারি: ৳${c.wholesale}/${c.unit})</option>`;
  });

  if (gradingSelect) {
    let gradingOptionsHtml = `<option value="auto" selected>🤖 ছবি থেকে স্বয়ংক্রিয় ফসল শনাক্ত করুন (Auto Detect)</option>` + mmOptionsHtml;
    gradingSelect.innerHTML = gradingOptionsHtml;
  }
  if (mmSelect) mmSelect.innerHTML = mmOptionsHtml;
  if (listingSelect) listingSelect.innerHTML = mmOptionsHtml;

  // Set initial selections
  if (cropsList.length > 0) {
    onGradingCropChange('auto');
    onMiddlemanCropChange(cropsList[0].crop_id);
  }
}

// ─── LIVE SEARCH & AUTO-PRICE MATCHING ─────────────────────────────────────
let searchDebounceTimer = null;
async function handleLiveSearch(query) {
  clearTimeout(searchDebounceTimer);
  const dropdown = document.getElementById('search-dropdown');
  const cleanQ = query.trim();

  if (!cleanQ) {
    dropdown.classList.add('hidden');
    return;
  }

  searchDebounceTimer = setTimeout(async () => {
    try {
      const res = await fetch(`/api/prices/search?q=${encodeURIComponent(cleanQ)}`);
      const data = await res.json();
      if (data.success && data.data && data.data.length > 0) {
        let html = '';
        data.data.forEach(item => {
          html += `
            <div class="search-item" onclick="selectCropFromSearch(${item.crop_id})">
              <div class="search-item-left">
                <span style="font-size: 1.4rem;">${item.icon}</span>
                <div>
                  <strong style="font-size: 0.95rem;">${item.name_bn}</strong>
                  <div style="font-size: 0.72rem; color: var(--text-muted);">${item.category}</div>
                </div>
              </div>
              <div class="search-item-prices">
                <div style="color: var(--brand-dark); font-weight: 800;">পাইকারি: ৳${item.wholesale}</div>
                <div style="color: var(--text-muted); font-size: 0.75rem;">খুচরা: ৳${item.retail}</div>
              </div>
            </div>
          `;
        });
        dropdown.innerHTML = html;
        dropdown.classList.remove('hidden');
      } else {
        dropdown.innerHTML = `<div style="padding: 12px; text-align: center; color: var(--text-muted); font-size: 0.85rem;">"${cleanQ}" এর কোনো তথ্য পাওয়া যায়নি</div>`;
        dropdown.classList.remove('hidden');
      }
    } catch (e) {
      console.error('Search error:', e);
    }
  }, 200);
}

// Close dropdown on click outside
document.addEventListener('click', (e) => {
  const searchWrap = document.querySelector('.nav-search');
  if (searchWrap && !searchWrap.contains(e.target)) {
    const dropdown = document.getElementById('search-dropdown');
    if (dropdown) dropdown.classList.add('hidden');
  }
});

function selectCropFromSearch(cropId) {
  document.getElementById('search-dropdown').classList.add('hidden');
  document.getElementById('nav-search-input').value = '';
  selectCropFromCard(cropId);
}

function selectCropFromCard(cropId) {
  // Sync to Grading & Middleman tabs and switch to Middleman tab
  const mmSelect = document.getElementById('mm-crop-select');
  const gradingSelect = document.getElementById('grading-crop-select');
  if (mmSelect) {
    mmSelect.value = cropId;
    onMiddlemanCropChange(cropId);
  }
  if (gradingSelect) {
    gradingSelect.value = cropId;
    onGradingCropChange(cropId);
  }
  switchMainTab('middleman');
  showToast('ফসল ও ন্যায্য দর নির্বাচন করা হয়েছে', 'info');
}

function quickSelectCropByName(nameBn) {
  const matched = AppState.prices.find(p => p.name_bn === nameBn);
  if (matched) {
    selectCropFromCard(matched.crop_id);
  }
}

// ─── AI PHOTO-BASED CROP QUALITY GRADING & IDENTIFICATION ─────────────────
function onGradingCropChange(cropId) {
  if (cropId === 'auto') {
    AppState.selectedCropForGrading = null; // Auto-detect from image
  } else {
    const crop = AppState.prices.find(p => String(p.crop_id) === String(cropId));
    if (crop) {
      AppState.selectedCropForGrading = crop;
    }
  }
}

function handleCropImageSelected(event) {
  const file = event.target.files[0];
  if (!file) return;

  if (file.size > 8 * 1024 * 1024) {
    showToast('ছবিটির সাইজ ৮ MB এর কম হতে হবে', 'error');
    return;
  }

  // Reset any previous warning
  const warnBanner = document.getElementById('grading-warning-banner');
  if (warnBanner) warnBanner.classList.add('hidden');

  const reader = new FileReader();
  reader.onload = (e) => {
    const preview = document.getElementById('crop-photo-preview');
    preview.src = e.target.result;
    preview.classList.remove('hidden');
    document.getElementById('camera-placeholder-ui').classList.add('hidden');
    document.getElementById('btn-run-grading').disabled = false;

    // Keep base64 without prefix
    AppState.uploadedImageBase64 = e.target.result.split(',')[1];
  };
  reader.readAsDataURL(file);
}

/**
 * Intelligent Real Computer-Vision Canvas Analysis Engine
 * Extracts pixel RGB color distribution, isolates crop body from foliage/background,
 * and realistically grades based on true blemishes on the crop.
 */
function analyzeCropImageLocally(imgElement, requestedCrop) {
  const canvas = document.createElement('canvas');
  const size = 160;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(imgElement, 0, 0, size, size);

  const imgData = ctx.getImageData(0, 0, size, size);
  const data = imgData.data;

  let redFruitPixels = [];
  let purpleFruitPixels = [];
  let brownTuberPixels = [];
  let yellowFruitPixels = [];
  let greenVeggiePixels = [];
  let leafGreenPixels = 0;
  let totalNonWhitePixels = 0;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const a = data[i + 3];

    if (a < 120) continue; // transparent
    if (r > 245 && g > 245 && b > 245) continue; // pure white canvas/background

    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    totalNonWhitePixels++;

    // 1. Red/Orange Fruit Body (Tomato, Carrot, Red Pepper)
    // Red must be noticeably higher than Green and Blue
    if (r > 95 && r > g * 1.20 && r > b * 1.25) {
      redFruitPixels.push({ r, g, b, lum });
    }
    // 2. Purple/Violet Fruit Body (Eggplant / বেগুন)
    else if ((r > 55 && b > 65 && g < 55) || (b > g * 1.15 && r > g * 1.15 && lum < 120)) {
      purpleFruitPixels.push({ r, g, b, lum });
    }
    // 3. Brown/Tan Tuber Body (Potato / গোল আলু, Onion / পেঁয়াজ)
    else if (r > 80 && g > 60 && b < 65 && Math.abs(r - g) < 55 && lum > 65 && lum < 185) {
      brownTuberPixels.push({ r, g, b, lum });
    }
    // 4. Yellow Fruit Body (Banana / Lemon)
    else if (r > 130 && g > 120 && b < 90 && Math.abs(r - g) < 40) {
      yellowFruitPixels.push({ r, g, b, lum });
    }
    // 5. Green: check if it's foliage/leaf or green vegetable
    else if (g > 65 && g > r * 1.05 && g > b * 1.05) {
      leafGreenPixels++;
      greenVeggiePixels.push({ r, g, b, lum });
    }
  }

  if (totalNonWhitePixels < 1000) {
    return {
      is_crop: false,
      error: 'ছবিতে কোনো ফসল স্পষ্ট দেখা যাচ্ছে না। অনুগ্রহ করে ভালো আলোতে সরাসরি ফসলের পরিষ্কার ছবি দিন।'
    };
  }

  // Determine Crop Type:
  // RULE 1: If user explicitly selected a crop in dropdown, prioritize the user's selected crop!
  let detectedCrop = requestedCrop;

  if (!detectedCrop) {
    // RULE 2: Natural Priority:
    // Red fruits (like Tomatoes) on plants ALWAYS have green leaves and vines.
    // So if there are red fruit pixels (> 250 pixels, or > 1.2% of the image), it is TOMATO!
    // Green leaves do NOT make it a green chili!
    if (redFruitPixels.length > 250) {
      detectedCrop = AppState.prices.find(p => p.name_bn === 'টমেটো') || AppState.prices[0];
    } else if (purpleFruitPixels.length > 300) {
      detectedCrop = AppState.prices.find(p => p.name_bn.includes('বেগুন')) || AppState.prices[0];
    } else if (brownTuberPixels.length > 500) {
      detectedCrop = AppState.prices.find(p => p.name_bn.includes('আলু')) || AppState.prices[0];
    } else if (yellowFruitPixels.length > 400) {
      detectedCrop = AppState.prices.find(p => p.name_bn.includes('লেবু') || p.name_bn.includes('কলা')) || AppState.prices[0];
    } else if (greenVeggiePixels.length > 600) {
      // If there are ONLY green pixels and NO red/purple/brown fruit, it's green produce
      detectedCrop = AppState.prices.find(p => p.name_bn.includes('শসা') || p.name_bn.includes('মরিচ')) || AppState.prices[0];
    } else {
      detectedCrop = AppState.prices.find(p => p.name_bn === 'টমেটো') || AppState.prices[0];
    }
  }

  // Targeted Blemish & Rot Detection ON THE CROP BODY (NOT on background or leaves!)
  let cropPixelsToAnalyze = [];
  if (detectedCrop.name_bn === 'টমেটো' || redFruitPixels.length > 250) {
    cropPixelsToAnalyze = redFruitPixels;
  } else if (detectedCrop.name_bn.includes('বেগুন') && purpleFruitPixels.length > 100) {
    cropPixelsToAnalyze = purpleFruitPixels;
  } else if (detectedCrop.name_bn.includes('আলু') && brownTuberPixels.length > 100) {
    cropPixelsToAnalyze = brownTuberPixels;
  } else if (greenVeggiePixels.length > 100) {
    cropPixelsToAnalyze = greenVeggiePixels;
  } else {
    cropPixelsToAnalyze = redFruitPixels.length > 0 ? redFruitPixels : greenVeggiePixels;
  }

  let totalCropCount = cropPixelsToAnalyze.length;
  if (totalCropCount < 100) {
    totalCropCount = totalNonWhitePixels; // fallback
  }

  // Count true rot / necrosis / fungal mold ON THE CROP BODY:
  let blemishCount = 0;
  let severeRotCount = 0;

  cropPixelsToAnalyze.forEach(p => {
    // True black rot on a colored fruit:
    if (p.lum < 40) {
      severeRotCount++;
    } else if (p.lum < 65 && Math.abs(p.r - p.g) < 18) {
      // Gray moldy / muddy lesion
      blemishCount++;
    }
  });

  const blemishRatio = (severeRotCount * 1.5 + blemishCount) / totalCropCount;

  let grade = 'A';
  let defectPct = Math.round(blemishRatio * 100);
  let confidence = 0.94;
  let reasons = [];

  // Realistic Grading:
  if (blemishRatio > 0.18 || (severeRotCount / totalCropCount) > 0.12) {
    grade = 'C';
    confidence = 0.88;
    defectPct = Math.max(defectPct, 22);
    reasons = [
      `⚠️ ফসলের গায়ে স্পষ্ট কালো দাগ, ক্ষত বা পচনের বিস্তার লক্ষ্য করা গেছে (ক্ষতির হার প্রায় ${toBanglaNum(defectPct)}%)।`,
      'পচন বা ছত্রাকের কারণে ফসল দ্রুত নরম ও নষ্ট হওয়ার উচ্চ ঝুঁকিতে রয়েছে।',
      'মান নিম্ন হওয়ায় সাধারণ পাইকারি দরের চেয়ে ১৫% কম বা বাছাই মূল্যে বিক্রির হিসাব প্রযোজ্য।'
    ];
  } else if (blemishRatio > 0.05 || (severeRotCount + blemishCount) > 150) {
    grade = 'B';
    confidence = 0.91;
    defectPct = Math.max(defectPct, 8);
    reasons = [
      `কিছু অংশে সামান্য দাগ, খসখসে ভাব বা রঙের কিছুটা অসমতা রয়েছে (ত্রুটি প্রায় ${toBanglaNum(defectPct)}%)।`,
      'মারাত্মক কোনো পচন নেই; সরাসরি রান্না ও নিয়মিত বাজারে বিক্রির সম্পূর্ণ উপযোগী।',
      'নিয়মিত সরকারি পাইকারি ভিত্তি দরে নিশ্চিন্তে কেনাবেচা করা যাবে।'
    ];
  } else {
    // FRESH, BRIGHT, GLOSSY CROP -> GRADE A!
    grade = 'A';
    confidence = 0.96;
    defectPct = Math.min(defectPct, 2);
    reasons = [
      `সম্পূর্ণ সতেজ, দাগহীন ও চমৎকার প্রাকৃতিক রঙের সেরা ${detectedCrop.name_bn}।`,
      `ক্ষতি বা দাগের মাত্রা নগণ্য (মাত্র ${toBanglaNum(defectPct)}%), কোনো পচন বা ক্ষতচিহ্ন নেই।`,
      'প্রিমিয়াম কোয়ালিটি হওয়ায় সরকারি পাইকারি দরের চেয়ে ১৫% বাড়তি ন্যায্য দর প্রাপ্য।'
    ];
  }

  return {
    is_crop: true,
    detected_crop: detectedCrop.name_bn,
    crop: detectedCrop,
    grade,
    confidence,
    defect_percentage: defectPct,
    reasons
  };
}

// Bhorsha v3.1 ONNX model: runs locally in the browser, no Gemini/Claude API key needed.
let BHOROSHA_V3_SESSION = null, BHOROSHA_V3_LABELS = null, BHOROSHA_V3_LOADING = null;
async function loadBhorshaV3Model() {
  if (BHOROSHA_V3_SESSION) return BHOROSHA_V3_SESSION;
  if (!BHOROSHA_V3_LOADING) BHOROSHA_V3_LOADING = (async () => {
    if (!window.ort) throw new Error('ONNX Runtime লোড হয়নি');
    ort.env.wasm.numThreads = 1;
    const [labels, session] = await Promise.all([
      fetch('/model/labels.json').then(r => { if (!r.ok) throw new Error('labels.json পাওয়া যায়নি'); return r.json(); }),
      ort.InferenceSession.create('/model/bhorsha.onnx', { executionProviders: ['wasm'] })
    ]);
    BHOROSHA_V3_LABELS = labels; BHOROSHA_V3_SESSION = session; return session;
  })().catch(e => { BHOROSHA_V3_LOADING = null; throw e; });
  return BHOROSHA_V3_LOADING;
}
async function runBhorshaV3Model(canvas) {
  const session = await loadBhorshaV3Model(), labels = BHOROSHA_V3_LABELS;
  const size = labels.size || 224, resize = labels.resize || 256;
  const scale = resize / Math.min(canvas.width, canvas.height);
  const w = Math.round(canvas.width * scale), h = Math.round(canvas.height * scale);
  const inputCanvas = document.createElement('canvas'); inputCanvas.width = size; inputCanvas.height = size;
  inputCanvas.getContext('2d').drawImage(canvas, (size-w)/2, (size-h)/2, w, h);
  const data = inputCanvas.getContext('2d').getImageData(0,0,size,size).data;
  const input = new Float32Array(3*size*size);
  for (let i=0;i<size*size;i++) { input[i]=data[4*i]/255; input[size*size+i]=data[4*i+1]/255; input[2*size*size+i]=data[4*i+2]/255; }
  const outputs = await session.run({ image: new ort.Tensor('float32', input, [1,3,size,size]) });
  const cropProbs = outputs.crop_probs.data, gradeProbs = outputs.grade_probs.data;
  return {
    version: labels.version,
    crops: labels.crops.map((id,i)=>({id,p:cropProbs[i]})).sort((a,b)=>b.p-a.p),
    grade: { A:gradeProbs[0], B:gradeProbs[1], C:gradeProbs[2] }
  };
}
function findV3Crop(id, requestedCrop) {
  if (requestedCrop) {
    const en = (requestedCrop.name_en || '').toLowerCase();
    const bn = requestedCrop.name_bn || '';
    const aliases = {
      tomato:['tomato','টমেটো'], potato:['potato','আলু'], onion:['onion','পেঁয়াজ'],
      garlic:['garlic','রসুন'], green_chili:['green chili','কাঁচা মরিচ'], brinjal:['eggplant','brinjal','বেগুন'],
      cucumber:['cucumber','শসা'], bitter_gourd:['bitter gourd','করলা'], bottle_gourd:['bottle gourd','লাউ'],
      cauliflower:['cauliflower','ফুলকপি'], cabbage:['cabbage','বাঁধাকপি'], carrot:['carrot','গাজর'],
      raw_papaya:['papaya','পেঁপে'], okra:['okra','ঢেঁড়স'], radish:['radish','মুলা'],
      banana:['banana','কলা'], orange:['orange','কমলা'], apple:['apple','আপেল'],
      pineapple:['pineapple','আনারস'], capsicum:['capsicum','ক্যাপসিকাম']
    };
    if ((aliases[id] || [id.replace('_',' ')]).some(a=>en.includes(a) || bn.includes(a))) return requestedCrop;
  }
  const tokens = {tomato:'tomato',potato:'potato',onion:'onion',garlic:'garlic',green_chili:'green chili',brinjal:'eggplant',cucumber:'cucumber',bitter_gourd:'bitter gourd',bottle_gourd:'bottle gourd',cauliflower:'cauliflower',cabbage:'cabbage',carrot:'carrot',raw_papaya:'papaya',okra:'okra',radish:'radish',banana:'banana',orange:'orange',apple:'apple',pineapple:'pineapple',capsicum:'capsicum',ginger:'ginger',bean:'bean'};
  return AppState.prices.find(p => (p.name_en||'').toLowerCase().includes(tokens[id] || id.replace('_',' '))) || requestedCrop || null;
}
async function startAIGrading() {
  if (!AppState.uploadedImageBase64) { showToast('অনুগ্রহ করে আগে একটি ছবি তুলুন', 'warning'); return; }
  const requestedCrop = AppState.selectedCropForGrading;
  const previewImg = document.getElementById('crop-photo-preview');
  const warnBanner = document.getElementById('grading-warning-banner');
  if (warnBanner) warnBanner.classList.add('hidden');
  showLoading('ভরসা v3.1 মডেল ছবি বিশ্লেষণ করছে...');
  try {
    await loadBhorshaV3Model();
    const canvas = document.createElement('canvas');
    const maxSide = 1600, scale = Math.min(1, maxSide / Math.max(previewImg.naturalWidth || previewImg.width, previewImg.naturalHeight || previewImg.height));
    canvas.width = Math.max(1, Math.round((previewImg.naturalWidth || previewImg.width)*scale));
    canvas.height = Math.max(1, Math.round((previewImg.naturalHeight || previewImg.height)*scale));
    canvas.getContext('2d').drawImage(previewImg,0,0,canvas.width,canvas.height);
    const prediction = await runBhorshaV3Model(canvas);
    const top = prediction.crops[0], second = prediction.crops[1] || {p:0};
    const crop = findV3Crop(top.id, requestedCrop);
    if (!crop || top.id === 'other' || top.p < 0.30) {
      hideLoading();
      if (warnBanner) { document.getElementById('grading-warning-text').textContent = 'ভরসা v3.1 মডেল ফসলটি নিশ্চিতভাবে শনাক্ত করতে পারেনি। অনুগ্রহ করে ফসল নির্বাচন করে আবার চেষ্টা করুন।'; warnBanner.classList.remove('hidden'); }
      document.getElementById('grading-results-container').classList.add('hidden');
      showToast('ফসলটি নিশ্চিতভাবে শনাক্ত হয়নি', 'warning'); return;
    }
    const g = prediction.grade;
    const grade = g.C >= g.A && g.C >= g.B ? 'C' : g.B >= g.A ? 'B' : 'A';
    const gradeConfidence = Math.max(g.A,g.B,g.C);
    const defect = Math.round((g.B*0.5 + g.C)*100);
    const result = {
      is_crop:true, detected_crop:crop.name_bn, grade, confidence:gradeConfidence,
      defect_percentage:defect,
      reasons:[
        `ভরসা v3.1 মডেল ফসলটি ${crop.name_bn} হিসেবে শনাক্ত করেছে (${Math.round(top.p*100)}% সম্ভাবনা)।`,
        `A গ্রেডের সম্ভাবনা ${Math.round(g.A*100)}%, B গ্রেডের সম্ভাবনা ${Math.round(g.B*100)}% এবং C গ্রেডের সম্ভাবনা ${Math.round(g.C*100)}%。`,
        `মডেল সংস্করণ: ${prediction.version || 'v3.1'}। এটি প্রশিক্ষিত ফসলের শ্রেণির ভিত্তিতে অনুমান করেছে।`
      ],
      model_version:prediction.version, crop
    };
    hideLoading();
    renderGradingOutput(result, crop);
  } catch (err) {
    hideLoading(); console.error('Bhorsha v3.1 grading error:',err);
    if (warnBanner) { document.getElementById('grading-warning-text').textContent = 'v3.1 মডেল চালু করা যায়নি: '+err.message; warnBanner.classList.remove('hidden'); }
    showToast('AI মডেল চালাতে সমস্যা হয়েছে', 'error');
  }
}

function renderGradingOutput(result, crop) {
  AppState.currentGradingResult = { ...result, crop };
  const container = document.getElementById('grading-results-container');
  container.classList.remove('hidden');

  // Display Detected Crop Header
  const cropBadge = document.getElementById('grade-detected-crop-badge');
  if (cropBadge) {
    cropBadge.textContent = `${crop.name_bn} ${crop.icon}`;
  }

  // Display Defect / Damage level
  const defectLevel = document.getElementById('grade-defect-level');
  if (defectLevel) {
    const pct = result.defect_percentage !== undefined ? result.defect_percentage : (result.grade === 'A' ? 3 : (result.grade === 'B' ? 12 : 28));
    defectLevel.textContent = `দাগ বা ত্রুটি: ${toBanglaNum(pct)}%`;
  }

  // Grade badge styling & text
  const badge = document.getElementById('grade-badge-element');
  badge.textContent = result.grade;
  badge.className = `grade-badge-display grade-${result.grade}`;

  const gradeTitles = {
    A: 'গ্রেড A (প্রিমিয়াম সেরা মান)',
    B: 'গ্রেড B (মাঝারি বাজার মান)',
    C: 'গ্রেড C (নিম্ন বা ক্ষতিগ্রস্থ মান)'
  };
  document.getElementById('grade-title-text').textContent = gradeTitles[result.grade] || 'গ্রেড ' + result.grade;
  document.getElementById('grade-confidence-text').textContent = `AI আত্মবিশ্বাস: ${toBanglaNum((result.confidence * 100).toFixed(0))}%`;

  // Reasons List
  const reasonsList = document.getElementById('grade-reasons-list');
  reasonsList.innerHTML = (result.reasons || []).map(r => `<li>${r}</li>`).join('');

  // Fair benchmark pricing adjusted by Grade
  // A = Wholesale + 15%
  // B = Wholesale base
  // C = Wholesale - 15% (fair deduction for damaged crops)
  const mult = result.grade === 'A' ? 1.15 : (result.grade === 'C' ? 0.85 : 1.0);
  const fairAdjusted = (crop.wholesale * mult).toFixed(2);

  document.getElementById('grade-wholesale-price').textContent = `৳${toBanglaNum(crop.wholesale)}/${crop.unit}`;
  document.getElementById('grade-retail-price').textContent = `৳${toBanglaNum(crop.retail)}/${crop.unit}`;
  document.getElementById('grade-fair-price').textContent = `৳${toBanglaNum(fairAdjusted)}/${crop.unit}`;

  // Automatically sync this detected crop and fair price into Middleman Calculator
  const mmCropSelect = document.getElementById('mm-crop-select');
  const mmGradeSelect = document.getElementById('mm-grade-select');
  if (mmCropSelect) mmCropSelect.value = crop.crop_id;
  if (mmGradeSelect) mmGradeSelect.value = result.grade;
  onMiddlemanCropChange(crop.crop_id);

  // Save to Database
  authFetch('/api/grades', {
    method: 'POST',
    body: JSON.stringify({
      crop_id: crop.crop_id,
      crop_name: crop.name_bn,
      grade: result.grade,
      confidence: result.confidence,
      reasons: result.reasons,
      fair_price: crop.wholesale,
      grade_adjusted_price: parseFloat(fairAdjusted)
    })
  });

  window.scrollTo({ top: container.offsetTop - 80, behavior: 'smooth' });
}

function proceedToMiddlemanCalc() {
  if (AppState.currentGradingResult) {
    const { crop, grade } = AppState.currentGradingResult;
    const mmCropSelect = document.getElementById('mm-crop-select');
    const mmGradeSelect = document.getElementById('mm-grade-select');
    if (mmCropSelect) mmCropSelect.value = crop.crop_id;
    if (mmGradeSelect) mmGradeSelect.value = grade;
    onMiddlemanCropChange(crop.crop_id);
  }
  switchMainTab('middleman');
}

function openDisputeModal() {
  document.getElementById('modal-dispute').classList.remove('hidden');
}

async function handleDisputeSubmit(event) {
  event.preventDefault();
  const reason = document.getElementById('dispute-reason-input').value.trim();
  const cropName = AppState.currentGradingResult ? AppState.currentGradingResult.crop.name_bn : 'ফসল';

  showLoading('আপত্তি নথিভুক্ত হচ্ছে...');
  try {
    const res = await authFetch('/api/disputes', {
      method: 'POST',
      body: JSON.stringify({
        crop_name: cropName,
        reason
      })
    });
    hideLoading();
    closeModal('modal-dispute');
    showToast('আপনার আপত্তি সফলভাবে নথিভুক্ত হয়েছে ✅', 'success');
  } catch (e) {
    hideLoading();
    showToast('আপত্তি জমা দিতে ব্যর্থ', 'error');
  }
}

// ─── MIDDLEMAN SCORE ENGINE ─────────────────────────────────────────────────
function onMiddlemanCropChange(cropId) {
  const crop = AppState.prices.find(p => String(p.crop_id) === String(cropId));
  if (crop) {
    AppState.selectedCropForMM = crop;
    calculateMiddlemanScorePreview();
  }
}

function calculateMiddlemanScorePreview() {
  const crop = AppState.selectedCropForMM || AppState.prices[0];
  if (!crop) return;

  const grade = document.getElementById('mm-grade-select').value;
  const mult = grade === 'A' ? 1.15 : (grade === 'C' ? 0.85 : 1.0);
  const fairPrice = parseFloat((crop.wholesale * mult).toFixed(2));

  document.getElementById('mm-fair-price-input').value = fairPrice;

  const offer = parseFloat(document.getElementById('mm-offer-input').value);
  const qty = parseFloat(document.getElementById('mm-qty-input').value);

  if (offer && qty && offer > 0 && qty > 0) {
    renderMiddlemanResultUI(fairPrice, offer, qty, crop.name_bn);
  }
}

async function executeMiddlemanCheck() {
  const fairPrice = parseFloat(document.getElementById('mm-fair-price-input').value);
  const offer = parseFloat(document.getElementById('mm-offer-input').value);
  const qty = parseFloat(document.getElementById('mm-qty-input').value);
  const crop = AppState.selectedCropForMM || AppState.prices[0];

  if (!offer || !qty) {
    showToast('দালালের দর ও ফসলের পরিমাণ পূরণ করুন', 'warning');
    return;
  }

  showLoading('হিসাব যাচাই করা হচ্ছে...');
  try {
    const res = await authFetch('/api/middleman-score', {
      method: 'POST',
      body: JSON.stringify({
        crop_id: crop.crop_id,
        crop_name: crop.name_bn,
        grade: document.getElementById('mm-grade-select').value,
        fair_price: fairPrice,
        offer_price: offer,
        quantity: qty
      })
    });
    const data = await res.json();
    hideLoading();

    renderMiddlemanResultUI(fairPrice, offer, qty, crop.name_bn, data.calculation_steps);
    showToast('দালাল ধরা স্কোর সম্পন্ন হয়েছে ✅', 'success');
  } catch (err) {
    hideLoading();
    showToast('হিসাব যাচাইয়ে সমস্যা হয়েছে', 'error');
  }
}

function renderMiddlemanResultUI(fair, offer, qty, cropName, customSteps = null) {
  document.getElementById('mm-empty-state').classList.add('hidden');
  document.getElementById('mm-active-result').classList.remove('hidden');

  const gapPercent = (((fair - offer) / fair) * 100).toFixed(1);
 const totalLoss = ((fair - offer) * qty).toFixed(2);
  const isFair = offer >= fair;

  const banner = document.getElementById('mm-result-banner');
  const title = document.getElementById('mm-result-title');
  const lossText = document.getElementById('mm-result-loss');
  const adviceText = document.getElementById('mm-advice-text');

  if (isFair) {
    banner.className = 'result-card-fair';
    title.textContent = '✅ ন্যায্য বা ভালো দাম!';
    title.className = 'fair-headline';
    lossText.textContent = `দালাল আপনাকে বাজার মূল্যের চেয়ে বেশি বা সমমূল্য দিচ্ছে।`;
    adviceText.textContent = `এই অফারটি গ্রহণযোগ্য। আবহাওয়া ও পরিবহন খরচ বিবেচনা করে আপনি নিশ্চিন্তে বিক্রি করতে পারেন।`;
  } else {
    banner.className = 'result-card-loss';
    title.textContent = `🚨 ${toBanglaNum(gapPercent)}% কম দিচ্ছে!`;
    title.className = 'loss-headline';
    lossText.textContent = `সম্ভাব্য আর্থিক বঞ্চনা: ৳${toBanglaNum(totalLoss)}`;
    adviceText.textContent = `দালালের এই দামে বিক্রি করলে আপনার মোট ৳${toBanglaNum(totalLoss)} ক্ষতি হবে। স্থানীয় আড়তের রেট যাচাই করুন অথবা আমাদের সরাসরি বাজারে তালিকাভুক্ত করুন।`;
  }

  // Steps
  const stepsList = document.getElementById('mm-calculation-steps-list');
  const steps = customSteps || [
    `১. সরকারি DAM সমন্বিত রেফারেন্স দর = ৳${fair}/কেজি`,
    `২. মধ্যস্বত্বভোগী/দালালের অফার = ৳${offer}/কেজি`,
    `৩. প্রতি কেজিতে মূল্য ঘাটতি = ৳${fair} - ৳${offer} = ৳${(fair - offer).toFixed(2)}/কেজি`,
    `৪. বঞ্চনার হার = (৳${(fair - offer).toFixed(2)} ÷ ৳${fair}) × ১০০ = ${gapPercent}%`,
    `৫. মোট ফসলের পরিমাণ = ${qty} কেজি`,
    `৬. মোট আর্থিক ক্ষতি = ৳${(fair - offer).toFixed(2)} × ${qty} কেজি = ৳${totalLoss}`
  ];
  stepsList.innerHTML = steps.map(s => `<div>${s}</div>`).join('');
}

function convertCalcToListing() {
  const crop = AppState.selectedCropForMM || AppState.prices[0];
  const qty = document.getElementById('mm-qty-input').value;
  const fair = document.getElementById('mm-fair-price-input').value;

  openNewListingModal();
  if (crop) document.getElementById('listing-crop-select').value = crop.crop_id;
  if (qty) document.getElementById('listing-qty').value = qty;
  if (fair) document.getElementById('listing-expected-price').value = fair;
}

// ─── DIRECT MARKETPLACE & OFFERS ───────────────────────────────────────────
async function loadMarketplaceListings() {
  try {
    const res = await fetch('/api/listings?status=all');
    const data = await res.json();
    if (data.success && data.data) {
      AppState.allListings = data.data;
      const filterInput = document.getElementById('marketplace-filter-input');
      if (filterInput && filterInput.value.trim()) {
        filterMarketplaceListings(filterInput.value);
      } else {
        renderMarketplaceListings(data.data);
      }
    }
    loadHomeOrders();
  } catch (err) {
    console.error('Listings error:', err);
  }
}

function filterMarketplaceListings(query) {
  const list = AppState.allListings || [];
  const q = (query || '').trim().toLowerCase();
  if (!q) {
    renderMarketplaceListings(list);
    return;
  }
  const filtered = list.filter(item =>
    (item.crop_name || '').toLowerCase().includes(q) ||
    (item.location || '').toLowerCase().includes(q) ||
    (item.farmer_name || '').toLowerCase().includes(q)
  );
  renderMarketplaceListings(filtered);
}

function renderMarketplaceListings(listings) {
  const container = document.getElementById('marketplace-listings-container');
  if (!listings.length) {
    container.innerHTML = `<div style="text-align: center; color: var(--text-muted); padding: 40px; grid-column: 1/-1;">কোনো ফসলের সরাসরি অফার তালিকা পাওয়া যায়নি। নতুন তালিকা যোগ করুন!</div>`;
    return;
  }

  let html = '';
  listings.forEach(item => {
    const statusMap = { open: '🟢 উন্মুক্ত', accepted: '🤝 ডিল সম্পন্ন', completed: '✅ সম্পূর্ণ' };
    const offers = item.offers || [];
    const phoneBadge = item.farmer_phone
      ? `<a href="tel:${item.farmer_phone}" style="display:inline-flex; align-items:center; gap:4px; margin-top:4px; font-size:0.8rem; font-weight:700; color:var(--brand-dark); text-decoration:none; background:#DCFCE7; padding:2px 8px; border-radius:999px;">📞 ${item.farmer_phone}</a>`
      : '';

    let offersHtml = '';
    if (offers.length > 0) {
      offersHtml = `<div style="margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--card-border);">
        <div style="font-size: 0.82rem; font-weight: 700; color: var(--primary); margin-bottom: 6px;">📩 প্রাপ্ত অফারসমূহ (${offers.length}টি):</div>`;
      
      offers.forEach(o => {
        const fairPill = o.is_fair ? '<span style="color:var(--brand);font-weight:700;">✅ ন্যায্য</span>' : `<span style="color:var(--danger);font-weight:700;">🔻 ${Math.abs(o.gap_percent).toFixed(0)}% কম</span>`;
        offersHtml += `
          <div style="background: var(--bg-subtle); padding: 8px 10px; border-radius: var(--radius-sm); margin-bottom: 6px; font-size: 0.82rem;">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <strong>${o.buyer_name}</strong>
              <span>${fairPill}</span>
            </div>
            <div style="display:flex; justify-content:space-between; align-items:center; margin-top: 4px;">
              <span>অফার দর: <strong>৳${o.offer_price}/কেজি</strong> ${o.counter_price ? `(পাল্টা: ৳${o.counter_price})` : ''}</span>
              ${o.status === 'pending' ? `
                <div style="display:flex; gap: 4px;">
                  <button class="btn btn-sm btn-primary" style="padding:2px 8px; font-size:0.75rem;" onclick="respondOffer('${o.id}', 'accepted')">গ্রহণ</button>
                  <button class="btn btn-sm btn-outline" style="padding:2px 8px; font-size:0.75rem;" onclick="openCounterOfferModal('${o.id}')">পাল্টা দর</button>
                </div>
              ` : `<span style="font-weight:700; color:var(--brand);">${o.status === 'accepted' ? 'গৃহীত ✓' : 'প্রত্যাখ্যাত'}</span>`}
            </div>
          </div>
        `;
      });
      offersHtml += `</div>`;
    }

    const safeCrop = String(item.crop_name || '').replace(/'/g, "\\'");
    const safeFarmer = String(item.farmer_name || 'স্থানীয় কৃষক').replace(/'/g, "\\'");
    const safePhone = String(item.farmer_phone || '').replace(/'/g, "\\'");
    const safeLoc = String(item.location || 'স্থানীয়').replace(/'/g, "\\'");

    html += `
      <div class="card" style="margin-bottom: 0;">
        <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 8px;">
          <div>
            <h4 style="font-size: 1.15rem; font-weight: 800; color: var(--primary);">${item.crop_name}</h4>
            <div style="font-size: 0.78rem; color: var(--text-muted);">কৃষক: ${item.farmer_name} · 📍 ${item.location || 'স্থানীয়'}</div>
            ${phoneBadge}
          </div>
          <span style="font-size: 0.78rem; font-weight: 700;">${statusMap[item.status] || item.status}</span>
        </div>
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; background: var(--bg-subtle); padding: 8px 10px; border-radius: var(--radius-sm); font-size: 0.85rem;">
          <div>পরিমাণ: <strong>${item.quantity} কেজি</strong></div>
          <div>দর: <strong>৳${item.expected_price}/কেজি</strong></div>
          <div>গ্রেড: <span class="nav-role-badge role-farmer" style="font-size:0.7rem; padding:1px 6px;">গ্রেড ${item.grade}</span></div>
          <div>তারিখ: <span style="font-size: 0.75rem;">${item.created_at.split(' ')[0]}</span></div>
        </div>
        ${offersHtml}
        <div style="display: flex; gap: 6px; margin-top: 12px; flex-wrap: wrap;">
          <button class="btn btn-sm btn-primary" style="flex: 1 1 100%;" onclick="openHomeOrderModal('${item.id}', '${safeCrop}', ${item.expected_price}, '${safeFarmer}', '${safePhone}', '${safeLoc}')">🏠 বাসার জন্য ফ্রেশ সবজি অর্ডার</button>
          <button class="btn btn-sm btn-outline" style="flex: 1;" onclick="openBuyerOfferModal('${item.id}', '${safeCrop}', ${item.quantity}, ${item.expected_price})">💰 পাইকারি দর</button>
          <button class="btn btn-sm btn-outline" style="flex: 1;" onclick="loadAndShowEscrowByListing('${item.id}')">🔐 এসক্রো</button>
        </div>
      </div>
    `;
  });
  container.innerHTML = html;
}

function toggleHomeOrdersSection() {
  const sec = document.getElementById('home-orders-section');
  if (!sec) return;
  sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
  loadHomeOrders();
}

function openHomeOrderModal(listingId, cropName, unitPrice, farmerName, farmerPhone, location) {
  document.getElementById('home-order-listing-id').value = listingId;
  document.getElementById('home-order-unit-price').value = unitPrice;
  document.getElementById('home-order-qty').value = 2;

  const tmr = new Date(Date.now() + 86400000).toISOString().split('T')[0];
  document.getElementById('home-order-date').value = tmr;

  if (AppState.currentUser) {
    const nameEl = document.getElementById('home-order-buyer-name');
    const phoneEl = document.getElementById('home-order-buyer-phone');
    if (nameEl && !nameEl.value) nameEl.value = AppState.currentUser.name || '';
    if (phoneEl && !phoneEl.value) phoneEl.value = AppState.currentUser.phone || '';
  }

  document.getElementById('home-order-preview').innerHTML = `
    <div><strong>🥬 ফসল:</strong> ${cropName} (৳${toBanglaNum(unitPrice)}/কেজি)</div>
    <div style="margin-top: 4px;"><strong>👨‍🌾 কৃষক:</strong> ${farmerName} (${location}) ${farmerPhone ? `· 📞 <a href="tel:${farmerPhone}" style="color:var(--brand-dark);font-weight:700;">${farmerPhone}</a>` : ''}</div>
  `;

  updateHomeOrderTotal();
  openModal('modal-home-order');
}

function updateHomeOrderTotal() {
  const qty = parseFloat(document.getElementById('home-order-qty').value) || 0;
  const price = parseFloat(document.getElementById('home-order-unit-price').value) || 0;
  const total = Math.round(qty * price);
  const el = document.getElementById('home-order-total-display');
  if (el) el.textContent = `৳${toBanglaNum(total)}`;
}

async function handleHomeOrderSubmit(e) {
  e.preventDefault();
  const payload = {
    listing_id: document.getElementById('home-order-listing-id').value,
    quantity_kg: parseFloat(document.getElementById('home-order-qty').value),
    delivery_date: document.getElementById('home-order-date').value,
    buyer_name: document.getElementById('home-order-buyer-name').value.trim(),
    buyer_phone: document.getElementById('home-order-buyer-phone').value.trim(),
    delivery_address: document.getElementById('home-order-address').value.trim(),
    note: document.getElementById('home-order-note').value.trim()
  };

  try {
    const res = await authFetch('/api/home-orders', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!data.success) {
      showToast(data.error || 'অর্ডার পাঠানো যায়নি', 'error');
      return;
    }
    closeModal('modal-home-order');
    showToast(data.message || 'অর্ডার সফলভাবে পাঠানো হয়েছে!', 'success');
    loadHomeOrders();
  } catch (err) {
    showToast('অর্ডার পাঠাতে সমস্যা হয়েছে', 'error');
  }
}

async function loadHomeOrders() {
  const box = document.getElementById('home-orders-list');
  if (!box) return;
  try {
    const res = await fetch('/api/home-orders');
    const data = await res.json();
    if (!data.success || !data.data || data.data.length === 0) {
      box.innerHTML = `<p style="color: var(--text-muted); font-size: 0.88rem; margin: 0;">এখনও কোনো বাসা-বাড়ির অর্ডার দেওয়া হয়নি। উপরের যেকোনো সবজিতে <strong>"🏠 বাসার জন্য ফ্রেশ সবজি অর্ডার"</strong> বাটনে ক্লিক করে অর্ডার করুন!</p>`;
      return;
    }
    const statusBadge = {
      pending: '<span style="background:#FEF3C7; color:#92400E; padding:2px 8px; border-radius:999px; font-size:0.75rem; font-weight:700;">⏳ অপেক্ষমাণ</span>',
      confirmed: '<span style="background:#DBEAFE; color:#1E40AF; padding:2px 8px; border-radius:999px; font-size:0.75rem; font-weight:700;">✅ নিশ্চিত হয়েছে</span>',
      delivered: '<span style="background:#DCFCE7; color:#166534; padding:2px 8px; border-radius:999px; font-size:0.75rem; font-weight:700;">🚚 ডেলিভারি সম্পন্ন</span>',
      cancelled: '<span style="background:#FEE2E2; color:#991B1B; padding:2px 8px; border-radius:999px; font-size:0.75rem; font-weight:700;">❌ বাতিল</span>'
    };
    box.innerHTML = data.data.map(o => `
      <div style="background: var(--bg-subtle); padding: 12px; border-radius: var(--radius-sm); display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
        <div style="font-size: 0.86rem;">
          <div style="font-weight: 800; color: var(--primary);">🥬 ${o.crop_name} — ${toBanglaNum(o.quantity_kg)} কেজি (মোট ৳${toBanglaNum(o.total_price)})</div>
          <div style="color: var(--text-muted); margin-top: 2px;">
            ক্রেতা: <strong>${o.buyer_name}</strong> (${o.buyer_phone}) · ঠিকানা: ${o.delivery_address}
            ${o.delivery_date ? ` · ডেলিভারি: ${o.delivery_date}` : ''}
          </div>
          <div style="color: var(--text-muted); margin-top: 2px;">
            কৃষক: ${o.farmer_name} ${o.farmer_phone ? `· <a href="tel:${o.farmer_phone}" style="color:var(--brand-dark); font-weight:700;">📞 ${o.farmer_phone}</a>` : ''}
            ${o.note ? ` · নোট: "${o.note}"` : ''}
          </div>
        </div>
        <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
          ${statusBadge[o.status] || o.status}
          ${o.status === 'pending' ? `<button class="btn btn-sm btn-outline" style="padding:3px 8px; font-size:0.75rem;" onclick="updateHomeOrderStatus('${o.id}', 'confirmed')">নিশ্চিত করুন</button>` : ''}
          ${o.status === 'confirmed' ? `<button class="btn btn-sm btn-primary" style="padding:3px 8px; font-size:0.75rem;" onclick="updateHomeOrderStatus('${o.id}', 'delivered')">ডেলিভারি সম্পন্ন</button>` : ''}
        </div>
      </div>
    `).join('');
  } catch (err) {
    box.innerHTML = `<p style="color: var(--danger); font-size: 0.85rem;">অর্ডার তালিকা লোড করা যায়নি।</p>`;
  }
}

async function updateHomeOrderStatus(id, status) {
  try {
    const res = await authFetch(`/api/home-orders/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status })
    });
    const data = await res.json();
    if (data.success) {
      showToast('অর্ডার স্ট্যাটাস আপডেট হয়েছে', 'success');
      loadHomeOrders();
    }
  } catch (err) {
    showToast('স্ট্যাটাস আপডেট করা যায়নি', 'error');
  }
}

function openNewListingModal() {
  document.getElementById('modal-new-listing').classList.remove('hidden');
}

function autoFillListingExpectedPrice(cropId) {
  const crop = AppState.prices.find(p => String(p.crop_id) === String(cropId));
  if (crop) {
    document.getElementById('listing-expected-price').value = crop.wholesale;
  }
}

async function handleCreateListingSubmit(event) {
  event.preventDefault();
  const cropId = document.getElementById('listing-crop-select').value;
  const crop = AppState.prices.find(p => String(p.crop_id) === String(cropId));
  const quantity = document.getElementById('listing-qty').value;
  const price = document.getElementById('listing-expected-price').value;
  const grade = document.getElementById('listing-grade-select').value;
  const location = document.getElementById('listing-location').value;

  showLoading('তালিকা প্রকাশ হচ্ছে...');
  try {
    const res = await authFetch('/api/listings', {
      method: 'POST',
      body: JSON.stringify({
        crop_id: cropId,
        crop_name: crop ? crop.name_bn : 'ফসল',
        quantity,
        expected_price: price,
        grade,
        location
      })
    });
    const data = await res.json();
    hideLoading();
    if (data.success) {
      closeModal('modal-new-listing');
      showToast('ফসলের তালিকা সফলভাবে প্রকাশিত হয়েছে! 🎉', 'success');
      loadMarketplaceListings();
    }
  } catch (err) {
    hideLoading();
    showToast('তালিকা যুক্ত করতে ব্যর্থ', 'error');
  }
}

function openBuyerOfferModal(listingId, cropName, qty, expectedPrice) {
  document.getElementById('offer-listing-id').value = listingId;
  document.getElementById('offer-price-input').value = expectedPrice;
  document.getElementById('offer-listing-preview').innerHTML = `
    <strong>${cropName} (${qty} কেজি)</strong><br>
    <span style="font-size:0.82rem; color:var(--text-muted);">কৃষকের প্রত্যাশিত দর: ৳${expectedPrice}/কেজি</span>
  `;
  document.getElementById('modal-buyer-offer').classList.remove('hidden');
}

async function handleSendBuyerOfferSubmit(event) {
  event.preventDefault();
  const listingId = document.getElementById('offer-listing-id').value;
  const offerPrice = document.getElementById('offer-price-input').value;
  const buyerName = document.getElementById('offer-buyer-name').value;
  const buyerPhone = document.getElementById('offer-buyer-phone').value;

  showLoading('অফার পাঠানো হচ্ছে...');
  try {
    const res = await authFetch('/api/offers', {
      method: 'POST',
      body: JSON.stringify({
        listing_id: listingId,
        offer_price: offerPrice,
        buyer_name: buyerName,
        buyer_phone: buyerPhone
      })
    });
    hideLoading();
    closeModal('modal-buyer-offer');
    showToast('আপনার অফার কৃষকের কাছে পাঠানো হয়েছে! 🚀', 'success');
    loadMarketplaceListings();
  } catch (err) {
    hideLoading();
    showToast('অফার পাঠাতে ব্যর্থ', 'error');
  }
}

async function respondOffer(offerId, status) {
  showLoading('আপডেট হচ্ছে...');
  try {
    const res = await authFetch(`/api/offers/${offerId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status })
    });
    hideLoading();
    showToast(status === 'accepted' ? 'অফার গ্রহণ করা হয়েছে ও এসক্রো চালু হয়েছে! 🤝' : 'অফার প্রত্যাখ্যাত', 'success');
    loadMarketplaceListings();
  } catch (err) {
    hideLoading();
    showToast('অ্যাকশন ব্যর্থ', 'error');
  }
}

function openCounterOfferModal(offerId) {
  document.getElementById('counter-offer-id').value = offerId;
  document.getElementById('modal-counter-offer').classList.remove('hidden');
}

async function handleCounterOfferSubmit(event) {
  event.preventDefault();
  const offerId = document.getElementById('counter-offer-id').value;
  const counterPrice = document.getElementById('counter-price-val').value;

  showLoading('পাল্টা দর পাঠানো হচ্ছে...');
  try {
    const res = await authFetch(`/api/offers/${offerId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'countered', counter_price: counterPrice })
    });
    hideLoading();
    closeModal('modal-counter-offer');
    showToast('পাল্টা দর পাঠানো হয়েছে!', 'success');
    loadMarketplaceListings();
  } catch (err) {
    hideLoading();
    showToast('পাল্টা দর পাঠাতে ব্যর্থ', 'error');
  }
}

// ─── ESCROW PIPELINE & QR TRACEABILITY ──────────────────────────────────────
async function loadAndShowEscrowByListing(listingId) {
  showLoading('এসক্রো তথ্য লোড হচ্ছে...');
  try {
    const res = await fetch('/api/transactions');
    const data = await res.json();
    hideLoading();

    let tx = (data.data || []).find(t => t.listing_id === listingId);
    if (!tx && data.data && data.data.length > 0) {
      tx = data.data[0]; // Show latest as demo
    }

    if (!tx) {
      showToast('এই তালিকার লেনদেন এখনো শুরু হয়নি (অফার গৃহীত হলে এসক্রো চালু হবে)', 'info');
      return;
    }

    renderEscrowModalUI(tx);
  } catch (err) {
    hideLoading();
    showToast('এসক্রো তথ্য লোড করতে ব্যর্থ', 'error');
  }
}

function renderEscrowModalUI(tx) {
  AppState.activeEscrowTxId = tx.id;
  AppState.activeEscrowTx = tx;

  const modal = document.getElementById('escrow-modal');
  modal.classList.remove('hidden');

  let log = [];
  try {
    log = typeof tx.escrow_log === 'string' ? JSON.parse(tx.escrow_log) : (tx.escrow_log || []);
  } catch (e) {
    log = [];
  }

  const currentStep = tx.escrow_step || 1;
  const isComplete = currentStep >= 4;

  // Summary
  document.getElementById('escrow-transaction-summary').innerHTML = `
    <div style="background: var(--bg-subtle); padding: 14px; border-radius: var(--radius-sm); margin-bottom: 20px;">
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <strong style="font-size:1.1rem; color:var(--primary);">${tx.crop_name} (${tx.quantity} কেজি)</strong>
        <span class="nav-role-badge role-farmer">ডিল আইডি: ${tx.id.substring(0,8)}</span>
      </div>
      <div style="margin-top:6px; font-size:0.85rem; color:var(--text-muted);">
        কৃষক: <strong>${tx.farmer_name}</strong> ➔ ক্রেতা: <strong>${tx.buyer_name}</strong><br>
        চুক্তি মূল্য: <strong>৳${tx.farmer_price}/কেজি</strong> · মোট মূল্য: <strong>৳${(tx.farmer_price * tx.quantity).toLocaleString()}</strong>
      </div>
    </div>
  `;

  // Stepper UI
  const progressPercent = (currentStep / 4) * 100;
  document.getElementById('escrow-progress-fill').style.width = `${progressPercent}%`;

  for (let i = 1; i <= 4; i++) {
    const node = document.getElementById(`step-node-${i}`);
    node.className = 'escrow-step';
    if (i < currentStep) node.classList.add('done');
    if (i === currentStep) node.classList.add('active');
  }

  // Button state
  const btn = document.getElementById('btn-advance-escrow');
  if (isComplete) {
    btn.textContent = '✅ এসক্রো সম্পূর্ণ ও টাকা ছাড় হয়েছে';
    btn.disabled = true;
    btn.className = 'btn btn-secondary';
  } else {
    btn.disabled = false;
    btn.className = 'btn btn-primary';
    const nextLabels = ['টাকা এসক্রোতে জমা দিন', 'ফসল পরিবহন শুরু করুন', 'ফসল প্রাপ্তি নিশ্চিত করুন', 'কৃষককে টাকা ছাড় করুন'];
    btn.textContent = `${nextLabels[currentStep] || 'পরবর্তী ধাপ'} →`;
  }

  // Audit Hash Log
  const hashLog = document.getElementById('escrow-hash-log');
  hashLog.innerHTML = log.map(item => `
    <div style="padding: 4px 0; border-bottom: 1px dashed var(--card-border);">
      <span style="color:var(--brand);font-weight:700;">[ধাপ ${item.step}] ${item.label}</span><br>
      <span style="color:var(--text-muted);">হ্যাশ: ${item.hash} · সময়: ${item.timestamp}</span>
    </div>
  `).join('') || 'কোনো হ্যাশ লগ নেই';

  // QR Code Rendering
  generateQRVoucher(tx);
}

function generateQRVoucher(tx) {
  const container = document.getElementById('qr-canvas-holder');
  container.innerHTML = '';

  const qrPayload = JSON.stringify({
    app: 'Bhorsha_AI',
    tx_id: tx.id,
    crop: tx.crop_name,
    qty_kg: tx.quantity,
    farmer_receives_bdt: tx.farmer_price,
    consumer_price_bdt: tx.consumer_price || (tx.farmer_price * 1.55),
    farmer_share_pct: tx.farmer_share_percent || 64.5,
    verified_by: 'Bhorsha_Smart_Escrow'
  });

  const canvas = document.createElement('canvas');
  QRCode.toCanvas(canvas, qrPayload, { width: 180, margin: 2 }, (err) => {
    if (!err) {
      container.appendChild(canvas);
    }
  });
}

async function advanceCurrentEscrow() {
  if (!AppState.activeEscrowTxId) return;
  const nextStep = (AppState.activeEscrowTx.escrow_step || 1) + 1;

  showLoading('পরবর্তী ধাপ প্রক্রিয়াকরণ হচ্ছে...');
  try {
    const res = await authFetch(`/api/transactions/${AppState.activeEscrowTxId}/escrow`, {
      method: 'PATCH',
      body: JSON.stringify({ step: nextStep })
    });
    const data = await res.json();
    hideLoading();

    if (data.success) {
      showToast(`${data.label} সম্পন্ন হয়েছে! (হ্যাশ: #${data.hash})`, 'success');
      // Refresh transaction
      const txRes = await fetch(`/api/transactions/${AppState.activeEscrowTxId}`);
      const txData = await txRes.json();
      renderEscrowModalUI(txData.data);
    }
  } catch (err) {
    hideLoading();
    showToast('এসক্রো আপডেট ব্যর্থ', 'error');
  }
}

function closeEscrowModal() {
  document.getElementById('escrow-modal').classList.add('hidden');
}

// ─── WEATHER ADVISORY & LIVE WEATHER ────────────────────────────────────────
const WeatherLocation = {
  district: 'dhaka',
  lat: null,
  lon: null,
  name: ''
};

function loadSavedWeatherLocation() {
  try {
    const saved = JSON.parse(localStorage.getItem('bhorsha_weather_loc') || 'null');
    if (saved) {
      WeatherLocation.district = saved.district || 'dhaka';
      WeatherLocation.lat = saved.lat ?? null;
      WeatherLocation.lon = saved.lon ?? null;
      WeatherLocation.name = saved.name || '';
      const sel = document.getElementById('weather-district-select');
      if (sel && WeatherLocation.district) sel.value = WeatherLocation.district;
    }
  } catch (e) { /* ignore */ }
}

function saveWeatherLocation() {
  try {
    localStorage.setItem('bhorsha_weather_loc', JSON.stringify(WeatherLocation));
  } catch (e) { /* ignore */ }
}

function changeWeatherDistrict(district) {
  WeatherLocation.district = district;
  WeatherLocation.lat = null;
  WeatherLocation.lon = null;
  WeatherLocation.name = '';
  const resBox = document.getElementById('weather-area-results');
  if (resBox) resBox.style.display = 'none';
  saveWeatherLocation();
  loadLiveWeather(true);
}

function useDeviceWeatherLocation() {
  if (!navigator.geolocation) {
    showToast('আপনার ব্রাউজারে লোকেশন সুবিধা নেই', 'warning');
    return;
  }
  showToast('আপনার অবস্থান শনাক্ত করা হচ্ছে...', 'info');
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      WeatherLocation.lat = pos.coords.latitude;
      WeatherLocation.lon = pos.coords.longitude;
      WeatherLocation.district = '';
      WeatherLocation.name = 'আপনার বর্তমান অবস্থান (GPS)';
      saveWeatherLocation();
      loadLiveWeather(true);
    },
    () => {
      showToast('অবস্থান অনুমতি পাওয়া যায়নি, জেলা বা এলাকা সার্চ করুন', 'warning');
    },
    { timeout: 8000 }
  );
}

let weatherSearchTimer = null;
let weatherSearchAbort = null;
let weatherSearchItems = [];
let weatherSearchActiveIdx = -1;

function debouncedSearchWeatherArea() {
  clearTimeout(weatherSearchTimer);
  const input = document.getElementById('weather-area-input');
  const q = (input ? input.value : '').trim();
  if (q.length < 2) {
    const box = document.getElementById('weather-area-results');
    if (box) box.style.display = 'none';
    weatherSearchItems = [];
    weatherSearchActiveIdx = -1;
    return;
  }
  weatherSearchTimer = setTimeout(() => searchWeatherArea(true), 280);
}

function handleWeatherSearchKeydown(e) {
  const box = document.getElementById('weather-area-results');
  const isOpen = box && box.style.display !== 'none' && weatherSearchItems.length > 0;
  if (e.key === 'ArrowDown' && isOpen) {
    e.preventDefault();
    weatherSearchActiveIdx = (weatherSearchActiveIdx + 1) % weatherSearchItems.length;
    highlightWeatherSuggestion();
  } else if (e.key === 'ArrowUp' && isOpen) {
    e.preventDefault();
    weatherSearchActiveIdx = (weatherSearchActiveIdx - 1 + weatherSearchItems.length) % weatherSearchItems.length;
    highlightWeatherSuggestion();
  } else if (e.key === 'Escape') {
    if (box) box.style.display = 'none';
    weatherSearchActiveIdx = -1;
  } else if (e.key === 'Enter') {
    e.preventDefault();
    if (isOpen && weatherSearchActiveIdx >= 0 && weatherSearchItems[weatherSearchActiveIdx]) {
      const item = weatherSearchItems[weatherSearchActiveIdx];
      selectWeatherArea(item.lat, item.lon, item.name);
    } else {
      searchWeatherArea(false);
    }
  }
}

function highlightWeatherSuggestion() {
  const rows = document.querySelectorAll('#weather-area-results .yt-suggest-row');
  rows.forEach((row, idx) => {
    row.style.background = idx === weatherSearchActiveIdx ? '#F1F5F9' : '#fff';
  });
}

function escapeHtmlSafe(str) {
  return String(str || '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function highlightMatchText(text, query) {
  const safeText = escapeHtmlSafe(text);
  const tokens = (query || '').trim().split(/[\s,]+/).filter(t => t.length >= 2);
  if (tokens.length === 0) return safeText;
  let out = safeText;
  for (const tok of tokens) {
    const escaped = tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`(${escaped})`, 'gi'), '<strong>$1</strong>');
  }
  return out;
}

async function searchWeatherArea(silent = false) {
  const input = document.getElementById('weather-area-input');
  const box = document.getElementById('weather-area-results');
  const btn = document.getElementById('weather-area-search-btn');
  const q = (input ? input.value : '').trim();
  if (q.length < 2) {
    if (!silent) showToast('কমপক্ষে ২টি অক্ষর লিখে এলাকা খুঁজুন', 'warning');
    return;
  }

  if (weatherSearchAbort) weatherSearchAbort.abort();
  weatherSearchAbort = new AbortController();

  if (btn && !silent) {
    btn.disabled = true;
    btn.textContent = '⏳ খুঁজছে...';
  }
  try {
    const res = await fetch(`/api/weather/search?q=${encodeURIComponent(q)}`, { signal: weatherSearchAbort.signal });
    const data = await res.json();
    if (!box) return;
    box.style.display = 'block';
    weatherSearchActiveIdx = -1;

    if (!data.success || !data.results || data.results.length === 0) {
      weatherSearchItems = [];
      box.innerHTML = `<div style="padding: 12px 14px; font-size: 0.85rem; color: var(--text-muted);">"${escapeHtmlSafe(q)}" এর সাথে মিলে এমন এলাকা পাওয়া যায়নি। উপজেলা, জেলা বা পোস্টকোড লিখে চেষ্টা করুন।</div>`;
      return;
    }

    weatherSearchItems = data.results;
    box.innerHTML = '';
    data.results.forEach((item, idx) => {
      const row = document.createElement('div');
      row.className = 'yt-suggest-row';
      row.style.cssText = 'display: flex; align-items: center; gap: 10px; padding: 10px 14px; cursor: pointer; border-bottom: 1px solid #F1F5F9; font-size: 0.9rem; background: #fff; transition: background 0.15s;';
      row.innerHTML = `<span style="color: var(--text-muted); font-size: 0.95rem;">🔍</span><span style="flex: 1; color: var(--text-main);">${highlightMatchText(item.name, q)}</span><span style="font-size: 0.75rem; color: var(--brand-dark); font-weight: 600;">📍 দেখুন</span>`;
      row.onmouseenter = () => { weatherSearchActiveIdx = idx; highlightWeatherSuggestion(); };
      row.onclick = () => selectWeatherArea(item.lat, item.lon, item.name);
      box.appendChild(row);
    });
  } catch (err) {
    if (err.name === 'AbortError') return;
    if (!silent) showToast('এলাকা খুঁজতে সমস্যা হয়েছে', 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = '🔍 খুঁজুন';
    }
  }
}

document.addEventListener('click', (e) => {
  const input = document.getElementById('weather-area-input');
  const box = document.getElementById('weather-area-results');
  if (!box || !input) return;
  if (!box.contains(e.target) && e.target !== input) {
    box.style.display = 'none';
  }
});

function selectWeatherArea(lat, lon, name) {
  WeatherLocation.lat = lat;
  WeatherLocation.lon = lon;
  WeatherLocation.district = '';
  WeatherLocation.name = name;
  saveWeatherLocation();
  const input = document.getElementById('weather-area-input');
  if (input) input.value = name;
  const box = document.getElementById('weather-area-results');
  if (box) box.style.display = 'none';
  loadLiveWeather(true);
}

async function loadLiveWeather(forceRefresh = false) {
  const refreshBtn = document.getElementById('weather-refresh-btn');
  if (refreshBtn && forceRefresh) {
    refreshBtn.disabled = true;
    refreshBtn.textContent = '⏳ আপডেট হচ্ছে...';
  }
  try {
    const params = new URLSearchParams();
    if (WeatherLocation.lat && WeatherLocation.lon) {
      params.set('lat', WeatherLocation.lat);
      params.set('lon', WeatherLocation.lon);
      if (WeatherLocation.name) params.set('name', WeatherLocation.name);
    } else {
      params.set('district', WeatherLocation.district || 'dhaka');
    }
    if (forceRefresh) params.set('refresh', '1');

    const res = await fetch(`/api/weather/live?${params.toString()}`);
    const data = await res.json();
    if (!data.success) throw new Error(data.error || 'Weather fetch failed');

    renderLiveWeather(data);
  } catch (err) {
    console.warn('Live weather error:', err);
    const updatedEl = document.getElementById('live-weather-updated');
    if (updatedEl) updatedEl.textContent = 'অফলাইন/সংযোগ ত্রুটি';
  } finally {
    if (refreshBtn) {
      refreshBtn.disabled = false;
      refreshBtn.textContent = '🔄 আপডেট';
    }
  }
}

function renderLiveWeather(data) {
  const cur = data.current || {};
  const loc = data.location || {};
  const today = data.today || {};
  const days = data.days || [];

  const iconEl = document.getElementById('live-weather-icon');
  const tempEl = document.getElementById('live-weather-temp');
  const condEl = document.getElementById('live-weather-condition');
  const locEl = document.getElementById('live-weather-location');
  const updEl = document.getElementById('live-weather-updated');
  const humEl = document.getElementById('live-weather-humidity');
  const windEl = document.getElementById('live-weather-wind');
  const nowRainEl = document.getElementById('live-weather-now-rain');
  const todayRainEl = document.getElementById('live-weather-today-rain');
  const hourlyEl = document.getElementById('live-weather-hourly');
  const homeBadge = document.getElementById('home-weather-badge');
  const modeBadge = document.getElementById('weather-mode-badge');

  if (iconEl) iconEl.textContent = cur.icon || '🌤️';
  if (tempEl) tempEl.textContent = `${toBanglaNum(cur.temp)}°C`;
  if (condEl) condEl.textContent = cur.condition || 'স্বাভাবিক';
  if (locEl) locEl.textContent = loc.name_bn || 'ঢাকা';
  if (humEl) humEl.textContent = `${toBanglaNum(cur.humidity)}%`;
  if (windEl) windEl.textContent = `${toBanglaNum(cur.windSpeed)} কিমি/ঘ`;
  if (nowRainEl) {
    const mm = Number(cur.precipitation) || 0;
    nowRainEl.textContent = mm > 0 ? `হচ্ছে (${toBanglaNum(mm)} মিমি)` : 'নেই (০ মিমি)';
    nowRainEl.style.color = mm > 0 ? 'var(--danger)' : 'var(--brand-dark)';
  }
  if (todayRainEl) todayRainEl.textContent = `${toBanglaNum(today.rainProb ?? 0)}%`;
  if (homeBadge) homeBadge.textContent = `(${cur.icon || ''} ${toBanglaNum(cur.temp)}°C)`;

  if (hourlyEl && Array.isArray(data.nextHours) && data.nextHours.length > 0) {
    hourlyEl.innerHTML = `<span style="font-size: 0.78rem; font-weight: 700; color: var(--text-muted); white-space: nowrap;">ঘণ্টাভিত্তিক বৃষ্টি:</span>` +
      data.nextHours.map(h => `
        <div style="background: rgba(255,255,255,0.85); padding: 5px 10px; border-radius: var(--radius-sm); font-size: 0.78rem; text-align: center; white-space: nowrap;">
          <div style="font-weight: 700;">${toBanglaNum(h.time)}</div>
          <div style="color: ${h.rainProb > 50 ? 'var(--danger)' : 'var(--brand-dark)'}; font-weight: 600;">☔ ${toBanglaNum(h.rainProb)}%</div>
        </div>
      `).join('');
  }

  if (updEl && data.updatedAt) {
    const t = new Date(data.updatedAt);
    const timeStr = t.toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' });
    updEl.textContent = `সর্বশেষ আপডেট: ${timeStr}`;
  }

  if (modeBadge) {
    modeBadge.textContent = '🟢 রিয়েল-টাইম ডেটা';
    modeBadge.style.background = '#DCFCE7';
    modeBadge.style.color = 'var(--brand-dark)';
  }

  days.slice(0, 3).forEach((d, idx) => {
    const dayNum = idx + 1;
    AppState.weatherSettings[`day${dayNum}`] = d.rainProb;
    updateRainProb(dayNum, d.rainProb);
    const meta = document.getElementById(`weather-meta-${dayNum}`);
    if (meta) {
      meta.textContent = `(${d.icon} ${toBanglaNum(d.tempMin)}°-${toBanglaNum(d.tempMax)}°C)`;
    }
  });

  renderWeatherAdvisor(data);
}

function renderWeatherAdvisor(data) {
  const cur = data.current || {};
  const days = data.days || [];
  const tomorrow = days[0] || { rainProb: 0, precipSum: 0 };
  const day2 = days[1] || { rainProb: 0, precipSum: 0 };

  const soilPct = cur.soilMoisturePct;
  const humidity = Number(cur.humidity) || 0;
  const temp = Number(cur.temp) || 0;
  const dewPoint = cur.dewPoint;
  const nowPrecip = Number(cur.precipitation) || 0;
  const tmrRain = Number(tomorrow.rainProb) || 0;
  const tmrMm = Number(tomorrow.precipSum) || 0;
  const maxNext2Rain = Math.max(tmrRain, Number(day2.rainProb) || 0);

  // Soil moisture badge
  const soilBadge = document.getElementById('advisor-soil-badge');
  if (soilBadge) {
    soilBadge.textContent = soilPct !== null && soilPct !== undefined
      ? `🌱 মাটির আর্দ্রতা: ${toBanglaNum(soilPct)}%`
      : '🌱 মাটির আর্দ্রতা: সাধারণ';
  }

  // 1. Rainfall Alert
  const rainCard = document.getElementById('advisor-card-rainfall');
  const rainTag = document.getElementById('advisor-rain-tag');
  const rainText = document.getElementById('advisor-rain-text');
  if (rainCard && rainTag && rainText) {
    if (nowPrecip > 0) {
      rainCard.style.borderLeftColor = 'var(--danger)';
      rainTag.textContent = 'বৃষ্টি চলছে';
      rainTag.style.background = '#FEE2E2';
      rainTag.style.color = '#991B1B';
      rainText.textContent = `এই মুহূর্তে বৃষ্টি হচ্ছে (${toBanglaNum(nowPrecip)} মিমি)। ফসল ঢেকে রাখুন এবং জমিতে সেচ বন্ধ রাখুন।`;
    } else if (tmrRain >= 50) {
      rainCard.style.borderLeftColor = 'var(--danger)';
      rainTag.textContent = 'সতর্কতা';
      rainTag.style.background = '#FEE2E2';
      rainTag.style.color = '#991B1B';
      rainText.textContent = `আগামীকাল বৃষ্টির সম্ভাবনা রয়েছে (${toBanglaNum(tmrRain)}%)। জমিতে সেচ দেওয়ার আগে পূর্বাভাস বিবেচনা করুন।`;
    } else if (tmrRain >= 25) {
      rainCard.style.borderLeftColor = 'var(--accent-gold)';
      rainTag.textContent = 'হালকা সম্ভাবনা';
      rainTag.style.background = '#FEF3C7';
      rainTag.style.color = '#92400E';
      rainText.textContent = `আগামীকাল হালকা বৃষ্টির সম্ভাবনা (${toBanglaNum(tmrRain)}%) রয়েছে। সেচ ও ফসল কাটার আগে নজর রাখুন।`;
    } else {
      rainCard.style.borderLeftColor = 'var(--brand)';
      rainTag.textContent = 'শুষ্ক আবহাওয়া';
      rainTag.style.background = '#DCFCE7';
      rainTag.style.color = '#166534';
      rainText.textContent = `আগামীকাল বৃষ্টির সম্ভাবনা কম (${toBanglaNum(tmrRain)}%)। ফসল সংগ্রহ, শুকানো ও বাজারজাত করার জন্য অনুকূল সময়।`;
    }
  }

  // 2. Irrigation Advice
  const irrCard = document.getElementById('advisor-card-irrigation');
  const irrTag = document.getElementById('advisor-irr-tag');
  const irrText = document.getElementById('advisor-irr-text');
  if (irrCard && irrTag && irrText) {
    const isDrySoil = soilPct !== null && soilPct < 22;
    if (maxNext2Rain >= 50 || nowPrecip > 0) {
      irrCard.style.borderLeftColor = '#3B82F6';
      irrTag.textContent = 'সেচ স্থগিত';
      irrTag.style.background = '#DBEAFE';
      irrTag.style.color = '#1E40AF';
      irrText.textContent = `আসন্ন বৃষ্টির সম্ভাবনা (${toBanglaNum(maxNext2Rain)}%) থাকায় এখনই অতিরিক্ত সেচের প্রয়োজন নেই; বরং জমির পানি নিষ্কাশন ঠিক রাখুন।`;
    } else if (isDrySoil) {
      irrCard.style.borderLeftColor = 'var(--accent-gold)';
      irrTag.textContent = 'সেচ প্রয়োজন';
      irrTag.style.background = '#FEF3C7';
      irrTag.style.color = '#92400E';
      irrText.textContent = `মাটির আর্দ্রতা কম (${toBanglaNum(soilPct)}%) এবং পর্যাপ্ত বৃষ্টির সম্ভাবনা না থাকায় পরিমিত সেচের প্রয়োজন হতে পারে।`;
    } else {
      irrCard.style.borderLeftColor = '#10B981';
      irrTag.textContent = 'পর্যাপ্ত আর্দ্রতা';
      irrTag.style.background = '#DCFCE7';
      irrTag.style.color = '#166534';
      const soilInfo = soilPct !== null ? ` (${toBanglaNum(soilPct)}%)` : '';
      irrText.textContent = `মাটির আর্দ্রতা${soilInfo} স্বাভাবিক রয়েছে। মাটি শুকিয়ে গেলে তবেই হালকা সেচ দিন।`;
    }
  }

  // 3. Fertilizer Advice
  const fertCard = document.getElementById('advisor-card-fertilizer');
  const fertTag = document.getElementById('advisor-fert-tag');
  const fertText = document.getElementById('advisor-fert-text');
  if (fertCard && fertTag && fertText) {
    if (nowPrecip > 0 || tmrRain >= 50 || tmrMm >= 5) {
      fertCard.style.borderLeftColor = 'var(--danger)';
      fertTag.textContent = 'এড়িয়ে চলুন';
      fertTag.style.background = '#FEE2E2';
      fertTag.style.color = '#991B1B';
      fertText.textContent = `ভারী বা মাঝারি বৃষ্টির সম্ভাবনা থাকায় এখন সার প্রয়োগ এড়িয়ে চলুন, নইলে বৃষ্টির পানিতে সার ধুয়ে নষ্ট হতে পারে।`;
    } else {
      fertCard.style.borderLeftColor = '#10B981';
      fertTag.textContent = 'উপযুক্ত সময়';
      fertTag.style.background = '#DCFCE7';
      fertTag.style.color = '#166534';
      fertText.textContent = `আগামী ২৪–৪৮ ঘণ্টায় ভারী বৃষ্টির ঝুঁকি না থাকায় ফসলের চাহিদা অনুযায়ী সুষম সার প্রয়োগ করা নিরাপদ।`;
    }
  }

  // 4. Disease Risk Alert (temp, humidity, rainfall, dew point / leaf wetness)
  const disCard = document.getElementById('advisor-card-disease');
  const disTag = document.getElementById('advisor-dis-tag');
  const disText = document.getElementById('advisor-dis-text');
  if (disCard && disTag && disText) {
    const leafWetnessClose = dewPoint !== null && (temp - dewPoint) <= 3;
    if ((humidity >= 80 && temp >= 18 && temp <= 32) || (nowPrecip > 0 && humidity >= 75) || (leafWetnessClose && humidity >= 75)) {
      disCard.style.borderLeftColor = 'var(--danger)';
      disTag.textContent = 'উচ্চ ঝুঁকি';
      disTag.style.background = '#FEE2E2';
      disTag.style.color = '#991B1B';
      disText.textContent = `তাপমাত্রা (${toBanglaNum(temp)}°C), উচ্চ আর্দ্রতা (${toBanglaNum(humidity)}%) ও পাতার আর্দ্রতার কারণে ছত্রাক ও পচন রোগের ঝুঁকি রয়েছে।`;
    } else if (humidity >= 65 || maxNext2Rain >= 50) {
      disCard.style.borderLeftColor = '#F59E0B';
      disTag.textContent = 'মাঝারি ঝুঁকি';
      disTag.style.background = '#FEF3C7';
      disTag.style.color = '#92400E';
      disText.textContent = `তাপমাত্রা (${toBanglaNum(temp)}°C) ও আর্দ্রতা (${toBanglaNum(humidity)}%) মাঝারি থাকায় পাতা ভেজা থাকলে রোগ দেখা দিতে পারে—জমি পর্যবেক্ষণ করুন।`;
    } else {
      disCard.style.borderLeftColor = '#10B981';
      disTag.textContent = 'কম ঝুঁকি';
      disTag.style.background = '#DCFCE7';
      disTag.style.color = '#166534';
      disText.textContent = `তাপমাত্রা (${toBanglaNum(temp)}°C), আর্দ্রতা (${toBanglaNum(humidity)}%) ও পাতার আর্দ্রতা স্বাভাবিক থাকায় রোগের ঝুঁকি বর্তমানে কম।`;
    }
  }
}

function updateRainProb(day, val) {
  const pctText = document.getElementById(`rain-pct-${day}`);
  const bar = document.getElementById(`rain-bar-${day}`);
  if (pctText) pctText.textContent = `${toBanglaNum(val)}%`;
  if (bar) {
    bar.style.width = `${val}%`;
    if (val > 60) {
      bar.style.background = 'var(--danger)';
    } else if (val > 35) {
      bar.style.background = 'var(--accent-gold)';
    } else {
      bar.style.background = 'var(--brand)';
    }
  }
  evaluateWeatherRisk();
}

function toggleWeatherPerishable(isPerish) {
  AppState.weatherSettings.is_perishable = isPerish;
  const pBtn = document.getElementById('weather-perish-btn');
  const npBtn = document.getElementById('weather-nonperish-btn');
  if (isPerish) {
    pBtn.className = 'btn btn-sm btn-primary';
    npBtn.className = 'btn btn-sm btn-outline';
  } else {
    pBtn.className = 'btn btn-sm btn-outline';
    npBtn.className = 'btn btn-sm btn-primary';
  }
  evaluateWeatherRisk();
}

function evaluateWeatherRisk() {
  const s1 = Number(AppState.weatherSettings.day1) || 0;
  const s2 = Number(AppState.weatherSettings.day2) || 0;
  const s3 = Number(AppState.weatherSettings.day3) || 0;

  const isPerish = AppState.weatherSettings.is_perishable;
  const highest = Math.max(s1, s2, s3);
  const alertBox = document.getElementById('weather-alert-box');

  if (highest > 60 && isPerish) {
    alertBox.style.background = '#FEF2F2';
    alertBox.style.borderLeftColor = 'var(--danger)';
    alertBox.innerHTML = `⚠️ আগামী ৩ দিনের মধ্যে বৃষ্টির সম্ভাবনা ${toBanglaNum(highest)}%! ফসল পচনশীল হওয়ায় কোনো বিলম্ব না করে দ্রুত বিক্রি নিশ্চিত করুন।`;
  } else {
    alertBox.style.background = '#F0FDF4';
    alertBox.style.borderLeftColor = 'var(--brand)';
    alertBox.innerHTML = `✅ আবহাওয়া সামগ্রিকভাবে অনুকূল। বৃষ্টির কোনো মারাত্মক ঝুঁকি নেই, স্বাভাবিক দর যাচাই করে বিক্রি করুন।`;
  }
}

// ─── ADMIN PANEL DATA & CONTROL ────────────────────────────────────────────
async function loadAdminData() {
  showLoading('অ্যাডমিন ডেটা লোড হচ্ছে...');
  try {
    const [statsRes, usersRes] = await Promise.all([
      authFetch('/api/admin/stats'),
      authFetch('/api/admin/users')
    ]);

    const statsData = await statsRes.json();
    const usersData = await usersRes.json();
    hideLoading();

    if (statsData.success && statsData.stats) {
      const s = statsData.stats;
      document.getElementById('admin-stat-users').textContent = toBanglaNum(s.total_users);
      document.getElementById('admin-stat-crops').textContent = toBanglaNum(s.total_crops);
      document.getElementById('admin-stat-listings').textContent = toBanglaNum(s.total_listings);
      document.getElementById('admin-stat-tx').textContent = toBanglaNum(s.completed_transactions);
    }

    renderAdminPricesTable();

    if (usersData.success && usersData.data) {
      renderAdminUsersTable(usersData.data);
    }
  } catch (err) {
    hideLoading();
    console.error('Admin load error:', err);
  }
}

function renderAdminPricesTable() {
  const tbody = document.getElementById('admin-prices-tbody');
  tbody.innerHTML = AppState.prices.map(p => `
    <tr>
      <td><strong>${p.icon} ${p.name_bn}</strong></td>
      <td>${p.category}</td>
      <td style="color:var(--brand-dark); font-weight:800;">৳${p.wholesale}/${p.unit}</td>
      <td style="color:var(--text-muted);">৳${p.retail}/${p.unit}</td>
      <td>+৳${(p.retail - p.wholesale).toFixed(0)}</td>
      <td>${p.trend === 'up' ? '🟢 উর্ধ্বমুখী' : (p.trend === 'down' ? '🔴 নিম্নমুখী' : '⚪ স্থিতিশীল')}</td>
      <td>${p.market || 'কারওয়ান বাজার'}</td>
      <td>
        <button class="btn btn-sm btn-outline" onclick="selectCropFromCard('${p.crop_id}')">টেস্ট</button>
      </td>
    </tr>
  `).join('');
}

function renderAdminUsersTable(users) {
  const tbody = document.getElementById('admin-users-tbody');
  tbody.innerHTML = users.map(u => `
    <tr>
      <td><strong>${u.name}</strong></td>
      <td>${u.phone}</td>
      <td><span class="nav-role-badge role-${u.role}">${u.role}</span></td>
      <td>${toBanglaNum(u.reputation_score)}</td>
      <td>${toBanglaNum(u.total_deals)}</td>
      <td>${u.location || '—'}</td>
      <td>
        ${u.role !== 'admin' ? `<button class="btn btn-sm btn-danger" onclick="adminDeleteUser('${u.id}')">মুছুন</button>` : '—'}
      </td>
    </tr>
  `).join('');
}

function openAddPriceModal() {
  document.getElementById('modal-admin-add-price').classList.remove('hidden');
}

async function handleAdminAddCropSubmit(event) {
  event.preventDefault();
  const name_bn = document.getElementById('admin-crop-name-bn').value.trim();
  const category = document.getElementById('admin-crop-category').value;
  const wholesale = document.getElementById('admin-crop-wholesale').value;
  const retail = document.getElementById('admin-crop-retail').value;
  const icon = document.getElementById('admin-crop-icon').value.trim() || '🌿';

  showLoading('সংরক্ষণ হচ্ছে...');
  try {
    const res = await authFetch('/api/admin/crops', {
      method: 'POST',
      body: JSON.stringify({ name_bn, category, wholesale, retail, icon })
    });
    const data = await res.json();
    hideLoading();
    if (data.success) {
      closeModal('modal-admin-add-price');
      showToast('নতুন ফসল ও বাজার দর সফলভাবে যুক্ত হয়েছে! ✅', 'success');
      await loadCropsAndPrices();
      renderAdminPricesTable();
    }
  } catch (e) {
    hideLoading();
    showToast('যুক্ত করতে ব্যর্থ', 'error');
  }
}

async function adminDeleteUser(userId) {
  if (!confirm('আপনি কি এই ইউজার ডিলিট করতে চান?')) return;
  try {
    const res = await authFetch(`/api/admin/users/${userId}`, { method: 'DELETE' });
    const data = await res.json();
    if (data.success) {
      showToast('ইউজার ডিলিট করা হয়েছে', 'info');
      loadAdminData();
    }
  } catch (e) {
    showToast('ডিলিট ব্যর্থ', 'error');
  }
}

// ─── NOTIFICATIONS ──────────────────────────────────────────────────────────
async function toggleNotificationsModal() {
  showLoading('বিজ্ঞপ্তি লোড হচ্ছে...');
  try {
    const res = await authFetch('/api/notifications');
    const data = await res.json();
    hideLoading();

    const list = data.data || [];
    let msg = list.length > 0 ? list.map(n => `• ${n.title}: ${n.message}`).join('\n\n') : 'কোনো নতুন বিজ্ঞপ্তি নেই।';
    alert(`🔔 আপনার সাম্প্রতিক নোটিফিকেশন:\n\n${msg}`);
  } catch (e) {
    hideLoading();
  }
}

// ─── 2-MINUTE QUICK DEMO TOUR ──────────────────────────────────────────────
async function executeQuickDemoTour() {
  showLoading('২ মিনিটের ফুল ডেমো ডেটা তৈরি ও লোড হচ্ছে...');
  try {
    // 1. Seed demo database
    await fetch('/api/demo-seed', { method: 'POST' });

    // 2. Refresh crops & listings
    await loadCropsAndPrices();
    await loadMarketplaceListings();

    // 3. Set demo tomato and calculation
    const tomato = AppState.prices.find(p => p.name_bn === 'টমেটো') || AppState.prices[0];
    AppState.selectedCropForMM = tomato;
    AppState.selectedCropForGrading = tomato;

    document.getElementById('mm-crop-select').value = tomato.crop_id;
    document.getElementById('mm-offer-input').value = '25';
    document.getElementById('mm-qty-input').value = '120';
    document.getElementById('mm-grade-select').value = 'A';

    calculateMiddlemanScorePreview();

    hideLoading();
    showToast('ডেমো ডেটা সফলভাবে সেট হয়েছে! চলুন দালাল ধরা স্কোর দেখি...', 'success');
    switchMainTab('middleman');
  } catch (err) {
    hideLoading();
    showToast('ডেমো লোড করতে সমস্যা হয়েছে', 'error');
  }
}

// ─── VOICE INPUT VIA WEB SPEECH API ─────────────────────────────────────────
function triggerVoiceInput(targetInputId) {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    showToast('আপনার ব্রাউজারে ভয়েস ইনপুট সমর্থিত নয় (Chrome ব্যবহার করুন)', 'warning');
    return;
  }

  const recognition = new SpeechRecognition();
  recognition.lang = 'bn-BD';
  recognition.interimResults = false;

  showToast('কথা বলুন... শুনছি 🎙️', 'info');

  recognition.onresult = (event) => {
    const transcript = event.results[0][0].transcript;
    // Extract numbers from Bangla/English speech
    const num = transcript.replace(/[^\d.০১২৩৪৫৬৭৮৯]/g, '');
    const converted = fromBanglaNum(num);

    const input = document.getElementById(targetInputId);
    if (converted && input) {
      input.value = converted;
      input.dispatchEvent(new Event('input'));
      showToast(`ইনপুট শনাক্ত: ${converted}`, 'success');
    } else if (input) {
      input.value = transcript;
    }
  };

  recognition.onerror = () => {
    showToast('ভয়েস বুঝতে সমস্যা হয়েছে, আবার চেষ্টা করুন', 'warning');
  };

  recognition.start();
}

// ─── SETTINGS & PERSISTENCE ─────────────────────────────────────────────────
function openSettingsModal() {
  document.getElementById('modal-settings').classList.remove('hidden');
}

function loadSavedSettings() {
  const key = localStorage.getItem('bhorsha_claude_api_key');
  if (key) {
    const input = document.getElementById('settings-api-key');
    if (input) input.value = key;
  }
}

function saveSettings() {
  const key = document.getElementById('settings-api-key').value.trim();
  if (key) {
    localStorage.setItem('bhorsha_claude_api_key', key);
    showToast('API Key সফলভাবে সংরক্ষিত হয়েছে ✅', 'success');
  }
  closeModal('modal-settings');
}

async function resetAllDemoData() {
  if (!confirm('আপনি কি সব পরীক্ষামূলক ডেটা রিসেট করতে চান?')) return;
  showLoading('ডেটা রিসেট হচ্ছে...');
  try {
    await fetch('/api/reset', { method: 'POST' });
    hideLoading();
    closeModal('modal-settings');
    showToast('সব ডেটা রিসেট সম্পন্ন হয়েছে', 'info');
    location.reload();
  } catch (e) {
    hideLoading();
    showToast('রিসেট ব্যর্থ', 'error');
  }
}

// ─── UTILITY HELPERS ────────────────────────────────────────────────────────
function closeModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) modal.classList.add('hidden');
}

function showLoading(msg = 'প্রক্রিয়াকরণ চলছে...') {
  const text = document.getElementById('loading-text');
  if (text) text.textContent = msg;
  const overlay = document.getElementById('loading-overlay');
  if (overlay) overlay.classList.remove('hidden');
}

function hideLoading() {
  const overlay = document.getElementById('loading-overlay');
  if (overlay) overlay.classList.add('hidden');
}

function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `<span>${type === 'success' ? '✅' : (type === 'error' ? '❌' : 'ℹ️')}</span> <span>${message}</span>`;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    setTimeout(() => toast.remove(), 250);
  }, 3200);
}

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
function toBanglaNum(num) {
  if (num === null || num === undefined) return '';
  return String(num).replace(/[0-9]/g, d => BN_DIGITS[parseInt(d)]);
}

function fromBanglaNum(str) {
  if (!str) return '';
  const map = { '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4', '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9' };
  return str.replace(/[০-৯]/g, d => map[d] || d);
}
