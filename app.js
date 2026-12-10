/* ==========================================================================
   Fina Massa Pizzaria - Motor do CardÃ¡pio & Delivery Online
   ========================================================================== */

// Firebase Initialization (Centralizada e segura)
if (typeof firebase !== 'undefined' && typeof firebaseConfig !== 'undefined' && typeof isFirebaseConfigured === 'function' && isFirebaseConfigured() && firebase.apps && firebase.apps.length === 0) {
    firebase.initializeApp(firebaseConfig);
}

// Global State
let menuData = null;
let cart = []; // Array of cart items
let checkoutType = 'delivery'; // 'delivery' or 'pickup'
let customerLocation = null;
let currentCustomizingProduct = null;
let customizerQuantity = 1;

// State para Customizador Dinâmico de Produtos e Pizzas Fina Massa
let currentConfiguredProduct = null;
let currentConfiguredSelections = {};
let currentConfiguredQuantity = 1;
let currentConfiguredComment = '';

// Storage key isolada para Fina Massa Pizzaria
const CART_STORAGE_KEY = 'fina_massa_cart';

// Fallback Menu Neutro â€” Fina Massa Pizzaria
const DEFAULT_MENU_FALLBACK = {
    "menu_items": {
        "pizzas_salgadas": [],
        "pizzas_doces": [],
        "calzones": [],
        "bebidas": []
    },
    "pizza_config": {
        "sizes": {
            "media": { "id": "media", "name": "MÃ©dia", "slices": 8, "maxFlavors": 2, "active": true, "description": "8 fatias â€¢ atÃ© 2 sabores" },
            "grande": { "id": "grande", "name": "Grande", "slices": 12, "maxFlavors": 3, "active": true, "description": "12 fatias â€¢ atÃ© 3 sabores" }
        },
        "flavors": {},
        "borders": {},
        "extras": {},
        "pricingRules": {
            "default": "HIGHEST",
            "available": ["HIGHEST", "AVERAGE"]
        }
    },
    "adicionais": {},
    "settings": {
        "companyName": "Fina Massa Pizzaria",
        "pixKey": "",
        "slogan": "Mais que Pizza, é Tradição!",
        "whatsapp": "",
        "whatsappFormatted": "",
        "address": "",
        "operatingHours": "Terça a Domingo das 18h às 23h30",
        "deliveryFees": {
            "bavaria": { "id": "bavaria", "name": "Bavaria", "fee": 15, "active": true },
            "centro": { "id": "centro", "name": "Centro", "fee": 10, "active": true },
            "juriti": { "id": "juriti", "name": "Juriti", "fee": 10, "active": true },
            "linha_brasil": { "id": "linha_brasil", "name": "Linha Brasil", "fee": 40, "active": true },
            "linha_imperial": { "id": "linha_imperial", "name": "Linha Imperial", "fee": 25, "active": true },
            "linha_olinda": { "id": "linha_olinda", "name": "Linha Olinda", "fee": 30, "active": true },
            "logradouro": { "id": "logradouro", "name": "Logradouro", "fee": 10, "active": true },
            "pia": { "id": "pia", "name": "Piá", "fee": 15, "active": true },
            "pinhal_alto": { "id": "pinhal_alto", "name": "Pinhal Alto", "fee": 40, "active": true },
            "pousada_da_neve": { "id": "pousada_da_neve", "name": "Pousada da Neve", "fee": 15, "active": true },
            "vale_verde": { "id": "vale_verde", "name": "Vale Verde", "fee": 18, "active": true },
            "vila_germania": { "id": "vila_germania", "name": "Vila Germânia", "fee": 18, "active": true },
            "vila_olinda": { "id": "vila_olinda", "name": "Vila Olinda", "fee": 25, "active": true },
            "vila_rica": { "id": "vila_rica", "name": "Vila Rica", "fee": 18, "active": true }
        },
        "tracking": {
            "metaPixelId": "",
            "gtmId": "",
            "ga4MeasurementId": "",
            "googleAdsConversionId": ""
        }
    },
    "promo_config": {
        "show_popup": false,
        "facebook_url": ""
    }
};
/* ==========================================================================
   Initialization
   ========================================================================== */
document.addEventListener('DOMContentLoaded', () => {
    loadCartFromStorage();
    fetchMenu();
    listenToStoreStatus();
    initTracking();
    if (typeof initCustomerAuthSession === 'function') {
        initCustomerAuthSession();
    }
    // Garantir reprodução fluida do vídeo oficial de fundo da tela de abertura fullscreen
    const welcomeVid = document.getElementById('welcomeVideo');
    if (welcomeVid) {
        welcomeVid.play().catch(() => {
            // Autoplay bloqueado por economia de bateria
        });
    }
});

function enterCardapio() {
    const welcome = document.getElementById('welcomeScreen');
    if (!welcome) return;
    
    welcome.classList.add('hidden');
    
    // Pausa o vídeo após o fade out para economizar bateria e performance
    setTimeout(() => {
        const vid = document.getElementById('welcomeVideo');
        if (vid) {
            try { vid.pause(); } catch (e) {}
        }
        welcome.style.display = 'none';
    }, 480);
}
window.enterCardapio = enterCardapio;

function initTracking() {
    if (typeof TrackingService !== 'undefined') {
        const trConfig = menuData?.settings?.tracking || {};
        TrackingService.init(trConfig);
        TrackingService.trackPageView();
    }
}

function listenToStoreStatus() {
    if (typeof firebase !== 'undefined' && firebase.apps.length > 0) {
        const statusRef = (typeof TenantContext !== 'undefined' && TenantContext.ref) ? TenantContext.ref('status/isOpen') : firebase.database().ref('status/isOpen');
        statusRef.on('value', (snapshot) => {
            const isOpen = snapshot.val();
            updateStoreStatusUI(isOpen !== false);
        });
    }
}

function updateStoreStatusUI(isOpen) {
    const badge = document.getElementById('statusBadge');
    if (!badge) return;
    if (isOpen) {
        badge.className = 'status-badge open';
        badge.innerHTML = '<span class="dot animate-pulse"></span> Aberto agora para pedidos';
    } else {
        badge.className = 'status-badge closed';
        badge.innerHTML = '<span class="dot closed-dot"></span> Fechado no momento';
    }
}

/* ==========================================================================
   Data Fetching & Menu Synchronization
   ========================================================================== */
function mergeDefaultMenuItems(remoteMenu) {
    if (!remoteMenu || typeof remoteMenu !== 'object') return DEFAULT_MENU_FALLBACK;
    const merged = { ...remoteMenu };
    if (!merged.menu_items || typeof merged.menu_items !== 'object') {
        merged.menu_items = {};
    }

    // NormalizaÃ§Ã£o: se o Firebase contiver menu_items.pizzas
    if (merged.menu_items.pizzas && Array.isArray(merged.menu_items.pizzas)) {
        if (!merged.menu_items.pizzas_salgadas || merged.menu_items.pizzas_salgadas.length === 0) {
            merged.menu_items.pizzas_salgadas = merged.menu_items.pizzas.filter(p => p.category === 'salgadas');
        }
        if (!merged.menu_items.pizzas_doces || merged.menu_items.pizzas_doces.length === 0) {
            merged.menu_items.pizzas_doces = merged.menu_items.pizzas.filter(p => p.category === 'doces');
        }
    }

    if (!merged.pizza_prices && merged.pizza_config?.pizza_prices) {
        merged.pizza_prices = merged.pizza_config.pizza_prices;
    }
    if (!merged.borders && merged.pizza_config?.borders) {
        merged.borders = merged.pizza_config.borders;
    }

    // Sincroniza dinamicamente basePrice, displayPrice e frações das opções das pizzas com os preços vigentes de pizza_prices
    const activePrices = merged.pizza_prices || merged.pizza_config?.pizza_prices;
    if (activePrices) {
        const getTradPrice = (size, count) => {
            return Number(activePrices[size]?.tradicional?.[count] ?? 
                   activePrices[size]?.tradicional?.[String(count)] ??
                   activePrices.tradicional?.[`${size}_${count}`] ?? 
                   (size === 'media' ? 65.0 : 80.0));
        };
        const getEspPrice = (size, count) => {
            return Number(activePrices[size]?.especial?.[count] ?? 
                   activePrices[size]?.especial?.[String(count)] ??
                   activePrices.especial?.[`${size}_${count}`] ?? 
                   (size === 'media' ? 75.0 : 90.0));
        };

        const syncPizzaProduct = (p, defaultCategoryType) => {
            if (!p) return;
            const isMedia = (p.id || '').includes('media') || (p.name || '').toLowerCase().includes('média');
            const is3 = (p.id || '').includes('3sabores') || (p.name || '').includes('3 SABORES');
            const is2 = (p.id || '').includes('2sabores') || (p.name || '').includes('2 SABORES');
            const count = is3 ? 3 : (is2 ? 2 : 1);
            const size = isMedia ? 'media' : 'grande';
            
            const isEsp = defaultCategoryType === 'especial' || 
                          (p.category && p.category.includes('especia')) || 
                          (p.categoryName && p.categoryName.toLowerCase().includes('especial')) || 
                          (p.id && String(p.id).includes('especial'));
            const catType = isEsp ? 'especial' : 'tradicional';
            const price = catType === 'especial' ? getEspPrice(size, count) : getTradPrice(size, count);

            p.basePrice = price;
            p.displayPrice = price;
            p.price = price;

            // Sincroniza frações em optionGroups de sabores para que a montagem reflita o valor exato
            const fractionPrice = count > 1 ? Number((price / count).toFixed(2)) : 0;
            if (Array.isArray(p.optionGroups)) {
                p.optionGroups.forEach(grp => {
                    const isFlavorGroup = grp.type === 'flavor' || 
                                          (grp.id || '').startsWith('flavor') || 
                                          (grp.id || '').startsWith('sabor') || 
                                          (grp.title || '').toLowerCase().includes('sabor');
                    if (isFlavorGroup && Array.isArray(grp.options)) {
                        grp.options.forEach(opt => {
                            opt.price = fractionPrice;
                        });
                    }
                });
            }
        };

        if (merged.menu_items?.pizzas_tradicionais) {
            const arr = Array.isArray(merged.menu_items.pizzas_tradicionais) ? merged.menu_items.pizzas_tradicionais : Object.values(merged.menu_items.pizzas_tradicionais);
            arr.forEach(p => syncPizzaProduct(p, 'tradicional'));
        }

        if (merged.menu_items?.pizzas_especiais) {
            const arr = Array.isArray(merged.menu_items.pizzas_especiais) ? merged.menu_items.pizzas_especiais : Object.values(merged.menu_items.pizzas_especiais);
            arr.forEach(p => syncPizzaProduct(p, 'especial'));
        }

        if (merged.menu_items?.pizzas_salgadas) {
            const arr = Array.isArray(merged.menu_items.pizzas_salgadas) ? merged.menu_items.pizzas_salgadas : Object.values(merged.menu_items.pizzas_salgadas);
            arr.forEach(p => syncPizzaProduct(p, 'tradicional'));
        }

        if (merged.menu_items?.pizzas_doces) {
            const arr = Array.isArray(merged.menu_items.pizzas_doces) ? merged.menu_items.pizzas_doces : Object.values(merged.menu_items.pizzas_doces);
            arr.forEach(p => syncPizzaProduct(p, 'especial'));
        }
    }

    // Sincroniza dinamicamente opções de bordas (crust) com o catálogo vigente de borders
    syncCrustOptionsWithBorders(merged);
    // Sincroniza dinamicamente opções de sabores com sharedOptionGroups
    syncFlavorOptionsWithShared(merged);

    if (!merged.adicionais || typeof merged.adicionais !== 'object') {
        merged.adicionais = {};
    }
    if (!merged.settings || typeof merged.settings !== 'object') {
        merged.settings = { ...DEFAULT_MENU_FALLBACK.settings };
    }
    return merged;
}

function syncFlavorOptionsWithShared(menu) {
    if (!menu) return;
    const tradFlavors = menu.sharedOptionGroups?.saboresTradicionais;
    const espFlavors = menu.sharedOptionGroups?.saboresEspeciais;

    const updatePizzaFlavors = (pizzaList, flavorSourceList) => {
        if (!pizzaList || !Array.isArray(flavorSourceList) || flavorSourceList.length === 0) return;
        const arr = Array.isArray(pizzaList) ? pizzaList : Object.values(pizzaList);
        arr.forEach(p => {
            if (!p.optionGroups || !Array.isArray(p.optionGroups)) return;
            const isMedia = (p.id || '').includes('media') || (p.name || '').toLowerCase().includes('média');
            const is3 = (p.id || '').includes('3sabores') || (p.name || '').includes('3 SABORES');
            const is2 = (p.id || '').includes('2sabores') || (p.name || '').includes('2 SABORES');
            const count = is3 ? 3 : (is2 ? 2 : 1);
            const pPrice = Number(p.displayPrice !== undefined ? p.displayPrice : (p.basePrice !== undefined ? p.basePrice : (p.price || 0)));
            const fractionPrice = count > 1 ? Number((pPrice / count).toFixed(2)) : 0;

            p.optionGroups.forEach(grp => {
                const isFlavorGroup = grp.type === 'flavor' || 
                                      (grp.id || '').startsWith('flavor') || 
                                      (grp.id || '').startsWith('sabor') || 
                                      (grp.title || '').toLowerCase().includes('sabor');
                if (isFlavorGroup) {
                    grp.options = flavorSourceList.map(f => ({
                        id: f.id,
                        name: f.name,
                        ingredients: f.ingredients || f.description || '',
                        description: f.ingredients || f.description || '',
                        image: f.image || '',
                        price: fractionPrice,
                        available: f.available !== false,
                        ...(f.categoryType ? { categoryType: f.categoryType } : {}),
                        ...(f.badge ? { badge: f.badge } : {})
                    }));
                }
            });
        });
    };

    if (menu.menu_items) {
        if (Array.isArray(tradFlavors) && tradFlavors.length > 0) {
            updatePizzaFlavors(menu.menu_items.pizzas_tradicionais, tradFlavors);
            updatePizzaFlavors(menu.menu_items.pizzas_salgadas, tradFlavors);
        }
        if (Array.isArray(espFlavors) && espFlavors.length > 0) {
            updatePizzaFlavors(menu.menu_items.pizzas_especiais, espFlavors);
            updatePizzaFlavors(menu.menu_items.pizzas_doces, espFlavors);
        }
    }
}

function syncCrustOptionsWithBorders(menu) {
    if (!menu) return;
    const bordersObj = menu.borders || menu.pizza_config?.borders;
    if (!bordersObj || typeof bordersObj !== 'object') return;

    const borderList = Object.values(bordersObj);
    if (borderList.length === 0) return;

    borderList.sort((a, b) => {
        const pA = Number(a.price || 0);
        const pB = Number(b.price || 0);
        if (a.id === 'borda_tradicional' || pA === 0) return -1;
        if (b.id === 'borda_tradicional' || pB === 0) return 1;
        return (a.name || '').localeCompare(b.name || '');
    });

    const buildSizeCrustOptions = (sizeKey) => borderList
        .filter(b => b.available !== false)
        .map(b => {
            let optName = b.name || '';
            if (!optName.toLowerCase().startsWith('massa tradicional') && !optName.includes('+')) {
                optName = 'Massa Tradicional + ' + optName;
            }
            const sizePrice = sizeKey === 'media'
                ? (b.priceMedia !== undefined ? Number(b.priceMedia) : Number(b.price || 0))
                : (b.priceGrande !== undefined ? Number(b.priceGrande) : Number(b.price || 0));
            return {
                id: b.id,
                name: optName,
                price: sizePrice,
                ...(b.priceMedia !== undefined ? { priceMedia: Number(b.priceMedia) } : {}),
                ...(b.priceGrande !== undefined ? { priceGrande: Number(b.priceGrande) } : {}),
                available: b.available !== false
            };
        });

    const crustOptions = buildSizeCrustOptions('grande');
    const crustOptionsMedia = buildSizeCrustOptions('media');

    if (!menu.sharedOptionGroups) menu.sharedOptionGroups = {};
    if (!menu.sharedOptionGroups.crust) {
        menu.sharedOptionGroups.crust = {
            id: "crust",
            title: "Escolha a sua Preferência",
            required: true,
            minSelections: 1,
            maxSelections: 1,
            type: "crust"
        };
    }
    menu.sharedOptionGroups.crust.options = crustOptions;

    const updatePizzaCrust = (pizzaList) => {
        if (!pizzaList) return;
        const arr = Array.isArray(pizzaList) ? pizzaList : Object.values(pizzaList);
        arr.forEach(p => {
            if (!p.optionGroups) return;
            const isMedia = p.size === 'media' || (p.id || '').includes('media') || (p.name || '').toLowerCase().includes('média') || (p.name || '').toLowerCase().includes('media');
            const sourceOpts = isMedia ? crustOptionsMedia : crustOptions;
            const crustGroup = p.optionGroups.find(g => g.id === 'crust' || g.type === 'crust' || (g.title || '').toLowerCase().includes('preferência') || (g.title || '').toLowerCase().includes('preferencia'));
            if (crustGroup) {
                crustGroup.options = sourceOpts.map(opt => ({ ...opt }));
            }
        });
    };

    if (menu.menu_items) {
        updatePizzaCrust(menu.menu_items.pizzas_tradicionais);
        updatePizzaCrust(menu.menu_items.pizzas_especiais);
        updatePizzaCrust(menu.menu_items.pizzas_salgadas);
        updatePizzaCrust(menu.menu_items.pizzas_doces);
    }
}

function fetchMenu() {
    showGlobalLoading('Carregando cardápio...');
    let resolved = false;
    const fallbackTimer = setTimeout(() => {
        if (!resolved && !menuData) {
            console.log("[Menu] Conexão com Firebase em espera, carregando cardápio local...");
            loadLocalMenuFallback();
        }
    }, 3500);
    
    if (typeof firebase !== 'undefined' && firebase.apps.length > 0) {
        const menuRef = (typeof TenantContext !== 'undefined' && TenantContext.ref) ? TenantContext.ref('menu') : firebase.database().ref('menu');
        menuRef.on('value', (snapshot) => {
            resolved = true;
            clearTimeout(fallbackTimer);
            const val = snapshot.val();
            if (val && val.menu_items && Object.keys(val.menu_items).length > 0) {
                menuData = mergeDefaultMenuItems(val);
                window.menuData = menuData;
            } else {
                loadLocalMenuFallback();
                return;
            }
            applyMenuSettings();
            renderAllSections();
            hideGlobalLoading();
        }, (err) => {
            resolved = true;
            clearTimeout(fallbackTimer);
            console.warn("Erro ao ler Firebase, usando fallback:", err);
            loadLocalMenuFallback();
        });
    } else {
        clearTimeout(fallbackTimer);
        loadLocalMenuFallback();
    }
}

function loadLocalMenuFallback() {
    fetch('menu.json', { cache: 'no-cache' })
        .then(res => res.json())
        .then(data => {
            menuData = mergeDefaultMenuItems(data || DEFAULT_MENU_FALLBACK);
            window.menuData = menuData;
            applyMenuSettings();
            renderAllSections();
            hideGlobalLoading();
        })
        .catch(() => {
            menuData = DEFAULT_MENU_FALLBACK;
            window.menuData = menuData;
            applyMenuSettings();
            renderAllSections();
            hideGlobalLoading();
        });
}

function applyMenuSettings() {
    const s = menuData?.settings || {};
    
    if (s.companyName) {
        const hTitle = document.getElementById('headerCompanyName');
        const fTitle = document.getElementById('footerCompanyName');
        if (hTitle) hTitle.innerText = s.companyName;
        if (fTitle) fTitle.innerText = s.companyName;
    }
    if (s.slogan) {
        const hSlogan = document.getElementById('headerCompanySlogan');
        const fSlogan = document.getElementById('footerCompanySlogan');
        if (hSlogan) hSlogan.innerText = s.slogan;
        if (fSlogan) fSlogan.innerText = s.slogan;
    }
    if (s.address) {
        const fAddr = document.getElementById('footerAddress');
        if (fAddr) fAddr.innerHTML = `<span class="material-symbols-rounded">location_on</span> ${s.address}`;
    }
    if (s.whatsappFormatted || s.whatsapp) {
        const fPhone = document.getElementById('footerCompanyPhone');
        if (fPhone) fPhone.innerHTML = `<span class="material-symbols-rounded">phone</span> ${s.whatsappFormatted || s.whatsapp}`;
    }
    if (s.operatingHours) {
        const fHours = document.getElementById('footerHours');
        if (fHours) fHours.innerHTML = `<span class="material-symbols-rounded">schedule</span> ${s.operatingHours}`;
    }
    if (s.pixKey) {
        const pixDisplay = document.getElementById('checkoutPixKeyDisplay');
        if (pixDisplay) pixDisplay.innerText = s.pixKey;
    }

    populateNeighborhoodSelect(s.deliveryFees);
}

