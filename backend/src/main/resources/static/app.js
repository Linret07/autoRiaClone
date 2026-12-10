const API = '/api';
const SESSION_STORAGE_KEY = 'autoriaSession';
const FAVORITES_STORAGE_KEY = 'autoriaFavorites';
let token = '';
let currentUser = null;
let currentAdDetails = null;
let editingAdId = null;
let allAdsCache = [];
let selectedCondition = 'ALL';
let currentFilteredAds = [];
let currentPage = 1;
const ADS_PER_PAGE = 9;

const REGION_NAMES = {
    KYIV: 'Київ',
    LVIV: 'Львів',
    ODESA: 'Одеса',
    KHARKIV: 'Харків',
    DNIPRO: 'Дніпро'
};

/* Блокування мінуса та некоректних символів у числових полях */
function preventNegativeInputs() {
    ['filterYearFrom', 'filterMaxPrice', 'year', 'price', 'editPrice'].forEach(id => {
        const input = document.getElementById(id);
        if (!input) return;

        input.addEventListener('keydown', (e) => {
            if (e.key === '-' || e.key === 'e' || e.key === 'E') {
                e.preventDefault();
            }
        });

        input.addEventListener('input', () => {
            if (Number(input.value) < 0) {
                input.value = '';
            }
        });
    });
}

/* Навігація між каталогом, сторінкою авто та кабінетом профілю */
function hideAllPages() {
    const catalog = document.getElementById('catalogPage');
    const detail = document.getElementById('adDetailPage');
    const profilePage = document.getElementById('profilePage');
    if (catalog) catalog.style.display = 'none';
    if (detail) detail.style.display = 'none';
    if (profilePage) profilePage.style.display = 'none';
}

function handleRoute() {
    const adMatch = window.location.hash.match(/^#\/ads\/(\d+)$/);
    const profileMatch = window.location.hash.match(/^#\/profile\/(account|selling|buying|stats)$/);

    if (adMatch) {
        openAdDetails(adMatch[1]);
    } else if (profileMatch) {
        if (!token || !currentUser) {
            goHome();
            openAuthModal('login');
            return;
        }
        renderProfileSection(profileMatch[1]);
    } else {
        hideAllPages();
        const catalog = document.getElementById('catalogPage');
        if (catalog) catalog.style.display = 'block';
    }
}

function goHome() {
    window.location.hash = '#/';
    hideAllPages();
    const catalog = document.getElementById('catalogPage');
    if (catalog) catalog.style.display = 'block';
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function openAdPage(adId) {
    window.location.hash = `#/ads/${adId}`;
}

function navigateToProfile(section) {
    closeProfileMenu();
    window.location.hash = `#/profile/${section}`;
}

window.addEventListener('hashchange', handleRoute);

/* Керування каскадним меню профілю */
function toggleProfileMenu(event) {
    event.stopPropagation();
    const wrap = document.getElementById('profileMenuWrap');
    if (wrap) wrap.classList.toggle('open');
}

function closeProfileMenu() {
    const wrap = document.getElementById('profileMenuWrap');
    if (wrap) wrap.classList.remove('open');
}

document.addEventListener('click', (event) => {
    const wrap = document.getElementById('profileMenuWrap');
    if (wrap && !wrap.contains(event.target)) {
        closeProfileMenu();
    }
});

/* Модальні вікна */
function openAuthModal(mode = 'login') {
    switchAuth(mode);
    document.getElementById('authModal').style.display = 'flex';
}

function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
}

function closeModalOnBackdrop(e, id) {
    if (e.target.id === id) closeModal(id);
}

function handleSellClick() {
    if (!token || !currentUser) {
        openAuthModal('login');
        document.getElementById('session').textContent = 'Щоб додати авто, увійдіть як продавець (SELLER)';
        return;
    }
    const canCreate = String(currentUser.role).includes('SELLER') || String(currentUser.role).includes('ADMIN');
    if (!canCreate) {
        alert('Ви увійшли як Покупець (BUYER). Зареєструйте акаунт Продавця (SELLER), щоб виставляти авто.');
        return;
    }
    document.getElementById('result').textContent = '';
    document.getElementById('sellModal').style.display = 'flex';
}

/* Авторизація, реєстрація та покупка PREMIUM */
function switchAuth(mode) {
    const isLogin = mode === 'login';
    document.getElementById('authTitle').textContent = isLogin ? 'Вхід в особистий кабінет' : 'Реєстрація на AUTO.RIA';
    document.getElementById('loginForm').style.display = isLogin ? 'block' : 'none';
    document.getElementById('registerForm').style.display = isLogin ? 'none' : 'block';
    document.getElementById('session').textContent = '';
}

function applySession(d) {
    token = d.token;
    currentUser = d;
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(d));
    closeModal('authModal');

    const accountType = d.accountType || 'BASIC';
    const trigger = document.getElementById('profileMenuTrigger');
    if (trigger) {
        trigger.title = `${d.email || d.username || ''} (${d.role}, ${accountType})`;
    }

    const upgradeBtn = document.getElementById('upgradeBtn');
    if (upgradeBtn) {
        const isSeller = String(d.role).includes('SELLER');
        upgradeBtn.style.display = (isSeller && accountType === 'BASIC') ? 'inline-block' : 'none';
    }

    const authBtn = document.getElementById('authOpenBtn');
    if (authBtn) authBtn.style.display = 'none';

    const profileWrap = document.getElementById('profileMenuWrap');
    if (profileWrap) profileWrap.style.display = 'inline-block';

    loadAds();
}

function restoreSession() {
    const saved = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!saved) return false;

    try {
        const session = JSON.parse(saved);
        if (!session.token || !session.email) throw new Error('Некоректна сесія');
        applySession(session);
        return true;
    } catch (e) {
        localStorage.removeItem(SESSION_STORAGE_KEY);
        return false;
    }
}

