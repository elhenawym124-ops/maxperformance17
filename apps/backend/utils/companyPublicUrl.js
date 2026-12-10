/**
 * بناء روابط عامة على دومين الشركة (Custom Domain) أو الصب-دومين بتاعها
 * (slug.maxp.online) بدل دومين المنصة — عشان روابط العملاء تطلع باسم الشركة.
 */

const DEFAULT_MAIN_DOMAIN = 'maxp.online';

const normalizeHostname = (value) =>
    String(value || '')
        .trim()
        .toLowerCase()
        .replace(/^https?:\/\//, '')
        .replace(/\/.*$/, '')
        .replace(/:\d+$/, '');

const normalizeSlug = (value) =>
    String(value || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-]/g, '');

/** الهوست العام للشركة: الدومين المخصص لو موجود، وإلا الصب-دومين، وإلا دومين المنصة. */
const resolveCompanyPublicHost = ({ slug, customDomain, mainDomain } = {}) => {
    const custom = normalizeHostname(customDomain);
    if (custom) return custom;

    const domain =
        normalizeHostname(mainDomain) ||
        normalizeHostname(process.env.MAIN_DOMAIN) ||
        DEFAULT_MAIN_DOMAIN;

    const cleanSlug = normalizeSlug(slug);
    return cleanSlug ? `${cleanSlug}.${domain}` : domain;
};

const resolveCompanyPublicOrigin = (options = {}) => `https://${resolveCompanyPublicHost(options)}`;

const buildCompanyPublicUrl = ({ path = '/', ...options } = {}) => {
    const normalizedPath = String(path || '/').startsWith('/') ? String(path) : `/${path}`;
    return `${resolveCompanyPublicOrigin(options)}${normalizedPath}`;
};

module.exports = {
    DEFAULT_MAIN_DOMAIN,
    normalizeHostname,
    resolveCompanyPublicHost,
    resolveCompanyPublicOrigin,
    buildCompanyPublicUrl,
};