function populateNeighborhoodSelect(deliveryFees) {
    const select = document.getElementById('addressBairro');
    if (!select) return;

    const previousVal = select.value;
    select.innerHTML = '<option value="" disabled selected>Selecione seu bairro *</option>';
    
    // Se deliveryFees não existir ou estiver vazio, utiliza a lista oficial com taxas positivas
    const fallbackFees = DEFAULT_MENU_FALLBACK?.settings?.deliveryFees || {};
    const feesToUse = (deliveryFees && typeof deliveryFees === 'object' && Object.keys(deliveryFees).length > 0)
        ? deliveryFees
        : fallbackFees;

    const sortedKeys = Object.keys(feesToUse).sort((a, b) => {
        const itemA = feesToUse[a];
        const itemB = feesToUse[b];
        const nameA = typeof itemA === 'object' && itemA ? (itemA.name || a) : a;
        const nameB = typeof itemB === 'object' && itemB ? (itemB.name || b) : b;
        return nameA.localeCompare(nameB, 'pt-BR', { sensitivity: 'base' });
    });

    let hasActive = false;
    sortedKeys.forEach(key => {
        const item = feesToUse[key];
        if (!item) return;

        const isActive = typeof item === 'object' ? (item.active !== false) : true;
        if (!isActive) return;

        const name = (typeof item === 'object' && item.name) ? item.name : key;
        const rawFee = typeof item === 'object' ? (item.fee !== undefined ? item.fee : (item.valor !== undefined ? item.valor : 0)) : item;
        const fee = isNaN(Number(rawFee)) ? 0 : Number(rawFee);
        const feeStr = fee > 0 ? `R$ ${fee.toFixed(2).replace('.', ',')}` : 'Taxa a definir';

        const opt = document.createElement('option');
        opt.value = name;
        opt.innerText = `${name} (Taxa: ${feeStr})`;
        opt.dataset.fee = fee;
        opt.dataset.id = key;
        select.appendChild(opt);
        hasActive = true;
    });

    if (!hasActive && fallbackFees && Object.keys(fallbackFees).length > 0) {
        Object.keys(fallbackFees).forEach(key => {
            const defItem = fallbackFees[key];
            const opt = document.createElement('option');
            opt.value = defItem.name;
            opt.innerText = `${defItem.name} (Taxa: R$ ${defItem.fee.toFixed(2).replace('.', ',')})`;
            opt.dataset.fee = defItem.fee;
            opt.dataset.id = key;
            select.appendChild(opt);
        });
    }

    if (previousVal) {
        for (let i = 0; i < select.options.length; i++) {
            if (select.options[i].value === previousVal) {
                select.selectedIndex = i;
                break;
            }
        }
    }
}

/* ==========================================================================
   Catalog Rendering
   ========================================================================== */
function resolveProductImage(item, categoryKey) {
    if (categoryKey === 'bebidas' || item?.category === 'bebidas') {
        const id = (item?.id || '').toLowerCase();
        const name = (item?.name || item?.nome || '').toLowerCase();
        const currentImg = (item?.image || '').toLowerCase();

        // Se já apontar para uma foto específica existente dentro de assets/bebidas/, mantém
        if (item?.image && typeof item.image === 'string' && item.image.includes('assets/bebidas/')) {
            return item.image;
        }

        if (id.includes('guarana') || name.includes('guaran') || currentImg.includes('guarana')) {
            if (id.includes('2l') || name.includes('2l') || name.includes('2 litro')) return 'assets/bebidas/guarana_2l.jpg';
            if (id.includes('600') || name.includes('600')) return 'assets/bebidas/guarana_600.jpg';
            if (id.includes('lata') || name.includes('lata') || id.includes('350') || name.includes('350')) return 'assets/bebidas/guarana_350.jpg';
            return 'assets/bebidas/guarana_2l.jpg';
        }
        if (id.includes('coca') || name.includes('coca') || currentImg.includes('coca')) {
            if (id.includes('zero') || name.includes('zero')) {
                if (id.includes('600') || name.includes('600')) return 'assets/bebidas/coca_zero_600.jpg';
                return 'assets/bebidas/coca_zero_350.jpg';
            }
            if (id.includes('2l') || name.includes('2l') || name.includes('2 litro')) return 'assets/bebidas/coca_2l.jpg';
            if (id.includes('600') || name.includes('600')) return 'assets/bebidas/coca_600.jpg';
            if (id.includes('lata') || name.includes('lata') || id.includes('350') || name.includes('350')) return 'assets/bebidas/coca_350.jpg';
            return 'assets/bebidas/coca_2l.jpg';
        }
        if (id.includes('agua') || name.includes('água') || name.includes('agua') || currentImg.includes('agua')) {
            return 'assets/bebidas/agua_sem_gas_500.jpg';
        }
        if (id.includes('elev') || name.includes('elev') || name.includes('energ')) {
            return 'assets/bebidas/energetico_elev_2l.jpg';
        }
        if (id.includes('vinho') || name.includes('vinho')) {
            return 'assets/bebidas/vinho.jpg';
        }
        return 'assets/bebidas/coca_2l.jpg';
    }

    if (item && item.image && typeof item.image === 'string' && item.image.trim() !== '') {
        return item.image;
    }
    if (categoryKey === 'pizzas_tradicionais' || categoryKey === 'pizzas_salgadas') {
        return 'assets/pizza_hero.png';
    }
    if (categoryKey === 'pizzas_especiais') {
        return 'assets/pizzas/especiais/pizza_especial.jpg';
    }
    if (categoryKey === 'pizzas_doces') {
        return 'assets/pizzas/doces/pizza_doce_nutella.jpg';
    }
    if (categoryKey === 'calzones') {
        return 'assets/pizza_hero.png';
    }
    return 'assets/pizza_hero.png';
}

function renderAllSections() {
    // Categorias Oficiais Fina Massa
    renderCatalogCategorySection('pizzas_tradicionais', 'pizzasTradicionaisGrid');
    renderCatalogCategorySection('pizzas_especiais', 'pizzasEspeciaisGrid');
    renderCategoryFlavorsShowcase('sabores_tradicionais', 'pizzasTradicionaisFlavorsShowcase', 'pizzas_tradicionais');
    renderCategoryFlavorsShowcase('sabores_especiais', 'pizzasEspeciaisFlavorsShowcase', 'pizzas_especiais');
    renderCategoryGrid('calzones', 'calzonesGrid');
    renderCategoryGrid('bebidas', 'bebidasGrid');

    // Retrocompatibilidade para dados legados (caso existam no Firebase)
    if (document.getElementById('pizzasSalgadasGrid')) {
        renderPizzasSection('pizzas_salgadas', 'pizzasSalgadasGrid');
    }
    if (document.getElementById('pizzasDocesGrid')) {
        renderPizzasSection('pizzas_doces', 'pizzasDocesGrid');
    }

    updateCartUI();
}

function renderCategoryFlavorsShowcase(sharedKey, containerId, pizzaCategoryKey) {
    const container = document.getElementById(containerId);
    if (!container) return;
    container.innerHTML = '';

    const list = menuData?.sharedOptionGroups?.[sharedKey] || [];
    if (!Array.isArray(list) || list.length === 0) {
        container.style.display = 'none';
        return;
    }

    const activeList = list.filter(s => s.available !== false);
    if (activeList.length === 0) {
        container.style.display = 'none';
        return;
    }
    container.style.display = 'block';

    const countLabel = activeList.length;
    const catLabel = sharedKey.includes('especial') ? 'Especiais' : 'Tradicionais';

    container.innerHTML = `
        <div class="flavors-showcase-header">
            <span class="flavors-showcase-title">
                <span class="material-symbols-rounded">local_pizza</span>
                Sabores ${catLabel} Disponíveis (${countLabel})
            </span>
            <span class="flavors-showcase-hint">Toque em qualquer sabor para montar</span>
        </div>
        <div class="flavors-showcase-scroll">
            ${activeList.map(flavor => {
                const img = flavor.image || (sharedKey.includes('especial') ? 'assets/pizzas/especiais/pizza_especial.jpg' : 'assets/pizzas/tradicionais/calabresa.webp');
                const badge = flavor.badge ? `<span class="flavor-chip-badge">${flavor.badge}</span>` : '';
                const desc = flavor.ingredients || flavor.description || '';
                const safeName = (flavor.name || '').replace(/'/g, "\\'");
                const safeId = (flavor.id || '').replace(/'/g, "\\'");
                return `
                    <div class="flavor-chip-card" onclick="openPizzaFromFlavor('${safeId}', '${pizzaCategoryKey}')" title="${flavor.name} - ${desc}">
                        <img src="${img}" alt="${flavor.name}" loading="lazy" onerror="this.src='assets/pizza_hero.png'">
                        <div class="flavor-chip-info">
                            <span class="flavor-chip-name">${flavor.name}</span>
                            ${desc ? `<span class="flavor-chip-desc">${desc}</span>` : ''}
                        </div>
                        ${badge}
                    </div>
                `;
            }).join('')}
        </div>
    `;
}

function openPizzaFromFlavor(flavorId, pizzaCategoryKey) {
    const list = menuData?.menu_items?.[pizzaCategoryKey] || [];
    const arr = Array.isArray(list) ? list : Object.values(list);
    // Prioriza pizza de 1 sabor ou tamanho Grande
    const targetPizza = arr.find(p => (p.id || '').includes('grande') && !(p.id || '').includes('2sabores') && !(p.id || '').includes('3sabores')) || arr[0];
    if (targetPizza) {
        openGenericProductCustomizer(targetPizza.id, pizzaCategoryKey, flavorId);
    }
}
window.openPizzaFromFlavor = openPizzaFromFlavor;

function renderCatalogCategorySection(categoryKey, gridElementId) {
    const grid = document.getElementById(gridElementId);
    if (!grid) return;
    grid.innerHTML = '';

    const itemsObj = menuData?.menu_items?.[categoryKey];
    let items = [];
    if (itemsObj) {
        items = Array.isArray(itemsObj) ? itemsObj : Object.values(itemsObj);
    }

    if (items.length === 0) {
        grid.innerHTML = '<p class="empty-category" style="color: var(--text-muted); font-size: 14px; grid-column: 1/-1; text-align: center; padding: 24px;">Nenhum produto cadastrado nesta categoria no momento.</p>';
        return;
    }

    items.forEach(product => {
        if (product.available === false) return;
        const card = document.createElement('div');
        card.className = 'menu-item-card';
        card.onclick = (e) => {
            if (!e.target.closest('button')) {
                openGenericProductCustomizer(product.id, categoryKey);
            }
        };

        let displayPrice = product.displayPrice !== undefined ? product.displayPrice : (product.basePrice !== undefined ? product.basePrice : (product.price || 0));
        const isPizzaCat = categoryKey.startsWith('pizzas_') || (product.category && product.category.startsWith('pizzas_'));
        const isFractionalPizza = product.pricingMode === 'options_sum' || product.type === 'pizza_fracionada' || product.fractional === true;
        const pPrices = menuData?.pizza_prices || menuData?.pizza_config?.pizza_prices;
        if (!isFractionalPizza && isPizzaCat && pPrices && typeof PizzaEngine !== 'undefined' && PizzaEngine.calculatePizzaPrice) {
            const isMedia = (product.id || '').includes('media') || (product.name || '').toLowerCase().includes('média');
            const isEsp = (product.id || '').includes('especial') || categoryKey === 'pizzas_especiais' || product.category === 'pizzas_especiais';
            const sizeKey = isMedia ? 'media' : 'grande';
            const mockFlavor = { categoryType: isEsp ? 'especial' : 'tradicional' };
            const is3 = (product.id || '').includes('3sabores') || (product.name || '').includes('3 SABORES');
            const is2 = (product.id || '').includes('2sabores') || (product.name || '').includes('2 SABORES');
            const count = is3 ? 3 : (is2 ? 2 : 1);
            const mockFlavors = Array(count).fill(mockFlavor);
            const calc = PizzaEngine.calculatePizzaPrice(sizeKey, mockFlavors, pPrices, null, isEsp ? 'especial' : 'tradicional');
            if (calc && calc.price > 0) {
                displayPrice = calc.price;
            }
        }
        const priceFormatted = Number(displayPrice).toFixed(2).replace('.', ',');
        const imgSrc = resolveProductImage(product, categoryKey);

        card.innerHTML = `
            <div class="product-image-wrapper">
                <img src="${imgSrc}" alt="${product.name}" loading="lazy" onerror="this.src='assets/pizza_hero.png'">
                ${product.badge ? `<span class="product-badge">${product.badge}</span>` : ''}
            </div>
            <div class="product-details">
                <h3 class="product-title">${product.name}</h3>
                <p class="product-desc">${product.description || ''}</p>
                <div class="product-footer">
                    <div class="product-price-wrapper">
                        <span class="product-price-prefix">A partir de R$</span>
                        <span class="product-price">${priceFormatted}</span>
                    </div>
                    <button type="button" class="btn btn-sm btn-primary" onclick="openGenericProductCustomizer('${product.id}', '${categoryKey}')" title="Montar Pizza">
                        <span class="material-symbols-rounded">local_pizza</span>
                        <span>Montar</span>
                    </button>
                </div>
            </div>
        `;
        grid.appendChild(card);
    });
}

function renderPizzasSection(categoryKey, gridElementId) {
    const grid = document.getElementById(gridElementId);
    if (!grid) return;
    grid.innerHTML = '';

    const itemsObj = menuData?.menu_items?.[categoryKey];
    let items = [];
    if (itemsObj) {
        items = Array.isArray(itemsObj) ? itemsObj : Object.values(itemsObj);
    }

        if (items.length === 0) {
        grid.innerHTML = '<p class="empty-category" style="color: var(--text-muted); font-size: 14px; grid-column: 1/-1; text-align: center; padding: 24px;">Nenhum produto cadastrado nesta categoria no momento.</p>';
        return;
    }

    items.forEach(flavor => {
        if (flavor.available === false) return;
        const card = document.createElement('div');
        card.className = 'menu-item-card';
        card.onclick = (e) => {
            if (!e.target.closest('button')) {
                openPizzaCustomizer(flavor.id);
            }
        };

        const prices = menuData?.pizza_prices || menuData?.pizza_config?.pizza_prices;
        const isEsp = (flavor.categoryType || '').toLowerCase() === 'especial';
        const fallbackPrice = isEsp 
            ? (prices?.media?.especial?.[1] || prices?.media?.especial || 89) 
            : (prices?.media?.tradicional?.[1] || prices?.media?.tradicional || 79);
        const displayPrice = flavor.price || fallbackPrice;
        const priceFormatted = Number(displayPrice).toFixed(2).replace('.', ',');
        const imgSrc = flavor.image || (categoryKey === 'pizzas_doces' ? 'assets/gourmet_doce_morango.png' : 'assets/pizza_hero.png');

        card.innerHTML = `
            <div class="product-image-wrapper">
                <img src="${imgSrc}" alt="${flavor.name}" loading="lazy" onerror="this.src='assets/pizza_hero.png'">
                ${flavor.badge ? `<span class="product-badge">${flavor.badge}</span>` : ''}
            </div>
            <div class="product-details">
                <h3 class="product-title">${flavor.name}</h3>
                <p class="product-desc">${flavor.description || ''}</p>
                <div class="product-footer">
                    <div class="product-price-wrapper">
                        <span class="product-price-prefix">A partir de R$</span>
                        <span class="product-price">${priceFormatted}</span>
                    </div>
                    <button type="button" class="btn btn-sm btn-primary" onclick="openPizzaCustomizer('${flavor.id}')" title="Montar Pizza">
                        <span class="material-symbols-rounded">local_pizza</span>
                        <span>Montar</span>
                    </button>
                </div>
            </div>
        `;
        grid.appendChild(card);
    });
}

function renderCategoryGrid(categoryKey, gridElementId) {
    const grid = document.getElementById(gridElementId);
    if (!grid) return;

    const itemsObj = menuData?.menu_items?.[categoryKey] || DEFAULT_MENU_FALLBACK.menu_items[categoryKey] || [];
    const items = Array.isArray(itemsObj) ? itemsObj : Object.values(itemsObj);

    grid.innerHTML = '';

    if (items.length === 0) {
        grid.innerHTML = '<p class="empty-category" style="color: var(--text-muted); font-size: 14px; grid-column: 1/-1; text-align: center; padding: 24px;">Nenhum item cadastrado nesta categoria no momento.</p>';
        return;
    }

    items.forEach(item => {
        if (item.available === false) return;
        const card = document.createElement('div');
        card.className = 'menu-item-card';
        const hasOptions = (item.optionGroups && item.optionGroups.length > 0) || item.commentEnabled || item.type === 'pizza';
        card.onclick = (e) => {
            if (!e.target.closest('button')) {
                if (hasOptions) {
                    openGenericProductCustomizer(item.id, categoryKey);
                } else {
                    openProductCustomizer(categoryKey, item.id);
                }
            }
        };

        const badgeHTML = item.badge ? `<span class="product-badge">${item.badge}</span>` : '';
        const displayPrice = item.displayPrice !== undefined ? item.displayPrice : (item.price !== undefined ? item.price : (item.basePrice || 0));
        const priceFormatted = Number(displayPrice || 0).toFixed(2).replace('.', ',');
        const fallbackImg = (categoryKey === 'bebidas') ? 'assets/bebidas/coca_2l.jpg' : (categoryKey === 'calzones' ? 'assets/calzones/calzone_artesanal.jpg' : 'assets/pizza_hero.png');
        const imgSrc = resolveProductImage(item, categoryKey);

        card.innerHTML = `
            <div class="product-image-wrapper">
                <img src="${imgSrc}" alt="${item.name}" loading="lazy" onerror="this.onerror=null; this.src='${fallbackImg}'">
                ${badgeHTML}
            </div>
            <div class="product-details">
                <h3 class="product-title">${item.name}</h3>
                <p class="product-desc">${item.description || ''}</p>
                <div class="product-footer">
                    <div class="product-price-wrapper">
                        <span class="product-price-prefix">R$</span>
                        <span class="product-price">${priceFormatted}</span>
                    </div>
                    <button type="button" class="btn btn-sm btn-primary" onclick="${hasOptions ? `openGenericProductCustomizer('${item.id}', '${categoryKey}')` : `openProductCustomizer('${categoryKey}', '${item.id}')`}" title="Personalizar e pedir">
                        <span class="material-symbols-rounded">${hasOptions ? 'tune' : 'add'}</span>
                        <span>${hasOptions ? 'Montar' : 'Pedir'}</span>
                    </button>
                </div>
            </div>
        `;

        grid.appendChild(card);
    });
}

/* ==========================================================================
   Motor de Pizzas â€” IntegraÃ§Ã£o Centralizada com PizzaEngine.js
   ========================================================================== */
const DEFAULT_PIZZA_CONFIG = {
    sizes: {
        'media': { id: 'media', name: 'MÃ©dia', slices: 8, maxFlavors: 2, active: true, description: '8 fatias â€¢ atÃ© 2 sabores' },
        'grande': { id: 'grande', name: 'Grande', slices: 12, maxFlavors: 3, active: true, description: '12 fatias â€¢ atÃ© 3 sabores' }
    },
    flavors: {},
    borders: {},
    extras: {}
};

function getActivePizzaConfig() {
    const remoteCfg = menuData?.pizza_config || DEFAULT_MENU_FALLBACK.pizza_config || {};
    const remotePrices = menuData?.pizza_prices || remoteCfg.pizza_prices;
    
    // Tamanhos configurados (MÃ©dia mÃ¡x 2 sabores, Grande mÃ¡x 3 sabores)
    const sizes = Object.assign({}, DEFAULT_PIZZA_CONFIG.sizes, remoteCfg.sizes || {});
        
    // Sabores configurados vindos do cardÃ¡pio / pizza_config
    let flavors = Object.assign({}, remoteCfg.flavors || {});
    const salgadas = menuData?.menu_items?.pizzas_salgadas || [];
    const doces = menuData?.menu_items?.pizzas_doces || [];
    const all = [
        ...(Array.isArray(salgadas) ? salgadas : Object.values(salgadas)),
        ...(Array.isArray(doces) ? doces : Object.values(doces))
    ];
    if (all.length > 0) {
        all.forEach(f => {
            if (f && f.id) {
                const isEsp = (f.categoryType || '').toLowerCase() === 'especial';
                const basePrice = isEsp ? (remotePrices?.media?.especial || 69) : (remotePrices?.media?.tradicional || 59);
                flavors[f.id] = {
                    ...f,
                    price: typeof f.price === 'number' && f.price > 0 ? f.price : basePrice
                };
            }
        });
    }
    
    // Bordas configuradas
    const rawBorders = menuData?.borders || remoteCfg.borders || {};
    const borders = {};
    Object.keys(rawBorders).forEach(bId => {
        const b = rawBorders[bId];
        borders[bId] = {
            id: bId,
            name: b.name || bId,
            price: Number(b.price || 0),
            available: b.available !== false
        };
    });
    if (!borders['sem-borda']) {
        borders['sem-borda'] = { id: 'sem-borda', name: 'Sem Borda', price: 0, available: true };
    }
        
    // Extras configurados
    const extras = Object.assign({}, remoteCfg.extras || {});
    
    // Preços centralizados e regra comercial
    const pizza_prices = remotePrices || {
        media: { tradicional: { 1: 79.0, 2: 79.0 }, especial: { 1: 89.0, 2: 89.0 } },
        grande: { tradicional: { 1: 89.0, 2: 89.0, 3: 89.0 }, especial: { 1: 99.0, 2: 99.0, 3: 99.0 } },
        pricing_rule: 'HIGHEST'
    };
    const pricing_rule = pizza_prices.pricing_rule || remoteCfg.pricing_rule || 'HIGHEST';
        
    return { sizes, flavors, borders, extras, pizza_prices, pricing_rule };
}

