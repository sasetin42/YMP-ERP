/**
 * Shared defaults and validation for the branded HTML email shell.
 *
 * The same options are exposed in the client Email Template Studio. Keeping
 * the server sanitizer here prevents arbitrary CSS/HTML from being written to
 * settings/main or injected into outgoing messages.
 */
const EMAIL_TEMPLATE_FONTS = Object.freeze({
    arial: 'Arial, Helvetica, sans-serif',
    georgia: "Georgia, 'Times New Roman', serif",
    tahoma: 'Tahoma, Verdana, sans-serif',
    verdana: 'Verdana, Geneva, sans-serif',
    trebuchet: "'Trebuchet MS', Helvetica, sans-serif",
});

const EMAIL_TEMPLATE_DESIGN_DEFAULTS = Object.freeze({
    headerStyle: 'gradient',
    headerColor: '#0b1f47',
    headerAccentColor: '#123b82',
    buttonColor: '#2563eb',
    headingColor: '#0f172a',
    bodyTextColor: '#334155',
    footerBackgroundColor: '#f8fafc',
    fontFamily: 'arial',
    logoSize: 64,
    headerLabel: 'YAMASHITA ERP',
    showLogo: true,
    showHighlights: true,
    showFooter: true,
});

function normalizeHexColor(value, fallback = '#000000') {
    const raw = String(value || '').trim();
    const candidate = raw.startsWith('#') ? raw : `#${raw}`;
    return /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(candidate) ? candidate.toLowerCase() : fallback;
}

function normalizeEmailTemplateDesign(value) {
    const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    const fontFamily = Object.prototype.hasOwnProperty.call(EMAIL_TEMPLATE_FONTS, source.fontFamily)
        ? source.fontFamily
        : EMAIL_TEMPLATE_DESIGN_DEFAULTS.fontFamily;
    const logoSize = Math.max(40, Math.min(96, Math.round(Number(source.logoSize) || EMAIL_TEMPLATE_DESIGN_DEFAULTS.logoSize)));
    const headerLabel = String(
        source.headerLabel === undefined
            ? EMAIL_TEMPLATE_DESIGN_DEFAULTS.headerLabel
            : source.headerLabel,
    ).trim().slice(0, 60) || EMAIL_TEMPLATE_DESIGN_DEFAULTS.headerLabel;

    return {
        headerStyle: source.headerStyle === 'solid' ? 'solid' : 'gradient',
        headerColor: normalizeHexColor(source.headerColor, EMAIL_TEMPLATE_DESIGN_DEFAULTS.headerColor),
        headerAccentColor: normalizeHexColor(source.headerAccentColor, EMAIL_TEMPLATE_DESIGN_DEFAULTS.headerAccentColor),
        buttonColor: normalizeHexColor(source.buttonColor, EMAIL_TEMPLATE_DESIGN_DEFAULTS.buttonColor),
        headingColor: normalizeHexColor(source.headingColor, EMAIL_TEMPLATE_DESIGN_DEFAULTS.headingColor),
        bodyTextColor: normalizeHexColor(source.bodyTextColor, EMAIL_TEMPLATE_DESIGN_DEFAULTS.bodyTextColor),
        footerBackgroundColor: normalizeHexColor(source.footerBackgroundColor, EMAIL_TEMPLATE_DESIGN_DEFAULTS.footerBackgroundColor),
        fontFamily,
        logoSize,
        headerLabel,
        showLogo: source.showLogo !== false,
        showHighlights: source.showHighlights !== false,
        showFooter: source.showFooter !== false,
    };
}

function darkenHex(value, amount = 0.18) {
    const hex = normalizeHexColor(value, EMAIL_TEMPLATE_DESIGN_DEFAULTS.buttonColor).slice(1);
    const full = hex.length === 3 ? hex.split('').map((char) => `${char}${char}`).join('') : hex;
    const channels = [0, 2, 4].map((index) => Math.max(0, Math.round(parseInt(full.slice(index, index + 2), 16) * (1 - amount))));
    return `#${channels.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
}

module.exports = {
    EMAIL_TEMPLATE_FONTS,
    EMAIL_TEMPLATE_DESIGN_DEFAULTS,
    normalizeHexColor,
    normalizeEmailTemplateDesign,
    darkenHex,
};