async function login() {
    const message = document.getElementById('session');
    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value;
    if (!email || !password) {
        message.textContent = 'Введіть email і пароль';
        return;
    }

    try {
        const r = await fetch(API + '/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password })
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) {
            message.textContent = d.error || d.message || 'Невірний email або пароль';
            return;
        }
        applySession(d);
    } catch (e) {
        message.textContent = 'Сервер недоступний. Перевірте, чи запущений backend.';
    }
}

async function register() {
    const selectedRole = document.getElementById('regRole').value;
    const r = await fetch(`${API}/auth/register?roleName=${encodeURIComponent(selectedRole)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            fullName: document.getElementById('regName').value.trim(),
            email: document.getElementById('regEmail').value.trim(),
            phone: document.getElementById('regPhone').value.trim(),
            password: document.getElementById('regPassword').value
        })
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
        const details = d.errors ? Object.values(d.errors).join('; ') : '';
        const duplicateEmail = r.status === 400 && d.error === 'Email вже використовується';
        if (duplicateEmail) {
            switchAuth('login');
            document.getElementById('email').value = document.getElementById('regEmail').value.trim();
            document.getElementById('session').textContent = 'Ця пошта вже зареєстрована. Введіть пароль для входу.';
        } else {
            document.getElementById('session').textContent =
                details || d.error || d.message || 'Помилка реєстрації (перевірте дані)';
        }
        return;
    }
    if (d.token) {
        applySession(d);
    } else {
        switchAuth('login');
        document.getElementById('session').textContent = 'Реєстрація успішна! Тепер увійдіть.';
    }
}

function logout() {
    token = '';
    currentUser = null;
    localStorage.removeItem(SESSION_STORAGE_KEY);
    closeProfileMenu();

    const profileWrap = document.getElementById('profileMenuWrap');
    if (profileWrap) profileWrap.style.display = 'none';

    const upgradeBtn = document.getElementById('upgradeBtn');
    if (upgradeBtn) upgradeBtn.style.display = 'none';

    const authBtn = document.getElementById('authOpenBtn');
    if (authBtn) authBtn.style.display = 'inline-block';

    goHome();
    renderAds(allAdsCache);
}

/* Вміст розділів особистого кабінету та статистики */
function getFavoriteIds() {
    if (!currentUser || !currentUser.email) return [];
    try {
        const allFavs = JSON.parse(localStorage.getItem(FAVORITES_STORAGE_KEY) || '{}');
        return Array.isArray(allFavs[currentUser.email]) ? allFavs[currentUser.email] : [];
    } catch (e) {
        return [];
    }
}

async function renderProfileSection(section) {
    hideAllPages();
    const profilePage = document.getElementById('profilePage');
    profilePage.style.display = 'block';
    window.scrollTo({ top: 0, behavior: 'smooth' });

    ['account', 'selling', 'buying', 'stats'].forEach(tab => {
        const btn = document.getElementById('profileTab-' + tab);
        if (btn) btn.classList.toggle('active', tab === section);
    });

    const content = document.getElementById('profileSectionContent');
    const accountType = currentUser.accountType || 'BASIC';
    const myAds = allAdsCache.filter(a => a.seller?.email === currentUser.email);
    const favIds = getFavoriteIds();

    if (section === 'account') {
        const sellerFromAd = myAds[0]?.seller || {};
        const displayName = currentUser.fullName || currentUser.username || sellerFromAd.fullName || 'Не вказано';
        const displayPhone = currentUser.phone || sellerFromAd.phone || '';

        content.innerHTML = `
            <h2>Інформація про аккаунт</h2>
            <div class="profile-info-grid">
                <div class="profile-info-item">
                    <span>Email</span>
                    <strong>${currentUser.email || '—'}</strong>
                </div>
                <div class="profile-info-item">
                    <span>Ім'я</span>
                    <strong>${displayName}</strong>
                </div>
                ${displayPhone ? `
                <div class="profile-info-item">
                    <span>Телефон</span>
                    <strong>${displayPhone}</strong>
                </div>
                ` : ''}
                <div class="profile-info-item">
                    <span>Роль на платформі</span>
                    <strong>${currentUser.role || 'USER'}</strong>
                </div>
                <div class="profile-info-item">
                    <span>Тарифний план</span>
                    <strong>${accountType}</strong>
                </div>
            </div>
            ${accountType === 'BASIC' && String(currentUser.role).includes('SELLER') ? `
                <div style="margin-top: 18px;">
                    <button type="button" class="btn-premium" onclick="buyPremium()">⭐ Перейти на PREMIUM</button>
                </div>
            ` : ''}
        `;
    } else if (section === 'selling') {
        content.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
                <h2 style="margin:0;">Продаю (${myAds.length})</h2>
                <button type="button" class="btn-sell" onclick="handleSellClick()">+ Додати авто</button>
            </div>
            ${myAds.length ? `
                <div class="profile-ads-grid">
                    ${myAds.map(a => renderMiniAdCard(a)).join('')}
                </div>
            ` : '<p style="margin-top:14px; color:#64748b;">У вас поки немає активних оголошень про продаж.</p>'}
        `;
    } else if (section === 'buying') {
        const savedAds = allAdsCache.filter(a => favIds.includes(a.id));
        content.innerHTML = `
            <h2>Купую — Обрані автомобілі (${savedAds.length})</h2>
            ${savedAds.length ? `
                <div class="profile-ads-grid">
                    ${savedAds.map(a => renderMiniAdCard(a)).join('')}
                </div>
            ` : '<p style="margin-top:14px; color:#64748b;">Список порожній. Натисніть ♡ на картці будь-якого авто в каталозі, щоб зберегти його сюди.</p>'}
        `;
    } else if (section === 'stats') {
        const totalSumUsd = myAds.reduce((acc, a) => acc + Number(a.priceUsd ?? a.price ?? 0), 0);
        const isPremium = accountType === 'PREMIUM';

        content.innerHTML = `
            <h2>📊 Статистика акаунту</h2>
            <div class="profile-info-grid">
                <div class="profile-info-item">
                    <span>Оголошень у продажі</span>
                    <strong>${myAds.length}</strong>
                </div>
                <div class="profile-info-item">
                    <span>Авто в обраному (Купую)</span>
                    <strong>${favIds.length}</strong>
                </div>
                <div class="profile-info-item">
                    <span>Загальна вартість ваших авто</span>
                    <strong style="color:#3c9806;">${totalSumUsd.toLocaleString('uk-UA')} $</strong>
                </div>
                <div class="profile-info-item">
                    <span>Статус аналітики</span>
                    <strong>${isPremium ? '⭐ PREMIUM активний' : '🔒 Базовий (BASIC)'}</strong>
                </div>
            </div>
            <div id="profileDetailedStats" style="margin-top: 20px;"></div>
        `;

        const detailedContainer = document.getElementById('profileDetailedStats');
        if (!myAds.length) {
            detailedContainer.innerHTML = '<p style="color:#64748b;">Додайте хоча б одне оголошення, щоб бачити статистику переглядів.</p>';
            return;
        }

        if (!isPremium) {
            detailedContainer.innerHTML = `
                <div class="ad-stats" style="margin-top: 0;">
                    <div class="stats-upgrade">
                        <strong>Детальна статистика переглядів кожного оголошення</strong>
                        <span>Кількість переглядів за сьогодні, тиждень, місяць та середня ринкова ціна доступні з тарифом PREMIUM.</span>
                        <button type="button" class="btn-premium" onclick="buyPremium()">⭐ Підключити Premium — 299 грн</button>
                    </div>
                </div>
            `;
            return;
        }

        detailedContainer.innerHTML = '<p style="color:#64748b;">Завантаження статистики по кожному оголошенню...</p>';
        const statsRows = await Promise.all(myAds.map(async ad => {
            const brand = typeof ad.brand === 'object' ? ad.brand?.name : (ad.brandName || ad.brand || '');
            const model = typeof ad.model === 'object' ? ad.model?.name : (ad.modelName || ad.model || '');
            try {
                const r = await fetch(`${API}/ads/${ad.id}/stats`, {
                    headers: { Authorization: 'Bearer ' + token }
                });
                if (r.ok) {
                    return { ad, title: `${brand} ${model} ${ad.year || ''}`, st: await r.json(), err: null };
                }
                const errData = await r.json().catch(() => ({}));
                return {
                    ad,
                    title: `${brand} ${model} ${ad.year || ''}`,
                    st: null,
                    err: errData.message || (r.status === 403 ? 'Немає доступу (перезайдіть у PREMIUM-акаунт)' : 'Статистика тимчасово недоступна')
                };
            } catch (e) {
                return { ad, title: `${brand} ${model} ${ad.year || ''}`, st: null, err: 'Помилка з’єднання' };
            }
        }));

        const totalViewsAll = statsRows.reduce((sum, item) => sum + Number(item.st?.totalViews || 0), 0);
        detailedContainer.innerHTML = `
            <h3 style="margin: 0 0 12px; font-size: 17px;">Перегляди по оголошеннях (усього: ${totalViewsAll.toLocaleString('uk-UA')})</h3>
            <div class="profile-stats-list">
                ${statsRows.map(({ ad, title, st, err }) => `
                    <div class="profile-stat-row">
                        <span class="profile-stat-row-title" onclick="openAdPage(${ad.id})">${title}</span>
                        <div class="profile-stat-metrics">
                            ${st ? `
                                <span>👁️ Усього: <strong>${Number(st.totalViews || 0).toLocaleString('uk-UA')}</strong></span>
                                <span>Сьогодні: <strong>${Number(st.viewsToday || 0).toLocaleString('uk-UA')}</strong></span>
                                <span>Тиждень: <strong>${Number(st.viewsWeek || 0).toLocaleString('uk-UA')}</strong></span>
                                <span>Середня в регіоні: <strong style="color:#3c9806;">${Number(st.averagePriceInRegionUsd || 0).toLocaleString('uk-UA')} $</strong></span>
                            ` : `<span>${err}</span>`}
                        </div>
                    </div>
                `).join('')}
            </div>
        `;
    }
}

