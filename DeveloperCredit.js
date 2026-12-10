/**
 * ==============================================================================
 * DeveloperCredit.js — Componente Reutilizável de Assinatura do Desenvolvedor
 * JC Informática
 * ==============================================================================
 * 
 * Permite adicionar uma assinatura sutil, discreta e profissional:
 * "Desenvolvido por JC Informática ↗"
 * em cardápios digitais, checkouts e sistemas Web.
 * 
 * Configurações disponíveis (customizáveis via DeveloperCredit.init()):
 * - developerName: Nome da empresa desenvolvedora (padrão: "JC Informática")
 * - developerUrl: URL do site oficial (padrão: "https://www.jcinformatica.net.br")
 * - showDeveloperCredit: Habilita ou desabilita a exibição (padrão: true)
 * - label: Prefixo textual neutro (padrão: "Desenvolvido por")
 * - arrow: Indicador discreto de link externo (padrão: "↗")
 * ==============================================================================
 */

(function (global) {
    'use strict';

    const DEFAULT_CONFIG = {
        developerName: 'JC Informática',
        developerUrl: 'https://www.jcinformatica.net.br',
        showDeveloperCredit: true,
        label: 'Desenvolvido por',
        arrow: '↗',
        target: '_blank',
        rel: 'noopener noreferrer'
    };

    let activeConfig = Object.assign({}, DEFAULT_CONFIG);

    const DeveloperCredit = {
        name: 'DeveloperCredit',
        version: '1.0.0',

        /**
         * Inicializa ou atualiza as configurações do componente.
         * @param {Object} [options]
         * @returns {Object} DeveloperCredit
         */
        init: function (options) {
            if (options && typeof options === 'object') {
                activeConfig = Object.assign({}, activeConfig, options);
            }
            this.autoMount();
            return this;
        },

        /**
         * Retorna a configuração ativa atual.
         * @returns {Object}
         */
        getConfig: function () {
            return Object.assign({}, activeConfig);
        },

        /**
         * Gera a string HTML da assinatura com base na configuração ativa.
         * @param {Object} [overrideOptions] Opções pontuais para sobrescrever
         * @returns {string}
         */
        getHTML: function (overrideOptions) {
            const cfg = Object.assign({}, activeConfig, overrideOptions || {});
            if (!cfg.showDeveloperCredit) {
                return '';
            }

            return `
                <div class="developer-credit" data-component="DeveloperCredit">
                    <span class="developer-credit-text">${cfg.label}</span>
                    <a href="${cfg.developerUrl}" target="${cfg.target}" rel="${cfg.rel}" class="developer-credit-link" title="${cfg.developerName}">
                        <span>${cfg.developerName}</span>
                        <span class="developer-credit-arrow" aria-hidden="true">${cfg.arrow}</span>
                    </a>
                </div>
            `.trim();
        },

        /**
         * Renderiza o componente dentro de um elemento ou seletor informado.
         * @param {HTMLElement|string} target
         * @param {Object} [overrideOptions]
         */
        render: function (target, overrideOptions) {
            const el = typeof target === 'string' ? document.querySelector(target) : target;
            if (!el) return;

            const html = this.getHTML(overrideOptions);
            el.innerHTML = html;
        },

        /**
         * Monta automaticamente o componente em elementos que contenham
         * o atributo [data-developer-credit] ou id="developerCreditCheckout".
         */
        autoMount: function () {
            if (typeof document === 'undefined') return;

            const slots = document.querySelectorAll('[data-developer-credit], #developerCreditCheckout');
            slots.forEach(slot => {
                this.render(slot);
            });
        }
    };

    // Auto-inicialização quando o DOM estiver pronto
    if (typeof document !== 'undefined') {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', function () {
                DeveloperCredit.autoMount();
            });
        } else {
            DeveloperCredit.autoMount();
        }
    }

    // Exportação global e alias DeveloperSignature
    global.DeveloperCredit = DeveloperCredit;
    global.DeveloperSignature = DeveloperCredit;

})(typeof window !== 'undefined' ? window : this);
