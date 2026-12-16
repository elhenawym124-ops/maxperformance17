/**
 * formatPhoneNumber — تنسيق رقم الهاتف (مستخرج في §5.1).
 */

function normalizeArabicDigits(str) {
  return str
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

function formatPhoneNumber(phone) {
  if (!phone) return null;

  const raw = normalizeArabicDigits(String(phone).trim());
  if (!raw) return null;

  // 🛡️ فصل الأرقام المزدوجة (مثل: "01118474595 / 01026004980") وأخذ أول مقطع يحتوي على أرقام فعلية
  const parts = raw.split(/[\/\\,;\n\r|]+/).map((p) => p.trim()).filter(Boolean);
  const firstWithDigits = parts.find((p) => /\d/.test(p)) || raw;
  let cleaned = firstWithDigits.replace(/\D/g, '');

  // لو ظل الرقم أطول من المعيار الدولي (> 15 خانة مثل دمج رقمين مصريين بدون فاصل)
  // نستخرج أول رقم موبايل مصري قياسي (11 خانة يبدأ بـ 010/011/012/015 أو 12 خانة يبدأ بـ 201...)
  if (cleaned.length > 15) {
    const egIntlMatch = cleaned.match(/^(?:00)?(201[0125]\d{8})/);
    const egLocalMatch = cleaned.match(/0(1[0125]\d{8})/);
    if (egIntlMatch) {
      return egIntlMatch[1];
    }
    if (egLocalMatch) {
      return '20' + egLocalMatch[1];
    }
  }

  // 🛡️ PRODUCTION-FIX (2026-08-27): بادئة 00 الدولية — نشيلها الأول عشان نفضل
  // برقم دولي قياسي (00<cc><num> → <cc><num>). من غير ده كان الرقم بيفضل
  // 0020... وميتا بتترفضه بـ 131026 (recipient غير صالح).
  if (cleaned.startsWith('00')) {
    cleaned = cleaned.substring(2);
  }

  // إذا كان الرقم يبدأ بـ 0 وليس 00، نفترض أنه رقم محلي مصري ونضيف 20
  if (cleaned.startsWith('0')) {
    cleaned = '20' + cleaned.substring(1);
  } else if (cleaned.length === 11 && cleaned.startsWith('1')) {
    // حالة أرقام مصر (010...) بدون الصفر
    cleaned = '20' + cleaned;
  } else if (cleaned.length === 10 && !cleaned.startsWith('2')) {
    // افتراض رقم محلي بدون كود الدولة (مصر)
    cleaned = '20' + cleaned;
  }

  return cleaned || null;
}

module.exports = { formatPhoneNumber };