function renderMiniAdCard(a) {
    const brand = typeof a.brand === 'object' ? a.brand?.name : (a.brandName || a.brand || '');
    const model = typeof a.model === 'object' ? a.model?.name : (a.modelName || a.model || '');
    const regionLabel = REGION_NAMES[a.region] || a.region || 'Україна';
    const price = Number(a.priceUsd ?? a.price ?? 0).toLocaleString('uk-UA');

    return `
        <article class="ria-card" onclick="openAdPage(${a.id})" style="cursor:pointer;">
            <div class="ria-photo-box">
                ${isDisplayableImage(a.imageUrl)
        ? `<img src="${a.imageUrl}" alt="${brand} ${model}">`
        : `<div class="ria-no-photo">🚗 ${brand} ${model}<span>Фото не додано</span></div>`}
            </div>
            <div class="ria-content">
                <h3 class="ria-title">${brand} ${model} ${a.year || ''}</h3>
                <div class="ria-price-row">
                    <span class="ria-price-usd">${price} $</span>
                </div>
                <div class="ria-specs">
                    <div class="ria-spec-item">📍 ${regionLabel}</div>
                    <div class="ria-spec-item">📅 ${a.year || ''} р.</div>
                </div>
            </div>
        </article>
    `;
}

async function buyPremium() {
    if (!token || !currentUser) return;
    document.getElementById('premiumPaymentMessage').textContent = '';
    document.getElementById('premiumModal').style.display = 'flex';
}

