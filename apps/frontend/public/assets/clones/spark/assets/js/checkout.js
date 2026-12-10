/* SPARK clone — local checkout experience. */
(function () {
  'use strict';
  var STORE = window.SparkStore;
  if (!STORE) return;

  var lang = STORE.getLanguage();
  var strings = {
    en: {
      contact: 'Contact',
      contactHint: 'Used for your order confirmation and cart reminders.',
      email: 'Email or mobile phone number',
      newsletterOptIn: 'Email me with news and offers',
      delivery: 'Delivery',
      country: 'Country/Region',
      firstName: 'First name (optional)',
      lastName: 'Last name',
      address: 'Address',
      apartment: 'Apartment, suite, etc. (optional)',
      city: 'City',
      postal: 'Postal code',
      phone: 'Phone',
      shippingMethod: 'Shipping method',
      standardShipping: 'Standard Delivery',
      standardLead: '2-5 business days',
      expressShipping: 'Express Delivery',
      expressLead: '1-2 business days',
      payment: 'Payment',
      paymentHint: 'All transactions are secure and encrypted.',
      cod: 'Cash on Delivery (COD)',
      codHint: 'Pay when your order arrives.',
      card: 'Credit / Debit Card',
      cardHint: 'Visa, Mastercard, Amex',
      cardNumber: 'Card number',
      expiry: 'Expiry date',
      cvc: 'Security code',
      completeOrder: 'Complete order',
      returnToCart: 'Return to cart',
      subtotal: 'Subtotal',
      shipping: 'Shipping',
      total: 'Total',
      taxNote: 'Taxes and shipping calculated at checkout.',
      thankYou: 'Thank you',
      orderPlaced: 'Your order has been placed',
      confirmationText: 'We have received your order and will contact you shortly to confirm delivery.',
      continueShopping: 'Continue shopping',
      free: 'Free',
      empty: 'Your cart is empty.',
      backToShop: 'Back to shop',
      required: 'Please fill in the required fields.',
      order: 'Order',
      item: 'item',
      items: 'items',
    },
    ar: {
      contact: 'التواصل',
      contactHint: 'تُستخدم لتأكيد الطلب وتذكيرك بالسلة.',
      email: 'البريد الإلكتروني أو رقم الهاتف',
      newsletterOptIn: 'أرسل لي أخبار المتجر والعروض',
      delivery: 'التوصيل',
      country: 'الدولة/المنطقة',
      firstName: 'الاسم الأول (اختياري)',
      lastName: 'اسم العائلة',
      address: 'العنوان',
      apartment: 'الشقة أو المبنى أو أي تفاصيل (اختياري)',
      city: 'المدينة',
      postal: 'الرمز البريدي',
      phone: 'رقم الهاتف',
      shippingMethod: 'طريقة الشحن',
      standardShipping: 'توصيل عادي',
      standardLead: '2-5 أيام عمل',
      expressShipping: 'توصيل سريع',
      expressLead: '1-2 يوم عمل',
      payment: 'الدفع',
      paymentHint: 'جميع المعاملات آمنة ومشفرة.',
      cod: 'الدفع عند الاستلام',
      codHint: 'ادفع عند وصول طلبك.',
      card: 'بطاقة ائتمان / خصم',
      cardHint: 'فيزا، ماستركارد، أمكس',
      cardNumber: 'رقم البطاقة',
      expiry: 'تاريخ الانتهاء',
      cvc: 'رمز الأمان',
      completeOrder: 'إتمام الطلب',
      returnToCart: 'العودة إلى السلة',
      subtotal: 'المجموع الفرعي',
      shipping: 'الشحن',
      total: 'الإجمالي',
      taxNote: 'الضرائب والشحن تُحسب عند إتمام الطلب.',
      thankYou: 'شكراً لك',
      orderPlaced: 'تم استلام طلبك',
      confirmationText: 'استلمنا طلبك وسنتواصل معك قريباً لتأكيد التوصيل.',
      continueShopping: 'متابعة التسوق',
      free: 'مجاني',
      empty: 'سلتك فارغة.',
      backToShop: 'العودة إلى المتجر',
      required: 'يرجى إكمال الحقول المطلوبة.',
      order: 'طلب',
      item: 'قطعة',
      items: 'قطع',
    },
  };
  var t = strings[lang] || strings.en;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function money(cadCents) {
    return STORE.formatMoney(STORE.convert(cadCents));
  }
  function applyLanguage() {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.querySelectorAll('[data-t]').forEach(function (el) {
      var key = el.getAttribute('data-t');
      if (t[key]) el.textContent = t[key];
    });
    var email = document.getElementById('email');
    if (email) email.placeholder = t.email;
    var address = document.getElementById('address');
    if (address) address.placeholder = lang === 'ar' ? 'الشارع ورقم المبنى' : '';
    document.title = (lang === 'ar' ? 'إتمام الشراء' : 'Checkout') + ' – SRK Spark';
  }

  var expressCad = 1500;
  function shippingCad() {
    var selected = document.querySelector('input[name="shipping"]:checked');
    return selected && selected.value === 'express' ? expressCad : 0;
  }
  function renderSummary() {
    var items = STORE.items();
    var itemsRoot = document.querySelector('[data-co-items]');
    var count = STORE.count();
    document.querySelectorAll('[data-co-count]').forEach(function (el) { el.textContent = count; });
    document.querySelector('[data-co-shipping-standard]').textContent = t.free;
    document.querySelector('[data-co-shipping-express]').textContent = money(expressCad);
    if (!items.length) {
      itemsRoot.innerHTML = '<div class="co-item__empty"><p>' + esc(t.empty) + '</p><a class="link" href="shop.html">' + esc(t.backToShop) + '</a></div>';
      document.querySelector('[data-co-subtotal]').textContent = money(0);
      document.querySelector('[data-co-shipping]').textContent = money(0);
      document.querySelector('[data-co-total]').textContent = money(0);
      document.querySelector('.co-pay').disabled = true;
      return;
    }
    document.querySelector('.co-pay').disabled = false;
    itemsRoot.innerHTML = items.map(function (item) {
      var variant = item.options && item.options.length ? item.options.map(function (o) { return o.value; }).join(' / ') : '';
      var unit = item.priceCad * item.quantity;
      return (
        '<div class="co-item">' +
        '<div class="co-item__image">' +
        (item.image ? '<img src="assets/img/' + esc(item.image) + '" alt="' + esc(item.title) + '">' : '') +
        '<span class="co-item__qty">' + item.quantity + '</span></div>' +
        '<div><div class="co-item__title">' + esc(item.title) + '</div>' +
        (variant ? '<div class="co-item__variant">' + esc(variant) + '</div>' : '') +
        '</div><div class="co-item__price">' + money(unit) + '</div></div>'
      );
    }).join('');
    var subtotal = STORE.subtotalCad();
    var ship = shippingCad();
    document.querySelector('[data-co-subtotal]').textContent = money(subtotal);
    document.querySelector('[data-co-shipping]').textContent = ship ? money(ship) : t.free;
    document.querySelector('[data-co-total]').textContent = money(subtotal + ship);
  }

  document.addEventListener('change', function (event) {
    if (event.target.name === 'shipping') renderSummary();
    if (event.target.name === 'payment') {
      var cardFields = document.querySelector('[data-co-card-fields]');
      if (cardFields) cardFields.hidden = event.target.value !== 'card';
    }
  });

  document.addEventListener('submit', function (event) {
    if (event.target.id !== 'co-form') return;
    event.preventDefault();
    var form = event.target;
    var required = form.querySelectorAll('[required]');
    var valid = true;
    required.forEach(function (el) {
      if (!String(el.value || '').trim()) {
        valid = false;
        el.style.borderColor = '#c0392b';
      } else {
        el.style.borderColor = '';
      }
    });
    if (!valid) {
      var hint = form.querySelector('[data-co-error]');
      if (!hint) {
        hint = document.createElement('p');
        hint.setAttribute('data-co-error', '');
        hint.style.color = '#c0392b';
        hint.style.fontSize = '14px';
        form.querySelector('.co-actions').prepend(hint);
      }
      hint.textContent = t.required;
      return;
    }
    var subtotal = STORE.subtotalCad();
    var total = subtotal + shippingCad();
    var orderNumber = 'SPK-' + new Date().getFullYear() + '-' + String(Math.floor(1000 + Math.random() * 9000));
    try {
      localStorage.setItem('spark_last_order', JSON.stringify({
        number: orderNumber,
        totalCad: total,
        currency: STORE.getCurrency(),
        items: STORE.items(),
        createdAt: new Date().toISOString(),
      }));
    } catch (e) {}
    STORE.clear();
    var confirmation = document.querySelector('[data-co-confirmation]');
    confirmation.hidden = false;
    document.querySelector('[data-co-order-number]').textContent = t.order + ' ' + orderNumber + ' · ' + money(total);
    window.scrollTo(0, 0);
  });

  applyLanguage();
  renderSummary();
})();