let currentPizzaState = {
    selectedSize: 'grande',
    selectedFlavors: [],
    // REGRA COMERCIAL PROVISÃ“RIA â€” AGUARDANDO CONFIRMAÃ‡ÃƒO DA FINA MASSA
    pricingRule: 'HIGHEST',
    selectedBorder: '',
    selectedExtras: [],
    quantity: 1,
    notes: ''
};

function openPizzaCustomizer(preSelectedFlavorId) {
    if (menuData && menuData.menu_items) {
        const config = getActivePizzaConfig();
        const flavor = preSelectedFlavorId ? config.flavors[preSelectedFlavorId] : null;
        const isEsp = flavor ? (flavor.categoryType === 'especial' || (flavor.categoryName && String(flavor.categoryName).toLowerCase().includes('especial'))) : false;
        const targetCat = isEsp ? 'pizzas_especiais' : 'pizzas_tradicionais';
        const list = menuData.menu_items[targetCat] || [];
        const arr = Array.isArray(list) ? list : Object.values(list);
        const targetPizza = arr.find(p => (p.id || '').includes('grande') && !(p.id || '').includes('2sabores') && !(p.id || '').includes('3sabores')) || arr[0];
        if (targetPizza) {
            openGenericProductCustomizer(targetPizza.id, targetCat, preSelectedFlavorId);
            return;
        }
    }

    const config = getActivePizzaConfig();
    const sizeKeys = Object.keys(config.sizes);
    const flavorKeys = Object.keys(config.flavors);

    if (flavorKeys.length === 0 || sizeKeys.length === 0) {
        showToast('Nenhum sabor ou tamanho de pizza disponível no momento.', 'info');
        return;
    }

    currentPizzaState.selectedSize = sizeKeys.includes('grande') ? 'grande' : (sizeKeys[0] || 'media');
    
    if (preSelectedFlavorId && config.flavors[preSelectedFlavorId]) {
        currentPizzaState.selectedFlavors = [preSelectedFlavorId];
    } else if (flavorKeys.length > 0) {
        currentPizzaState.selectedFlavors = [flavorKeys[0]];
    } else {
        currentPizzaState.selectedFlavors = [];
    }

    currentPizzaState.pricingRule = config.pricing_rule || 'HIGHEST';
    
    const borderKeys = Object.keys(config.borders);
    currentPizzaState.selectedBorder = borderKeys.includes('sem-borda') ? 'sem-borda' : (borderKeys[0] || '');
    currentPizzaState.selectedExtras = [];
    currentPizzaState.quantity = 1;
    currentPizzaState.notes = '';

    const notesInput = document.getElementById('pizzaCustomNotes');
    if (notesInput) notesInput.value = '';
    const qtySpan = document.getElementById('pizzaCustomQty');
    if (qtySpan) qtySpan.innerText = '1';

    renderPizzaSizesList();
    renderPizzaFlavorsList();
    renderPizzaBordersList();
    renderPizzaExtrasList();
    updatePizzaPricePreview();

    const modal = document.getElementById('pizzaCustomizerModal');
    if (modal) modal.classList.add('active');
}

function closePizzaCustomizer() {
    currentConfiguredProduct = null;
    currentConfiguredSelections = {};
    currentConfiguredComment = '';
    currentConfiguredQuantity = 1;

    if (typeof currentPizzaStepState !== 'undefined') {
        currentPizzaStepState.active = false;
        currentPizzaStepState.step = 1;
        currentPizzaStepState.slots = [];
        currentPizzaStepState.drinks = {};
        currentPizzaStepState.notes = '';
        currentPizzaStepState.quantity = 1;
    }

    const modal = document.getElementById('pizzaCustomizerModal');
    if (modal) modal.classList.remove('active');
}

function renderPizzaSizesList() {
    const container = document.getElementById('pizzaSizesList');
    if (!container) return;
    container.innerHTML = '';

    const config = getActivePizzaConfig();
    Object.values(config.sizes).forEach(size => {
        const isChecked = size.id === currentPizzaState.selectedSize ? 'checked' : '';
        const row = document.createElement('label');
        row.className = 'adicional-checkbox-row';
        row.style.cursor = 'pointer';
        row.innerHTML = `
            <div style="display: flex; align-items: center; gap: 8px;">
                <input type="radio" name="pizza_size_radio" value="${size.id}" ${isChecked} onchange="onPizzaSizeChange('${size.id}')">
                <span style="font-weight: 600;">${size.name} (${size.slices} fatias)</span>
            </div>
            <span style="font-size: 12px; color: var(--text-muted);">${size.description || (size.slices + ' fatias â€¢ atÃ© ' + size.maxFlavors + ' sabores')}</span>
        `;
        container.appendChild(row);
    });
}

function renderPizzaFlavorsList() {
    const container = document.getElementById('pizzaFlavorsList');
    if (!container) return;
    container.innerHTML = '';

    const config = getActivePizzaConfig();
    const size = config.sizes[currentPizzaState.selectedSize] || { maxFlavors: 3, name: 'PadrÃ£o' };
    const maxFlavors = size.maxFlavors || (currentPizzaState.selectedSize === 'grande' ? 3 : 2);

    const badge = document.getElementById('pizzaFlavorLimitBadge');
    if (badge) badge.innerText = `${currentPizzaState.selectedFlavors.length}/${maxFlavors} sabor(es)`;

    const notice = document.getElementById('pizzaFlavorLimitNotice');
    if (notice) notice.innerText = `Tamanho ${size.name}: selecione até ${maxFlavors} sabor(es) para sua pizza.`;

    const flavorList = Object.values(config.flavors);
    if (flavorList.length === 0) {
        container.innerHTML = '<p style="color: var(--text-muted); font-size: 13px; text-align: center; padding: 12px 0;">Nenhum sabor cadastrado no momento.</p>';
        return;
    }

    flavorList.forEach(flavor => {
        const isChecked = currentPizzaState.selectedFlavors.includes(flavor.id);
        const row = document.createElement('label');
        row.className = 'adicional-checkbox-row';
        row.style.cursor = 'pointer';
        row.innerHTML = `
            <div style="display: flex; align-items: center; gap: 8px;">
                <input type="checkbox" name="pizza_flavor_cb" value="${flavor.id}" ${isChecked ? 'checked' : ''} onchange="onPizzaFlavorChange('${flavor.id}')">
                <div>
                    <div style="font-weight: 600; font-size: 14px;">${flavor.name}</div>
                    <div style="font-size: 12px; color: var(--text-muted);">${flavor.description || ''}</div>
                </div>
            </div>
            <strong style="font-size: 13px; color: var(--primary, #e65100); white-space: nowrap;">R$ ${Number(flavor.price || 0).toFixed(2).replace('.', ',')}</strong>
        `;
        container.appendChild(row);
    });
}

function renderPizzaBordersList() {
    const container = document.getElementById('pizzaBordersList');
    if (!container) return;
    container.innerHTML = '';

    const config = getActivePizzaConfig();
    Object.values(config.borders).forEach(border => {
        const isChecked = border.id === currentPizzaState.selectedBorder ? 'checked' : '';
        const priceLabel = border.price > 0 ? `<strong>+ R$ ${border.price.toFixed(2).replace('.', ',')}</strong>` : '<span style="color: var(--text-muted); font-size: 12px;">Grátis</span>';

        const row = document.createElement('label');
        row.className = 'adicional-checkbox-row';
        row.style.cursor = 'pointer';
        row.innerHTML = `
            <div style="display: flex; align-items: center; gap: 8px;">
                <input type="radio" name="pizza_border_radio" value="${border.id}" ${isChecked} onchange="onPizzaBorderChange('${border.id}')">
                <span>${border.name}</span>
            </div>
            ${priceLabel}
        `;
        container.appendChild(row);
    });
}

function renderPizzaExtrasList() {
    const container = document.getElementById('pizzaExtrasList');
    if (!container) return;
    container.innerHTML = '';

    const config = getActivePizzaConfig();
    Object.values(config.extras).forEach(extra => {
        const isChecked = currentPizzaState.selectedExtras.some(e => e.id === extra.id);
        const priceLabel = `<strong>+ R$ ${extra.price.toFixed(2).replace('.', ',')}</strong>`;

        const row = document.createElement('label');
        row.className = 'adicional-checkbox-row';
        row.style.cursor = 'pointer';
        row.innerHTML = `
            <div style="display: flex; align-items: center; gap: 8px;">
                <input type="checkbox" name="pizza_extra_checkbox" value="${extra.id}" ${isChecked ? 'checked' : ''} onchange="onPizzaExtraChange()">
                <span>${extra.name}</span>
            </div>
            ${priceLabel}
        `;
        container.appendChild(row);
    });
}

function onPizzaSizeChange(sizeId) {
    currentPizzaState.selectedSize = sizeId;
    const config = getActivePizzaConfig();
    const size = config.sizes[sizeId] || { maxFlavors: 2 };

    if (currentPizzaState.selectedFlavors.length > size.maxFlavors) {
        currentPizzaState.selectedFlavors = currentPizzaState.selectedFlavors.slice(0, size.maxFlavors);
    }
    renderPizzaFlavorsList();
    updatePizzaPricePreview();
}

function onPizzaFlavorChange(flavorId) {
    const config = getActivePizzaConfig();
    const size = config.sizes[currentPizzaState.selectedSize] || { maxFlavors: 2, name: 'Padrão' };
    const maxFlavors = size.maxFlavors || (currentPizzaState.selectedSize === 'grande' ? 3 : 2);

    const index = currentPizzaState.selectedFlavors.indexOf(flavorId);
    if (index > -1) {
        // Permite desmarcar livremente mesmo quando for o único sabor selecionado
        currentPizzaState.selectedFlavors.splice(index, 1);
    } else {
        if (currentPizzaState.selectedFlavors.length >= maxFlavors) {
            if (maxFlavors === 1) {
                // Se o tamanho aceita apenas 1 sabor, substitui diretamente
                currentPizzaState.selectedFlavors = [flavorId];
            } else {
                showToast(`O tamanho ${size.name} permite até ${maxFlavors} sabores. Desmarque um sabor para escolher outro.`, 'warning');
                renderPizzaFlavorsList();
                return;
            }
        } else {
            currentPizzaState.selectedFlavors.push(flavorId);
        }
    }

    renderPizzaFlavorsList();
    updatePizzaPricePreview();
}

function onPizzaRuleChange(rule) {
    currentPizzaState.pricingRule = rule;
    updatePizzaPricePreview();
}

function onPizzaBorderChange(borderId) {
    currentPizzaState.selectedBorder = borderId;
    updatePizzaPricePreview();
}

function onPizzaExtraChange() {
    const checkboxes = document.querySelectorAll('input[name="pizza_extra_checkbox"]:checked');
    const selectedIds = Array.from(checkboxes).map(cb => cb.value);
    const config = getActivePizzaConfig();
    currentPizzaState.selectedExtras = selectedIds.map(id => config.extras[id]).filter(Boolean);
    updatePizzaPricePreview();
}

function adjustPizzaQty(delta) {
    if (currentConfiguredProduct) {
        let newQty = (currentConfiguredQuantity || 1) + delta;
        if (newQty < 1) newQty = 1;
        currentConfiguredQuantity = newQty;
        const qtySpan = document.getElementById('pizzaCustomQty');
        if (qtySpan) qtySpan.innerText = newQty;
        updateConfiguredPricePreview();
        return;
    }

    const newQty = (currentPizzaState.quantity || 1) + delta;
    if (newQty < 1) return;
    currentPizzaState.quantity = newQty;
    const qtySpan = document.getElementById('pizzaCustomQty');
    if (qtySpan) qtySpan.innerText = newQty;
    updatePizzaPricePreview();
}

function updatePizzaPricePreview() {
    if (typeof PizzaEngine === 'undefined') return;

    const config = {
        size: currentPizzaState.selectedSize,
        flavors: currentPizzaState.selectedFlavors,
        pricingRule: currentPizzaState.pricingRule,
        border: currentPizzaState.selectedBorder,
        extras: currentPizzaState.selectedExtras,
        quantity: currentPizzaState.quantity
    };

    const activeConfig = getActivePizzaConfig();
    const res = PizzaEngine.buildPizzaItem(config, activeConfig);

    const unitElem = document.getElementById('pizzaModalUnitPrice');
    const totalElem = document.getElementById('pizzaModalTotalPrice');
    const btn = document.getElementById('addPizzaToOrderBtn') || document.getElementById('btnPizzaAddOrder');
    const label = document.getElementById('pizzaAddButtonLabel') || document.getElementById('btnPizzaAddOrderLabel');

    if (!res.success) {
        if (unitElem) unitElem.innerText = 'R$ 0,00';
        if (totalElem) totalElem.innerText = 'R$ 0,00';
        if (label) label.innerText = res.error || 'ConfiguraÃ§Ã£o incompleta';
        if (btn) {
            btn.disabled = true;
            btn.style.opacity = '0.6';
        }
        return;
    }

    if (unitElem) unitElem.innerText = `R$ ${res.item.singlePrice.toFixed(2).replace('.', ',')}`;
    if (totalElem) totalElem.innerText = `R$ ${res.item.totalPrice.toFixed(2).replace('.', ',')}`;
    if (label) label.innerText = `Adicionar ao Pedido â€” R$ ${res.item.totalPrice.toFixed(2).replace('.', ',')}`;
    if (btn) {
        btn.disabled = false;
        btn.style.opacity = '1';
    }
}

function addPizzaItemToCart() {
    if (typeof PizzaEngine === 'undefined') {
        showToast('Erro: Motor de Pizzas nÃ£o carregado.', 'error');
        return;
    }

    const notesInput = document.getElementById('pizzaCustomNotes');
    const notes = (notesInput && notesInput.value ? notesInput.value.trim() : '') || (currentPizzaState.notes || '').trim();

    const config = {
        size: currentPizzaState.selectedSize,
        flavors: currentPizzaState.selectedFlavors,
        pricingRule: currentPizzaState.pricingRule,
        border: currentPizzaState.selectedBorder,
        extras: currentPizzaState.selectedExtras,
        notes: notes,
        quantity: currentPizzaState.quantity
    };

    const activeConfig = getActivePizzaConfig();
    const res = PizzaEngine.buildPizzaItem(config, activeConfig);

    if (!res.success) {
        showToast(res.error || 'Verifique as opÃ§Ãµes da pizza.', 'warning');
        return;
    }

    cart.push(res.item);
    saveCartToStorage();
    closePizzaCustomizer();
    updateCartUI();
    toggleCart(true);
    showToast(`${res.item.quantity}x ${res.item.name} adicionada ao pedido!`, 'success');

    if (typeof TrackingService !== 'undefined') {
        TrackingService.trackAddToCart(res.item);
    }
}

/* ==========================================================================
   NOVO MOTOR DE CONFIGURAÇÃO DE PIZZAS EM ETAPAS (FINA MASSA PIZZARIA)
   Fluxo: 1. Sabores -> 2. Borda -> 3. Bebidas -> 4. Revisão -> Adicionar
   ========================================================================== */

let currentPizzaStepState = {
    active: false,
    step: 1, // 1: Sabores, 2: Borda, 3: Bebidas, 4: Revisão
    product: null,
    categoryKey: '',
    maxFlavors: 1,
    activeFlavorSlot: 0,
    slots: [], // [{ id, name, description, ingredients, price, fraction, image }]
    crust: null, // { id, name, price }
    drinks: {}, // { [drinkId]: qty }
    notes: '',
    quantity: 1
};

function initPizzaStepConfigurator(product, categoryKey, preselectedFlavorId = null) {
    currentPizzaStepState.active = true;
    currentPizzaStepState.step = 1;
    currentPizzaStepState.product = product;
    currentPizzaStepState.categoryKey = categoryKey;
    currentPizzaStepState.drinks = {};
    currentPizzaStepState.notes = '';
    currentPizzaStepState.quantity = 1;

    // Identifica quantidade máxima de sabores permitida pelo produto
    const flavorGroups = (product.optionGroups || []).filter(grp => 
        grp.type === 'flavor' || 
        (grp.id || '').startsWith('flavor') || 
        (grp.id || '').startsWith('sabor') || 
        (grp.title || '').toLowerCase().includes('sabor')
    );
    let maxFlavors = flavorGroups.length;
    if (maxFlavors < 1) {
        if ((product.id || '').includes('3sabores') || (product.name || '').includes('3 SABORES')) maxFlavors = 3;
        else if ((product.id || '').includes('2sabores') || (product.name || '').includes('2 SABORES')) maxFlavors = 2;
        else maxFlavors = 1;
    }
    currentPizzaStepState.maxFlavors = maxFlavors;
    currentPizzaStepState.slots = Array(maxFlavors).fill(null);
    currentPizzaStepState.activeFlavorSlot = 0;

    // Obtém sabores disponíveis para pré-seleção
    const firstGroup = flavorGroups[0] || (product.optionGroups || []).find(g => (g.options || []).length > 10);
    const allFlavors = (firstGroup && Array.isArray(firstGroup.options)) ? firstGroup.options : [];
    if (preselectedFlavorId && allFlavors.length > 0) {
        const cleanId = String(preselectedFlavorId).toLowerCase().trim();
        const found = allFlavors.find(f => 
            String(f.id).toLowerCase() === cleanId || 
            (f.name || '').toLowerCase().trim() === cleanId ||
            String(f.id).toLowerCase().includes(cleanId)
        );
        if (found) {
            currentPizzaStepState.slots[0] = found;
            if (maxFlavors > 1) {
                currentPizzaStepState.activeFlavorSlot = 1;
            }
        }
    }

    // Inicializa a borda padrão (Tradicional - R$ 0,00)
    const crustGroup = (product.optionGroups || []).find(g => 
        g.type === 'crust' || 
        g.id === 'crust' || 
        (g.title || '').toLowerCase().includes('preferência') || 
        (g.title || '').toLowerCase().includes('preferencia') || 
        (g.title || '').toLowerCase().includes('borda')
    );
    const allCrusts = crustGroup && Array.isArray(crustGroup.options) ? crustGroup.options : [];
    currentPizzaStepState.crust = allCrusts.find(c => Number(c.price || 0) === 0) || allCrusts[0] || {
        id: 'borda_tradicional',
        name: 'Massa Tradicional + Borda Tradicional',
        price: 0
    };

    // Prepara campo de observação
    const notesInput = document.getElementById('pizzaStepNotesInput');
    if (notesInput) notesInput.value = '';

    renderPizzaStep(1);
}

function goToPizzaConfigStep(targetStep) {
    if (targetStep < 1 || targetStep > 4) return;

    if (targetStep > 1) {
        const filled = currentPizzaStepState.slots.filter(Boolean).length;
        if (filled < currentPizzaStepState.maxFlavors) {
            const missing = currentPizzaStepState.maxFlavors - filled;
            showToast(`Selecione mais ${missing} sabor(es) para sua pizza antes de avançar.`, 'warning');
            return;
        }
    }

    renderPizzaStep(targetStep);
}
window.goToPizzaConfigStep = goToPizzaConfigStep;

function onPizzaStepNext() {
    const cur = currentPizzaStepState.step;
    if (cur === 1) {
        const filled = currentPizzaStepState.slots.filter(Boolean).length;
        if (filled < currentPizzaStepState.maxFlavors) {
            const missing = currentPizzaStepState.maxFlavors - filled;
            showToast(`Escolha mais ${missing} sabor(es) para continuar.`, 'warning');
            return;
        }
        goToPizzaConfigStep(2);
    } else if (cur === 2) {
        goToPizzaConfigStep(3);
    } else if (cur === 3) {
        goToPizzaConfigStep(4);
    }
}
window.onPizzaStepNext = onPizzaStepNext;

function onPizzaStepBack() {
    const cur = currentPizzaStepState.step;
    if (cur === 1) {
        closePizzaCustomizer();
    } else {
        goToPizzaConfigStep(cur - 1);
    }
}
window.onPizzaStepBack = onPizzaStepBack;

function skipPizzaDrinks() {
    goToPizzaConfigStep(4);
}
window.skipPizzaDrinks = skipPizzaDrinks;