async function confirmPremiumPurchase() {
    try {
        const message = document.getElementById('premiumPaymentMessage');
        message.textContent = '';
        const r = await fetch(API + '/auth/upgrade-premium', {
            method: 'POST',
            headers: {
                Authorization: 'Bearer ' + token,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                cardNumber: document.getElementById('premiumCardNumber').value,
                expiry: document.getElementById('premiumExpiry').value,
                cvv: document.getElementById('premiumCvv').value
            })
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) {
            message.textContent = d.message || 'Не вдалося провести оплату';
            return;
        }

        currentUser.accountType = 'PREMIUM';
        currentUser.premiumExpiresAt = d.premiumExpiresAt;
        localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(currentUser));
        const trigger = document.getElementById('profileMenuTrigger');
        if (trigger) {
            trigger.title = `${currentUser.email || ''} (${currentUser.role}, PREMIUM)`;
        }
        const upgradeBtn = document.getElementById('upgradeBtn');
        if (upgradeBtn) upgradeBtn.style.display = 'none';
        closeModal('premiumModal');
        alert(d.message || 'Акаунт успішно оновлено до PREMIUM!');
        const stats = document.getElementById('adStats');
        if (stats && stats.dataset.adId) loadAdStats(stats.dataset.adId, true);
        if (window.location.hash.startsWith('#/profile/')) handleRoute();
    } catch (e) {
        document.getElementById('premiumPaymentMessage').textContent = 'Помилка з’єднання з сервером';
    }
}

/* Курси валют у шапці */
async function loadRates() {
    try {
        const r = await fetch(API + '/rates');
        if (!r.ok) return;
        const d = await r.json();
        if (d.USD_UAH && d.EUR_UAH) {
            document.getElementById('headerRates').textContent =
                `ПБ: USD ${Number(d.USD_UAH).toFixed(2)} грн · UAH 1.00 · EUR ${Number(d.EUR_UAH).toFixed(2)} грн`;
        }
    } catch (e) {}
}

/* Марки та моделі */
async function loadBrands() {
    try {
        const r = await fetch(API + '/brands');
        if (!r.ok) return;
        const brands = await r.json();

        const brandSelect = document.getElementById('brandId');
        brandSelect.innerHTML = brands.map(b => `<option value="${b.id}">${b.name}</option>`).join('');

        const filterBrand = document.getElementById('filterBrand');
        filterBrand.innerHTML = '<option value="">Марка (всі)</option>' +
            brands.map(b => `<option value="${b.id}" data-name="${b.name}">${b.name}</option>`).join('');

        await updateModels();
    } catch (e) {
        console.error('Помилка завантаження марок:', e);
    }
}

async function fetchModelsForBrand(brandId) {
    try {
        const r = await fetch(`${API}/brands/${brandId}/models`);
        if (r.ok) return await r.json();
    } catch (e) {}

    const fallback = {
        '1': [{ id: 1, name: 'X5' }, { id: 2, name: '3 Series' }],
        '2': [{ id: 3, name: 'Lanos' }],
        '3': [{ id: 4, name: 'Camry' }]
    };
    return fallback[brandId] || [];
}

async function updateModels() {
    const brandId = document.getElementById('brandId').value;
    const modelSelect = document.getElementById('modelId');
    if (!brandId) return;
    const models = await fetchModelsForBrand(brandId);
    modelSelect.innerHTML = models.map(m => `<option value="${m.id}">${m.name}</option>`).join('');
}

async function updateFilterModels() {
    const brandId = document.getElementById('filterBrand').value;
    const filterModel = document.getElementById('filterModel');
    if (!brandId) {
        filterModel.innerHTML = '<option value="">Модель (всі)</option>';
        return;
    }
    const models = await fetchModelsForBrand(brandId);
    filterModel.innerHTML = '<option value="">Модель (всі)</option>' +
        models.map(m => `<option value="${m.name}">${m.name}</option>`).join('');
}

