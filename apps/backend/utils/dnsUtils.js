const dns = require('dns').promises;

const SERVER_IP = process.env.SERVER_IP || '153.92.223.119';

/** Does the domain open this platform with a valid certificate? Also true behind the owner's own proxy. */
const opensPlatform = async (domain) => {
    try {
        const response = await fetch(`https://${domain}/api/health`, {
            redirect: 'manual',
            signal: AbortSignal.timeout(8000)
        });
        return Boolean((await response.json())?.build);
    } catch {
        return false;
    }
};

/**
 * Check that a custom domain points at this server.
 *
 * A CNAME to maxp.online does not count: that name is behind Cloudflare, which refuses
 * other people's domains, so neither the visitor nor the certificate check gets here.
 *
 * @param {string} domain - e.g. store.com or shop.store.com
 * @returns {Promise<{success: boolean, secure?: boolean, message: string, record?: string}>}
 *   secure: false while the certificate is being issued (customDomainCertificateService.js)
 */
const verifyDomainDNS = async (domain) => {
    const [ipv4, ipv6] = await Promise.all([
        dns.resolve4(domain).catch(() => []),
        dns.resolve6(domain).catch(() => [])
    ]);
    const record = [...ipv4, ...ipv6].join(', ') || undefined;

    if (!ipv4.includes(SERVER_IP)) {
        if (await opensPlatform(domain)) {
            return { success: true, secure: true, record, message: 'الدومين متصل وشهادة الأمان مفعّلة.' };
        }
        return {
            success: false,
            record,
            message: ipv4.length
                ? `الدومين موجّه إلى ${ipv4.join(', ')}. المطلوب سجل A بالقيمة ${SERVER_IP}.`
                : `لا يوجد سجل A لهذا الدومين. أضف سجل A بالقيمة ${SERVER_IP}.`
        };
    }
    if (ipv4.length > 1 || ipv6.length) {
        const others = [...ipv4.filter((ip) => ip !== SERVER_IP), ...ipv6].join(', ');
        return { success: false, record, message: `احذف السجلات الأخرى لهذا الدومين (${others})، لأنها توجّه بعض الزوار إلى مكان آخر.` };
    }
    const secure = await opensPlatform(domain);
    return {
        success: true,
        secure,
        record,
        message: secure
            ? 'الدومين متصل وشهادة الأمان مفعّلة.'
            : 'الدومين موجّه بشكل صحيح. يتم تركيب شهادة الأمان تلقائياً خلال دقائق.'
    };
};

module.exports = {
    verifyDomainDNS
};
