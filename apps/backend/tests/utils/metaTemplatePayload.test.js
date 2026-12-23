/**
 * اختبارات buildMetaTemplatePayload — نفس تحويل القالب المحلي لصيغة ميتا
 * المستخدم في publishTemplateToMeta و resubmitMetaTemplate.
 */
const { buildMetaTemplatePayload } = require('../../utils/metaTemplatePayload');

describe('buildMetaTemplatePayload', () => {
  test('يحول المتغيرات المسماة لأرقام موضعية حسب ترتيب الظهور', () => {
    const out = buildMetaTemplatePayload({
      content: 'مرحبا {{customerName}}، طلبك {{orderNumber}}',
      category: 'ORDER',
      hasButtons: false,
      buttons: null
    });
    expect(out.bodyText).toBe('مرحبا {{1}}، طلبك {{2}}،');
    expect(out.variableCount).toBe(2);
    expect(out.variableOrder).toBe(JSON.stringify([
      { position: 1, name: 'customerName' },
      { position: 2, name: 'orderNumber' }
    ]));
  });

  test('يوحد الأقواس المفردة إلى صيغة مزدوجة', () => {
    const out = buildMetaTemplatePayload({ content: 'كود {orderNumber} جاهز', category: 'ORDER', hasButtons: false, buttons: null });
    expect(out.bodyText).toBe('كود {{1}} جاهز');
  });

  test('يضيف ترحيب قبل المتغير في بداية النص وفاصلة بعده في النهاية', () => {
    const out = buildMetaTemplatePayload({ content: '{{customerName}}، استلمت طلبك {{total}}', category: 'ORDER', hasButtons: false, buttons: null });
    expect(out.bodyText).toBe('أهلاً {{1}}، استلمت طلبك {{2}}،');
    expect(out.metaPadding).toContain('أهلاً');
    expect(out.metaPadding).toContain('،');
  });

  test('🔴 regression: متغير في نهاية النص يليه ترقيم — يضيف نصاً ثابتاً (subcode 2388299)', () => {
    const out = buildMetaTemplatePayload({
      content: 'تم إلغاء حصة الطالب {{studentName}} المقررة يوم {{sessionDate}}.',
      category: 'EDUCATION',
      hasButtons: false,
      buttons: null
    });
    expect(out.bodyText).toBe('تم إلغاء حصة الطالب {{1}} المقررة يوم {{2}}. شكراً.');
    expect(out.metaPadding).toContain('شكراً');
  });

  test('لا يلمس النص المنتهي بمتغير + فاصلة عربية (مقبول في ميتا)', () => {
    const out = buildMetaTemplatePayload({
      content: 'تم تأكيد حجزكم بنجاح {{studentName}}،',
      category: 'EDUCATION',
      hasButtons: false,
      buttons: null
    });
    expect(out.bodyText).toBe('تم تأكيد حجزكم بنجاح {{1}}،');
    expect(out.metaPadding).toBeNull();
  });

  test('يبني أزرار QUICK_REPLY لو في أزرار', () => {
    const out = buildMetaTemplatePayload({
      content: 'تأكيد طلبك',
      category: 'ORDER',
      hasButtons: true,
      buttons: JSON.stringify([
        { id: 'confirm', text: 'تأكيد الأوردر', action: 'CONFIRMED' },
        { id: 'cancel', text: 'إلغاء الأوردر', action: 'CANCELLED' }
      ])
    });
    expect(out.buttonsComponent).toEqual({
      type: 'BUTTONS',
      buttons: [
        { type: 'QUICK_REPLY', text: 'تأكيد الأوردر' },
        { type: 'QUICK_REPLY', text: 'إلغاء الأوردر' }
      ]
    });
  });

  test('يحدد الفئة UTILITY افتراضياً', () => {
    const out = buildMetaTemplatePayload({ content: 'نص', category: null, hasButtons: false, buttons: null });
    expect(out.metaCategory).toBe('UTILITY');
  });

  test('🔴 regression: يفرض UTILITY على قالب حالة طلب حتى لو category = MARKETING', () => {
    const out = buildMetaTemplatePayload({
      content: 'تم توصيل طلبك {{orderNumber}}',
      category: 'MARKETING',
      eventType: 'delivered',
      hasButtons: false,
      buttons: null
    });
    expect(out.metaCategory).toBe('UTILITY');
  });

  test('🔴 regression: يفرض UTILITY على قالب ORDER_DELIVERED حتى لو category = MARKETING', () => {
    const out = buildMetaTemplatePayload({
      content: 'تم توصيل طلبك {{orderNumber}}',
      category: 'MARKETING',
      eventType: 'ORDER_DELIVERED',
      hasButtons: false,
      buttons: null
    });
    expect(out.metaCategory).toBe('UTILITY');
  });

  test('يبقي MARKETING للقالب التسويقي غير المرتبط بحالة طلب', () => {
    const out = buildMetaTemplatePayload({
      content: 'خصم 50% بمناسبة العيد',
      category: 'MARKETING',
      eventType: 'NEWSLETTER_SUBSCRIBED',
      hasButtons: false,
      buttons: null
    });
    expect(out.metaCategory).toBe('MARKETING');
  });

  test('يبقي AUTHENTICATION لقالب OTP', () => {
    const out = buildMetaTemplatePayload({
      content: 'كود التحقق {{otpCode}}',
      category: 'AUTHENTICATION',
      eventType: 'OTP',
      hasButtons: false,
      buttons: null
    });
    expect(out.metaCategory).toBe('AUTHENTICATION');
  });

  test('يتعامل مع content فارغ', () => {
    const out = buildMetaTemplatePayload({ content: '', category: 'ORDER', hasButtons: false, buttons: null });
    expect(out.bodyText).toBe('');
    expect(out.variableCount).toBe(0);
    expect(out.variableOrder).toBeNull();
    expect(out.buttonsComponent).toBeNull();
    expect(out.headerComponent).toBeNull();
  });

  test('ينظف نص الأزرار من الإيموجي والمتغيّرات (قاعدة ميتا 2388060)', () => {
    const out = buildMetaTemplatePayload({
      content: 'أهلاً {{parentName}}\nتم التسجيل.',
      category: 'EDUCATION',
      eventType: 'education_demo_day_registered',
      hasButtons: true,
      buttons: JSON.stringify([
        { type: 'QUICK_REPLY', text: '✅ هحضر' },
        { type: 'QUICK_REPLY', text: '🔁 موعد بديل' },
      ]),
    });
    expect(out.buttonsComponent.buttons).toEqual([
      { type: 'QUICK_REPLY', text: 'هحضر' },
      { type: 'QUICK_REPLY', text: 'موعد بديل' },
    ]);
  });

  test('يبني زر URL بمتغيّر واحد + مثال الميتا الإلزامي', () => {
    const out = buildMetaTemplatePayload({
      content: 'أهلاً {{parentName}}\nمكان الورشة من الزر.',
      category: 'EDUCATION',
      eventType: 'education_demo_day_registered',
      hasButtons: true,
      buttons: JSON.stringify([
        {
          type: 'URL',
          text: '📍 الوصول للورشة',
          url: 'https://maxp.online/api/v1/education/demo-day/public/join/{{1}}',
          exampleUrl: 'https://maxp.online/api/v1/education/demo-day/public/join/demo_1',
          urlVariable: 'demoDayId',
        },
        { type: 'QUICK_REPLY', text: 'تعديل الحجز' },
      ]),
    });
    expect(out.buttonsComponent.buttons[0]).toEqual({
      type: 'URL',
      text: 'الوصول للورشة',
      url: 'https://maxp.online/api/v1/education/demo-day/public/join/{{1}}',
      example: ['https://maxp.online/api/v1/education/demo-day/public/join/demo_1'],
    });
    expect(out.buttonsComponent.buttons[1]).toEqual({ type: 'QUICK_REPLY', text: 'تعديل الحجز' });
  });

  test('يرفض نشر زر رابط فيه {{1}} بدون urlVariable (بدل ما ميتا تخزنه رابط ثابت ميت)', () => {
    expect(() => buildMetaTemplatePayload({
      content: 'أهلاً {{parentName}}\nمكان الورشة من الزر.',
      category: 'EDUCATION',
      eventType: 'education_demo_day_registered',
      hasButtons: true,
      buttons: JSON.stringify([
        { type: 'URL', text: 'الوصول للورشة', url: 'https://maxp.online/api/v1/education/demo-day/public/join/{{1}}' },
      ]),
    })).toThrow(/urlVariable/);
  });

  test('يبني headerComponent لوسائط (IMAGE) من headerFormat + headerMediaHandle', () => {
    const out = buildMetaTemplatePayload({
      content: 'رسالة بها صورة',
      category: 'ORDER',
      hasButtons: false,
      buttons: null,
      headerFormat: 'IMAGE',
      headerMediaHandle: 'meta-handle-123'
    });
    expect(out.headerComponent).toEqual({
      type: 'HEADER',
      format: 'IMAGE',
      example: { header_handle: ['meta-handle-123'] }
    });
  });

  test('لا يبني headerComponent لهيدر TEXT أو بلا handle', () => {
    const textHeader = buildMetaTemplatePayload({ content: 'نص', category: 'ORDER', hasButtons: false, buttons: null, headerFormat: 'TEXT' });
    expect(textHeader.headerComponent).toBeNull();

    const noHandle = buildMetaTemplatePayload({ content: 'نص', category: 'ORDER', hasButtons: false, buttons: null, headerFormat: 'IMAGE' });
    expect(noHandle.headerComponent).toBeNull();
  });

  test('يحسب variableCount للمتغيرات الموضعية {{1}} و {{2}} حتى بدون أسماء', () => {
    const out = buildMetaTemplatePayload({
      content: 'رصيد نقاطك الحالي في حسابك هو {{1}} نقطة، صالحة حتى {{2}}.',
      category: 'CUSTOMER',
      eventType: 'LOYALTY_POINTS_BALANCE',
      hasButtons: false,
      buttons: null
    });
    expect(out.bodyText).toBe('رصيد نقاطك الحالي في حسابك هو {{1}} نقطة، صالحة حتى {{2}}. شكراً.');
    expect(out.variableCount).toBe(2);
    expect(out.metaCategory).toBe('UTILITY');
  });
});