/* Фільтрація та швидкопошук */
function setCondition(cond, btnEl) {
    selectedCondition = cond;
    document.querySelectorAll('.cond-tab').forEach(b => b.classList.remove('active'));
    if (btnEl) {
        btnEl.classList.add('active');
    } else {
        const match = document.querySelector(`.cond-tab[data-cond="${cond}"]`);
        if (match) match.classList.add('active');
    }
    applyFilters();
}

function resetFilters(shouldRender = true) {
    selectedCondition = 'ALL';
    document.querySelectorAll('.cond-tab').forEach(b => b.classList.toggle('active', b.dataset.cond === 'ALL'));
    document.getElementById('filterBrand').value = '';
    document.getElementById('filterModel').innerHTML = '<option value="">Модель (всі)</option>';
    document.getElementById('filterYearFrom').value = '';
    document.getElementById('filterMaxPrice').value = '';
    document.getElementById('filterRegion').value = '';
    document.getElementById('filterSort').value = 'NEWEST';
    if (shouldRender) renderAds(allAdsCache);
}

function applyFilters() {
    const brandSel = document.getElementById('filterBrand');
    const brandName = brandSel.value ? brandSel.options[brandSel.selectedIndex].text.toLowerCase() : '';
    const modelName = document.getElementById('filterModel').value.toLowerCase();
    const yearFrom = Number(document.getElementById('filterYearFrom').value) || 0;
    const maxPrice = Number(document.getElementById('filterMaxPrice').value) || 0;
    const region = document.getElementById('filterRegion').value;
    const sort = document.getElementById('filterSort').value;

    let list = allAdsCache.filter(a => {
        const b = (typeof a.brand === 'object' ? a.brand?.name : (a.brandName || a.brand || '')).toLowerCase();
        const m = (typeof a.model === 'object' ? a.model?.name : (a.modelName || a.model || '')).toLowerCase();
        const price = Number(a.priceUsd ?? a.price ?? 0);
        const year = Number(a.year ?? 0);

        if (selectedCondition === 'NEW' && year < 2024) return false;
        if (selectedCondition === 'USED' && year >= 2024) return false;
        if (brandName && b !== brandName) return false;
        if (modelName && m !== modelName) return false;
        if (yearFrom && year < yearFrom) return false;
        if (maxPrice && price > maxPrice) return false;
        if (region && a.region !== region) return false;
        return true;
    });

    if (sort === 'PRICE_ASC') list.sort((a, b) => (a.priceUsd ?? 0) - (b.priceUsd ?? 0));
    if (sort === 'PRICE_DESC') list.sort((a, b) => (b.priceUsd ?? 0) - (a.priceUsd ?? 0));
    if (sort === 'YEAR_DESC') list.sort((a, b) => (b.year ?? 0) - (a.year ?? 0));

    renderAds(list);
}

/* Відображення карток та збереження в Купую (Обране) */
function toggleFav(event, btn, adId) {
    event.stopPropagation();
    if (!currentUser || !currentUser.email) {
        openAuthModal('login');
        document.getElementById('session').textContent = 'Увійдіть в акаунт, щоб зберігати авто у розділ «Купую».';
        return;
    }

    const allFavs = JSON.parse(localStorage.getItem(FAVORITES_STORAGE_KEY) || '{}');
    const userFavs = Array.isArray(allFavs[currentUser.email]) ? allFavs[currentUser.email] : [];
    const idx = userFavs.indexOf(adId);

    if (idx === -1) {
        userFavs.push(adId);
        btn.classList.add('liked');
        btn.textContent = '♥';
    } else {
        userFavs.splice(idx, 1);
        btn.classList.remove('liked');
        btn.textContent = '♡';
    }

    allFavs[currentUser.email] = userFavs;
    localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(allFavs));
}

