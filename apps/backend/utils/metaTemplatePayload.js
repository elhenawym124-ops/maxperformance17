/**
 * بناء payload قالب ميتا (components) من قالب محلي — نفس التحويل المستخدم في
 * publishTemplateToMeta و resubmitMetaTemplate (مصدر واحد حتى لا يحيد أحدهما).
 */

const { isOrderCategory } = require('../services/whatsapp/notificationTypes');

function buildMetaTemplatePayload(localTemplate, company = null) {
  // 🚫 ميتا بترفض أي إيموجي/متغيّر/سطر جديد في نص الزر (subcode 2388060:
  // "Buttons can't have any variables, newlines, emojis or formatting characters").
  // قبل كده كانت الأزرار بتترمي بصمت والقالب بيتنشر من غيرها — بنظّف النص هنا.
  const sanitizeButtonText = (value, fallback = 'فتح') => {
    const cleaned = String(value || '')
      .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}\u{2B00}-\u{2BFF}\u{2190}-\u{21FF}]/gu, ' ')
      .replace(/\{\{[^}]*\}\}|\{[^}]*\}/g, ' ')
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return (cleaned || fallback).slice(0, 20);
  };

  // قوالب حالة الطلب (category ORDER/ORDERS أو eventType حالة طلب خام مثل "delivered")
  // لازم تتنشر UTILITY في ميتا — رسائل transactional مش تسويق. حتى لو اتحفظ
  // category = MARKETING على القالب المحلي، منمنعش إنها تطلع MARKETING في ميتا.
  const metaCategory = isOrderCategory(localTemplate.category, localTemplate.eventType)
    ? 'UTILITY'
    : localTemplate.category === 'MARKETING' ? 'MARKETING'
    : localTemplate.category === 'AUTHENTICATION' ? 'AUTHENTICATION'
    : 'UTILITY';

  // تحويل متغيرات القالب لصيغة ميتا الموضعية {{1}}, {{2}}, {{3}} ...
  // ميتا تقبل فقط أرقاماً متسلسلة داخل قوسين مجعدين، وترفض الأسماء ({{customerName}})
  // والأقواس الثلاثية الناتجة عن عدم تطبيع الأقواس.
  const variableIndex = {};
  const convertedBody = (localTemplate.content || '')
    // توحيد الأقواس المفردة {var} إلى صيغة {{var}} دون كسر الأقواس المزدوجة الموجودة
    .replace(/(?<!\{)\{([a-zA-Z_][a-zA-Z0-9_]*)\}(?!\})/g, '{{$1}}')
    // تحويل المتغيرات المسماة إلى أرقام موضعية حسب ترتيب الظهور
    .replace(/\{\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}/g, (match, name) => {
      if (!(name in variableIndex)) variableIndex[name] = Object.keys(variableIndex).length + 1;
      return `{{${variableIndex[name]}}}`;
    });

  // ميتا ترفض أن يبدأ القالب أو ينتهي بمتغير (subcode 2388299)
  // نضيف نصاً ثابتاً قبل/بعد المتغير تلقائياً مع إشعار المستخدم
  const metaPaddingNotes = [];
  const bodyText = convertedBody
    // إذا بدأ النص بمتغير نضيف كلمة ترحيب ثابتة قبلها
    .replace(/^(\s*)(\{\{\s*\d+\s*\}\})/, (m, ws, varToken) => {
      metaPaddingNotes.push('تمت إضافة "أهلاً " قبل المتغير في بداية النص');
      return `${ws}أهلاً ${varToken}`;
    })
    // إذا انتهى النص بمتغير نضيف فاصلة عربية بعدها
    .replace(/(\{\{\s*\d+\s*\}\})(\s*)$/, (m, varToken, ws) => {
      metaPaddingNotes.push('تمت إضافة "،" بعد المتغير في نهاية النص');
      return `${varToken}،${ws}`;
    })
    // ميتا بتتجاهل الترقيم في آخر النص: "{{1}}." يُعامَل كمتغير في النهاية ويرجع
    // subcode 2388299. الفاصلة "،" وحدها مقبولة، فبنضيف نصاً ثابتاً بعد الترقيم.
    .replace(/(\{\{\s*\d+\s*\}\}\s*[.!?؟;؛:…\-–—"'»)\]]+\s*)$/, (m) => {
      metaPaddingNotes.push('تمت إضافة "شكراً" بعد المتغير في نهاية النص');
      return `${m} شكراً.`;
    });

  // تجهيز الأزرار (إن وجدت)
  let buttonsComponent = null;
  if (localTemplate.hasButtons && localTemplate.buttons) {
    try {
      const btns = typeof localTemplate.buttons === 'string'
        ? JSON.parse(localTemplate.buttons) : localTemplate.buttons;
      const metaButtons = [];
      for (const b of btns) {
        const btnType = String(b.type || b.action || '').toUpperCase();
        if (btnType === 'URL') {
          // 🔗 زر رابط حقيقي (مكان الورشة / لينك أونلاين): ميتا تسمح بمتغيّر واحد
          // في نهاية الرابط + مثال إلزامي عند الإنشاء (#132018).
          const rawUrl = String(b.url || '').trim();
          if (!/^https:\/\//i.test(rawUrl)) continue;
          const hasUrlVariable = /\{\{\s*1\s*\}\}/.test(rawUrl);
          const urlVariable = hasUrlVariable ? String(b.urlVariable || '').trim() : '';
          // 🚫 ممنوع ننشر رابط فيه {{1}} من غير اسم متغيّر: ميتا بتخزنه رابط ثابت
          // بالحرف ({{1}} يتحوّل %7B%7B1%7D%7D) والرسالة توصل بزرار ميت (404)
          // بدل ما يتعوّض برقم الفعالية وقت الإرسال. نفشل بوضوح بدل النشر الأعمى.
          if (hasUrlVariable && !urlVariable) {
            const err = new Error(
              `زر الرابط "${sanitizeButtonText(b.text, 'فتح الرابط')}" فيه متغيّر {{1}} بدون urlVariable — حدّد اسم المتغيّر (مثال: demoDayId) قبل النشر`
            );
            err.code = 'URL_BUTTON_VARIABLE_REQUIRED';
            throw err;
          }
          const metaButton = { type: 'URL', text: sanitizeButtonText(b.text, 'فتح الرابط'), url: rawUrl };
          if (urlVariable) {
            const sample = b.exampleUrl
              || rawUrl.replace(/\{\{\s*1\s*\}\}/, b.exampleParam || 'demo_join');
            metaButton.example = [sample];
          }
          metaButtons.push(metaButton);
        } else if (btnType === 'LINK') {
          // 🔗 زر رابط صفحة العميل — الرابط بياخد token كمتغير وحيد ({{1}})
          // ميتا تسمح بمتغير واحد فقط كحد أقصى لأزرار URL (قاعدة #132018).
          if (company && company.id) {
            const baseDomain = process.env.MAIN_DOMAIN || 'maxp.online';
            const host = (company.customDomain && String(company.customDomain).trim())
              ? String(company.customDomain).trim().replace(/^https?:\/\//, '')
              : `${String(company.slug || company.id).trim()}${baseDomain.startsWith('.') ? '' : '.'}${baseDomain}`;
            metaButtons.push({
              type: 'URL',
              text: sanitizeButtonText(b.text, 'صفحتي على المتجر'),
              url: `https://${host}/api/v1/public/customers/magic-login?token={{1}}`
            });
          }
        } else {
          metaButtons.push({ type: 'QUICK_REPLY', text: sanitizeButtonText(b.text) });
        }
      }
      if (metaButtons.length > 0) {
        // ميتا: 3 أزرار كحد أقصى للقالب
        buttonsComponent = { type: 'BUTTONS', buttons: metaButtons.slice(0, 3) };
      }
    } catch (e) {
      // أخطاء الأزرار اللي لازم توقف النشر (مش أزرار تالفة نتجاهلها)
      if (e && e.code) throw e;
      /* skip invalid buttons */
    }
  }

  // تجهيز HEADER وسائط (IMAGE/VIDEO/DOCUMENT) — إن وجد.
  // ميتا تتطلب example.header_handle (من Resumable Upload API) عند إنشاء القالب.
  let headerComponent = null;
  const headerFormat = localTemplate.headerFormat || null;
  const headerMediaHandle = localTemplate.headerMediaHandle || null;
  if (headerFormat && headerFormat !== 'TEXT' && headerMediaHandle) {
    headerComponent = {
      type: 'HEADER',
      format: headerFormat,
      example: { header_handle: [headerMediaHandle] }
    };
  }

  const positionalVars = new Set(
    (bodyText.match(/\{\{\s*\d+\s*\}\}/g) || []).map((v) => v.replace(/\s+/g, ''))
  );
  const variableCount = Math.max(Object.keys(variableIndex).length, positionalVars.size);
  const variableOrder = variableCount > 0
    ? JSON.stringify(
        Object.entries(variableIndex)
          .sort((a, b) => a[1] - b[1])
          .map(([name, position]) => ({ position, name }))
      )
    : null;

  return {
    metaCategory,
    bodyText,
    buttonsComponent,
    headerComponent,
    metaPadding: metaPaddingNotes.length > 0 ? metaPaddingNotes.join('، ') : null,
    variableIndex,
    variableCount,
    variableOrder
  };
}

module.exports = { buildMetaTemplatePayload };
