const API = '/api';
const SESSION_STORAGE_KEY = 'autoriaSession';
let token = '';
let currentUser = null;
let currentAdDetails = null;
let editingAdId = null;
let allAdsCache = [];
let selectedCondition = 'ALL';

const REGION_NAMES = {
    KYIV: 'Київ',
    LVIV: 'Львів',
    ODESA: 'Одеса',
    KHARKIV: 'Харків',
    DNIPRO: 'Дніпро'
};

/* Навігація між списком авто та сторінкою конкретного оголошення */
function handleRoute() {
    const match = window.location.hash.match(/^#\/ads\/(\d+)$/);
    if (match) {
        openAdDetails(match[1]);
    } else {
        document.getElementById('adDetailPage').style.display = 'none';
        document.getElementById('catalogPage').style.display = 'block';
    }
}

function goHome() {
    window.location.hash = '#/';
    document.getElementById('adDetailPage').style.display = 'none';
    document.getElementById('catalogPage').style.display = 'block';
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function openAdPage(adId) {
    window.location.hash = `#/ads/${adId}`;
}

window.addEventListener('hashchange', handleRoute);

/* Модальні вікна */
function openAuthModal(mode = 'login') {
    switchAuth(mode);
    document.getElementById('authModal').style.display = 'flex';
}

function closeModal(id) {
    document.getElementById(id).style.display = 'none';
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
    const badge = document.getElementById('userBadge');
    badge.textContent = `${d.email || d.username || ''} (${d.role}, ${accountType})`;
    badge.style.display = 'inline-block';

    const upgradeBtn = document.getElementById('upgradeBtn');
    if (upgradeBtn) {
        const isSeller = String(d.role).includes('SELLER');
        upgradeBtn.style.display = (isSeller && accountType === 'BASIC') ? 'inline-block' : 'none';
    }

    document.getElementById('authOpenBtn').style.display = 'none';
    document.getElementById('logoutBtn').style.display = 'inline-block';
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
    document.getElementById('userBadge').style.display = 'none';
    const upgradeBtn = document.getElementById('upgradeBtn');
    if (upgradeBtn) upgradeBtn.style.display = 'none';
    document.getElementById('authOpenBtn').style.display = 'inline-block';
    document.getElementById('logoutBtn').style.display = 'none';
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
        document.getElementById('userBadge').textContent =
            `${currentUser.email || ''} (${currentUser.role}, PREMIUM)`;
        const upgradeBtn = document.getElementById('upgradeBtn');
        if (upgradeBtn) upgradeBtn.style.display = 'none';
        closeModal('premiumModal');
        alert(d.message || 'Акаунт успішно оновлено до PREMIUM!');
        const stats = document.getElementById('adStats');
        if (stats && stats.dataset.adId) loadAdStats(stats.dataset.adId, true);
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

/* Відображення карток */
function toggleFav(event, btn) {
    event.stopPropagation();
    btn.classList.toggle('liked');
    btn.textContent = btn.classList.contains('liked') ? '♥' : '♡';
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
    } catch (e) {
        console.error('Помилка завантаження оголошень:', e);
    }
}

function renderAds(ads) {
    const formatNum = n => n != null ? Number(n).toLocaleString('uk-UA') : '';

    document.querySelector('#ads').innerHTML = ads.map(a => {
        const brand = typeof a.brand === 'object' ? a.brand?.name : (a.brandName || a.brand || '');
        const model = typeof a.model === 'object' ? a.model?.name : (a.modelName || a.model || '');
        const regionLabel = REGION_NAMES[a.region] || a.region || 'Україна';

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
                        <button type="button" class="ria-fav-btn" onclick="toggleFav(event, this)" title="В обране">♡</button>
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
}

/* Повна сторінка автомобіля */
async function openAdDetails(adId) {
    document.getElementById('catalogPage').style.display = 'none';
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
        const isOwner = Boolean(currentUser && currentUser.email && currentUser.email === sellerEmail);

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

                    ${isOwner ? '<button type="button" class="btn-edit-ad" onclick="openEditModal()">✎ Редагувати оголошення</button>' : ''}

                    <form class="detail-contact-form" onsubmit="sendContactRequest(event, ${a.id})">
                        <h3>Зв'язатися з продавцем</h3>
                        <input type="text" id="contactName" placeholder="Ваше ім'я" required>
                        <input type="tel" id="contactPhone" placeholder="Ваш телефон (+380...)" required>
                        <textarea id="contactMsg" rows="3" placeholder="Хочу домовитись про огляд авто або тест-драйв..."></textarea>
                        <button type="submit" class="btn-search-red" style="width:100%">Надіслати запит продавцю</button>
                        <div id="contactFeedback"></div>
                    </form>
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
        if (!r.ok) throw new Error(d.message || 'Не вдалося завантажити статистику');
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

loadRates();
loadBrands();
if (!restoreSession()) loadAds();
handleRoute();