function renderPizzaStep(stepNumber) {
    currentPizzaStepState.step = stepNumber;

    // Atualiza indicador superior
    for (let s = 1; s <= 4; s++) {
        const ind = document.getElementById(`pizzaStepIndicator-${s}`);
        const dot = document.getElementById(`stepDot-${s}`);
        const conn = document.getElementById(`pizzaStepConn-${s}`);

        if (ind) {
            ind.classList.remove('active', 'completed');
            if (s < stepNumber) {
                ind.classList.add('completed');
                if (dot) dot.innerText = '●';
            } else if (s === stepNumber) {
                ind.classList.add('active');
                if (dot) dot.innerText = '●';
            } else {
                if (dot) dot.innerText = '○';
            }
        }
        if (conn) {
            conn.classList.toggle('completed', s < stepNumber);
        }
    }

    // Alterna visibilidade dos painéis de etapas
    for (let s = 1; s <= 4; s++) {
        const pane = document.getElementById(`pizzaStepPane-${s}`);
        if (pane) pane.style.display = (s === stepNumber) ? 'block' : 'none';
    }

    // Rola para o topo do modal
    const modalBody = document.getElementById('pizzaModalBody');
    if (modalBody) modalBody.scrollTop = 0;

    // Atualiza botões do rodapé
    const btnBack = document.getElementById('btnPizzaStepBack');
    const btnNext = document.getElementById('btnPizzaStepNext');
    const btnAdd = document.getElementById('btnPizzaStepAdd');
    const backLabel = document.getElementById('pizzaStepBackLabel');
    const nextLabel = document.getElementById('pizzaStepNextLabel');

    if (btnBack && backLabel) {
        backLabel.innerText = stepNumber === 1 ? 'Fechar' : 'Voltar';
    }

    if (stepNumber < 4) {
        if (btnNext) {
            btnNext.style.display = 'inline-flex';
            if (stepNumber === 1) {
                const filledCount = currentPizzaStepState.slots.filter(Boolean).length;
                btnNext.disabled = (filledCount < currentPizzaStepState.maxFlavors);
                if (nextLabel) nextLabel.innerText = 'Próximo';
            } else if (stepNumber === 2) {
                btnNext.disabled = false;
                if (nextLabel) nextLabel.innerText = 'Próximo';
            } else if (stepNumber === 3) {
                btnNext.disabled = false;
                if (nextLabel) nextLabel.innerText = 'Avançar para Revisão';
            }
        }
        if (btnAdd) btnAdd.style.display = 'none';
    } else {
        if (btnNext) btnNext.style.display = 'none';
        if (btnAdd) {
            btnAdd.style.display = 'inline-flex';
        }
    }

    if (stepNumber === 1) renderStep1Sabores();
    else if (stepNumber === 2) renderStep2Borda();
    else if (stepNumber === 3) renderStep3Bebidas();
    else if (stepNumber === 4) renderStep4Revisao();
}

function renderStep1Sabores() {
    const { maxFlavors, slots, activeFlavorSlot, product } = currentPizzaStepState;
    const filledCount = slots.filter(Boolean).length;

    const counterBadge = document.getElementById('pizzaFlavorCounterBadge');
    if (counterBadge) {
        if (maxFlavors === 1) {
            counterBadge.innerText = `${filledCount} de 1 sabor (${filledCount}/1)`;
            counterBadge.style.color = (filledCount === 1) ? '#2ED573' : 'var(--primary, #F5A623)';
        } else {
            const faltam = maxFlavors - filledCount;
            if (faltam === 0) {
                counterBadge.innerText = `${filledCount} de ${maxFlavors} sabores (${filledCount}/${maxFlavors} - Completo! ✓)`;
                counterBadge.style.color = '#2ED573';
                counterBadge.style.background = 'rgba(46, 213, 115, 0.15)';
                counterBadge.style.borderColor = 'rgba(46, 213, 115, 0.4)';
            } else {
                counterBadge.innerText = `${filledCount} de ${maxFlavors} sabores (${filledCount}/${maxFlavors} - Falta ${faltam})`;
                counterBadge.style.color = 'var(--primary, #F5A623)';
                counterBadge.style.background = 'rgba(245, 166, 35, 0.15)';
                counterBadge.style.borderColor = 'rgba(245, 166, 35, 0.35)';
            }
        }
    }

    const instruction = document.getElementById('pizzaFlavorInstruction');
    if (instruction) {
        if (maxFlavors === 1) {
            instruction.innerText = filledCount === 1 
                ? 'Sabor selecionado (1/1)! Pronto para prosseguir.' 
                : 'Escolha 1 sabor para a sua pizza (1/1).';
        } else {
            const faltam = maxFlavors - filledCount;
            if (faltam === 0) {
                instruction.innerText = `Todos os ${maxFlavors} sabores foram escolhidos (${maxFlavors}/${maxFlavors})! Clique em Próximo para a borda.`;
            } else {
                const nextOrdinal = (filledCount === 0) ? '1º' : ((filledCount === 1) ? '2º' : '3º');
                instruction.innerText = `Escolha o ${nextOrdinal} sabor (${filledCount + 1}/${maxFlavors}). Falta escolher ${faltam} sabor${faltam > 1 ? 'es' : ''}.`;
            }
        }
    }

    // Slots de sabores para pizzas com mais de 1 sabor
    const slotsContainer = document.getElementById('pizzaFlavorSlotsContainer');
    if (slotsContainer) {
        if (maxFlavors > 1) {
            slotsContainer.style.display = 'flex';
            slotsContainer.innerHTML = '';

            for (let i = 0; i < maxFlavors; i++) {
                const slotItem = slots[i];
                const isSlotActive = (i === activeFlavorSlot);
                const isFilled = !!slotItem;

                const tab = document.createElement('div');
                tab.className = `flavor-slot-tab ${isSlotActive ? 'active' : ''} ${isFilled ? 'filled' : ''}`;
                tab.onclick = () => setActiveFlavorSlot(i);

                const ordinal = (i === 0) ? '1º Sabor' : ((i === 1) ? '2º Sabor' : '3º Sabor');
                const fracStr = `${i + 1}/${maxFlavors}`;
                const clearBtnHTML = isFilled ? `<button type="button" class="slot-tab-clear-btn" onclick="removeFlavorFromSlot(${i}, event)" title="Remover">✕</button>` : '';

                tab.innerHTML = `
                    <div class="slot-tab-header">
                        <span class="slot-tab-label">${ordinal} (${fracStr})</span>
                        ${clearBtnHTML}
                    </div>
                    <div class="slot-tab-name">${slotItem ? slotItem.name : 'Toque para escolher'}</div>
                `;
                slotsContainer.appendChild(tab);
            }
        } else {
            slotsContainer.style.display = 'none';
        }
    }

    // Lista de Sabores
    const flavorsContainer = document.getElementById('pizzaStepFlavorsList');
    if (!flavorsContainer) return;
    flavorsContainer.innerHTML = '';

    const flavorGroups = (product.optionGroups || []).filter(grp => 
        grp.type === 'flavor' || 
        (grp.id || '').startsWith('flavor') || 
        (grp.id || '').startsWith('sabor') || 
        (grp.title || '').toLowerCase().includes('sabor')
    );
    const firstFlavorGroup = flavorGroups[0] || (product.optionGroups || []).find(g => (g.options || []).length > 10);
    const allFlavors = (firstFlavorGroup && Array.isArray(firstFlavorGroup.options)) ? firstFlavorGroup.options : [];

    allFlavors.forEach(flavor => {
        const slotIdx = slots.findIndex(s => s && s.id === flavor.id);
        const isSelected = (slotIdx !== -1);
        const isSingle = (maxFlavors === 1);

        const card = document.createElement('div');
        card.className = `pizza-step-flavor-card ${isSelected ? 'selected' : ''}`;
        card.id = `step_flavor_card_${flavor.id}`;
        card.setAttribute('data-name', (flavor.name || '').toLowerCase());
        card.setAttribute('data-desc', (flavor.ingredients || flavor.description || '').toLowerCase());
        card.onclick = () => selectFlavorForActiveSlot(flavor);

        const countStr = isSingle ? '1/1' : `${slotIdx + 1}/${maxFlavors}`;
        const fracBadge = isSelected ? `✓ ${countStr}` : '';
        const imgHTML = flavor.image 
            ? `<img src="${flavor.image}" alt="${flavor.name}" loading="lazy" class="pizza-step-flavor-img" onerror="this.src='assets/pizza_hero.png'">`
            : `<img src="assets/pizza_hero.png" alt="${flavor.name}" class="pizza-step-flavor-img">`;

        const isMediaSize = product.size === 'media' || (product.id || '').includes('media') || (product.name || '').toLowerCase().includes('média') || (product.name || '').toLowerCase().includes('media');
        const flavorTier = (typeof PizzaEngine !== 'undefined' && PizzaEngine.getFlavorCategoryType) ? PizzaEngine.getFlavorCategoryType(flavor) : (flavor.categoryType || 'tradicional');
        const activePricesRef = menuData?.pizza_prices || menuData?.pizza_config?.pizza_prices;
        const flavorPriceVal = flavorTier === 'premium'
            ? (isMediaSize ? Number(activePricesRef?.media?.premium?.['1'] ?? activePricesRef?.premium?.media_1 ?? 95) : Number(activePricesRef?.grande?.premium?.['1'] ?? activePricesRef?.premium?.grande_1 ?? 105))
            : (flavorTier === 'especial'
                ? (isMediaSize ? Number(activePricesRef?.media?.especial?.['1'] ?? activePricesRef?.especial?.media_1 ?? 75) : Number(activePricesRef?.grande?.especial?.['1'] ?? activePricesRef?.especial?.grande_1 ?? 90))
                : (isMediaSize ? Number(activePricesRef?.media?.tradicional?.['1'] ?? activePricesRef?.tradicional?.media_1 ?? 65) : Number(activePricesRef?.grande?.tradicional?.['1'] ?? activePricesRef?.tradicional?.grande_1 ?? 80)));
        const priceFormatted = `R$ ${flavorPriceVal.toFixed(2).replace('.', ',')}`;
        const priceBadgeHTML = `<span style="font-size: 11px; font-weight: 800; color: #F5A623; background: rgba(245, 166, 35, 0.14); border: 1px solid rgba(245, 166, 35, 0.45); padding: 3px 8px; border-radius: 10px; display: inline-block; white-space: nowrap;">${priceFormatted}</span>`;

        card.innerHTML = `
            <div class="pizza-step-flavor-left">
                <input type="${isSingle ? 'radio' : 'checkbox'}" ${isSelected ? 'checked' : ''} style="accent-color: var(--primary, #F5A623); pointer-events: none; flex-shrink: 0;">
                ${imgHTML}
                <div style="min-width: 0;">
                    <div class="pizza-step-flavor-title">${flavor.name}</div>
                    ${flavor.ingredients || flavor.description ? `<div class="pizza-step-flavor-desc">${flavor.ingredients || flavor.description}</div>` : ''}
                </div>
            </div>
            <div style="text-align: right; flex-shrink: 0; padding-left: 8px; display: flex; flex-direction: column; align-items: flex-end; gap: 4px;">
                ${priceBadgeHTML}
                ${isSelected ? `<span style="font-size: 11px; font-weight: 800; color: #2ED573; background: rgba(46, 213, 115, 0.15); border: 1px solid rgba(46, 213, 115, 0.4); padding: 2px 8px; border-radius: 10px; display: inline-block;">${fracBadge}</span>` : ''}
            </div>
        `;

        flavorsContainer.appendChild(card);
    });

    updatePizzaStepHeaderPrice();

    // Atualiza label do botão Próximo
    const nextLabel = document.getElementById('pizzaStepNextLabel');
    if (nextLabel) {
        if (filledCount === maxFlavors) {
            nextLabel.innerText = `Próximo (${maxFlavors}/${maxFlavors}) →`;
        } else {
            nextLabel.innerText = `Próximo (${filledCount}/${maxFlavors})`;
        }
    }
}

function selectFlavorForActiveSlot(flavorOpt) {
    const { maxFlavors, slots, activeFlavorSlot } = currentPizzaStepState;

    if (maxFlavors === 1) {
        if (slots[0] && slots[0].id === flavorOpt.id) {
            slots[0] = null;
        } else {
            slots[0] = flavorOpt;
            if (flavorOpt.image) {
                const headerImg = document.getElementById('pizzaModalHeaderImg');
                if (headerImg) headerImg.src = flavorOpt.image;
            }
        }
    } else {
        // Se a opção clicada já está em algum slot, remove ela desse slot (uncheck)
        const existingSlot = slots.findIndex(s => s && s.id === flavorOpt.id);
        if (existingSlot !== -1) {
            slots[existingSlot] = null;
            currentPizzaStepState.activeFlavorSlot = existingSlot;
        } else {
            // Se o slot ativo já está preenchido, mas há outro vazio, preenche o vazio
            const emptySlotIdx = slots.findIndex(s => s === null);
            let targetSlot = activeFlavorSlot;

            if (slots[targetSlot] !== null && emptySlotIdx !== -1) {
                targetSlot = emptySlotIdx;
            }

            slots[targetSlot] = flavorOpt;
            if (flavorOpt.image) {
                const headerImg = document.getElementById('pizzaModalHeaderImg');
                if (headerImg) headerImg.src = flavorOpt.image;
            }

            // Avança para o próximo slot vazio se houver
            const nextEmpty = slots.findIndex(s => s === null);
            if (nextEmpty !== -1) {
                currentPizzaStepState.activeFlavorSlot = nextEmpty;
            }
        }
    }

    // Atualiza estado do botão próximo
    const filledCount = slots.filter(Boolean).length;
    const btnNext = document.getElementById('btnPizzaStepNext');
    if (btnNext) {
        btnNext.disabled = (filledCount < maxFlavors);
    }

    renderStep1Sabores();
}

function removeFlavorFromSlot(slotIdx, event) {
    if (event) event.stopPropagation();
    currentPizzaStepState.slots[slotIdx] = null;
    currentPizzaStepState.activeFlavorSlot = slotIdx;
    const filledCount = currentPizzaStepState.slots.filter(Boolean).length;
    const btnNext = document.getElementById('btnPizzaStepNext');
    if (btnNext) btnNext.disabled = (filledCount < currentPizzaStepState.maxFlavors);
    renderStep1Sabores();
}
window.removeFlavorFromSlot = removeFlavorFromSlot;

function setActiveFlavorSlot(slotIdx) {
    currentPizzaStepState.activeFlavorSlot = slotIdx;
    renderStep1Sabores();
}
window.setActiveFlavorSlot = setActiveFlavorSlot;