function formatRelativeDate(createdAt) {
    if (!createdAt) return 'Сьогодні';
    const created = new Date(createdAt);
    const diffDays = Math.floor((Date.now() - created.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays <= 0) return 'Сьогодні';
    if (diffDays === 1) return 'День тому';
    if (diffDays < 5) return `${diffDays} дні тому`;
    return `${diffDays} днів тому`;
}

function isDisplayableImage(url) {
    return Boolean(url);
}

async function loadAds() {
    try {
        const r = await fetch(API + '/ads');
        const data = await r.json();
        allAdsCache = Array.isArray(data) ? data : (data.content || []);
        renderAds(allAdsCache);
        if (window.location.hash.startsWith('#/profile/')) {
            handleRoute();
        }
    } catch (e) {
        console.error('Помилка завантаження оголошень:', e);
    }
}

function renderAds(ads, resetPage = true) {
    currentFilteredAds = ads;
    if (resetPage) currentPage = 1;

    const totalItems = ads.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / ADS_PER_PAGE));
    if (currentPage > totalPages) currentPage = totalPages;

    const startIndex = (currentPage - 1) * ADS_PER_PAGE;
    const endIndex = Math.min(startIndex + ADS_PER_PAGE, totalItems);
    const pageItems = ads.slice(startIndex, endIndex);

    const formatNum = n => n != null ? Number(n).toLocaleString('uk-UA') : '';
    const favIds = getFavoriteIds();

    document.querySelector('#ads').innerHTML = pageItems.map(a => {
        const brand = typeof a.brand === 'object' ? a.brand?.name : (a.brandName || a.brand || '');
        const model = typeof a.model === 'object' ? a.model?.name : (a.modelName || a.model || '');
        const regionLabel = REGION_NAMES[a.region] || a.region || 'Україна';
        const isLiked = favIds.includes(a.id);

        return `
            <article class="ria-card" onclick="openAdPage(${a.id})">
                <div class="ria-photo-box">
                    ${isDisplayableImage(a.imageUrl)
            ? `<img src="${a.imageUrl}" alt="${brand} ${model}">`
            : `<div class="ria-no-photo">🚗 ${brand} ${model}<span>Фото не додано</span></div>`}

                    <div class="ria-watermark">
                        <span class="w-auto">auto</span><span class="w-ria">RIA</span>
                    </div>

                    <div class="ria-photo-bottom">
                        <button type="button" class="ria-fav-btn ${isLiked ? 'liked' : ''}" onclick="toggleFav(event, this, ${a.id})" title="В обране">${isLiked ? '♥' : '♡'}</button>
                    </div>
                </div>

                <div class="ria-content">
                    <h3 class="ria-title">${brand} ${model} ${a.year || ''}</h3>

                    <div class="ria-price-row">
                        <span class="ria-price-usd">${formatNum(a.priceUsd ?? a.price)} $</span>
                    </div>

                    <div class="ria-specs">
                        <div class="ria-spec-item">💱 Курс ПБ</div>
                        <div class="ria-spec-item">📅 ${a.year || 'не вказано'} р.</div>
                        <div class="ria-spec-item">📍 ${regionLabel}</div>
                        <div class="ria-spec-item">🏷️ ${a.year >= 2024 ? 'Нове авто' : 'З пробігом'}</div>
                    </div>

                    <div class="ria-desc-line">${a.description || 'Офіційний автомобіль, деталі за телефоном.'}</div>

                    <div class="ria-card-footer">
                        <span>${formatRelativeDate(a.createdAt)}</span>
                        <span class="ria-more-link">Детальніше →</span>
                    </div>
                </div>
            </article>
        `;
    }).join('') || '<p>За вибраними параметрами оголошень не знайдено.</p>';

    renderPagination(totalItems, startIndex, endIndex, totalPages);
}

function renderPagination(totalItems, startIndex, endIndex, totalPages) {
    const container = document.getElementById('paginationContainer');
    if (!container) return;

    if (totalItems === 0) {
        container.innerHTML = '';
        return;
    }

    let buttonsHtml = '';

    if (currentPage > 1) {
        buttonsHtml += `<button type="button" class="page-btn" onclick="goToPage(${currentPage - 1})">&lt; Назад</button>`;
    }

    for (let p = 1; p <= totalPages; p++) {
        buttonsHtml += `<button type="button" class="page-btn ${p === currentPage ? 'active' : ''}" onclick="goToPage(${p})">${p}</button>`;
    }

    if (currentPage < totalPages) {
        buttonsHtml += `<button type="button" class="page-btn" onclick="goToPage(${currentPage + 1})">Вперед &gt;</button>`;
    }

    container.innerHTML = `
        <div class="pagination-info">Показано ${startIndex + 1} – ${endIndex} з ${totalItems} оголошень</div>
        ${totalPages > 1 ? `<div class="pagination-buttons">${buttonsHtml}</div>` : ''}
    `;
}

function goToPage(page) {
    currentPage = page;
    renderAds(currentFilteredAds, false);
    document.getElementById('catalogPage')?.scrollIntoView({ behavior: 'smooth' });
}

