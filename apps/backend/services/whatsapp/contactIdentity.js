let parsePhoneNumberFromString = null;
try {
  ({ parsePhoneNumberFromString } = require('libphonenumber-js'));
} catch (e) {
  // libphonenumber-js غير مثبّت — نفضل الـ heuristics المصرية
}

function getBareJid(jid) {
    return String(jid || '').split('@')[0].split(':')[0];
}

function buildFallbackPhoneNumber(prefix, jid) {
    const bareJid = getBareJid(jid).replace(/\s+/g, '');
    return `${prefix}:${bareJid || 'unknown'}`;
}

function normalizeWhatsAppContactIdentity(remoteJid) {
    const jid = String(remoteJid || '').trim();

    if (!jid) {
        return {
            normalizedJid: jid,
            phoneNumber: buildFallbackPhoneNumber('jid', jid)
        };
    }

    if (jid.endsWith('@g.us')) {
        return {
            normalizedJid: jid,
            phoneNumber: buildFallbackPhoneNumber('group', jid)
        };
    }

    if (jid.includes('@lid')) {
        return {
            normalizedJid: jid,
            phoneNumber: buildFallbackPhoneNumber('lid', jid)
        };
    }

    if (jid.endsWith('@newsletter')) {
        return {
            normalizedJid: jid,
            phoneNumber: buildFallbackPhoneNumber('newsletter', jid)
        };
    }

    // 🆕 BSUID (Meta 2026-11-04): مستخدم عنده username ورقمه غير متاح.
    // الهوية تصبح "bsuid:<BSUID>" (مش رقم) والإرسال بيتم بـ recipient مش to.
    // ملاحظة: getBareJid بيقطع عند ':' فلازم ناخد الجزء قبل '@' مباشرة هنا.
    const bsuidBare = String(jid).split('@')[0].trim();
    const bsuidMatch = bsuidBare.match(/^bsuid:(.+)$/i) || bsuidBare.match(/^([A-Z]{2}\.[0-9]{6,})$/);
    if (bsuidMatch) {
        const bsuid = bsuidMatch[1].trim();
        return {
            normalizedJid: `bsuid:${bsuid}@s.whatsapp.net`,
            phoneNumber: `bsuid:${bsuid}`
        };
    }

    const bareJid = getBareJid(jid);
    let cleaned = bareJid.replace(/\D/g, '');

    if (!cleaned) {
        return {
            normalizedJid: jid,
            phoneNumber: buildFallbackPhoneNumber('jid', jid)
        };
    }

    // libphonenumber: لو الـ JID رقم دولي صالح (عنده country code) استخدمه زي ما هو —
    // من غير ما الـ heuristics المصرية تبهدل أرقام دول تانية
    if (parsePhoneNumberFromString) {
        try {
            const parsed = parsePhoneNumberFromString('+' + cleaned);
            if (parsed && parsed.isValid()) {
                const e164WithoutPlus = parsed.number.slice(1);
                return {
                    normalizedJid: `${e164WithoutPlus}@s.whatsapp.net`,
                    phoneNumber: e164WithoutPlus
                };
            }
        } catch (e) { /* fall through to Egyptian heuristics */ }
    }

    // --- Start of Number Correction Logic ---
    // 1. Handle Egyptian numbers with extra zero (e.g., 2001550599337 -> 201550599337)
    if (cleaned.startsWith('2001') && cleaned.length === 13) {
        cleaned = '20' + cleaned.substring(3);
    }
    // 2. Handle Egyptian numbers without country code (e.g., 01550599337 -> 201550599337)
    else if (cleaned.startsWith('01') && cleaned.length === 11) {
        cleaned = '20' + cleaned.substring(1);
    }
    // 3. Handle Egyptian numbers with 0020 prefix (e.g., 00201550599337 -> 201550599337)
    else if (cleaned.startsWith('00201') && cleaned.length === 14) {
        cleaned = cleaned.substring(2);
    }
    // 4. Handle 10-digit mobile numbers starting with 1 (e.g., 1550599337 -> 201550599337)
    else if (cleaned.startsWith('1') && cleaned.length === 10) {
        cleaned = '20' + cleaned;
    }
    // 5. Handle "02" typo instead of "20" for Egyptian mobiles (e.g., 021270388115 -> 201270388115)
    else if (cleaned.startsWith('021') && cleaned.length === 12) {
        cleaned = '20' + cleaned.substring(2);
    }
    // --- End of Number Correction Logic ---

    return {
        normalizedJid: `${cleaned}@s.whatsapp.net`,
        phoneNumber: cleaned
    };
}

/**
 * The phone WhatsApp itself says the message came from, or '' when it does not say.
 *
 * Use this, not the phone on the customer record, to decide who the sender is.
 */
async function getVerifiedSenderPhone({ prisma, sessionId, remoteJid }) {
    const phoneOf = (jid) => String(jid || '').match(/^(\d{8,15})(?::\d+)?@(?:s\.whatsapp\.net|c\.us)$/)?.[1] || '';
    const direct = phoneOf(remoteJid);
    if (direct || !String(remoteJid || '').endsWith('@lid')) return direct;
    if (!sessionId || !prisma?.whatsAppLidMapping?.findUnique) return '';
    const mapping = await prisma.whatsAppLidMapping.findUnique({
        where: { sessionId_lidJid: { sessionId, lidJid: remoteJid } },
        select: { phoneJid: true, source: true }
    });
    // Only the mapping WhatsApp sent counts as verified.
    return mapping?.source === 'HISTORY_SYNC' ? phoneOf(mapping.phoneJid) : '';
}

module.exports = {
    normalizeWhatsAppContactIdentity,
    getVerifiedSenderPhone
};