function filterPizzaStepFlavors(query) {
    const list = document.getElementById('pizzaStepFlavorsList');
    if (!list) return;

    const normQuery = (query || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    const cards = list.querySelectorAll('.pizza-step-flavor-card');

    cards.forEach(card => {
        const name = (card.getAttribute('data-name') || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        const desc = (card.getAttribute('data-desc') || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        if (!normQuery || name.includes(normQuery) || desc.includes(normQuery)) {
            card.style.display = 'flex';
        } else {
            card.style.display = 'none';
        }
    });
}
window.filterPizzaStepFlavors = filterPizzaStepFlavors;

function renderStep2Borda() {
    const container = document.getElementById('pizzaStepBordaList');
    if (!container) return;
    container.innerHTML = '';

    const product = currentPizzaStepState.product;
    const crustGroup = (product.optionGroups || []).find(g => 
        g.type === 'crust' || 
        g.id === 'crust' || 
        (g.title || '').toLowerCase().includes('preferência') || 
        (g.title || '').toLowerCase().includes('preferencia') || 
        (g.title || '').toLowerCase().includes('borda')
    );
    const allCrusts = crustGroup && Array.isArray(crustGroup.options) ? crustGroup.options : [];

    allCrusts.forEach(crust => {
        const isSelected = currentPizzaStepState.crust && currentPizzaStepState.crust.id === crust.id;
        const priceVal = Number(crust.price || 0);
        const priceText = priceVal > 0 ? `+ R$ ${priceVal.toFixed(2).replace('.', ',')}` : 'Incluso';
        const priceColor = priceVal > 0 ? 'var(--primary, #F5A623)' : 'var(--text-muted)';

        const card = document.createElement('div');
        card.className = `pizza-step-borda-card ${isSelected ? 'selected' : ''}`;
        card.onclick = () => selectStepBorda(crust);

        card.innerHTML = `
            <div style="display: flex; align-items: center; gap: 10px;">
                <input type="radio" name="step_pizza_borda_radio" ${isSelected ? 'checked' : ''} style="accent-color: var(--primary, #F5A623); pointer-events: none;">
                <span style="font-weight: 700; font-size: 13.5px; color: var(--text-main);">${crust.name}</span>
            </div>
            <strong style="font-size: 13px; color: ${priceColor}; font-weight: 800;">${priceText}</strong>
        `;

        container.appendChild(card);
    });
}

function updatePizzaStepHeaderPrice() {
    const priceTag = document.getElementById('pizzaModalPriceTag');
    const product = currentPizzaStepState?.product;
    if (!priceTag || !product) return;
    const chosenFlavors = (currentPizzaStepState.slots || []).filter(Boolean);
    const activePrices = menuData?.pizza_prices || menuData?.pizza_config?.pizza_prices || null;
    const isMedia = product.size === 'media' || (product.id || '').includes('media') || (product.name || '').toLowerCase().includes('média') || (product.name || '').toLowerCase().includes('media');
    const isEsp = (product.category === 'pizzas_especiais') || (product.id || '').includes('esp');
    let baseVal = Number(product.displayPrice ?? product.basePrice ?? product.price ?? 0);
    if (typeof PizzaEngine !== 'undefined' && PizzaEngine.calculatePizzaPrice) {
        const calc = PizzaEngine.calculatePizzaPrice(isMedia ? 'media' : 'grande', chosenFlavors, activePrices, product.pricingRule, isEsp ? 'especial' : 'tradicional');
        if (calc && calc.basePrice > 0) baseVal = calc.basePrice;
    }
    const crustVal = Number(currentPizzaStepState?.crust?.price || 0);
    priceTag.innerText = `R$ ${(baseVal + crustVal).toFixed(2).replace('.', ',')}`;
}

function selectStepBorda(crustOpt) {
    currentPizzaStepState.crust = crustOpt;
    updatePizzaStepHeaderPrice();
    renderStep2Borda();
}
window.selectStepBorda = selectStepBorda;

function renderStep3Bebidas() {
    const container = document.getElementById('pizzaStepDrinksList');
    if (!container) return;
    container.innerHTML = '';

    const drinks = menuData?.menu_items?.bebidas || [];
    const drinksList = Array.isArray(drinks) ? drinks : Object.values(drinks);

    if (drinksList.length === 0) {
        container.innerHTML = '<p style="color: var(--text-muted); font-size: 13px; text-align: center; padding: 16px 0;">Nenhuma bebida disponível no momento.</p>';
        return;
    }

    drinksList.forEach(drink => {
        if (drink.available === false) return;
        const currentQty = currentPizzaStepState.drinks[drink.id] || 0;
        const priceNum = parseFloat(String(drink.price || 0).replace(',', '.')) || 0;
        const priceStr = `R$ ${priceNum.toFixed(2).replace('.', ',')}`;

        const card = document.createElement('div');
        card.className = `pizza-step-drink-card ${currentQty > 0 ? 'has-qty' : ''}`;
        card.id = `step_drink_card_${drink.id}`;

        const imgSrc = resolveProductImage(drink, 'bebidas');

        card.innerHTML = `
            <div class="pizza-step-drink-left">
                <img src="${imgSrc}" alt="${drink.name}" class="pizza-step-drink-img" onerror="this.src='assets/bebidas/coca_2l.jpg'">
                <div>
                    <div style="font-weight: 700; font-size: 13.5px; color: var(--text-main);">${drink.name}</div>
                    <div style="font-size: 13px; font-weight: 800; color: var(--primary, #F5A623); margin-top: 2px;">${priceStr}</div>
                </div>
            </div>
            <div class="qty-stepper" style="flex-shrink: 0;">
                <button type="button" onclick="adjustStepDrinkQty('${drink.id}', -1)" title="Diminuir">
                    <span class="material-symbols-rounded">remove</span>
                </button>
                <span id="step_drink_qty_${drink.id}">${currentQty}</span>
                <button type="button" onclick="adjustStepDrinkQty('${drink.id}', 1)" title="Aumentar">
                    <span class="material-symbols-rounded">add</span>
                </button>
            </div>
        `;

        container.appendChild(card);
    });
}

function adjustStepDrinkQty(drinkId, delta) {
    const current = currentPizzaStepState.drinks[drinkId] || 0;
    const newQty = Math.max(0, current + delta);
    if (newQty === 0) {
        delete currentPizzaStepState.drinks[drinkId];
    } else {
        currentPizzaStepState.drinks[drinkId] = newQty;
    }

    const span = document.getElementById(`step_drink_qty_${drinkId}`);
    if (span) span.innerText = newQty;

    const card = document.getElementById(`step_drink_card_${drinkId}`);
    if (card) {
        card.classList.toggle('has-qty', newQty > 0);
    }
}
window.adjustStepDrinkQty = adjustStepDrinkQty;

function renderStep4Revisao() {
    const container = document.getElementById('pizzaStepReviewCard');
    if (!container) return;

    const { product, maxFlavors, slots, crust, drinks, quantity, notes } = currentPizzaStepState;

    // Constrói simulação de seleções para cálculo via PizzaEngine
    const mockSelections = {};
    if (crust) mockSelections['crust'] = [crust];
    slots.forEach((s, idx) => {
        if (s) mockSelections[`flavor_${idx + 1}`] = [s];
    });

    let pizzaItem = null;
    if (typeof PizzaEngine !== 'undefined') {
        const res = PizzaEngine.buildConfiguredItem(product, mockSelections, notes, quantity);
        if (res && res.success) {
            pizzaItem = res.item;
        }
    }

    const pizzaUnitPrice = pizzaItem ? pizzaItem.singlePrice : (product.price || 0);
    const pizzaTotalPrice = pizzaUnitPrice * quantity;

    // Cálculo das bebidas
    let drinksTotal = 0;
    const drinkRows = [];
    const allDrinks = menuData?.menu_items?.bebidas || [];
    const allDrinksList = Array.isArray(allDrinks) ? allDrinks : Object.values(allDrinks);

    Object.entries(drinks).forEach(([dId, q]) => {
        if (q > 0) {
            const dObj = allDrinksList.find(d => d.id === dId);
            if (dObj) {
                const pNum = parseFloat(String(dObj.price || 0).replace(',', '.')) || 0;
                const sub = pNum * q;
                drinksTotal += sub;
                drinkRows.push(`
                    <div style="display: flex; justify-content: space-between; align-items: center; padding: 4px 0; font-size: 13px;">
                        <div><strong>${q}x ${dObj.name}</strong></div>
                        <div>R$ ${sub.toFixed(2).replace('.', ',')}</div>
                    </div>
                `);
            }
        }
    });

    const grandTotal = pizzaTotalPrice + drinksTotal;
    const fracStr = maxFlavors === 1 ? '1/1' : (maxFlavors === 2 ? '½' : '⅓');
    const flavorsHTML = slots.map((s, i) => {
        if (!s) return '';
        const desc = s.ingredients || s.description || '';
        return `
            <div class="review-flavor-item">
                <div class="review-flavor-name">${fracStr} ${s.name}</div>
                ${desc ? `<div class="review-flavor-desc">${desc}</div>` : ''}
            </div>
        `;
    }).join('');

    const crustPrice = Number(crust?.price || 0);
    const crustPriceTxt = crustPrice > 0 ? ` (+ R$ ${crustPrice.toFixed(2).replace('.', ',')})` : ' (Incluso)';

    container.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 8px;">
            <h4 style="margin: 0; font-size: 15px; font-weight: 800; color: var(--text-main);">${product.name}</h4>
            <span style="font-size: 12px; font-weight: 700; color: var(--primary, #F5A623);">${product.slices ? `${product.slices} fatias` : ''}</span>
        </div>

        <div class="review-section-title">🍕 Sabores</div>
        ${flavorsHTML}

        <div class="review-section-title">🧀 Borda</div>
        <div style="font-size: 13px; color: var(--text-body); padding: 4px 8px; background: rgba(255,255,255,0.03); border-radius: 6px;">
            <strong>${crust ? crust.name : 'Borda Tradicional'}</strong>${crustPriceTxt}
        </div>

        <div class="review-section-title">🥤 Bebidas</div>
        <div style="padding: 4px 8px; background: rgba(255,255,255,0.03); border-radius: 6px;">
            ${drinkRows.length > 0 ? drinkRows.join('') : '<span style="font-size: 12.5px; color: var(--text-muted);">Nenhuma bebida selecionada</span>'}
        </div>

        <div class="review-section-title">📝 Observação</div>
        <div style="margin-top: 4px;">
            <textarea id="pizzaStepNotesInput" maxlength="140" placeholder="Ex: Sem cebola, massa bem crocante, pouco molho..." rows="2" oninput="onPizzaStepNotesInput(this)" style="width: 100%; border-radius: 8px; padding: 10px; border: 1px solid var(--border-color); font-family: inherit; font-size: 13px; resize: none; box-sizing: border-box; background: var(--bg-surface); color: var(--text-main);">${notes || ''}</textarea>
            <div style="text-align: right; font-size: 11px; color: var(--text-muted); margin-top: 2px;">
                <span id="stepNotesCharCounter">${(notes || '').length}</span> / 140
            </div>
        </div>

        <div class="review-section-title">🔢 Quantidade da Pizza</div>
        <div style="display: flex; align-items: center; gap: 12px; margin-top: 4px;">
            <div class="qty-stepper">
                <button type="button" onclick="adjustPizzaStepQty(-1)" title="Diminuir">
                    <span class="material-symbols-rounded">remove</span>
                </button>
                <span id="pizzaStepReviewQty">${quantity}</span>
                <button type="button" onclick="adjustPizzaStepQty(1)" title="Aumentar">
                    <span class="material-symbols-rounded">add</span>
                </button>
            </div>
            <span style="font-size: 12px; color: var(--text-muted);">(R$ ${pizzaUnitPrice.toFixed(2).replace('.', ',')} cada)</span>
        </div>

        <div class="review-price-summary-box">
            <div class="review-price-row">
                <span>Subtotal Pizza (${quantity}x):</span>
                <span>R$ ${pizzaTotalPrice.toFixed(2).replace('.', ',')}</span>
            </div>
            ${drinksTotal > 0 ? `
                <div class="review-price-row">
                    <span>Subtotal Bebidas:</span>
                    <span>R$ ${drinksTotal.toFixed(2).replace('.', ',')}</span>
                </div>
            ` : ''}
            <div class="review-total-row">
                <span>TOTAL:</span>
                <strong>R$ ${grandTotal.toFixed(2).replace('.', ',')}</strong>
            </div>
        </div>
    `;

    const addLabel = document.getElementById('pizzaStepAddLabel');
    if (addLabel) {
        addLabel.innerText = `Adicionar ao Pedido — R$ ${grandTotal.toFixed(2).replace('.', ',')}`;
    }
}

function adjustPizzaStepQty(delta) {
    let q = (currentPizzaStepState.quantity || 1) + delta;
    if (q < 1) q = 1;
    currentPizzaStepState.quantity = q;
    renderStep4Revisao();
}
window.adjustPizzaStepQty = adjustPizzaStepQty;

function onPizzaStepNotesInput(el) {
    const val = (el ? el.value : '').slice(0, 140);
    currentPizzaStepState.notes = val;
    const counter = document.getElementById('stepNotesCharCounter');
    if (counter) counter.innerText = val.length;
}
window.onPizzaStepNotesInput = onPizzaStepNotesInput;

function confirmPizzaStepOrder() {
    const { product, maxFlavors, slots, crust, drinks, quantity } = currentPizzaStepState;

    const filledCount = slots.filter(Boolean).length;
    if (filledCount < maxFlavors) {
        showToast(`Selecione ${maxFlavors} sabor(es) para sua pizza antes de adicionar.`, 'warning');
        goToPizzaConfigStep(1);
        return;
    }

    const mockSelections = {};
    if (crust) mockSelections['crust'] = [crust];
    slots.forEach((s, idx) => {
        if (s) mockSelections[`flavor_${idx + 1}`] = [s];
    });

    const notesEl = document.getElementById('pizzaStepNotesInput');
    const cleanNotes = (notesEl ? notesEl.value : (currentPizzaStepState.notes || '')).trim().slice(0, 140);

    if (typeof PizzaEngine === 'undefined') {
        showToast('Erro: Motor de Pizzas não carregado.', 'error');
        return;
    }

    const res = PizzaEngine.buildConfiguredItem(product, mockSelections, cleanNotes, quantity);
    if (!res.success) {
        showToast(res.error || 'Verifique as opções da pizza.', 'warning');
        return;
    }

    // 1. Adiciona pizza ao carrinho
    cart.push(res.item);

    // 2. Adiciona bebidas como itens separados
    const allDrinks = menuData?.menu_items?.bebidas || [];
    const allDrinksList = Array.isArray(allDrinks) ? allDrinks : Object.values(allDrinks);

    Object.entries(drinks).forEach(([dId, q]) => {
        if (q > 0) {
            const dObj = allDrinksList.find(d => d.id === dId);
            if (dObj) {
                const pNum = parseFloat(String(dObj.price || 0).replace(',', '.')) || 0;
                const drinkCartItem = {
                    cartItemId: 'item_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
                    id: dObj.id,
                    name: dObj.name,
                    category: 'bebidas',
                    singlePrice: pNum,
                    basePrice: pNum,
                    adicionais: [],
                    quantity: q,
                    totalPrice: pNum * q,
                    notes: ''
                };
                cart.push(drinkCartItem);
            }
        }
    });

    saveCartToStorage();
    closePizzaCustomizer();
    updateCartUI();
    toggleCart(true);
    showToast(`${res.item.quantity}x ${res.item.name} adicionado ao pedido!`, 'success');

    if (typeof TrackingService !== 'undefined') {
        TrackingService.trackAddToCart(res.item);
    }
}
window.confirmPizzaStepOrder = confirmPizzaStepOrder;

/* ==========================================================================
   Customizador Dinâmico de Produtos e Pizzas Fina Massa (optionGroups)
   ========================================================================== */

function openGenericProductCustomizer(productId, categoryKey, preselectedFlavorId = null) {
    let product = null;
    if (menuData && menuData.menu_items) {
        if (categoryKey && menuData.menu_items[categoryKey]) {
            const list = Array.isArray(menuData.menu_items[categoryKey]) ? menuData.menu_items[categoryKey] : Object.values(menuData.menu_items[categoryKey]);
            product = list.find(p => String(p.id) === String(productId));
        }
        if (!product) {
            Object.values(menuData.menu_items).forEach(itemsList => {
                if (product) return;
                const arr = Array.isArray(itemsList) ? itemsList : Object.values(itemsList || {});
                const found = arr.find(p => String(p.id) === String(productId));
                if (found) product = found;
            });
        }
    }

    if (!product) {
        showToast('Produto não encontrado no cardápio.', 'warning');
        return;
    }

    if (menuData) {
        syncCrustOptionsWithBorders(menuData);
        syncFlavorOptionsWithShared(menuData);
    }

    currentConfiguredProduct = product;
    currentConfiguredQuantity = 1;
    currentConfiguredComment = '';
    currentConfiguredSelections = {};

    // Inicializa seleções padrão obrigatórias se for crust (seleciona a 1ª opção por padrão)
    const groups = product.optionGroups || [];
    let flavorPreselected = false;
    groups.forEach(group => {
        currentConfiguredSelections[group.id] = [];
        const isCrust = group.type === 'crust' || (group.title || '').toLowerCase().includes('preferência');
        if (isCrust && group.options && group.options.length > 0) {
            currentConfiguredSelections[group.id] = [group.options[0]];
        }
        const isFlavor = group.type === 'flavor' || (group.id || '').startsWith('flavor') || (group.title || '').toLowerCase().includes('sabor');
        if (isFlavor && preselectedFlavorId && !flavorPreselected && group.options && group.options.length > 0) {
            const cleanTarget = String(preselectedFlavorId).toLowerCase().trim();
            const foundOpt = group.options.find(opt => 
                String(opt.id).toLowerCase() === cleanTarget || 
                (opt.name || '').toLowerCase().trim() === cleanTarget ||
                String(opt.id).toLowerCase().includes(cleanTarget)
            );
            if (foundOpt) {
                currentConfiguredSelections[group.id] = [foundOpt];
                flavorPreselected = true;
            }
        }
    });

    // Atualiza modal headers
    const modal = document.getElementById('pizzaCustomizerModal');
    const title = document.getElementById('pizzaModalTitle');
    const desc = document.getElementById('pizzaModalDesc');
    const img = document.getElementById('pizzaModalHeaderImg');
    const badge = document.getElementById('pizzaModalBadge');
    const priceTag = document.getElementById('pizzaModalPriceTag');
    const qtySpan = document.getElementById('pizzaCustomQty');
    const notesInput = document.getElementById('pizzaCustomNotes');
    const counter = document.getElementById('commentCharCounter');

    if (title) title.innerText = product.name;
    if (desc) desc.innerText = product.description || '';
    if (img) img.src = resolveProductImage(product, categoryKey || product.category);
    if (badge) badge.innerText = product.categoryName || (product.slices ? `${product.slices} Fatias` : 'Fina Massa');
    let displayBase = product.displayPrice !== undefined ? product.displayPrice : (product.basePrice !== undefined ? product.basePrice : (product.price || 0));
    const isPizzaProd = (product.category && product.category.startsWith('pizzas_')) || (categoryKey && categoryKey.startsWith('pizzas_')) || (product.id && String(product.id).startsWith('pizza_')) || (product.slices && product.slices > 0);
    const isFractionalPizza = product.pricingMode === 'options_sum' || product.type === 'pizza_fracionada' || product.fractional === true;
    const activePizzaPrices = menuData?.pizza_prices || menuData?.pizza_config?.pizza_prices;
    if (isPizzaProd && activePizzaPrices) {
        const isMedia = (product.id || '').includes('media') || (product.name || '').toLowerCase().includes('média');
        const isEsp = (product.id || '').includes('especial') || (product.category === 'pizzas_especiais') || (categoryKey === 'pizzas_especiais') || (product.categoryName && product.categoryName.toLowerCase().includes('especial'));
        const sizeKey = isMedia ? 'media' : 'grande';
        const is3 = (product.id || '').includes('3sabores') || (product.name || '').includes('3 SABORES');
        const is2 = (product.id || '').includes('2sabores') || (product.name || '').includes('2 SABORES');
        const count = is3 ? 3 : (is2 ? 2 : 1);
        const catType = isEsp ? 'especial' : 'tradicional';
        const calculatedPrice = Number(
            activePizzaPrices[sizeKey]?.[catType]?.[count] ??
            activePizzaPrices[sizeKey]?.[catType]?.[String(count)] ??
            activePizzaPrices[catType]?.[`${sizeKey}_${count}`] ??
            (catType === 'especial' ? (sizeKey === 'media' ? 75.0 : 90.0) : (sizeKey === 'media' ? 65.0 : 80.0))
        );
        if (calculatedPrice > 0) {
            displayBase = calculatedPrice;
            product.basePrice = calculatedPrice;
            product.displayPrice = calculatedPrice;
            product.price = calculatedPrice;

            const fractionPrice = count > 1 ? Number((calculatedPrice / count).toFixed(2)) : 0;
            if (Array.isArray(product.optionGroups)) {
                product.optionGroups.forEach(grp => {
                    const isFlavorGroup = grp.type === 'flavor' || 
                                          (grp.id || '').startsWith('flavor') || 
                                          (grp.id || '').startsWith('sabor') || 
                                          (grp.title || '').toLowerCase().includes('sabor');
                    if (isFlavorGroup && Array.isArray(grp.options)) {
                        grp.options.forEach(opt => {
                            opt.price = fractionPrice;
                        });
                    }
                });
            }
        }
    }
    if (priceTag) priceTag.innerText = `R$ ${Number(displayBase).toFixed(2).replace('.', ',')}`;
    if (qtySpan) qtySpan.innerText = '1';
    if (notesInput) notesInput.value = '';
    if (counter) counter.innerText = '0 / 140';

    const stepsBar = document.getElementById('pizzaStepsBar');
    const wizard = document.getElementById('pizzaStepWizardContainer');
    const stepFooter = document.getElementById('pizzaStepFooter');
    const genericForm = document.getElementById('pizzaCustomizerForm');
    const genericFooter = document.getElementById('genericModalFooter');

    if (isPizzaProd) {
        if (stepsBar) stepsBar.style.display = 'flex';
        if (wizard) wizard.style.display = 'block';
        if (stepFooter) stepFooter.style.display = 'flex';
        if (genericForm) genericForm.style.display = 'none';
        if (genericFooter) genericFooter.style.display = 'none';

        initPizzaStepConfigurator(product, categoryKey, preselectedFlavorId);
    } else {
        if (stepsBar) stepsBar.style.display = 'none';
        if (wizard) wizard.style.display = 'none';
        if (stepFooter) stepFooter.style.display = 'none';
        if (genericForm) genericForm.style.display = 'block';
        if (genericFooter) genericFooter.style.display = 'flex';

        // Renderiza grupos de opções dinamicamente
        renderDynamicOptionGroups(product);
        updateConfiguredPricePreview();
    }

    if (modal) modal.classList.add('active');
}

function renderDynamicOptionGroups(product) {
    const container = document.getElementById('genericOptionGroupsContainer');
    if (!container) return;
    container.innerHTML = '';

    const groups = product.optionGroups || [];
    if (groups.length === 0) {
        return;
    }

    groups.forEach((group) => {
        const groupCard = document.createElement('div');
        groupCard.className = 'customizer-section';
        groupCard.id = `group_card_${group.id}`;
        groupCard.style.marginBottom = '18px';
        groupCard.style.borderBottom = '1px solid var(--border-color, #eee)';
        groupCard.style.paddingBottom = '16px';

        const max = group.maxSelections || 1;
        const isSingle = max === 1;
        const optionsCount = (group.options || []).length;
        const hasSearch = optionsCount > 5;
        const useScrollList = optionsCount > 4;

        groupCard.innerHTML = `
            <div class="section-title" style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                <div>
                    <h3 style="margin: 0; font-size: 15px; font-weight: 700; color: var(--text-color, #222);">${group.title || group.name}</h3>
                    ${group.description ? `<p style="margin: 2px 0 0 0; font-size: 12px; color: var(--text-muted);">${group.description}</p>` : ''}
                </div>
                <div style="display: flex; align-items: center; gap: 8px;">
                    <button type="button" class="btn-clear-group" id="btn_clear_${group.id}" onclick="clearConfiguredGroup('${group.id}')" style="display: none; font-size: 11px; font-weight: 600; color: #c62828; background: rgba(198, 40, 40, 0.08); border: none; border-radius: 12px; padding: 3px 8px; cursor: pointer;" title="Remover escolha">Limpar</button>
                    <span id="badge_group_${group.id}" style="font-size: 11px; font-weight: 700; background: rgba(0,0,0,0.06); padding: 3px 8px; border-radius: 12px;"></span>
                </div>
            </div>
            ${hasSearch ? `
                <div style="margin-bottom: 6px;">
                    <input type="text" class="custom-opt-flavor-search" id="search_group_${group.id}" placeholder="🔍 Filtrar sabores (ex: calabresa, filé, 4 queijos...)" oninput="filterCardapioOptionGroup('${group.id}', this.value)">
                </div>
            ` : ''}
            <div class="group-options-list ${useScrollList ? 'cardapio-opt-scroll-list' : ''}" id="group_options_${group.id}" style="display: flex; flex-direction: column; gap: 8px;"></div>
        `;

        const optionsContainer = groupCard.querySelector(`#group_options_${group.id}`);

        (group.options || []).forEach(opt => {
            const optPrice = Number(opt.price || 0);
            const isFlavorGroup = group.type === 'flavor' || (group.id || '').startsWith('flavor') || (group.id || '').startsWith('sabor') || (group.title || '').toLowerCase().includes('sabor');
            let priceLabel = '';
            if (isFlavorGroup && optPrice > 0) {
                priceLabel = `<strong style="font-size: 13px; color: var(--primary, #F5A623); white-space: nowrap;">R$ ${optPrice.toFixed(2).replace('.', ',')}</strong>`;
            } else if (optPrice > 0) {
                priceLabel = `<strong style="font-size: 13px; color: var(--primary, #F5A623); white-space: nowrap;">+ R$ ${optPrice.toFixed(2).replace('.', ',')}</strong>`;
            } else {
                priceLabel = '<span style="font-size: 12px; color: var(--text-muted); font-weight: 600;">Incluso</span>';
            }

            const optDisplayName = (opt.fraction && !opt.name.startsWith(opt.fraction)) ? `${opt.fraction} ${opt.name}` : opt.name;

            const optRow = document.createElement('div');
            optRow.className = 'adicional-checkbox-row';
            optRow.id = `opt_row_${group.id}_${opt.id}`;
            optRow.setAttribute('role', 'button');
            optRow.setAttribute('tabindex', '0');
            optRow.setAttribute('data-name', (opt.name || '').toLowerCase());
            optRow.setAttribute('data-desc', (opt.ingredients || opt.description || '').toLowerCase());
            optRow.style.display = 'flex';
            optRow.style.alignItems = 'center';
            optRow.style.justifyContent = 'space-between';
            optRow.style.padding = '10px 12px';
            optRow.style.border = '1px solid var(--border-color)';
            optRow.style.borderRadius = '10px';
            optRow.style.cursor = 'pointer';
            optRow.style.background = 'var(--bg-surface)';
            optRow.style.transition = 'all 0.18s ease';

            const inputType = isSingle ? 'radio' : 'checkbox';
            const inputName = `opt_group_${group.id}`;
            const imgHTML = opt.image 
                ? `<img src="${opt.image}" alt="${opt.name}" loading="lazy" style="width: 44px; height: 44px; object-fit: cover; border-radius: 8px; flex-shrink: 0; box-shadow: 0 2px 6px rgba(0,0,0,0.4);" onerror="this.style.display='none'">` 
                : '';

            optRow.innerHTML = `
                <div style="display: flex; align-items: center; gap: 10px; flex: 1; padding-right: 8px; pointer-events: none;">
                    <input type="${inputType}" id="opt_input_${group.id}_${opt.id}" name="${inputName}" value="${opt.id}" style="margin-top: 0; accent-color: var(--primary, #F5A623); flex-shrink: 0; pointer-events: none;">
                    ${imgHTML}
                    <div>
                        <div style="font-weight: 700; font-size: 13.5px; color: var(--text-main);">${optDisplayName}</div>
                        ${opt.ingredients ? `<div style="font-size: 11.5px; color: var(--text-muted); line-height: 1.3; margin-top: 2px;">${opt.ingredients}</div>` : ''}
                    </div>
                </div>
                <div style="pointer-events: none;">${priceLabel}</div>
            `;

            optRow.addEventListener('click', (e) => {
                e.preventDefault();
                onOptionSelectionChange(group, opt, isSingle);
            });

            optRow.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOptionSelectionChange(group, opt, isSingle);
                }
            });

            optionsContainer.appendChild(optRow);
        });

        container.appendChild(groupCard);
        updateOptionGroupUI(group.id);
    });
}