/* Повна сторінка автомобіля */
async function openAdDetails(adId) {
    hideAllPages();
    const detailPage = document.getElementById('adDetailPage');
    const container = document.getElementById('adDetailContainer');
    detailPage.style.display = 'block';
    window.scrollTo({ top: 0, behavior: 'smooth' });

    container.innerHTML = '<p>Завантаження повної інформації про автомобіль...</p>';
    const formatNum = n => n != null ? Number(n).toLocaleString('uk-UA') : '0';

    try {
        const r = await fetch(`${API}/ads/${adId}`);
        if (!r.ok) throw new Error('Оголошення не знайдено');
        const a = await r.json();
        currentAdDetails = a;

        const brand = typeof a.brand === 'object' ? a.brand?.name : (a.brandName || a.brand || '');
        const model = typeof a.model === 'object' ? a.model?.name : (a.modelName || a.model || '');
        const regionLabel = REGION_NAMES[a.region] || a.region || 'Україна';
        const sellerName = a.seller?.fullName || a.seller?.email || 'Продавець';
        const sellerEmail = a.seller?.email || '';
        const accountType = a.seller?.accountType || 'BASIC';
        const roleStr = String(currentUser?.role || '');
        const isOwner = Boolean(currentUser && currentUser.email && currentUser.email === sellerEmail);
        const canDelete = Boolean(currentUser && (isOwner || roleStr.includes('MANAGER') || roleStr.includes('ADMIN')));

        container.innerHTML = `
            <div class="detail-grid">
                <div class="detail-panel">
                    <div class="detail-photo-wrap">
                        ${isDisplayableImage(a.imageUrl)
            ? `<img src="${a.imageUrl}" alt="${brand} ${model}">`
            : `<div class="ria-no-photo">🚗 ${brand} ${model}<span>Фото не додано</span></div>`}
                        <div class="ria-watermark">
                            <span class="w-auto">auto</span><span class="w-ria">RIA</span>
                        </div>
                    </div>

                    <h1 class="detail-title">${brand} ${model} ${a.year || ''}</h1>

                    <div class="detail-specs-box">
                        <div class="detail-spec">
                            <span>Марка та модель</span>
                            <strong>${brand} ${model}</strong>
                        </div>
                        <div class="detail-spec">
                            <span>Рік випуску</span>
                            <strong>${a.year || 'Не вказано'} р.</strong>
                        </div>
                        <div class="detail-spec">
                            <span>Регіон продажу</span>
                            <strong>${regionLabel}</strong>
                        </div>
                        <div class="detail-spec">
                            <span>Категорія</span>
                            <strong>${a.year >= 2024 ? 'Нове авто' : 'Вживане авто'}</strong>
                        </div>
                        <div class="detail-spec">
                            <span>Статус оголошення</span>
                            <strong>${a.status || 'ACTIVE'}</strong>
                        </div>
                        <div class="detail-spec">
                            <span>Опубліковано</span>
                            <strong>${formatRelativeDate(a.createdAt)}</strong>
                        </div>
                    </div>

                    <div class="detail-desc">
                        <h3>Опис від продавця</h3>
                        <p>${a.description || 'Продавець не додав додатковий опис.'}</p>
                    </div>
                </div>

                <aside class="detail-panel">
                    <div class="detail-price-block">
                        <div class="detail-price-main">${formatNum(a.priceUsd ?? a.price)} $</div>
                    </div>

                    <div class="detail-seller-card">
                        <span>Продавець (акаунт ${accountType})</span>
                        <strong>${sellerName}</strong>
                        <div style="font-size: 13px; color: #475569; margin-top: 2px;">${sellerEmail}</div>
                    </div>

                    ${isOwner ? `
                        <button type="button" class="btn-edit-ad" onclick="openEditModal()">✎ Редагувати оголошення</button>
                    ` : ''}

                    ${canDelete ? `
                        <button type="button" class="btn-delete-ad" onclick="deleteAd(${a.id})" style="width:100%; margin-top:10px; padding:12px; background:#dc2626; color:#fff; border:none; border-radius:8px; font-weight:600; cursor:pointer;">🗑️ Видалити оголошення</button>
                    ` : ''}

                    ${!isOwner ? `
                        <form class="detail-contact-form" onsubmit="sendContactRequest(event, ${a.id})">
                            <h3>Зв'язатися з продавцем</h3>
                            <input type="text" id="contactName" placeholder="Ваше ім'я" required>
                            <input type="tel" id="contactPhone" placeholder="Ваш телефон (+380...)" required>
                            <textarea id="contactMsg" rows="3" placeholder="Хочу домовитись про огляд авто або тест-драйв..."></textarea>
                            <button type="submit" class="btn-search-red" style="width:100%">Надіслати запит продавцю</button>
                            <div id="contactFeedback"></div>
                        </form>
                    ` : ''}
                </aside>
            </div>
            ${isOwner ? `
                <section id="adStats" class="ad-stats" data-ad-id="${a.id}">
                    <div class="stats-heading">
                        <div>
                            <span class="stats-kicker">PREMIUM</span>
                            <h2>Статистика оголошення</h2>
                        </div>
                        <span class="stats-lock">🔒 Лише для Premium</span>
                    </div>
                    <div id="statsContent" class="stats-content">Завантаження статистики...</div>
                </section>
            ` : ''}
        `;
        if (isOwner) loadAdStats(a.id, accountType === 'PREMIUM');
    } catch (e) {
        container.innerHTML = `<p>${e.message}</p>`;
    }
}

async function deleteAd(adId) {
    if (!token) return;
    if (!confirm('Ви дійсно хочете видалити це оголошення?')) return;

    try {
        const r = await fetch(`${API}/ads/${adId}`, {
            method: 'DELETE',
            headers: { Authorization: 'Bearer ' + token }
        });

        if (!r.ok) {
            const d = await r.json().catch(() => ({}));
            alert(d.error || d.message || `Помилка видалення (код ${r.status})`);
            return;
        }

        alert('Оголошення успішно видалено');
        goHome();
        loadAds();
    } catch (e) {
        alert('Сервер недоступний. Спробуйте ще раз.');
    }
}

function openEditModal() {
    if (!currentAdDetails) return;
    editingAdId = currentAdDetails.id;
    document.getElementById('editPrice').value = currentAdDetails.originalPrice ?? '';
    document.getElementById('editCurrency').value = currentAdDetails.originalCurrency || 'USD';
    document.getElementById('editDescription').value = currentAdDetails.description || '';
    document.getElementById('editImage').value = '';
    document.getElementById('editResult').textContent = '';
    document.getElementById('editAdModal').style.display = 'flex';
}

