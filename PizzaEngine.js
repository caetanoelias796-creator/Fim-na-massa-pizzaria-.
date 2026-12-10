/**
 * ============================================================================
 * PizzaEngine.js — Núcleo Central e Universal do Motor de Pizzas
 * ============================================================================
 * Motor oficial de precificação, frações e montagem de pizzas da Fina Massa Pizzaria.
 * 
 * RESPONSABILIDADE EXCLUSIVA:
 * - Regras de negócio puras (tamanhos, frações, sabores, bordas, adicionais).
 * - Validações estritas de consistência, limites e disponibilidade.
 * - Cálculos monetários seguros (prevenção de imprecisões de ponto flutuante).
 * - Estratégias flexíveis de meio a meio ('HIGHEST' e 'AVERAGE').
 * - Construção e normalização de objetos de item de pizza compatíveis com o
 *   Carrinho, Checkout, Firebase e Painel Administrativo.
 * 
 * RESTRIÇÃO ARQUITETURAL:
 * - Código puramente agnóstico: SEM DOM, SEM HTML, SEM CSS, SEM dependências externas.
 * ============================================================================
 */

(function (global) {
    'use strict';

    /**
     * Utilitários Monetários e Numéricos
     */
    const CurrencyUtils = {
        /**
         * Arredonda com segurança para 2 casas decimais, evitando 0.1 + 0.2 = 0.30000000000000004
         */
        roundMoney: function (value) {
            const num = Number(value);
            if (isNaN(num)) return 0.00;
            return Math.round((num + Number.EPSILON) * 100) / 100;
        },

        /**
         * Formata número para o padrão monetário brasileiro (R$ 00,00)
         */
        formatBRL: function (value) {
            const rounded = this.roundMoney(value);
            return 'R$ ' + rounded.toFixed(2).replace('.', ',');
        }
    };

    const PizzaEngine = {
        version: '1.0.0',

        // Regras de precificação para frações / meio a meio
        PRICING_RULES: {
            HIGHEST: 'HIGHEST', // Cobra pelo sabor de maior valor
            AVERAGE: 'AVERAGE'   // Cobra pela média aritmética dos sabores
        },

        /**
         * 1. Validação de Tamanho
         * @param {string|object} sizeInput - Identificador do tamanho ou objeto de tamanho
         * @param {object|array} catalogSizes - Catálogo de tamanhos cadastrados
         * @returns {object} { valid: boolean, size?: object, error?: string }
         */
        validateSize: function (sizeInput, catalogSizes) {
            if (!sizeInput) {
                return { valid: false, error: 'Tamanho da pizza não foi informado.' };
            }

            const sizeId = typeof sizeInput === 'string' ? sizeInput.trim() : (sizeInput.id || '').trim();
            if (!sizeId) {
                return { valid: false, error: 'Identificador do tamanho é inválido.' };
            }

            let found = null;
            if (Array.isArray(catalogSizes)) {
                found = catalogSizes.find(s => s && s.id === sizeId);
            } else if (catalogSizes && typeof catalogSizes === 'object') {
                found = catalogSizes[sizeId] || Object.values(catalogSizes).find(s => s && s.id === sizeId);
            }

            if (!found) {
                return { valid: false, error: `Tamanho "${sizeId}" não foi encontrado no cardápio.` };
            }

            if (found.active === false || found.available === false) {
                return { valid: false, error: `O tamanho "${found.name || sizeId}" está indisponível no momento.` };
            }

            const maxFlavors = parseInt(found.maxFlavors, 10);
            const slices = parseInt(found.slices, 10);

            const normalizedSize = {
                id: found.id || sizeId,
                name: found.name || sizeId,
                slices: !isNaN(slices) && slices > 0 ? slices : 8,
                maxFlavors: !isNaN(maxFlavors) && maxFlavors > 0 ? maxFlavors : 1,
                description: found.description || '',
                order: found.order || 0,
                active: true
            };

            return { valid: true, size: normalizedSize };
        },

        /**
         * 2. Validação de Sabores
         * @param {array} selectedFlavorsInput - Array de IDs ou objetos de sabores
         * @param {object|array} catalogFlavors - Catálogo de sabores disponíveis
         * @param {object} sizeRules - Objeto normalizado do tamanho (com maxFlavors)
         * @returns {object} { valid: boolean, flavors?: array, flavorCount?: number, error?: string }
         */
        validateFlavors: function (selectedFlavorsInput, catalogFlavors, sizeRules) {
            if (!Array.isArray(selectedFlavorsInput) || selectedFlavorsInput.length === 0) {
                return { valid: false, error: 'Selecione pelo menos 1 sabor para a pizza.' };
            }

            const maxAllowed = (sizeRules && sizeRules.maxFlavors) ? sizeRules.maxFlavors : 1;
            if (selectedFlavorsInput.length > maxAllowed) {
                return {
                    valid: false,
                    error: `O tamanho "${sizeRules.name || 'selecionado'}" permite no máximo ${maxAllowed} sabor(es). Você escolheu ${selectedFlavorsInput.length}.`
                };
            }

            // Normaliza o catálogo em mapa para busca rápida O(1)
            let flavorMap = {};
            if (Array.isArray(catalogFlavors)) {
                catalogFlavors.forEach(f => {
                    if (f && f.id) flavorMap[f.id] = f;
                });
            } else if (catalogFlavors && typeof catalogFlavors === 'object') {
                flavorMap = catalogFlavors;
            }

            const resolvedFlavors = [];

            for (let i = 0; i < selectedFlavorsInput.length; i++) {
                const item = selectedFlavorsInput[i];
                const fid = typeof item === 'string' ? item.trim() : (item && item.id ? item.id.trim() : '');

                if (!fid) {
                    return { valid: false, error: `Sabor na posição #${i + 1} possui identificador inválido.` };
                }

                const catalogItem = flavorMap[fid];
                if (!catalogItem) {
                    return { valid: false, error: `Sabor "${fid}" não foi encontrado no cardápio.` };
                }

                if (catalogItem.available === false || catalogItem.active === false) {
                    return { valid: false, error: `O sabor "${catalogItem.name || fid}" está indisponível no momento.` };
                }

                // Preserva o preço específico do sabor, caso já venha resolvido no objeto ou no catálogo
                let priceVal = 0;
                if (typeof item === 'object' && typeof item.price === 'number') {
                    priceVal = item.price;
                } else if (typeof catalogItem.price === 'number') {
                    priceVal = catalogItem.price;
                }

                resolvedFlavors.push({
                    id: catalogItem.id || fid,
                    name: catalogItem.name || fid,
                    description: catalogItem.description || '',
                    category: catalogItem.category || 'salgadas',
                    categoryType: catalogItem.categoryType || 'tradicional',
                    image: catalogItem.image || '',
                    badge: catalogItem.badge || '',
                    price: CurrencyUtils.roundMoney(priceVal)
                });
            }

            return {
                valid: true,
                flavors: resolvedFlavors,
                flavorCount: resolvedFlavors.length
            };
        },

        /**
         * Determina se um sabor é Premium, Especial ou Tradicional
         */
        getFlavorCategoryType: function (flavor) {
            if (!flavor) return 'tradicional';
            if (typeof flavor === 'string') {
                const fid = flavor.toLowerCase();
                if (fid.startsWith('prem_') || fid.includes('premium')) return 'premium';
                if (fid.startsWith('esp_trad_')) return 'tradicional';
                if (fid.startsWith('esp_') || fid.includes('especial')) return 'especial';
                return 'tradicional';
            }
            const explicitType = (flavor.categoryType || flavor.priceTier || '').toLowerCase();
            if (explicitType === 'premium' || explicitType.includes('prem')) return 'premium';
            if (explicitType === 'tradicional') return 'tradicional';
            if (explicitType === 'especial') return 'especial';

            const fid = String(flavor.id || '').toLowerCase();
            const cat = (flavor.category || flavor.badge || flavor.classification || '').toLowerCase();
            if (fid.startsWith('prem_') || cat.includes('prem')) {
                return 'premium';
            }
            if (fid.startsWith('esp_trad_')) {
                return 'tradicional';
            }
            if (cat.includes('esp') || fid.startsWith('esp_')) {
                return 'especial';
            }
            return 'tradicional';
        },

        /**
         * Calcula o preço base da composição da pizza com base na configuração centralizada
         * @param {string|object} sizeInput - 'media' ou 'grande' (ou objeto de tamanho)
         * @param {array} flavors - Array de sabores selecionados
         * @param {object} pizzaPrices - Configuração centralizada { tradicional: {...}, especial: {...}, premium: {...}, rule?: 'HIGHEST' }
         * @param {string} pricingRuleOverride - 'HIGHEST' ou 'AVERAGE' opcional
         * @returns {object} { basePrice: number, ruleUsed: string, composition: string, details: object }
         */
        calculatePizzaPrice: function (sizeInput, flavors, pizzaPrices, pricingRuleOverride, defaultCategoryType) {
            let sizeKey = 'grande';
            if (typeof sizeInput === 'string') {
                sizeKey = sizeInput.toLowerCase().includes('media') ? 'media' : 'grande';
            } else if (sizeInput && typeof sizeInput === 'object') {
                const sid = (sizeInput.id || sizeInput.name || '').toLowerCase();
                sizeKey = sid.includes('media') ? 'media' : 'grande';
            }

            const flavorList = Array.isArray(flavors) ? flavors.filter(Boolean) : [];
            const count = Math.min(3, Math.max(1, flavorList.length || 1));

            // Preços padrão vigentes na Fina Massa Pizzaria (conforme cardápio oficial)
            const defaultPrices = {
                media: {
                    tradicional: { 1: 65.00, 2: 65.00 },
                    especial: { 1: 75.00, 2: 75.00 },
                    premium: { 1: 95.00, 2: 95.00 }
                },
                grande: {
                    tradicional: { 1: 80.00, 2: 80.00, 3: 80.00 },
                    especial: { 1: 90.00, 2: 90.00, 3: 90.00 },
                    premium: { 1: 105.00, 2: 105.00, 3: 105.00 }
                },
                tradicional: {
                    media_1: 65.00,
                    media_2: 65.00,
                    grande_1: 80.00,
                    grande_2: 80.00,
                    grande_3: 80.00
                },
                especial: {
                    media_1: 75.00,
                    media_2: 75.00,
                    grande_1: 90.00,
                    grande_2: 90.00,
                    grande_3: 90.00
                },
                premium: {
                    media_1: 95.00,
                    media_2: 95.00,
                    grande_1: 105.00,
                    grande_2: 105.00,
                    grande_3: 105.00
                },
                rule: 'HIGHEST'
            };

            const activePrices = (pizzaPrices && (pizzaPrices.tradicional || pizzaPrices.especial || pizzaPrices.premium || pizzaPrices.media || pizzaPrices.grande)) ? pizzaPrices : defaultPrices;
            const rule = (pricingRuleOverride || activePrices.pricing_rule || activePrices.rule || this.PRICING_RULES.HIGHEST).toUpperCase();

            // Suporta formatos flexíveis:
            // Formato 1: { tradicional: { media_1: 65, ... }, especial: { ... }, premium: { ... }, rule: '...' }
            // Formato 2: { media: { tradicional: { 1: 65, ... }, especial: { ... }, premium: { ... } }, grande: { ... }, pricing_rule: '...' }
            const priceLookupKey = `${sizeKey}_${count}`;
            let priceTrad = undefined;
            let priceEsp = undefined;
            let pricePrem = undefined;

            if (pizzaPrices && pizzaPrices.media && pizzaPrices.grande) {
                const sizeObj = pizzaPrices[sizeKey] || {};
                const tradSize = sizeObj.tradicional || {};
                const espSize = sizeObj.especial || {};
                const premSize = sizeObj.premium || {};
                priceTrad = tradSize[count] ?? tradSize[String(count)] ?? (typeof tradSize === 'number' ? tradSize : undefined);
                priceEsp = espSize[count] ?? espSize[String(count)] ?? (typeof espSize === 'number' ? espSize : undefined);
                pricePrem = premSize[count] ?? premSize[String(count)] ?? (typeof premSize === 'number' ? premSize : undefined);
            }

            if (priceTrad === undefined) {
                const tradConfig = (pizzaPrices?.tradicional && typeof pizzaPrices.tradicional === 'object') ? pizzaPrices.tradicional : defaultPrices.tradicional;
                priceTrad = tradConfig[priceLookupKey] ?? tradConfig[`${sizeKey}_1`] ?? (sizeKey === 'media' ? 65.00 : 80.00);
            }
            if (priceEsp === undefined) {
                const espConfig = (pizzaPrices?.especial && typeof pizzaPrices.especial === 'object') ? pizzaPrices.especial : defaultPrices.especial;
                priceEsp = espConfig[priceLookupKey] ?? espConfig[`${sizeKey}_1`] ?? (sizeKey === 'media' ? 75.00 : 90.00);
            }
            if (pricePrem === undefined) {
                const premConfig = (pizzaPrices?.premium && typeof pizzaPrices.premium === 'object') ? pizzaPrices.premium : defaultPrices.premium;
                pricePrem = premConfig[priceLookupKey] ?? premConfig[`${sizeKey}_1`] ?? (sizeKey === 'media' ? 95.00 : 105.00);
            }

            priceTrad = CurrencyUtils.roundMoney(priceTrad);
            priceEsp = CurrencyUtils.roundMoney(priceEsp);
            pricePrem = CurrencyUtils.roundMoney(pricePrem);

            const priceForTier = (t) => (t === 'premium' ? pricePrem : (t === 'especial' ? priceEsp : priceTrad));

            if (flavorList.length === 0) {
                const isDefaultPrem = (defaultCategoryType === 'premium') || (typeof sizeInput === 'string' && sizeInput.toLowerCase().includes('prem'));
                const isDefaultEsp = (defaultCategoryType === 'especial') || (typeof sizeInput === 'string' && sizeInput.toLowerCase().includes('esp'));
                const initialPrice = isDefaultPrem ? pricePrem : (isDefaultEsp ? priceEsp : priceTrad);
                const comp = isDefaultPrem ? 'premium' : (isDefaultEsp ? 'especial' : 'tradicional');
                return {
                    price: initialPrice,
                    basePrice: initialPrice,
                    ruleUsed: rule,
                    composition: comp,
                    details: { sizeKey, count, priceTrad, priceEsp, pricePrem, flavorTypes: [] }
                };
            }

            const flavorTypes = flavorList.map(f => this.getFlavorCategoryType(f));
            const allTradicional = flavorTypes.every(t => t === 'tradicional');
            const allEspecial = flavorTypes.every(t => t === 'especial');
            const allPremium = flavorTypes.every(t => t === 'premium');
            const tierPrices = flavorTypes.map(priceForTier);

            let basePrice = priceTrad;
            let composition = 'tradicional';

            if (allTradicional) {
                basePrice = priceTrad;
                composition = 'tradicional';
            } else if (allEspecial) {
                basePrice = priceEsp;
                composition = 'especial';
            } else if (allPremium) {
                basePrice = pricePrem;
                composition = 'premium';
            } else {
                // Combinação Mista (Tradicional / Especial / Premium)
                composition = flavorTypes.includes('premium') ? 'mista_premium' : 'mista';
                if (rule === this.PRICING_RULES.AVERAGE) {
                    const sum = tierPrices.reduce((acc, p) => acc + p, 0);
                    basePrice = CurrencyUtils.roundMoney(sum / tierPrices.length);
                } else {
                    // Padrão HIGHEST (Considera-se o sabor mais caro como valor final da pizza!)
                    basePrice = Math.max(...tierPrices);
                }
            }

            const finalPrice = CurrencyUtils.roundMoney(basePrice);

            return {
                price: finalPrice,
                basePrice: finalPrice,
                ruleUsed: rule,
                composition: composition,
                details: {
                    sizeKey,
                    count,
                    priceTrad,
                    priceEsp,
                    pricePrem,
                    flavorTypes
                }
            };
        },

        /**
         * 3. Regra de Precificação dos Sabores (1 Sabor ou Meio a Meio)
         * @param {array} flavors - Array de sabores resolvidos com preço
         * @param {string} pricingRule - 'HIGHEST' ou 'AVERAGE'
         * @returns {object} { flavorsPrice: number, ruleUsed: string, individualPrices: array }
         */
        calculateFlavorPrice: function (flavors, pricingRule) {
            if (!Array.isArray(flavors) || flavors.length === 0) {
                return { flavorsPrice: 0.00, ruleUsed: this.PRICING_RULES.HIGHEST, individualPrices: [] };
            }

            const prices = flavors.map(f => CurrencyUtils.roundMoney(f.price || 0));
            const rule = (pricingRule || this.PRICING_RULES.HIGHEST).toUpperCase();

            let finalFlavorPrice = 0.00;

            if (flavors.length === 1) {
                finalFlavorPrice = prices[0];
            } else if (rule === this.PRICING_RULES.AVERAGE) {
                const sum = prices.reduce((acc, p) => acc + p, 0);
                finalFlavorPrice = CurrencyUtils.roundMoney(sum / prices.length);
            } else {
                // Padrão HIGHEST (Maior Preço)
                finalFlavorPrice = Math.max(...prices);
            }

            return {
                flavorsPrice: CurrencyUtils.roundMoney(finalFlavorPrice),
                ruleUsed: rule === this.PRICING_RULES.AVERAGE ? this.PRICING_RULES.AVERAGE : this.PRICING_RULES.HIGHEST,
                individualPrices: prices
            };
        },

        /**
         * 4. Validação de Borda Recheada
         * @param {string|object} borderInput - Identificador da borda ou objeto
         * @param {object|array} catalogBorders - Catálogo de bordas disponíveis
         * @returns {object} { valid: boolean, border?: object, error?: string }
         */
        validateBorder: function (borderInput, catalogBorders) {
            // Aceita ausência de borda ou borda tradicional
            if (!borderInput || borderInput === 'sem-borda' || (typeof borderInput === 'object' && borderInput.id === 'sem-borda')) {
                return {
                    valid: true,
                    border: {
                        id: 'sem-borda',
                        name: 'Massa Tradicional (Sem Borda)',
                        price: 0.00
                    }
                };
            }

            const borderId = typeof borderInput === 'string' ? borderInput.trim() : (borderInput.id || '').trim();
            if (!borderId) {
                return {
                    valid: true,
                    border: { id: 'sem-borda', name: 'Massa Tradicional (Sem Borda)', price: 0.00 }
                };
            }

            let found = null;
            if (Array.isArray(catalogBorders)) {
                found = catalogBorders.find(b => b && b.id === borderId);
            } else if (catalogBorders && typeof catalogBorders === 'object') {
                found = catalogBorders[borderId] || Object.values(catalogBorders).find(b => b && b.id === borderId);
            }

            if (!found) {
                return { valid: false, error: `Borda "${borderId}" não foi encontrada no cardápio.` };
            }

            if (found.available === false || found.active === false) {
                return { valid: false, error: `A borda "${found.name || borderId}" está indisponível no momento.` };
            }

            const borderPrice = CurrencyUtils.roundMoney(found.price || 0);

            return {
                valid: true,
                border: {
                    id: found.id || borderId,
                    name: found.name || borderId,
                    price: borderPrice
                }
            };
        },

        /**
         * 5. Validação de Adicionais / Extras
         * @param {array} extrasInput - Array de adicionais selecionados
         * @param {object|array} catalogExtras - Catálogo de adicionais do restaurante
         * @returns {object} { valid: boolean, extras: array, extrasPrice: number, error?: string }
         */
        validateExtras: function (extrasInput, catalogExtras) {
            if (!extrasInput || !Array.isArray(extrasInput) || extrasInput.length === 0) {
                return { valid: true, extras: [], extrasPrice: 0.00 };
            }

            let extrasMap = {};
            if (Array.isArray(catalogExtras)) {
                catalogExtras.forEach(e => {
                    if (e && e.id) extrasMap[e.id] = e;
                });
            } else if (catalogExtras && typeof catalogExtras === 'object') {
                extrasMap = catalogExtras;
            }

            const normalizedExtras = [];
            let totalExtrasPrice = 0.00;

            for (let i = 0; i < extrasInput.length; i++) {
                const item = extrasInput[i];
                const eid = typeof item === 'string' ? item.trim() : (item && (item.id || item.key) ? (item.id || item.key).trim() : '');

                if (!eid) continue;

                // Se houver catálogo fornecido, valida disponibilidade e preço
                let extraData = extrasMap[eid];
                if (!extraData && typeof item === 'object') {
                    extraData = item;
                }

                if (!extraData) {
                    return { valid: false, error: `Adicional "${eid}" não foi encontrado no cardápio.` };
                }

                if (extraData.available === false || extraData.active === false) {
                    return { valid: false, error: `O adicional "${extraData.name || eid}" está indisponível.` };
                }

                const qty = parseInt(item.quantity || extraData.quantity || 1, 10);
                const safeQty = !isNaN(qty) && qty > 0 ? qty : 1;
                const price = CurrencyUtils.roundMoney(extraData.price || 0);
                const subtotal = CurrencyUtils.roundMoney(price * safeQty);

                totalExtrasPrice = CurrencyUtils.roundMoney(totalExtrasPrice + subtotal);

                normalizedExtras.push({
                    id: extraData.id || eid,
                    name: extraData.name || eid,
                    price: price,
                    quantity: safeQty,
                    totalPrice: subtotal
                });
            }

            return {
                valid: true,
                extras: normalizedExtras,
                extrasPrice: totalExtrasPrice
            };
        },

        /**
         * 6. Cálculo do Preço Total com Precisão Segura
         * @param {object} params - { flavorsPrice, borderPrice, extrasPrice, quantity }
         * @returns {object} { valid: boolean, pricing?: object, error?: string }
         */
        calculateTotal: function (params) {
            const flavorsPrice = CurrencyUtils.roundMoney(params.flavorsPrice || 0);
            const borderPrice = CurrencyUtils.roundMoney(params.borderPrice || 0);
            const extrasPrice = CurrencyUtils.roundMoney(params.extrasPrice || 0);

            if (flavorsPrice < 0 || borderPrice < 0 || extrasPrice < 0) {
                return { valid: false, error: 'Valores monetários não podem ser negativos.' };
            }

            const rawQty = parseInt(params.quantity, 10);
            const quantity = !isNaN(rawQty) && rawQty > 0 ? rawQty : 1;

            if (quantity <= 0) {
                return { valid: false, error: 'A quantidade de pizzas deve ser de no mínimo 1.' };
            }

            const unitPrice = CurrencyUtils.roundMoney(flavorsPrice + borderPrice + extrasPrice);
            const totalPrice = CurrencyUtils.roundMoney(unitPrice * quantity);

            return {
                valid: true,
                pricing: {
                    flavorsPrice: flavorsPrice,
                    borderPrice: borderPrice,
                    extrasPrice: extrasPrice,
                    unitPrice: unitPrice,
                    quantity: quantity,
                    totalPrice: totalPrice,
                    formattedUnitPrice: CurrencyUtils.formatBRL(unitPrice),
                    formattedTotalPrice: CurrencyUtils.formatBRL(totalPrice)
                }
            };
        },

        /**
         * 7. Construtor Principal do Item de Pizza
         * Recebe uma configuração selecionada e o catálogo, e devolve o item normalizado.
         * 
         * @param {object} config - { size, flavors, border, extras, notes, quantity, cartItemId, pricingRule }
         * @param {object} catalogs - { sizes, flavors, borders, extras, priceMatrix }
         * @returns {object} { success: boolean, item?: object, error?: string }
         */
        buildPizzaItem: function (config, catalogs) {
            if (!config || typeof config !== 'object') {
                return { success: false, error: 'ConfiguraÃ§Ã£o da pizza nÃ£o foi informada.' };
            }

            const activeCatalogs = catalogs || {
                sizes: config.catalogSizes || config.sizes,
                flavors: config.catalogFlavors || config.flavorsCatalog || config.flavors,
                borders: config.catalogBorders || config.borders,
                extras: config.catalogExtras || config.extras,
                priceMatrix: config.priceMatrix
            };

            const sizeInput = config.size || config.sizeId;
            const flavorsInput = config.flavors || config.flavorIds;
            const borderInput = config.border || config.borderId;
            const extrasInput = config.extras || config.extraIds || [];
            const pricingRule = config.pricingRule || this.PRICING_RULES.HIGHEST;

            // 1. Valida tamanho
            const sizeRes = this.validateSize(sizeInput, activeCatalogs.sizes);
            if (!sizeRes.valid) return { success: false, error: sizeRes.error };
            const size = sizeRes.size;

            // 2. Resolve preÃ§os dos sabores a partir da matriz de preÃ§os, se fornecida
            let flavorsToValidate = flavorsInput;
            if (Array.isArray(flavorsToValidate) && activeCatalogs.priceMatrix) {
                const matrixForSize = activeCatalogs.priceMatrix[size.id] || {};
                flavorsToValidate = flavorsToValidate.map(f => {
                    if (typeof f === 'string') {
                        const catalogItem = (activeCatalogs.flavors && activeCatalogs.flavors[f]) || (Array.isArray(activeCatalogs.flavors) && activeCatalogs.flavors.find(x => x.id === f)) || {};
                        const catType = catalogItem.categoryType || 'tradicional';
                        const resolvedPrice = matrixForSize[catType] || catalogItem.price || 0;
                        return { id: f, price: resolvedPrice };
                    } else if (typeof f === 'object' && f.id) {
                        const catType = f.categoryType || 'tradicional';
                        const resolvedPrice = matrixForSize[catType] || f.price || 0;
                        return Object.assign({}, f, { price: resolvedPrice });
                    }
                    return f;
                });
            }

            // 3. Valida sabores
            const flavorsRes = this.validateFlavors(flavorsToValidate, activeCatalogs.flavors, size);
            if (!flavorsRes.valid) return { success: false, error: flavorsRes.error };
            const flavors = flavorsRes.flavors;

            // Normaliza frações e descrições dos sabores
            const fracStr = flavors.length === 2 ? '1/2' : (flavors.length === 3 ? '1/3' : '1/1');
            flavors.forEach(f => {
                if (!f.fraction || f.fraction === '1/1') {
                    f.fraction = fracStr;
                }
                f.ingredients = f.ingredients || f.description || '';
                f.description = f.description || f.ingredients || '';
                f.categoryType = f.categoryType || this.getFlavorCategoryType(f);
            });

            // 4. Calcula preço dos sabores utilizando a matriz centralizada
            const activePizzaPrices = activeCatalogs.pizzaPrices || config.pizzaPrices || (typeof window !== 'undefined' && window.menuData && (window.menuData.pizza_prices || window.menuData.pizza_config?.pizza_prices)) || null;
            const pizzaPriceCalc = this.calculatePizzaPrice(size, flavors, activePizzaPrices, pricingRule);
            const flavorsPrice = pizzaPriceCalc.basePrice;

            // 5. Valida borda
            const borderRes = this.validateBorder(borderInput, activeCatalogs.borders);
            if (!borderRes.valid) return { success: false, error: borderRes.error };
            const border = borderRes.border;

            // 6. Valida adicionais
            const extrasRes = this.validateExtras(extrasInput, activeCatalogs.extras);
            if (!extrasRes.valid) return { success: false, error: extrasRes.error };
            const extras = extrasRes.extras;

            // 7. Calcula totais monetários
            const totalRes = this.calculateTotal({
                flavorsPrice: flavorsPrice,
                borderPrice: border.price,
                extrasPrice: extrasRes.extrasPrice,
                quantity: config.quantity || 1
            });
            if (!totalRes.valid) return { success: false, error: totalRes.error };
            const pricing = totalRes.pricing;

            // 8. Formatação do nome descritivo do item
            let displayName = `Pizza ${size.name}`;
            if (flavors.length === 1) {
                displayName += ` (${flavors[0].name})`;
            } else if (flavors.length === 2) {
                displayName += ` (½ ${flavors[0].name} / ½ ${flavors[1].name})`;
            } else if (flavors.length === 3) {
                displayName += ` (⅓ ${flavors[0].name} / ⅓ ${flavors[1].name} / ⅓ ${flavors[2].name})`;
            } else {
                displayName += ` (${flavors.map(f => f.name).join(' / ')})`;
            }

            // Formatação do nome descritivo da borda
            let displayBorderName = border.name;
            if (border.price > 0 && !displayBorderName.includes('+')) {
                displayBorderName += ` (+ ${CurrencyUtils.formatBRL(border.price)})`;
            }

            const cartItemId = config.cartItemId || ('pizza_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6));

            // Retorna objeto 100% compatÃ­vel com Carrinho atual e Painel Administrativo
            const pizzaItem = {
                type: 'pizza',
                cartItemId: cartItemId,
                id: `pizza_${size.id}`,
                name: displayName,
                category: 'pizzas',
                size: size.id,
                sizeName: size.name,
                slices: size.slices,
                maxFlavors: size.maxFlavors,
                flavorCount: flavors.length,
                flavorIds: flavors.map(f => f.id),
                flavorNames: flavors.map(f => f.name),
                flavors: flavors,
                border: {
                    id: border.id,
                    name: border.name,
                    price: border.price
                },
                borderId: border.id,
                borderName: displayBorderName,
                borderPrice: border.price,
                extras: extras,
                adicionais: extras.map(e => ({ name: e.name, price: e.price })), // Compatibilidade legada
                notes: (config.notes || '').trim(),
                quantity: pricing.quantity,
                basePrice: pricing.flavorsPrice,
                singlePrice: pricing.unitPrice,
                totalPrice: pricing.totalPrice,
                pricingRule: flavorsPriceRes.ruleUsed,
                pricingRuleUsed: flavorsPriceRes.ruleUsed,
                pricing: pricing
            };

            return {
                success: true,
                item: pizzaItem
            };
        },

        normalizePizzaConfiguration: function (item) {
            if (!item || typeof item !== 'object') return null;

            const singlePrice = CurrencyUtils.roundMoney(item.singlePrice || item.price || 0);
            const qty = Math.max(1, parseInt(item.quantity, 10) || 1);
            const totalPrice = CurrencyUtils.roundMoney(item.totalPrice || (singlePrice * qty));

            return {
                type: 'pizza',
                cartItemId: item.cartItemId || ('pizza_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4)),
                id: item.id || 'pizza_custom',
                name: item.name || 'Pizza Personalizada',
                category: 'pizzas',
                size: item.size || 'grande',
                sizeName: item.sizeName || 'Grande',
                slices: item.slices || 8,
                flavorCount: Array.isArray(item.flavorNames) ? item.flavorNames.length : 1,
                flavorIds: Array.isArray(item.flavorIds) ? item.flavorIds : [],
                flavorNames: Array.isArray(item.flavorNames) ? item.flavorNames : [item.name || 'Sabor'],
                border: item.border || 'sem-borda',
                borderName: item.borderName || 'Tradicional',
                borderPrice: CurrencyUtils.roundMoney(item.borderPrice || 0),
                extras: Array.isArray(item.extras) ? item.extras : [],
                adicionais: Array.isArray(item.adicionais) ? item.adicionais : [],
                notes: (item.notes || '').trim(),
                quantity: qty,
                singlePrice: singlePrice,
                basePrice: CurrencyUtils.roundMoney(item.basePrice || singlePrice),
                totalPrice: totalPrice
            };
        },

        /**
         * 8. Validação de Grupos de Opções Genéricos
         * @param {object} product - Produto com optionGroups
         * @param {object} userSelections - Mapa de seleções por grupo { [groupId]: [selectedOptions] }
         * @returns {object} { valid: boolean, error?: string, groupId?: string }
         */
        validateOptionGroups: function (product, userSelections) {
            if (!product) return { valid: false, error: 'Produto não informado.' };
            const groups = product.optionGroups || [];
            const selections = userSelections || {};

            for (let i = 0; i < groups.length; i++) {
                const group = groups[i];
                const selected = selections[group.id] || [];
                const count = Array.isArray(selected) ? selected.length : (selected ? 1 : 0);

                const min = typeof group.minSelections === 'number' ? group.minSelections : (group.min !== undefined ? group.min : (group.required ? 1 : 0));
                const max = typeof group.maxSelections === 'number' ? group.maxSelections : (group.max !== undefined ? group.max : 999);

                if (group.required && count === 0) {
                    const titleLower = (group.title || group.name || '').toLowerCase();
                    if (titleLower.includes('preferência') || titleLower.includes('preferencia') || titleLower.includes('borda') || group.type === 'crust') {
                        return { valid: false, error: 'Escolha a sua preferência.', groupId: group.id };
                    }
                    if (titleLower.includes('segundo sabor') || group.id === 'flavor_2' || group.id === 'sabor_2') {
                        return { valid: false, error: 'Escolha o segundo sabor.', groupId: group.id };
                    }
                    if (titleLower.includes('terceiro sabor') || group.id === 'flavor_3' || group.id === 'sabor_3') {
                        return { valid: false, error: 'Escolha o terceiro sabor.', groupId: group.id };
                    }
                    if (titleLower.includes('um sabor') || titleLower.includes('primeiro sabor') || group.id === 'flavor_1' || group.id === 'sabor_1' || group.type === 'flavor') {
                        return { valid: false, error: 'Escolha o primeiro sabor.', groupId: group.id };
                    }
                    return { valid: false, error: `Selecione: ${group.title || group.name}.`, groupId: group.id };
                }

                if (count < min) {
                    const titleLower = (group.title || group.name || '').toLowerCase();
                    if (titleLower.includes('preferência') || titleLower.includes('preferencia') || titleLower.includes('borda') || group.type === 'crust') {
                        return { valid: false, error: 'Escolha a sua preferência.', groupId: group.id };
                    }
                    if (titleLower.includes('segundo sabor') || group.id === 'flavor_2' || group.id === 'sabor_2') {
                        return { valid: false, error: 'Escolha o segundo sabor.', groupId: group.id };
                    }
                    if (titleLower.includes('terceiro sabor') || group.id === 'flavor_3' || group.id === 'sabor_3') {
                        return { valid: false, error: 'Escolha o terceiro sabor.', groupId: group.id };
                    }
                    if (titleLower.includes('um sabor') || titleLower.includes('primeiro sabor') || group.id === 'flavor_1' || group.id === 'sabor_1' || group.type === 'flavor') {
                        return { valid: false, error: 'Escolha o primeiro sabor.', groupId: group.id };
                    }
                    return { valid: false, error: `Selecione no mínimo ${min} opção(ões) em: ${group.title || group.name}.`, groupId: group.id };
                }

                if (count > max) {
                    return { valid: false, error: `Você pode escolher no máximo ${max} opção(ões) em: ${group.title || group.name}.`, groupId: group.id };
                }
            }

            return { valid: true };
        },

        /**
         * 9. Construtor de Itens Configuráveis com Grupos de Opções
         * Suporta 'fixed', 'base_plus_options' e 'options_sum'
         * @param {object} product - Definição do produto
         * @param {object} userSelections - { [groupId]: [selectedOptions] } ou { [groupId]: optionObject }
         * @param {string} comment - Comentário do cliente (até 140 caracteres)
         * @param {number} quantity - Quantidade
         * @returns {object} { success: boolean, item?: object, error?: string }
         */
        buildConfiguredItem: function (product, userSelections, comment, quantity) {
            if (!product || typeof product !== 'object') {
                return { success: false, error: 'Produto não informado.' };
            }

            const selectionsMap = {};
            if (userSelections && typeof userSelections === 'object') {
                Object.keys(userSelections).forEach(gId => {
                    const sel = userSelections[gId];
                    if (Array.isArray(sel)) {
                        selectionsMap[gId] = sel.filter(Boolean);
                    } else if (sel) {
                        selectionsMap[gId] = [sel];
                    } else {
                        selectionsMap[gId] = [];
                    }
                });
            }

            const valRes = this.validateOptionGroups(product, selectionsMap);
            if (!valRes.valid) {
                return { success: false, error: valRes.error, groupId: valRes.groupId };
            }

            const rawQty = parseInt(quantity, 10);
            const qty = !isNaN(rawQty) && rawQty > 0 ? rawQty : 1;
            const pricingMode = product.pricingMode || (product.optionGroups && product.optionGroups.length > 0 ? 'base_plus_options' : 'fixed');
            const basePrice = CurrencyUtils.roundMoney(product.basePrice !== undefined ? product.basePrice : (product.price || 0));

            const allSelectedOptions = [];
            const flavors = [];
            let crust = null;

            const groups = product.optionGroups || [];
            let optionsSum = 0.00;

            groups.forEach(group => {
                const groupSelected = selectionsMap[group.id] || [];
                groupSelected.forEach(opt => {
                    const optPrice = CurrencyUtils.roundMoney(opt.price || 0);
                    optionsSum = CurrencyUtils.roundMoney(optionsSum + optPrice);

                    const optRecord = {
                        groupId: group.id,
                        groupTitle: group.title || group.name || '',
                        id: opt.id,
                        name: opt.name,
                        price: optPrice,
                        fraction: opt.fraction || group.fraction || null,
                        ingredients: opt.ingredients || opt.description || ''
                    };
                    allSelectedOptions.push(optRecord);

                    const titleLower = (group.title || group.name || '').toLowerCase();
                    const isCrust = group.id === 'crust' || group.type === 'crust' || titleLower.includes('preferência') || titleLower.includes('preferencia') || titleLower.includes('borda');
                    if (isCrust) {
                        crust = {
                            id: opt.id,
                            name: opt.name,
                            price: optPrice
                        };
                    }

                    const isFlavor = group.type === 'flavor' || group.id.startsWith('flavor') || group.id.startsWith('sabor') || titleLower.includes('sabor');
                    if (isFlavor) {
                        flavors.push({
                            id: opt.id,
                            name: opt.name,
                            fraction: opt.fraction || group.fraction || '1/1',
                            price: optPrice,
                            description: opt.description || opt.ingredients || '',
                            ingredients: opt.ingredients || opt.description || '',
                            categoryType: PizzaEngine.getFlavorCategoryType(opt)
                        });
                    }
                });
            });

            const isPizza = product.type === 'pizza' || (product.category && product.category.includes('pizza')) || (product.slices && product.slices > 0) || (product.id && String(product.id).startsWith('pizza_'));

            if (!crust && isPizza) {
                crust = {
                    id: 'borda_tradicional',
                    name: 'Massa Tradicional + Borda Tradicional',
                    price: 0.00
                };
            }

            let unitPrice = 0.00;
            let finalBasePrice = basePrice;
            let pizzaCalc = null;
            let sizeKey = 'grande';
            let sizeName = product.name || 'Grande';
            let slices = product.slices || 8;

            if (isPizza) {
                sizeKey = (String(product.size || '').toLowerCase().includes('media') || (product.name && (product.name.toLowerCase().includes('média') || product.name.toLowerCase().includes('media'))) || (product.id && String(product.id).toLowerCase().includes('media'))) ? 'media' : 'grande';
                sizeName = sizeKey === 'media' ? 'Média' : 'Grande';
                slices = product.slices || (sizeKey === 'grande' ? 12 : 8);

                // Normaliza frações e descrições dos sabores
                const fracStr = flavors.length === 2 ? '1/2' : (flavors.length === 3 ? '1/3' : '1/1');
                flavors.forEach(f => {
                    if (!f.fraction || f.fraction === '1/1') {
                        f.fraction = fracStr;
                    }
                    f.description = f.description || f.ingredients || '';
                    f.ingredients = f.ingredients || f.description || '';
                    f.categoryType = f.categoryType || PizzaEngine.getFlavorCategoryType(f);
                });

                const activePizzaPrices = product.pizzaPrices || (typeof window !== 'undefined' && window.menuData && (window.menuData.pizza_prices || window.menuData.pizza_config?.pizza_prices)) || (typeof global !== 'undefined' && global.menuData && (global.menuData.pizza_prices || global.menuData.pizza_config?.pizza_prices)) || null;
                const isEspProduct = (product.category === 'pizzas_especiais') || (product.categoryName && product.categoryName.toLowerCase().includes('especial')) || (product.id && String(product.id).includes('esp'));
                pizzaCalc = PizzaEngine.calculatePizzaPrice(sizeKey, flavors, activePizzaPrices, product.pricingRule, isEspProduct ? 'especial' : 'tradicional');
                finalBasePrice = pizzaCalc.basePrice;

                const crustPrice = crust ? CurrencyUtils.roundMoney(crust.price || 0) : 0.00;
                const nonCrustExtrasPrice = allSelectedOptions
                    .filter(o => o.groupId !== 'crust' && !o.groupTitle.toLowerCase().includes('preferência') && !o.groupTitle.toLowerCase().includes('preferencia') && !o.groupTitle.toLowerCase().includes('borda') && !o.groupTitle.toLowerCase().includes('sabor') && o.groupId !== 'flavor_1' && o.groupId !== 'flavor_2' && o.groupId !== 'flavor_3')
                    .reduce((sum, o) => sum + CurrencyUtils.roundMoney(o.price || 0), 0);

                unitPrice = CurrencyUtils.roundMoney(finalBasePrice + crustPrice + nonCrustExtrasPrice);
            } else {
                if (pricingMode === 'fixed') {
                    unitPrice = basePrice;
                } else if (pricingMode === 'options_sum') {
                    unitPrice = CurrencyUtils.roundMoney(optionsSum);
                } else if (pricingMode === 'base_plus_options') {
                    unitPrice = CurrencyUtils.roundMoney(basePrice + optionsSum);
                } else {
                    unitPrice = CurrencyUtils.roundMoney(basePrice + optionsSum);
                }
            }

            const totalPrice = CurrencyUtils.roundMoney(unitPrice * qty);
            const cleanComment = (comment || '').toString().trim().slice(0, 140);

            const flavorDisplayNames = flavors.map(f => {
                if (f.fraction && f.fraction !== '1/1' && f.fraction !== '1') {
                    return `${f.fraction} ${f.name}`;
                }
                return f.name;
            });

            const cartItemId = 'cfg_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);

            const item = {
                id: cartItemId,
                cartItemId: cartItemId,
                productId: product.id,
                name: (product && product.name) ? product.name : (isPizza && sizeName ? `Pizza ${sizeName}` : (product.name || 'Produto')),
                category: product.category,
                categoryName: product.categoryName || product.category,
                type: isPizza ? 'pizza' : 'product',
                quantity: qty,
                unitPrice: unitPrice,
                singlePrice: unitPrice,
                basePrice: finalBasePrice,
                totalPrice: totalPrice,
                pricingMode: isPizza ? 'pizza_matrix' : pricingMode,
                selections: allSelectedOptions,
                comment: cleanComment,
                notes: cleanComment,
                pizza: isPizza ? {
                    size: sizeKey,
                    sizeName: sizeName,
                    slices: slices,
                    totalSlices: slices,
                    flavorCount: flavors.length,
                    flavors: flavors,
                    crust: crust,
                    border: crust,
                    basePrice: finalBasePrice,
                    unitPrice: unitPrice,
                    totalPrice: totalPrice,
                    composition: pizzaCalc ? pizzaCalc.composition : 'tradicional',
                    pricingRule: pizzaCalc ? pizzaCalc.ruleUsed : 'HIGHEST'
                } : null,
                size: isPizza ? sizeKey : null,
                sizeName: isPizza ? sizeName : null,
                slices: isPizza ? slices : null,
                flavorCount: flavors.length,
                flavorNames: flavorDisplayNames,
                flavorIds: flavors.map(f => f.id),
                flavors: flavors,
                border: crust,
                crust: crust,
                borderName: crust ? crust.name : (isPizza ? 'Massa Tradicional + Borda Tradicional' : ''),
                borderPrice: crust ? CurrencyUtils.roundMoney(crust.price || 0) : 0.00,
                adicionais: allSelectedOptions.filter(o => o.groupId !== 'crust' && !o.groupTitle.toLowerCase().includes('preferência') && !o.groupTitle.toLowerCase().includes('preferencia') && !o.groupTitle.toLowerCase().includes('borda') && !o.groupTitle.toLowerCase().includes('sabor') && o.groupId !== 'flavor_1' && o.groupId !== 'flavor_2' && o.groupId !== 'flavor_3').map(a => ({ name: a.name, price: a.price }))
            };

            return {
                success: true,
                item: item
            };
        },

        CurrencyUtils: CurrencyUtils
    };

    // Exportação Universal (Browser Global ou CommonJS se aplicável)
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = PizzaEngine;
    }
    if (typeof window !== 'undefined') {
        window.PizzaEngine = PizzaEngine;
    } else if (typeof global !== 'undefined') {
        global.PizzaEngine = PizzaEngine;
    }

})(typeof window !== 'undefined' ? window : this);