function filterCardapioOptionGroup(groupId, query) {
    const list = document.getElementById(`group_options_${groupId}`);
    if (!list) return;

    const normQuery = (query || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    const rows = list.querySelectorAll('.adicional-checkbox-row');

    rows.forEach(row => {
        const name = (row.getAttribute('data-name') || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        const desc = (row.getAttribute('data-desc') || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        if (!normQuery || name.includes(normQuery) || desc.includes(normQuery)) {
            row.style.display = 'flex';
        } else {
            row.style.display = 'none';
        }
    });
}
window.filterCardapioOptionGroup = filterCardapioOptionGroup;

function updateOptionGroupUI(groupId) {
    if (!currentConfiguredProduct) return;
    const group = (currentConfiguredProduct.optionGroups || []).find(g => g.id === groupId);
    if (!group) return;

    const selections = currentConfiguredSelections[groupId] || [];
    const max = group.maxSelections || 1;
    const min = group.minSelections || (group.required ? 1 : 0);
    const isSingle = max === 1;

    (group.options || []).forEach(opt => {
        const row = document.getElementById(`opt_row_${group.id}_${opt.id}`);
        const input = document.getElementById(`opt_input_${group.id}_${opt.id}`);
        const isSelected = selections.some(s => s.id === opt.id);

        if (input) {
            input.checked = isSelected;
        }
        if (row) {
            row.style.border = isSelected ? '1.5px solid var(--primary, #F5A623)' : '1px solid var(--border-color)';
            row.style.background = isSelected ? 'rgba(245, 166, 35, 0.12)' : 'var(--bg-surface)';
            row.style.boxShadow = isSelected ? '0 0 12px rgba(245, 166, 35, 0.25)' : 'none';
            row.setAttribute('aria-checked', isSelected ? 'true' : 'false');
        }
    });

    const badge = document.getElementById(`badge_group_${group.id}`);
    const btnClear = document.getElementById(`btn_clear_${group.id}`);

    if (badge) {
        if (selections.length > 0) {
            badge.innerText = isSingle ? '✓ Selecionado' : `✓ ${selections.length}/${max}`;
            badge.style.color = '#2ED573';
            badge.style.background = 'rgba(46, 213, 115, 0.15)';
            badge.style.border = '1px solid rgba(46, 213, 115, 0.3)';
        } else {
            const badgeText = group.required ? (isSingle ? 'Obrigatório (1)' : `Obrigatório (${min})`) : 'Opcional';
            const badgeColor = group.required ? 'var(--primary, #F5A623)' : 'var(--text-muted)';
            badge.innerText = badgeText;
            badge.style.color = badgeColor;
            badge.style.background = 'rgba(255,255,255,0.06)';
            badge.style.border = '1px solid var(--border-color)';
        }
    }

    if (btnClear) {
        btnClear.style.display = selections.length > 0 ? 'inline-block' : 'none';
    }
}

function onOptionSelectionChange(group, option, isSingle) {
    if (!currentConfiguredSelections[group.id]) {
        currentConfiguredSelections[group.id] = [];
    }

    const currentList = currentConfiguredSelections[group.id];
    const isCurrentlySelected = currentList.some(s => s.id === option.id);
    let justCompleted = false;

    if (isSingle) {
        if (isCurrentlySelected) {
            // Clique na mesma opção já selecionada: remove/deseleciona
            currentConfiguredSelections[group.id] = [];
        } else {
            // Troca ou seleciona o novo sabor
            currentConfiguredSelections[group.id] = [option];
            justCompleted = true;
            if (option.image) {
                const modalImg = document.getElementById('pizzaModalHeaderImg');
                if (modalImg) {
                    modalImg.src = option.image;
                }
            }
        }
    } else {
        const max = group.maxSelections || 999;
        const idx = currentList.findIndex(s => s.id === option.id);
        if (!isCurrentlySelected) {
            if (currentList.length >= max) {
                showToast(`Você pode selecionar no máximo ${max} opção(ões) neste grupo.`, 'warning');
                return;
            }
            currentList.push(option);
            if (currentList.length >= max) {
                justCompleted = true;
            }
            if (option.image) {
                const modalImg = document.getElementById('pizzaModalHeaderImg');
                if (modalImg) {
                    modalImg.src = option.image;
                }
            }
        } else {
            currentList.splice(idx, 1);
        }
    }

    // Atualização cirúrgica in-place sem recriar o DOM
    updateOptionGroupUI(group.id);
    updateConfiguredPricePreview();

    // Rolagem suave automática e inteligente para o próximo grupo de sabor ou comentários
    if (justCompleted && currentConfiguredProduct && currentConfiguredProduct.optionGroups) {
        const allGroups = currentConfiguredProduct.optionGroups;
        const currentIdx = allGroups.findIndex(g => g.id === group.id);
        if (currentIdx !== -1 && currentIdx < allGroups.length - 1) {
            const nextGroup = allGroups[currentIdx + 1];
            const nextGroupEl = document.getElementById(`group_card_${nextGroup.id}`);
            if (nextGroupEl) {
                setTimeout(() => {
                    nextGroupEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }, 120);
            }
        } else if (currentIdx === allGroups.length - 1) {
            const commentSec = document.getElementById('pizzaCommentSection');
            if (commentSec) {
                setTimeout(() => {
                    commentSec.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }, 120);
            }
        }
    }
}

function clearConfiguredGroup(groupId) {
    if (!currentConfiguredProduct) return;
    currentConfiguredSelections[groupId] = [];
    updateOptionGroupUI(groupId);
    updateConfiguredPricePreview();
}
window.clearConfiguredGroup = clearConfiguredGroup;

function onCommentTextInput(el) {
    currentConfiguredComment = (el ? el.value : '').slice(0, 140);
    const counter = document.getElementById('commentCharCounter');
    if (counter) {
        counter.innerText = `${currentConfiguredComment.length} / 140`;
    }
}

function updateConfiguredPricePreview() {
    if (!currentConfiguredProduct || typeof PizzaEngine === 'undefined') return;

    const res = PizzaEngine.buildConfiguredItem(
        currentConfiguredProduct,
        currentConfiguredSelections,
        currentConfiguredComment,
        currentConfiguredQuantity
    );

    const btn = document.getElementById('addPizzaToOrderBtn');
    const label = document.getElementById('pizzaAddButtonLabel');

    if (!res.success) {
        if (label) label.innerText = res.error || 'Configuração incompleta';
        if (btn) {
            btn.disabled = true;
            btn.style.opacity = '0.6';
        }
        return;
    }

    if (label) {
        label.innerText = `Adicionar ao Pedido — R$ ${res.item.totalPrice.toFixed(2).replace('.', ',')}`;
    }
    if (btn) {
        btn.disabled = false;
        btn.style.opacity = '1';
    }
}

function addConfiguredItemToCart() {
    if (!currentConfiguredProduct) {
        addPizzaItemToCart();
        return;
    }

    if (typeof PizzaEngine === 'undefined') {
        showToast('Erro: Motor de Pizzas não carregado.', 'error');
        return;
    }

    const notesInput = document.getElementById('pizzaCustomNotes');
    const comment = notesInput ? notesInput.value.trim() : currentConfiguredComment;

    const res = PizzaEngine.buildConfiguredItem(
        currentConfiguredProduct,
        currentConfiguredSelections,
        comment,
        currentConfiguredQuantity
    );

    if (!res.success) {
        showToast(res.error || 'Verifique as opções selecionadas.', 'warning');
        return;
    }

    cart.push(res.item);
    saveCartToStorage();
    closePizzaCustomizer();
    updateCartUI();
    toggleCart(true);
    showToast(`${res.item.quantity}x ${res.item.name} adicionado ao pedido!`, 'success');

    if (typeof TrackingService !== 'undefined') {
        TrackingService.trackAddToCart(res.item);
    }
}

function openProductCustomizer(categoryKey, itemId) {
    const itemsObj = menuData?.menu_items?.[categoryKey] || DEFAULT_MENU_FALLBACK.menu_items[categoryKey] || [];
    const items = Array.isArray(itemsObj) ? itemsObj : Object.values(itemsObj);
    const item = items.find(i => String(i.id) === String(itemId));

    if (!item) return;

    currentCustomizingProduct = { ...item, categoryKey };
    customizerQuantity = 1;

    const modal = document.getElementById('customizerModal');
    const title = document.getElementById('customizerTitle');
    const desc = document.getElementById('customizerDesc');
    const img = document.getElementById('customizerHeaderImg');
    const qtySpan = document.getElementById('customizerQty');
    const notesInput = document.getElementById('itemCustomNotes');

    if (title) title.innerText = item.name;
    if (desc) desc.innerText = item.description || 'Escolha os adicionais e observações.';
    if (img) img.src = resolveProductImage(item, categoryKey);
    if (qtySpan) qtySpan.innerText = '1';
    if (notesInput) notesInput.value = '';

    // Render Adicionais Checklist
    const adicionaisList = document.getElementById('customizerAdicionaisList');
    if (adicionaisList) {
        adicionaisList.innerHTML = '';
        
        // Prioriza adicionais específicos configurados no item (ex: Cachorro Big), caso existam, ou fallback geral
        let ads = item.adicionais || item.opcionais;
        if (!ads || Object.keys(ads).length === 0) {
            ads = menuData?.adicionais || DEFAULT_MENU_FALLBACK.adicionais || {
                "maionese_caseira": { "name": "Maionese Caseira", "price": 0.0 },
                "sache_mostarda": { "name": "Sache Mostarda", "price": 0.0 },
                "sache_ketchup": { "name": "Sache Ketchup", "price": 0.0 }
            };
        }
        
        Object.keys(ads).forEach(adKey => {
            const ad = ads[adKey];
            const priceVal = Number(ad.price) || 0;
            const priceLabel = priceVal > 0 ? `<strong>+ R$ ${priceVal.toFixed(2).replace('.', ',')}</strong>` : '';
            
            const adRow = document.createElement('label');
            adRow.className = 'adicional-checkbox-row';
            adRow.innerHTML = `
                <div style="display: flex; align-items: center; gap: 8px;">
                    <input type="checkbox" name="customizer_adicionais" value="${adKey}" data-name="${ad.name}" data-price="${priceVal}" onchange="updateCustomizerPricePreview()">
                    <span>${ad.name}</span>
                </div>
                ${priceLabel}
            `;
            adicionaisList.appendChild(adRow);
        });
    }

    updateCustomizerPricePreview();

    if (modal) modal.classList.add('active');
}

function updateCustomizerPricePreview() {
    if (!currentCustomizingProduct) return;
    const checkedBoxes = document.querySelectorAll('input[name="customizer_adicionais"]:checked');
    let adicionaisTotal = 0;
    checkedBoxes.forEach(cb => {
        const adPrice = parseFloat(cb.dataset.price) || 0;
        adicionaisTotal += adPrice;
    });

    const basePrice = Number(
        currentCustomizingProduct.price !== undefined ? currentCustomizingProduct.price :
        (currentCustomizingProduct.displayPrice !== undefined ? currentCustomizingProduct.displayPrice :
        (currentCustomizingProduct.basePrice || 0))
    );
    const unitPrice = basePrice + adicionaisTotal;
    const totalPrice = unitPrice * (customizerQuantity || 1);

    const label = document.getElementById('customizerAddBtnLabel');
    if (label) {
        label.innerText = `Adicionar ao Pedido — R$ ${totalPrice.toFixed(2).replace('.', ',')}`;
    }
}
window.updateCustomizerPricePreview = updateCustomizerPricePreview;

function closeProductCustomizer() {
    currentCustomizingProduct = null;
    const modal = document.getElementById('customizerModal');
    if (modal) modal.classList.remove('active');
}

function adjustCustomizerQty(delta) {
    customizerQuantity += delta;
    if (customizerQuantity < 1) customizerQuantity = 1;
    const span = document.getElementById('customizerQty');
    if (span) span.innerText = customizerQuantity;
    updateCustomizerPricePreview();
}

function addCustomizedProductToCart() {
    if (!currentCustomizingProduct) return;

    const notesInput = document.getElementById('itemCustomNotes');
    const notes = notesInput ? notesInput.value.trim() : '';

    // Coleta adicionais selecionados
    const checkedBoxes = document.querySelectorAll('input[name="customizer_adicionais"]:checked');
    let selectedAdicionais = [];
    let adicionaisTotal = 0;

    checkedBoxes.forEach(cb => {
        const adName = cb.dataset.name;
        const adPrice = parseFloat(cb.dataset.price) || 0;
        selectedAdicionais.push({ name: adName, price: adPrice });
        adicionaisTotal += adPrice;
    });

    const basePrice = Number(
        currentCustomizingProduct.price !== undefined ? currentCustomizingProduct.price :
        (currentCustomizingProduct.displayPrice !== undefined ? currentCustomizingProduct.displayPrice :
        (currentCustomizingProduct.basePrice || 0))
    );
    const unitPrice = basePrice + adicionaisTotal;
    const totalPrice = unitPrice * customizerQuantity;

    const cartItem = {
        cartItemId: 'item_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
        id: currentCustomizingProduct.id,
        name: currentCustomizingProduct.name,
        category: currentCustomizingProduct.category || currentCustomizingProduct.categoryKey,
        singlePrice: unitPrice,
        basePrice: basePrice,
        adicionais: selectedAdicionais,
        quantity: customizerQuantity,
        totalPrice: totalPrice,
        notes: notes
    };

    cart.push(cartItem);
    saveCartToStorage();
    closeProductCustomizer();
    updateCartUI();
    toggleCart(true);
    showToast(`${cartItem.quantity}x ${cartItem.name} adicionado ao pedido!`, 'success');

    if (typeof TrackingService !== 'undefined') {
        TrackingService.trackAddToCart(cartItem);
    }
}

/* ==========================================================================
   Cart Management
   ========================================================================== */
function saveCartToStorage() {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
}

function loadCartFromStorage() {
    const stored = localStorage.getItem(CART_STORAGE_KEY);
    if (stored) {
        try {
            cart = JSON.parse(stored);
        } catch (e) {
            cart = [];
        }
    } else {
        cart = [];
    }
}

function updateCartUI() {
    const countBadges = document.querySelectorAll('.cart-badge-count, #cartCountBadge');
    let totalItems = 0;
    let subtotal = 0;

    cart.forEach(item => {
        totalItems += item.quantity;
        subtotal += item.totalPrice;
    });

    countBadges.forEach(b => {
        b.innerText = totalItems;
        if (totalItems > 0) b.classList.remove('display-none');
    });

    const emptyState = document.getElementById('cartEmptyState');
    const content = document.getElementById('cartContent');
    const itemsList = document.getElementById('cartItemsList');

    if (cart.length === 0) {
        if (emptyState) emptyState.style.display = 'flex';
        if (content) content.style.display = 'none';
        return;
    }

    if (emptyState) emptyState.style.display = 'none';
    if (content) content.style.display = 'flex';

    if (itemsList) {
        itemsList.innerHTML = '';

        cart.forEach(item => {
            const itemElem = document.createElement('div');
            itemElem.className = 'cart-item-row';

            let flavorsHTML = '';
            if (item.pizza && Array.isArray(item.pizza.flavors) && item.pizza.flavors.length > 0) {
                const fRows = item.pizza.flavors.map(f => {
                    const frac = (f.fraction && f.fraction !== '1/1' && f.fraction !== '1' && !f.name.startsWith(f.fraction)) ? `${f.fraction} ` : '';
                    return `<div style="font-size: 12px; color: var(--text-color, #333); font-weight: 600;">${frac}${f.name}</div>`;
                });
                flavorsHTML = `<div class="cart-item-flavors" style="margin-top: 4px; display: flex; flex-direction: column; gap: 2px;">${fRows.join('')}</div>`;
            } else if (Array.isArray(item.flavorNames) && item.flavorNames.length > 1) {
                const fRows = item.flavorNames.map(f => `<div style="font-size: 12px; color: var(--text-color, #333); font-weight: 600;">${f}</div>`);
                flavorsHTML = `<div class="cart-item-flavors" style="margin-top: 4px; display: flex; flex-direction: column; gap: 2px;">${fRows.join('')}</div>`;
            }

            let borderHTML = '';
            const crustObj = (item.pizza && item.pizza.crust) || item.border;
            if (crustObj && crustObj.name) {
                const crustPrice = Number(crustObj.price || 0);
                const priceTxt = crustPrice > 0 ? ` (+R$ ${crustPrice.toFixed(2).replace('.', ',')})` : '';
                borderHTML = `<div class="cart-item-border" style="font-size: 11.5px; color: var(--text-muted); margin-top: 4px;"><strong>Borda:</strong><br>${crustObj.name}${priceTxt}</div>`;
            }

            let adicionaisHTML = '';
            if (item.adicionais && item.adicionais.length > 0) {
                adicionaisHTML = `<div class="cart-item-adicionais" style="font-size: 11px; color: var(--text-muted); margin-top: 2px;">+ ${item.adicionais.map(a => a.name).join(', ')}</div>`;
            }

            let notesHTML = (item.comment || item.notes) ? `<div class="cart-item-notes" style="font-size: 11.5px; color: #f5a623; margin-top: 4px;"><strong>Comentário:</strong><br>${item.comment || item.notes}</div>` : '';
            let unitPriceHTML = item.quantity > 1 ? `<span style="font-size: 11px; color: var(--text-muted); margin-left: 6px;">(R$ ${item.singlePrice.toFixed(2).replace('.', ',')} un.)</span>` : '';

            itemElem.innerHTML = `
                <div class="cart-item-info">
                    <h4 class="cart-item-title">${item.name}</h4>
                    ${flavorsHTML}
                    ${borderHTML}
                    ${adicionaisHTML}
                    ${notesHTML}
                    <span class="cart-item-price">R$ ${item.totalPrice.toFixed(2).replace('.', ',')}${unitPriceHTML}</span>
                </div>
                <div class="cart-item-actions" style="display: flex; align-items: center; gap: 8px;">
                    <div class="qty-stepper">
                        <button type="button" onclick="updateCartItemQty('${item.cartItemId}', -1)" title="Diminuir">
                            <span class="material-symbols-rounded">remove</span>
                        </button>
                        <span>${item.quantity}</span>
                        <button type="button" onclick="updateCartItemQty('${item.cartItemId}', 1)" title="Aumentar">
                            <span class="material-symbols-rounded">add</span>
                        </button>
                    </div>
                    <button type="button" class="btn-remove-item" onclick="removeCartItem('${item.cartItemId}')" title="Remover item" style="background: transparent; border: none; color: var(--status-red, #ff4757); cursor: pointer; padding: 4px; display: flex; align-items: center; justify-content: center; border-radius: 4px; transition: var(--transition);">
                        <span class="material-symbols-rounded" style="font-size: 19px;">delete</span>
                    </button>
                </div>
            `;

            itemsList.appendChild(itemElem);
        });
    }

    const subtotalElem = document.getElementById('cartSubtotal');
    const deliveryElem = document.getElementById('cartDeliveryFee');
    const totalElem = document.getElementById('cartTotal');

    let deliveryFee = getCalculatedDeliveryFee();
    let total = subtotal + deliveryFee;

    if (subtotalElem) subtotalElem.innerText = `R$ ${subtotal.toFixed(2).replace('.', ',')}`;
    if (deliveryElem) {
        if (checkoutType === 'pickup') {
            deliveryElem.innerText = 'Retirada no Balcão';
        } else if (!isNeighborhoodSelected()) {
            deliveryElem.innerHTML = '<span style="color: #ffb703; font-weight: 700; font-size: 12px;">Selecione o bairro</span>';
        } else if (deliveryFee <= 0) {
            deliveryElem.innerHTML = '<span style="color: #e74c3c; font-weight: 700; font-size: 12px;">Taxa obrigatória</span>';
        } else {
            deliveryElem.innerText = `R$ ${deliveryFee.toFixed(2).replace('.', ',')}`;
        }
    }
    if (totalElem) totalElem.innerText = `R$ ${total.toFixed(2).replace('.', ',')}`;
}

function isNeighborhoodSelected() {
    if (checkoutType === 'pickup') return true;
    const select = document.getElementById('addressBairro');
    if (!select || select.selectedIndex < 0) return false;
    const opt = select.options[select.selectedIndex];
    if (!opt || opt.disabled || !opt.value || opt.value.trim() === '') return false;
    const fee = opt.dataset && opt.dataset.fee !== undefined ? parseFloat(opt.dataset.fee) : 0;
    return !isNaN(fee) && fee > 0;
}

function updateCartItemQty(cartItemId, delta) {
    const index = cart.findIndex(i => i.cartItemId === cartItemId);
    if (index === -1) return;

    cart[index].quantity += delta;
    if (cart[index].quantity <= 0) {
        cart.splice(index, 1);
    } else {
        cart[index].totalPrice = cart[index].singlePrice * cart[index].quantity;
    }

    saveCartToStorage();
    if (cart.length === 0) {
        toggleCart(false);
    }
    updateCartUI();
}

function removeCartItem(cartItemId) {
    const index = cart.findIndex(i => i.cartItemId === cartItemId);
    if (index === -1) return;

    cart.splice(index, 1);
    saveCartToStorage();
    if (cart.length === 0) {
        toggleCart(false);
    }
    updateCartUI();
}

function toggleCart(open) {
    const drawer = document.getElementById('cartDrawer');
    const overlay = document.getElementById('cartOverlay');
    if (open) {
        if (drawer) drawer.classList.add('active');
        if (overlay) overlay.classList.add('active');
    } else {
        if (drawer) drawer.classList.remove('active');
        if (overlay) overlay.classList.remove('active');
    }
}

function getCalculatedDeliveryFee() {
    if (checkoutType === 'pickup') return 0;
    const select = document.getElementById('addressBairro');
    if (!select || select.selectedIndex < 0) return 0;
    const opt = select.options[select.selectedIndex];
    if (!opt || opt.disabled || !opt.value) return 0;
    return opt.dataset && opt.dataset.fee !== undefined ? parseFloat(opt.dataset.fee) : 0;
}

function onNeighborhoodChange() {
    const selectBairro = document.getElementById('addressBairro');
    if (selectBairro && selectBairro.value) {
        selectBairro.style.borderColor = '';
        selectBairro.style.boxShadow = '';
    }
    updateCartUI();
    const checkoutTotal = document.getElementById('checkoutTotalValue');
    if (checkoutTotal) {
        let subtotal = 0;
        cart.forEach(i => subtotal += i.totalPrice);
        if (checkoutType === 'delivery') {
            if (!isNeighborhoodSelected()) {
                checkoutTotal.innerHTML = `R$ ${subtotal.toFixed(2).replace('.', ',')} <span style="font-size: 11px; font-weight: 600; color: #ffb703; display: block; margin-top: 2px;">(+ taxa ao selecionar bairro)</span>`;
            } else {
                let total = subtotal + getCalculatedDeliveryFee();
                checkoutTotal.innerText = `R$ ${total.toFixed(2).replace('.', ',')}`;
            }
        } else {
            checkoutTotal.innerText = `R$ ${subtotal.toFixed(2).replace('.', ',')}`;
        }
    }
}

/* ==========================================================================
   Checkout Logic
   ========================================================================== */
function openCheckoutModal() {
    if (cart.length === 0) {
        showToast('Seu carrinho está vazio!', 'warning');
        return;
    }
    toggleCart(false);
    const modal = document.getElementById('checkoutModal');
    if (modal) modal.classList.add('active');

    // Limpa destaque de erros em campos de endereço e identificação
    const selectBairro = document.getElementById('addressBairro');
    if (selectBairro) {
        selectBairro.style.borderColor = '';
        selectBairro.style.boxShadow = '';
    }
    const streetInput = document.getElementById('addressStreet');
    if (streetInput) streetInput.style.borderColor = '';
    const numberInput = document.getElementById('addressNumber');
    if (numberInput) numberInput.style.borderColor = '';

    const nameInputEl = document.getElementById('clientName');
    if (nameInputEl) {
        nameInputEl.style.borderColor = '';
        nameInputEl.style.boxShadow = '';
        if (!nameInputEl.dataset.errorListener) {
            nameInputEl.dataset.errorListener = 'true';
            nameInputEl.addEventListener('input', () => {
                nameInputEl.style.borderColor = '';
                nameInputEl.style.boxShadow = '';
            });
        }
    }
    const phoneInputEl = document.getElementById('clientPhone');
    if (phoneInputEl) {
        phoneInputEl.style.borderColor = '';
        phoneInputEl.style.boxShadow = '';
        if (!phoneInputEl.dataset.errorListener) {
            phoneInputEl.dataset.errorListener = 'true';
            phoneInputEl.addEventListener('input', () => {
                if (typeof maskAuthPhoneInput === 'function') maskAuthPhoneInput(phoneInputEl);
                phoneInputEl.style.borderColor = '';
                phoneInputEl.style.boxShadow = '';
            });
        }
    }

    // Pré-preenchimento com dados do cliente autenticado via WhatsApp
    if (typeof CustomerAuth !== 'undefined') {
        const cust = CustomerAuth.getSession();
        if (cust) {
            const nameInput = document.getElementById('clientName');
            const phoneInput = document.getElementById('clientPhone');
            const refInput = document.getElementById('addressRef');

            if (nameInput && !nameInput.value) nameInput.value = cust.name || '';
            if (phoneInput && !phoneInput.value) phoneInput.value = cust.phoneFormatted || CustomerAuth.formatPhone(cust.normalizedPhone);
            if (streetInput && !streetInput.value && cust.street) streetInput.value = cust.street;
            if (numberInput && !numberInput.value && cust.number) numberInput.value = cust.number;
            if (refInput && !refInput.value && cust.reference) refInput.value = cust.reference;

            if (selectBairro && (cust.bairroKey || cust.neighborhood)) {
                for (let i = 0; i < selectBairro.options.length; i++) {
                    const opt = selectBairro.options[i];
                    if ((cust.bairroKey && opt.dataset.id === cust.bairroKey) ||
                        (opt.value && cust.neighborhood && opt.value.toLowerCase() === String(cust.neighborhood).toLowerCase())) {
                        selectBairro.selectedIndex = i;
                        break;
                    }
                }
            }
        }
    }

    onNeighborhoodChange();
    togglePaymentFields();

    if (typeof TrackingService !== 'undefined') {
        TrackingService.trackInitiateCheckout(cart);
    }
}

function closeCheckoutModal() {
    const modal = document.getElementById('checkoutModal');
    if (modal) modal.classList.remove('active');
}

function setCheckoutType(type) {
    checkoutType = type;
    const delTab = document.getElementById('deliveryTab');
    const pickTab = document.getElementById('pickupTab');
    const addrSec = document.getElementById('addressSection');
    const nameLabel = document.querySelector('label[for="clientName"]');
    const phoneLabel = document.querySelector('label[for="clientPhone"]');

    if (type === 'delivery') {
        if (delTab) delTab.classList.add('active');
        if (pickTab) pickTab.classList.remove('active');
        if (addrSec) addrSec.style.display = 'block';
    } else {
        if (pickTab) pickTab.classList.add('active');
        if (delTab) delTab.classList.remove('active');
        if (addrSec) addrSec.style.display = 'none';
    }

    // Nome e WhatsApp são estritamente OBRIGATÓRIOS tanto para Entrega quanto para Retirada no Balcão
    if (nameLabel) nameLabel.innerHTML = 'Seu Nome *';
    if (phoneLabel) phoneLabel.innerHTML = 'WhatsApp com DDD *';

    onNeighborhoodChange();
}

function togglePaymentFields() {
    const selected = document.querySelector('input[name="payment-method"]:checked')?.value;
    const changeGroup = document.getElementById('cashChangeGroup');
    const pixInst = document.getElementById('pixInstructions');

    if (changeGroup) changeGroup.classList.toggle('display-none', selected !== 'cash');
    if (pixInst) pixInst.classList.toggle('display-none', selected !== 'pix');
}

function captureCustomerLocation() {
    const statusDiv = document.getElementById('locationStatus');
    const btn = document.getElementById('btnGetLocation');

    if (!navigator.geolocation) {
        alert("Geolocalização não suportada no seu navegador.");
        return;
    }

    if (statusDiv) {
        statusDiv.style.display = 'block';
        statusDiv.innerText = 'Obtendo localização GPS...';
    }

    navigator.geolocation.getCurrentPosition((pos) => {
        customerLocation = {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy: pos.coords.accuracy
        };
        if (statusDiv) {
            statusDiv.style.color = '#25d366';
            statusDiv.innerText = '✓ Localização GPS capturada com sucesso!';
        }
        if (btn) btn.classList.add('location-success');
    }, (err) => {
        if (statusDiv) {
            statusDiv.style.color = '#ef5350';
            statusDiv.innerText = 'Não foi possível obter a localização. Preencha seu endereço normalmente.';
        }
    }, { enableHighAccuracy: true, timeout: 10000 });
}

function submitOrder() {
    const nameInput = document.getElementById('clientName');
    const phoneInput = document.getElementById('clientPhone');

    let clientName = nameInput ? nameInput.value.trim() : '';
    let clientPhone = phoneInput ? phoneInput.value.trim() : '';

    const currentCustomer = (typeof CustomerAuth !== 'undefined') ? CustomerAuth.getSession() : null;
    if (!clientName && currentCustomer && currentCustomer.name) {
        clientName = currentCustomer.name.trim();
        if (nameInput) nameInput.value = clientName;
    }
    if (!clientPhone && currentCustomer && (currentCustomer.phoneFormatted || currentCustomer.normalizedPhone)) {
        clientPhone = (currentCustomer.phoneFormatted || currentCustomer.normalizedPhone).trim();
        if (phoneInput) phoneInput.value = clientPhone;
    }

    const cleanPhone = (typeof CustomerAuth !== 'undefined') 
        ? CustomerAuth.normalizePhone(clientPhone || (currentCustomer ? currentCustomer.normalizedPhone : '')) 
        : (clientPhone.replace(/\D/g, ''));

    // Validação OBRIGATÓRIA do Nome do Cliente (tanto para Entrega quanto para Retirada no Balcão)
    if (!clientName || clientName.length < 2) {
        showToast('⚠️ Por favor, informe seu nome para identificação do pedido!', 'warning');
        if (nameInput) {
            nameInput.focus();
            nameInput.style.borderColor = '#e74c3c';
            nameInput.style.boxShadow = '0 0 0 3px rgba(231, 76, 60, 0.35)';
        }
        return;
    }

    // Validação OBRIGATÓRIA do WhatsApp com DDD (tanto para Entrega quanto para Retirada no Balcão)
    const isPhoneValid = (typeof CustomerAuth !== 'undefined' && typeof CustomerAuth.validatePhone === 'function')
        ? CustomerAuth.validatePhone(clientPhone)
        : (cleanPhone.length >= 10 && cleanPhone.length <= 11);

    if (!clientPhone || !isPhoneValid) {
        showToast('⚠️ Por favor, informe um WhatsApp válido com DDD (Ex: 54 99999-9999)!', 'warning');
        if (phoneInput) {
            phoneInput.focus();
            phoneInput.style.borderColor = '#e74c3c';
            phoneInput.style.boxShadow = '0 0 0 3px rgba(231, 76, 60, 0.35)';
        }
        return;
    }

    // Normaliza formatação do telefone para exibição profissional no painel e WhatsApp
    if (typeof CustomerAuth !== 'undefined' && typeof CustomerAuth.formatPhone === 'function') {
        clientPhone = CustomerAuth.formatPhone(cleanPhone);
        if (phoneInput) phoneInput.value = clientPhone;
    }

    let addressData = null;
    if (checkoutType === 'delivery') {
        const streetInput = document.getElementById('addressStreet');
        const numberInput = document.getElementById('addressNumber');
        const selectBairro = document.getElementById('addressBairro');
        const refInput = document.getElementById('addressRef');

        const street = streetInput?.value.trim() || '';
        const number = numberInput?.value.trim() || '';
        const reference = refInput?.value.trim() || '';

        if (!street) {
            showToast('Por favor, informe a sua rua para a entrega!', 'warning');
            if (streetInput) {
                streetInput.focus();
                streetInput.style.borderColor = '#e74c3c';
            }
            return;
        }

        if (!number) {
            showToast('Por favor, informe o número da sua residência!', 'warning');
            if (numberInput) {
                numberInput.focus();
                numberInput.style.borderColor = '#e74c3c';
            }
            return;
        }

        // Validação OBRIGATÓRIA do Bairro e da Taxa de Entrega para Delivery
        const selectedOpt = (selectBairro && selectBairro.selectedIndex >= 0) ? selectBairro.options[selectBairro.selectedIndex] : null;
        const neighborhood = (selectedOpt && !selectedOpt.disabled && selectedOpt.value) ? selectedOpt.value.trim() : '';

        if (!selectBairro || !neighborhood || selectBairro.value === '') {
            showToast('⚠️ Escolha o seu bairro para calcular e cobrar a tele-entrega!', 'warning');
            if (selectBairro) {
                selectBairro.focus();
                selectBairro.style.borderColor = '#e74c3c';
                selectBairro.style.boxShadow = '0 0 0 3px rgba(231, 76, 60, 0.35)';
                selectBairro.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
            return;
        }

        const rawBairroFee = selectedOpt?.dataset?.fee !== undefined ? parseFloat(selectedOpt.dataset.fee) : 0;
        if (isNaN(rawBairroFee) || rawBairroFee <= 0) {
            showToast('⚠️ Todo pedido de entrega precisa ter cobrança de taxa de entrega! Escolha um bairro com taxa válida.', 'warning');
            if (selectBairro) {
                selectBairro.focus();
                selectBairro.style.borderColor = '#e74c3c';
                selectBairro.style.boxShadow = '0 0 0 3px rgba(231, 76, 60, 0.35)';
                selectBairro.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
            return;
        }

        const bairroKey = selectedOpt?.dataset?.id || '';
        addressData = { street, number, neighborhood, reference, bairroKey };
    }

    const paymentMethod = document.querySelector('input[name="payment-method"]:checked')?.value || 'pix';
    const cashChange = document.getElementById('cashChange')?.value.trim() || '';

    let subtotal = 0;
    cart.forEach(i => subtotal += i.totalPrice);
    const deliveryFee = getCalculatedDeliveryFee();

    // TRAVA ABSOLUTA: Nenhum pedido de entrega pode ser finalizado sem taxa de cobrança
    if (checkoutType === 'delivery' && (isNaN(deliveryFee) || deliveryFee <= 0)) {
        showToast('⚠️ Nenhum pedido para entrega pode ser finalizado sem cobrança de taxa de entrega!', 'warning');
        const selectBairro = document.getElementById('addressBairro');
        if (selectBairro) {
            selectBairro.focus();
            selectBairro.style.borderColor = '#e74c3c';
            selectBairro.style.boxShadow = '0 0 0 3px rgba(231, 76, 60, 0.35)';
            selectBairro.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        return;
    }

    const total = subtotal + deliveryFee;

    const orderId = Date.now();
    const now = new Date();
    const timeFormatted = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    const dateFormatted = now.toLocaleDateString('pt-BR');

    const orderData = {
        id: orderId,
        customerId: (currentCustomer && currentCustomer.id) ? currentCustomer.id : (cleanPhone || String(orderId)),
        customerName: clientName,
        customerPhone: cleanPhone || clientPhone,
        normalizedPhone: cleanPhone || clientPhone,
        clientName: clientName,
        clientPhone: clientPhone,
        checkoutType: checkoutType,
        address: addressData,
        location: customerLocation,
        cart: cart,
        subtotal: subtotal,
        deliveryFee: deliveryFee,
        total: total,
        paymentMethod: paymentMethod,
        cashChange: cashChange,
        status: 'Pendente',
        timestamp: orderId,
        time: timeFormatted,
        date: dateFormatted
    };

    showGlobalLoading('Gravando seu pedido...');

    function proceedToWhatsApp() {
        hideGlobalLoading();
        closeCheckoutModal();
        cart = [];
        saveCartToStorage();
        updateCartUI();

        // Atualização atômica das métricas do cliente (sem duplicação)
        const checkoutMarketingEl = document.getElementById('checkoutMarketingCheckbox');
        const checkoutMarketingConsent = checkoutMarketingEl ? Boolean(checkoutMarketingEl.checked) : undefined;

        if (typeof CustomerAuth !== 'undefined' && cleanPhone && cleanPhone.length >= 8) {
            CustomerAuth.updateCustomerStatsOnOrder(cleanPhone, total, orderId, checkoutMarketingConsent);

            // Salva / atualiza sessão com dados e endereço completo
            const existingSession = CustomerAuth.getSession() || {};
            CustomerAuth.saveSession({
                ...existingSession,
                id: cleanPhone,
                customerId: cleanPhone,
                name: clientName,
                normalizedPhone: cleanPhone,
                phoneFormatted: clientPhone,
                street: addressData?.street || existingSession.street || '',
                number: addressData?.number || existingSession.number || '',
                neighborhood: addressData?.neighborhood || existingSession.neighborhood || '',
                bairroKey: addressData?.bairroKey || existingSession.bairroKey || '',
                reference: addressData?.reference || existingSession.reference || '',
                marketingWhatsApp: checkoutMarketingConsent !== undefined ? checkoutMarketingConsent : (existingSession.marketingWhatsApp || false)
            });
            if (typeof initCustomerAuthSession === 'function') {
                initCustomerAuthSession();
            }
        }

        if (typeof TrackingService !== 'undefined') {
            TrackingService.trackPurchase(orderData);
        }

        // WhatsApp do restaurante ou fallback
        let targetPhone = (menuData?.settings?.whatsapp || '').replace(/\D/g, '');
        if (!targetPhone) targetPhone = '5554999999999';
        if (targetPhone.length === 10 || targetPhone.length === 11) targetPhone = '55' + targetPhone;

        const message = buildOrderWhatsAppMessage(orderData);
        const url = `https://api.whatsapp.com/send?phone=${targetPhone}&text=${encodeURIComponent(message)}`;
        try {
            const win = window.open(url, '_blank');
            if (!win || win.closed || typeof win.closed === 'undefined') {
                window.location.href = url;
            }
        } catch (e) {
            window.location.href = url;
        }
    }

    if (typeof firebase !== 'undefined' && firebase.apps.length > 0) {
        const orderRef = (typeof TenantContext !== 'undefined' && TenantContext.ref) ? TenantContext.ref('orders/' + orderId) : firebase.database().ref('orders/' + orderId);
        orderRef.set(orderData)
            .then(() => proceedToWhatsApp())
            .catch(() => proceedToWhatsApp());
    } else {
        proceedToWhatsApp();
    }
}

function buildOrderWhatsAppMessage(order) {
    let text = `ðŸ• *NOVO PEDIDO - FINA MASSA PIZZARIA* ðŸ•\n`;
    text += `*Pedido:* #${order.id}\n`;
    text += `*Data:* ${order.date} Ã s ${order.time}\n\n`;
    text += `ðŸ‘¤ *Cliente:* ${order.clientName}\n`;
    text += `ðŸ“± *Telefone:* ${order.clientPhone}\n`;
    text += `ðŸ“  *Tipo:* ${order.checkoutType === 'delivery' ? 'Entrega (Delivery)' : 'Retirada no BalcÃ£o'}\n`;

    if (order.checkoutType === 'delivery' && order.address) {
        text += `📍 *EndereÃ§o:* ${order.address.street}, NÂº ${order.address.number} - Bairro ${order.address.neighborhood}\n`;
        if (order.address.reference) text += `📌 *Ref:* ${order.address.reference}\n`;
    }

    text += `\n📋 *ITENS DO PEDIDO:*\n`;
    order.cart.forEach(item => {
        const itemTotalStr = (Number(item.totalPrice) || 0).toFixed(2).replace('.', ',');
        text += `• *${item.quantity}x ${item.name}* - R$ ${itemTotalStr}\n`;

        // Sabores / Frações da Pizza
        if (item.pizza && Array.isArray(item.pizza.flavors) && item.pizza.flavors.length > 0) {
            item.pizza.flavors.forEach(f => {
                const frac = (f.fraction && f.fraction !== '1/1' && f.fraction !== '1' && !f.name.startsWith(f.fraction)) ? `${f.fraction} ` : '';
                text += `   🍕 ${frac}${f.name}\n`;
            });
        } else if (Array.isArray(item.flavorNames) && item.flavorNames.length > 1) {
            item.flavorNames.forEach(f => {
                text += `   🍕 ${f}\n`;
            });
        }

        // Borda
        const crustObj = (item.pizza && item.pizza.crust) || item.border;
        if (crustObj && crustObj.name) {
            const crustPrice = Number(crustObj.price || 0);
            const crustPriceStr = crustPrice > 0 ? ` (+R$ ${crustPrice.toFixed(2).replace('.', ',')})` : '';
            text += `   🥖 Borda: ${crustObj.name}${crustPriceStr}\n`;
        }

        // Adicionais
        if (item.adicionais && item.adicionais.length > 0) {
            text += `   + Adicionais: ${item.adicionais.map(a => a.name).join(', ')}\n`;
        }

        // Observação / Comentário
        const comment = item.comment || item.notes;
        if (comment) {
            text += `   📝 Comentário: "${comment}"\n`;
        }
    });

    text += `\n💰 *VALORES:*\n`;
    text += `Subtotal: R$ ${(Number(order.subtotal) || 0).toFixed(2).replace('.', ',')}\n`;
    if (order.checkoutType === 'pickup') {
        text += `Taxa de Entrega: Retirada no Balcão (Sem taxa)\n`;
    } else {
        text += `Taxa de Entrega: R$ ${(Number(order.deliveryFee) || 0).toFixed(2).replace('.', ',')}\n`;
    }
    text += `*TOTAL: R$ ${(Number(order.total) || 0).toFixed(2).replace('.', ',')}*\n\n`;

    const payMap = { pix: 'Pix', card: 'CartÃ£o na Entrega', cash: 'Dinheiro' };
    text += `💳 *Forma de Pagamento:* ${payMap[order.paymentMethod] || order.paymentMethod}\n`;
    if (order.paymentMethod === 'pix') {
        const pixKey = menuData?.settings?.pixKey || '';
        if (pixKey) {
            text += `ðŸ”‘ *Chave Pix:* ${pixKey}\n`;
        }
    }
    if (order.paymentMethod === 'cash' && order.cashChange) {
        text += `ðŸ’µ *Troco para:* ${order.cashChange}\n`;
    }

    return text;
}

/* ==========================================================================
   Helpers
   ========================================================================= */
function setActiveCategoryTab(event, sectionId) {
    if (event) event.preventDefault();
    const links = document.querySelectorAll('.categories-nav .nav-link');
    links.forEach(l => l.classList.remove('active'));
    if (event && event.currentTarget) event.currentTarget.classList.add('active');

    const target = document.getElementById(sectionId);
    if (target) {
        target.scrollIntoView({ behavior: 'smooth' });
    }
}

function onSearchInput() {
    const input = document.getElementById('searchInput');
    const rawTerm = (input ? input.value : '').toLowerCase().trim();
    const term = rawTerm.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const cards = document.querySelectorAll('.menu-item-card');

    const tradFlavorsText = (menuData?.sharedOptionGroups?.saboresTradicionais || [])
        .map(f => `${f.name} ${f.ingredients || f.description || ''}`.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')).join(' ');
    const espFlavorsText = (menuData?.sharedOptionGroups?.saboresEspeciais || [])
        .map(f => `${f.name} ${f.ingredients || f.description || ''}`.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')).join(' ');

    cards.forEach(card => {
        const title = (card.querySelector('.product-title')?.innerText || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        const desc = (card.querySelector('.product-desc')?.innerText || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        
        let matches = !term || title.includes(term) || desc.includes(term);

        if (!matches && term.length >= 2) {
            const isTradPizza = card.closest('#pizzasTradicionaisGrid') !== null;
            const isEspPizza = card.closest('#pizzasEspeciaisGrid') !== null;
            if (isTradPizza && tradFlavorsText.includes(term)) {
                matches = true;
            } else if (isEspPizza && espFlavorsText.includes(term)) {
                matches = true;
            }
        }

        if (matches) {
            card.style.display = 'flex';
        } else {
            card.style.display = 'none';
        }
    });

    const chips = document.querySelectorAll('.flavor-chip-card');
    chips.forEach(chip => {
        const name = (chip.querySelector('.flavor-chip-name')?.innerText || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        const desc = (chip.querySelector('.flavor-chip-desc')?.innerText || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        if (!term || name.includes(term) || desc.includes(term)) {
            chip.style.display = 'inline-flex';
        } else {
            chip.style.display = 'none';
        }
    });
}

function openPromoModal() {
    const modal = document.getElementById('promoModal');
    if (modal) modal.classList.add('active');
}

function closePromoModal() {
    const modal = document.getElementById('promoModal');
    if (modal) modal.classList.remove('active');
}

function showToast(message, type = 'success') {
    const container = document.getElementById('toastContainer');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `<span class="material-symbols-rounded">check_circle</span> <span>${message}</span>`;
    container.appendChild(toast);
    setTimeout(() => {
        toast.style.opacity = '0';
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}

function showGlobalLoading(text = 'Carregando...') {
    const overlay = document.getElementById('globalLoading');
    const loadingText = document.getElementById('loadingText');
    if (loadingText) loadingText.innerText = text;
    if (overlay) overlay.classList.remove('display-none');
}

function hideGlobalLoading() {
    const overlay = document.getElementById('globalLoading');
    if (overlay) overlay.classList.add('display-none');
}

/* ==========================================================================
   Customer WhatsApp Auth & Account Controls (Fina Massa)
   ========================================================================== */

let pendingAuthPhone = '';

function initCustomerAuthSession() {
    if (typeof CustomerAuth === 'undefined') return;
    const cust = CustomerAuth.getSession();

    const headerBtn = document.getElementById('customerAccountBtn');
    const headerLabel = document.getElementById('customerAccountBtnLabel');
    const bottomItem = document.getElementById('bottomNavAccountItem');
    const bottomLabel = document.getElementById('bottomNavAccountLabel');

    if (cust && cust.name) {
        const firstName = cust.name.trim().split(' ')[0] || 'Cliente';
        if (headerBtn) {
            headerBtn.classList.add('logged-in');
            headerBtn.title = `Conectado como ${cust.name} (${cust.phoneFormatted || cust.normalizedPhone})`;
        }
        if (headerLabel) headerLabel.innerText = `Olá, ${firstName}`;
        if (bottomLabel) bottomLabel.innerText = firstName;
        if (bottomItem) bottomItem.classList.add('logged-in');
    } else {
        if (headerBtn) {
            headerBtn.classList.remove('logged-in');
            headerBtn.title = 'Identificação / Minha Conta';
        }
        if (headerLabel) headerLabel.innerText = 'Entrar';
        if (bottomLabel) bottomLabel.innerText = 'Entrar';
        if (bottomItem) bottomItem.classList.remove('logged-in');

        // Primeira visita: apresenta suavemente o modal de boas-vindas
        if (!localStorage.getItem('fina_massa_visited')) {
            localStorage.setItem('fina_massa_visited', 'true');
            setTimeout(() => {
                openCustomerAuthModal();
            }, 1200);
        }
    }
}

function openCustomerAuthOrAccount() {
    if (typeof CustomerAuth === 'undefined') return;
    const cust = CustomerAuth.getSession();
    if (cust && cust.name) {
        openCustomerAccountModal();
    } else {
        openCustomerAuthModal();
    }
}

function openCustomerAuthModal() {
    const modal = document.getElementById('customerAuthModal');
    if (!modal) return;

    // Reset steps
    const stepPhone = document.getElementById('authStepPhone');
    const stepNew = document.getElementById('authStepNewCustomer');
    const stepExisting = document.getElementById('authStepExistingCustomer');
    const phoneInput = document.getElementById('authPhoneInput');
    const nameInput = document.getElementById('authNameInput');
    const phoneErr = document.getElementById('authPhoneError');
    const nameErr = document.getElementById('authNameError');

    if (stepPhone) stepPhone.classList.remove('display-none');
    if (stepNew) stepNew.classList.add('display-none');
    if (stepExisting) stepExisting.classList.add('display-none');
    if (phoneErr) phoneErr.classList.add('display-none');
    if (nameErr) nameErr.classList.add('display-none');

    if (phoneInput) {
        phoneInput.value = '';
        setTimeout(() => phoneInput.focus(), 250);
    }
    if (nameInput) nameInput.value = '';

    modal.classList.add('active');
}

function closeCustomerAuthModal() {
    const modal = document.getElementById('customerAuthModal');
    if (modal) modal.classList.remove('active');
}

function maskAuthPhoneInput(input) {
    if (!input) return;
    let v = input.value.replace(/\D/g, '');
    if (v.length > 11) v = v.substring(0, 11);

    if (v.length > 6) {
        v = `(${v.substring(0, 2)}) ${v.substring(2, 7)}-${v.substring(7)}`;
    } else if (v.length > 2) {
        v = `(${v.substring(0, 2)}) ${v.substring(2)}`;
    } else if (v.length > 0) {
        v = `(${v}`;
    }
    input.value = v;
}

async function handleCustomerPhoneSubmit() {
    const phoneInput = document.getElementById('authPhoneInput');
    const phoneErr = document.getElementById('authPhoneError');
    const btn = document.getElementById('btnContinuePhone');

    const raw = phoneInput ? phoneInput.value.trim() : '';
    if (typeof CustomerAuth === 'undefined') return;

    if (!CustomerAuth.validatePhone(raw)) {
        if (phoneErr) {
            phoneErr.innerText = 'Digite um número de WhatsApp válido.';
            phoneErr.classList.remove('display-none');
        }
        if (phoneInput) phoneInput.focus();
        return;
    }

    if (phoneErr) phoneErr.classList.add('display-none');
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<span class="material-symbols-rounded animate-spin">progress_activity</span> <span>Verificando...</span>';
    }

    pendingAuthPhone = raw;

    try {
        const res = await CustomerAuth.identifyCustomer(raw);
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<span>CONTINUAR</span> <span class="material-symbols-rounded">arrow_forward</span>';
        }

        const stepPhone = document.getElementById('authStepPhone');
        const stepNew = document.getElementById('authStepNewCustomer');
        const stepExisting = document.getElementById('authStepExistingCustomer');

        if (res.exists && res.customer) {
            // Cliente existente reconhecido
            CustomerAuth.saveSession(res.customer);
            initCustomerAuthSession();

            const nameSpan = document.getElementById('authExistingCustomerName');
            if (nameSpan) nameSpan.innerText = res.customer.name || 'Cliente';

            if (stepPhone) stepPhone.classList.add('display-none');
            if (stepNew) stepNew.classList.add('display-none');
            if (stepExisting) stepExisting.classList.remove('display-none');
        } else {
            // Novo cliente: solicita apenas o nome
            if (stepPhone) stepPhone.classList.add('display-none');
            if (stepExisting) stepExisting.classList.add('display-none');
            if (stepNew) stepNew.classList.remove('display-none');

            const nameInput = document.getElementById('authNameInput');
            if (nameInput) {
                nameInput.value = '';
                setTimeout(() => nameInput.focus(), 250);
            }
        }
    } catch (e) {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<span>CONTINUAR</span> <span class="material-symbols-rounded">arrow_forward</span>';
        }
        if (phoneErr) {
            phoneErr.innerText = 'Digite um número de WhatsApp válido.';
            phoneErr.classList.remove('display-none');
        }
    }
}

function backToPhoneStep() {
    const stepPhone = document.getElementById('authStepPhone');
    const stepNew = document.getElementById('authStepNewCustomer');
    const stepExisting = document.getElementById('authStepExistingCustomer');
    const phoneInput = document.getElementById('authPhoneInput');

    if (stepNew) stepNew.classList.add('display-none');
    if (stepExisting) stepExisting.classList.add('display-none');
    if (stepPhone) stepPhone.classList.remove('display-none');
    if (phoneInput) setTimeout(() => phoneInput.focus(), 200);
}

async function handleCustomerRegisterSubmit() {
    const nameInput = document.getElementById('authNameInput');
    const nameErr = document.getElementById('authNameError');
    const btn = document.getElementById('btnStartOrdering');

    const name = nameInput ? nameInput.value.trim() : '';
    if (!name || name.length < 2) {
        if (nameErr) {
            nameErr.innerText = 'Por favor, informe seu nome para continuarmos.';
            nameErr.classList.remove('display-none');
        }
        if (nameInput) nameInput.focus();
        return;
    }

    const marketingCheckbox = document.getElementById('authMarketingCheckbox');
    const marketingWhatsApp = marketingCheckbox ? Boolean(marketingCheckbox.checked) : false;

    if (nameErr) nameErr.classList.add('display-none');
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<span class="material-symbols-rounded animate-spin">progress_activity</span> <span>Cadastrando...</span>';
    }

    try {
        const res = await CustomerAuth.registerCustomer(pendingAuthPhone, name, marketingWhatsApp);
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<span>COMEÇAR A PEDIR 🍕</span>';
        }

        if (res.success && res.customer) {
            initCustomerAuthSession();
            closeCustomerAuthModal();
            showToast(`Prazer em ter você conosco, ${name.split(' ')[0]}! 🍕`, 'success');
        } else {
            if (nameErr) {
                nameErr.innerText = res.error || 'Não foi possível concluir o cadastro.';
                nameErr.classList.remove('display-none');
            }
        }
    } catch (e) {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<span>COMEÇAR A PEDIR 🍕</span>';
        }
    }
}

function selectAuthAction(action) {
    closeCustomerAuthModal();
    if (action === 'order') {
        const sec = document.getElementById('pizzas-tradicionais-section');
        if (sec) sec.scrollIntoView({ behavior: 'smooth' });
    } else if (action === 'orders') {
        openCustomerOrdersModal();
    } else if (action === 'account') {
        openCustomerAccountModal();
    }
}

function handleCustomerLogout() {
    if (typeof CustomerAuth !== 'undefined') {
        CustomerAuth.clearSession();
    }
    initCustomerAuthSession();
    closeCustomerOrdersModal();
    closeCustomerAccountModal();

    const nameInput = document.getElementById('clientName');
    const phoneInput = document.getElementById('clientPhone');
    if (nameInput) nameInput.value = '';
    if (phoneInput) phoneInput.value = '';

    openCustomerAuthModal();
    showToast('Sessão encerrada com sucesso.', 'info');
}

/* ==========================================================================
   Meus Pedidos (Área Privada do Cliente)
   ========================================================================== */
async function openCustomerOrdersModal() {
    if (typeof CustomerAuth === 'undefined') return;
    const cust = CustomerAuth.getSession();
    if (!cust || !cust.normalizedPhone) {
        openCustomerAuthModal();
        return;
    }

    const modal = document.getElementById('customerOrdersModal');
    if (!modal) return;
    modal.classList.add('active');

    const loading = document.getElementById('customerOrdersLoading');
    const empty = document.getElementById('customerOrdersEmpty');
    const list = document.getElementById('customerOrdersList');

    if (loading) loading.classList.remove('display-none');
    if (empty) empty.classList.add('display-none');
    if (list) list.innerHTML = '';

    try {
        const orders = await CustomerAuth.getCustomerOrders(cust.normalizedPhone);
        if (loading) loading.classList.add('display-none');

        if (!orders || orders.length === 0) {
            if (empty) empty.classList.remove('display-none');
            return;
        }

        if (empty) empty.classList.add('display-none');
        if (list) {
            list.innerHTML = '';
            orders.forEach((ord) => {
                const card = document.createElement('div');
                card.className = 'order-history-card';

                const statusColor = (ord.status === 'Entregue' || ord.status === 'Finalizado') ? '#25d366' :
                                    (ord.status === 'Em Preparo' || ord.status === 'Saiu para Entrega') ? '#f5a623' : '#64b5f6';

                const rawItems = Array.isArray(ord.cart) ? ord.cart : Object.values(ord.cart || {});
                let itemsHtml = '';
                rawItems.forEach(it => {
                    let flavorsText = '';
                    if (it.pizza && Array.isArray(it.pizza.flavors) && it.pizza.flavors.length > 0) {
                        flavorsText = it.pizza.flavors.map(f => (f.fraction && f.fraction !== '1/1') ? `${f.fraction} ${f.name}` : f.name).join(' + ');
                    } else if (Array.isArray(it.flavorNames) && it.flavorNames.length > 0) {
                        flavorsText = it.flavorNames.join(' + ');
                    }

                    const crust = (it.pizza && it.pizza.crust && it.pizza.crust.name) ? it.pizza.crust.name : (it.border && it.border.name ? it.border.name : '');
                    const crustHtml = crust ? ` <small style="color: var(--text-muted);">(Borda: ${crust})</small>` : '';
                    const obsHtml = (it.comment || it.notes) ? ` <div style="color: #f5a623; font-size: 11px;">Obs: "${it.comment || it.notes}"</div>` : '';

                    itemsHtml += `
                        <li class="order-history-item-row">
                            <strong>${it.quantity}x ${it.name}</strong>
                            ${flavorsText ? `<div style="font-size: 11.5px; color: var(--text-muted); margin-top: 1px;">🍕 ${flavorsText}</div>` : ''}
                            ${crustHtml}
                            ${obsHtml}
                        </li>
                    `;
                });

                const isDelivery = ord.checkoutType === 'delivery';
                const typeLabel = isDelivery ? '🛵 Entrega' : '🏪 Balcão';

                card.innerHTML = `
                    <div class="order-history-header">
                        <div>
                            <span class="order-history-num">Pedido #${ord.id || ord.timestamp}</span>
                            <span class="order-history-date">${ord.date || ''} às ${ord.time || ''}</span>
                        </div>
                        <span class="status-badge" style="border: 1px solid ${statusColor}; color: ${statusColor}; background: rgba(255,255,255,0.04); font-size: 11px; font-weight: 700;">
                            ${ord.status || 'Pendente'}
                        </span>
                    </div>

                    <div style="font-size: 11.5px; color: var(--text-muted); margin-bottom: 8px;">
                        <span>Tipo: <strong>${typeLabel}</strong></span>
                        ${ord.paymentMethod ? `<span style="margin-left: 10px;">Pagamento: <strong>${ord.paymentMethod.toUpperCase()}</strong></span>` : ''}
                    </div>

                    <ul class="order-history-items-list">
                        ${itemsHtml || '<li style="color: var(--text-muted);">Itens não discriminados</li>'}
                    </ul>

                    <div class="order-history-footer">
                        <div>
                            <span style="font-size: 11.5px; color: var(--text-muted);">Total:</span>
                            <strong class="order-history-total">R$ ${(Number(ord.total) || 0).toFixed(2).replace('.', ',')}</strong>
                        </div>
                        <a href="https://api.whatsapp.com/send?phone=5554999999999&text=${encodeURIComponent('Olá! Gostaria de informações sobre o meu Pedido #' + (ord.id || ''))}" target="_blank" class="btn" style="background: rgba(37, 211, 102, 0.15); border: 1px solid rgba(37, 211, 102, 0.35); color: #25d366; font-size: 11.5px; font-weight: 700; padding: 5px 10px; border-radius: var(--radius-sm); text-decoration: none; display: inline-flex; align-items: center; gap: 4px;">
                            <span class="material-symbols-rounded" style="font-size: 14px;">chat</span>
                            <span>Ajuda</span>
                        </a>
                    </div>
                `;
                list.appendChild(card);
            });
        }
    } catch (e) {
        if (loading) loading.classList.add('display-none');
        if (empty) empty.classList.remove('display-none');
    }
}

function closeCustomerOrdersModal() {
    const modal = document.getElementById('customerOrdersModal');
    if (modal) modal.classList.remove('active');
}

/* ==========================================================================
   Minha Conta (Área do Cliente)
   ========================================================================== */
function openCustomerAccountModal() {
    if (typeof CustomerAuth === 'undefined') return;
    const cust = CustomerAuth.getSession();
    if (!cust || !cust.normalizedPhone) {
        openCustomerAuthModal();
        return;
    }

    const modal = document.getElementById('customerAccountModal');
    if (!modal) return;

    const nameEl = document.getElementById('accountDisplayName');
    const phoneEl = document.getElementById('accountDisplayPhone');
    const letterEl = document.getElementById('accountAvatarLetter');
    const inputEl = document.getElementById('accountNameInput');

    if (nameEl) nameEl.innerText = cust.name || 'Cliente';
    if (phoneEl) phoneEl.innerText = cust.phoneFormatted || CustomerAuth.formatPhone(cust.normalizedPhone);
    if (letterEl) letterEl.innerText = (cust.name || 'C').charAt(0).toUpperCase();
    if (inputEl) inputEl.value = cust.name || '';

    modal.classList.add('active');
}

function closeCustomerAccountModal() {
    const modal = document.getElementById('customerAccountModal');
    if (modal) modal.classList.remove('active');
}

function openCustomerOrdersModalFromAccount() {
    closeCustomerAccountModal();
    openCustomerOrdersModal();
}

async function saveCustomerAccountName() {
    const input = document.getElementById('accountNameInput');
    const newName = input ? input.value.trim() : '';
    if (!newName || newName.length < 2) {
        showToast('Informe um nome válido!', 'warning');
        return;
    }

    const cust = CustomerAuth.getSession();
    if (!cust || !cust.normalizedPhone) return;

    await CustomerAuth.updateCustomerName(cust.normalizedPhone, newName);
    initCustomerAuthSession();
    const nameEl = document.getElementById('accountDisplayName');
    const letterEl = document.getElementById('accountAvatarLetter');
    if (nameEl) nameEl.innerText = newName;
    if (letterEl) letterEl.innerText = newName.charAt(0).toUpperCase();

    showToast('Nome atualizado com sucesso!', 'success');
}