async function saveAdChanges() {
    if (!editingAdId || !token) return;
    const result = document.getElementById('editResult');
    const form = new FormData();
    form.append('price', document.getElementById('editPrice').value);
    form.append('currency', document.getElementById('editCurrency').value);
    form.append('description', document.getElementById('editDescription').value.trim());
    const image = document.getElementById('editImage').files[0];
    if (image) form.append('image', image);

    try {
        const r = await fetch(`${API}/ads/${editingAdId}`, {
            method: 'PUT',
            headers: { Authorization: 'Bearer ' + token },
            body: form
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) {
            result.textContent = d.error || d.message || 'Не вдалося зберегти зміни';
            return;
        }
        closeModal('editAdModal');
        alert('Оголошення успішно оновлено');
        await openAdDetails(editingAdId);
        loadAds();
    } catch (e) {
        result.textContent = 'Сервер недоступний. Спробуйте ще раз.';
    }
}

async function loadAdStats(adId, isPremium = false) {
    const statsContent = document.getElementById('statsContent');
    if (!statsContent) return;
    if (!token || !isPremium) {
        statsContent.innerHTML = `
            <div class="stats-upgrade">
                <strong>Відкрийте аналітику для свого оголошення</strong>
                <span>Середня ціна по ринку та кількість переглядів будуть доступні після активації Premium.</span>
                <button class="btn-premium" onclick="buyPremium()">⭐ Підключити Premium — 299 грн</button>
            </div>`;
        return;
    }

    try {
        const r = await fetch(`${API}/ads/${adId}/stats`, {
            headers: { Authorization: 'Bearer ' + token }
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) {
            throw new Error(d.message || (r.status === 403 ? 'Немає доступу (перезайдіть у PREMIUM-акаунт)' : 'Не вдалося завантажити статистику'));
        }
        const formatStat = n => Number(n || 0).toLocaleString('uk-UA');
        statsContent.innerHTML = `
            <div class="stats-grid">
                <div class="stat-card"><span>Усього переглядів</span><strong>${formatStat(d.totalViews)}</strong></div>
                <div class="stat-card"><span>За сьогодні</span><strong>${formatStat(d.viewsToday)}</strong></div>
                <div class="stat-card"><span>За тиждень</span><strong>${formatStat(d.viewsWeek)}</strong></div>
                <div class="stat-card"><span>За місяць</span><strong>${formatStat(d.viewsMonth)}</strong></div>
                <div class="stat-card stat-price"><span>Середня ціна у ${REGION_NAMES[d.region] || d.region}</span><strong>${formatStat(d.averagePriceInRegionUsd)} $</strong></div>
                <div class="stat-card stat-price"><span>Середня ціна по Україні</span><strong>${formatStat(d.averagePriceInUkraineUsd)} $</strong></div>
            </div>`;
    } catch (e) {
        statsContent.innerHTML = `<div class="stats-error">${e.message}</div>`;
    }
}

async function sendContactRequest(event, adId) {
    event.preventDefault();
    const feedback = document.getElementById('contactFeedback');
    try {
        const r = await fetch(`${API}/ads/${adId}/contact`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: document.getElementById('contactName').value.trim(),
                phone: document.getElementById('contactPhone').value.trim(),
                message: document.getElementById('contactMsg').value.trim()
            })
        });
        const d = await r.json();
        if (!r.ok) throw new Error(d.message || 'Помилка відправки');
        feedback.innerHTML = `<div class="contact-ok">Запит успішно надіслано продавцю (${d.sellerName || ''})!</div>`;
        event.target.reset();
    } catch (e) {
        feedback.innerHTML = `<div class="contact-err">${e.message}</div>`;
    }
}

/* Запит на додавання відсутньої марки */
function openMissingBrandModal() {
    document.getElementById('missingBrandName').value = '';
    document.getElementById('missingModelName').value = '';
    document.getElementById('missingBrandComment').value = '';
    document.getElementById('missingBrandResult').textContent = '';
    document.getElementById('missingBrandModal').style.display = 'flex';
}

async function submitMissingBrand() {
    const brandName = document.getElementById('missingBrandName').value.trim();
    const modelName = document.getElementById('missingModelName').value.trim();
    const comment = document.getElementById('missingBrandComment').value.trim();
    const result = document.getElementById('missingBrandResult');

    if (!brandName) {
        result.style.color = '#dc2626';
        result.textContent = 'Введіть назву марки автомобіля';
        return;
    }

    try {
        const r = await fetch(`${API}/brands/request`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                ...(token ? { Authorization: 'Bearer ' + token } : {})
            },
            body: JSON.stringify({ brandName, modelName, comment })
        });
        const d = await r.json().catch(() => ({}));

        if (!r.ok) {
            result.style.color = '#dc2626';
            result.textContent = d.message || d.error || 'Не вдалося надіслати запит';
            return;
        }

        result.style.color = '#16a34a';
        result.textContent = d.message || 'Запит надіслано адміністрації! Ми додамо марку найближчим часом.';
        setTimeout(() => closeModal('missingBrandModal'), 1500);
    } catch (e) {
        result.style.color = '#dc2626';
        result.textContent = 'Сервер недоступний. Спробуйте пізніше.';
    }
}

/* Створення оголошення */
async function createAd() {
    const f = new FormData();
    ['brandId', 'modelId', 'year', 'price', 'currency', 'region', 'description'].forEach(id => {
        f.append(id, document.getElementById(id).value);
    });
    const file = document.getElementById('image').files[0];
    if (file) f.append('image', file);

    const r = await fetch(API + '/ads', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token },
        body: f
    });
    const d = await r.json();
    if (r.ok) {
        closeModal('sellModal');
        loadAds();
    } else {
        document.getElementById('result').textContent = d.message || 'Помилка створення оголошення';
    }
}

preventNegativeInputs();
loadRates();
loadBrands();
if (!restoreSession()) loadAds();
handleRoute();
