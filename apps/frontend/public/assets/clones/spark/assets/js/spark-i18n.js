/* SPARK clone — English / Arabic runtime localisation. */
(function () {
  'use strict';

  var STORE = window.SparkStore;
  var lang = STORE ? STORE.getLanguage() : 'en';

  var AR = {
    // chrome
    'Shop our new arrivals': 'تسوّق وصلاتنا الجديدة',
    'Get inspired by our lookbook': 'استلهم من لوك بوك',
    'Skip to content': 'تخطَّ إلى المحتوى',
    'Search': 'بحث',
    'Cart': 'السلة',
    'Your cart': 'سلتك',
    'Your cart is currently empty.': 'سلتك فارغة حالياً.',
    'Subtotal': 'المجموع الفرعي',
    'Product': 'المنتج',
    'Quantity': 'الكمية',
    'Total': 'الإجمالي',
    'Add a note to your order': 'أضف ملاحظة للطلب',
    'Continue shopping': 'متابعة التسوق',
    'Remove': 'إزالة',
    'Taxes and shipping calculated at checkout': 'الضرائب والشحن تُحسب عند إتمام الطلب',
    'Check out': 'إتمام الشراء',
    'In stock, ready to be shipped': 'متوفر، جاهز للشحن',
    'Stock': 'المخزون',
    'Go to cart': 'عرض السلة',
    'Checkout': 'إتمام الشراء',
    'Shop': 'المتجر',
    'All': 'الكل',
    'Dresses': 'فساتين',
    'Tops': 'قمصان',
    'Trousers': 'بناطيل',
    'Lookbook': 'لوك بوك',
    'New Arrivals': 'وصل حديثاً',
    'Our Story': 'قصتنا',
    'Journal': 'المجلة',
    'Contact': 'تواصل معنا',
    'Theme': 'القالب',
    'Shipping & Returns': 'الشحن والاسترجاع',
    'Language': 'اللغة',
    'Currency': 'العملة',
    'Canada (CAD $)': 'كندا (CAD $)',
    'United States (USD $)': 'الولايات المتحدة (USD $)',
    'France (EUR €)': 'فرنسا (EUR €)',
    'Egypt (EGP ج.م)': 'مصر (EGP ج.م)',
    'Subscribe': 'اشترك',
    'We only send emails once or twice a month and only about good things.': 'نرسل رسائل قليلة، فقط عن الأشياء الجميلة.',
    'Email address': 'البريد الإلكتروني',
    'Pause': 'إيقاف',
    'Play': 'تشغيل',

    // home
    'The Signature Collection': 'مجموعة سيجنتشر',
    'Shop now': 'تسوّق الآن',
    'Hierloom Pieces': 'قطع تُورَّث',
    'Each piece is lovingly handmade by the best possible artisans and checked for durability.': 'كل قطعة مصنوعة يدوياً بعناية من أفضل الحرفيين ومفحوصة لتدوم.',
    'Ethical Materials': 'مواد أخلاقية',
    'All of our wools and cottons come from ethical sources. We guarantee the best in apparel.': 'جميع الصوف والقطن من مصادر أخلاقية، بجودة نضمنها.',
    'Versatile Designs': 'تصاميم متعددة الاستخدام',
    'Our effortless yet distinctive pieces are designed to be mixed & matched for any occasion or place.': 'قطع أنيقة وسهلة التنسيق مع أي إطلالة أو مناسبة.',
    'Perfect Gifts': 'هدايا مثالية',
    'Get beautifully wrapped pieces for the perfect gift for someone less or even yourself.': 'تغليف أنيق يليق بهدية مميزة لمن تحب... أو لك.',
    'Simple & Luxurious': 'بسيط وفخم',
    'Our effortless yet distinctive pieces are designed to be mixed & matched, worn together to transform any outfit into an elegant art piece fit for any occasion.': 'تصاميمنا الأنيقة صُممت لتُنسّق معاً وتحوّل أي إطلالة إلى قطعة فنية راقية تليق بكل مناسبة.',
    'Learn more': 'اعرف المزيد',
    'As featured in': 'كما ظهرنا في',
    'The New Showroom': 'صالة العرض الجديدة',
    'Our Victoria showroom has recently re-opened.': 'أعدنا افتتاح صالة العرض في فيكتوريا.',
    'Signature Gala': 'حفل سيجنتشر',
    'Celebrate in style at our in-store launch for our newest collection.': 'احتفل معنا بإطلاق مجموعتنا الجديدة داخل المتجر.',
    'Days': 'أيام',
    'Hours': 'ساعات',
    'Minutes': 'دقائق',
    'Seconds': 'ثوانٍ',
    'New & Extraordinary': 'جديد واستثنائي',
    'Handmade in small batches': 'مصنوع يدوياً بدفعات صغيرة',
    'Handmade in Small Batches': 'مصنوع يدوياً بدفعات صغيرة',
    'All of our pieces are handmade in small batches on a rotation schedule. Our permanent collection is restocked twice a year and we keep a small collection of seasonal favourites.': 'نصنع قطعنا بدفعات صغيرة وفق جدول دوري. مجموعتنا الدائمة تُعاد كل ستة أشهر، ونحتفظ بقطع موسمية مختارة.',
    'Heirloom Quality': 'جودة تُورَّث',
    'Everything is made to the highest possible standard and under the best possible conditions for our artisans. We\'ve heard of our customers passing their pieces on.': 'كل شيء يُصنع بأعلى معايير الجودة وفي أفضل الظروف لحرفيينا. عملاؤنا يورّثون قطعهم لمن بعدهم.',
    '“Absolutely unparalleled basics and service. I\'m confident that this store will be the next big thing in its industry, and that its products will be timeless.”': '«أساسيات وخدمة بلا منافس. أنا واثق أن هذا المتجر سيكون الاسم الكبير القادم في مجاله، وأن منتجاته ستظل خالدة.»',
    'The New York Times': 'ذا نيو يورك تايمز',
    'Simply Perfection': 'الكمال البسيط',
    'Our latest collection of essential basics.': 'أحدث مجموعاتنا من الأساسيات.',
    'The Linen Collection': 'مجموعة الكتان',
    'Minimal, breathable and bold.': 'بسيطة، تتنفس، وجريئة.',
    'Neue Collection': 'مجموعة نويه',
    'Minimal basics in a select assortment of shades. Perfect for staying home or going out.': 'أساسيات بسيطة بدرجات مختارة، مثالية للبيت أو الخروج.',
    'The latest from our studio and workshop.': 'أحدث ما خرج من الاستوديو والورشة.',
    'Unit price': 'سعر الوحدة',
    'per': 'لكل',
    'Regular price': 'السعر العادي',
    'All product imagery and content for this theme demo has been kindly provided by': 'جميع صور ومحتوى المنتجات في هذا العرض مقدمة من',
    'St. Agni.': 'St. Agni.',
    'Size': 'المقاس',
    'Color': 'اللون',
    'Quantity': 'الكمية',
    'Quantity selected exceeds current stock': 'الكمية المطلوبة تتجاوز المخزون المتاح',
    'All available stock is in your cart': 'كل المخزون المتاح في سلتك',
    'Add to cart': 'أضف إلى السلة',
    'View the full product details': 'عرض تفاصيل المنتج',
    'Amazing top!': 'توب رائع!',
    'Just picked up all black merino wool top from Falconette and I am absolutely floored by the quality. Going to pick up a few more. 🥰': 'اشتريت توب الميرينو الأسود من Falconette والجودة فاقت توقعاتي. سأشتري المزيد. 🥰',
    'Melissa, Los Angeles': 'ميليسا، لوس أنجلوس',
    'Knock-out sweater': 'سويتر مذهل',
    'I\'ve just received my first piece from Falconette and it\'s easily become my favourite garment. How is it possible to get this level of quality?': 'استلمت أول قطعة من Falconette وأصبحت المفضلة لدي بسهولة. كيف يمكن الوصول لهذه الجودة؟',
    'Charlotte, San Francisco': 'شارلوت، سان فرانسيسكو',
    'New favourite': 'المفضلة الجديدة',
    'I wore all black before it was cool. True fans of the all black aesthetic know that it\'s about texture and quality of the dye. Falconette is my new favourite.': 'كنت أرتدي الأسود قبل أن يصبح رائجاً. عشاق الأسود الحقيقيون يعرفون أن السر في القماش وجودة الصبغة. Falconette مفضلتي الجديدة.',
    'Rebecca, Victoria': 'ريبيكا، فيكتوريا',
    'The Dress Collection': 'مجموعة الفساتين',
    'From humble origins in the garment district to premiering London fashion week.': 'من بدايات متواضعة في حي الملابس إلى أول عرض في أسبوع لندن للموضة.',
    'The Lookbook': 'اللوك بوك',
    'A showcase in the absolute best that luxury leisure can offer.': 'عرض لأفضل ما تقدمه الرفاهية الأنيقة.',
    'Questions': 'أسئلة',
    'When was your company founded?': 'متى تأسست شركتكم؟',
    'Founded in 2022, scaling the heights from humble origins in the garment district to premiering London fashion week.': 'تأسست في 2022، وتدرجت من بدايات متواضعة في حي الملابس إلى العرض الأول في أسبوع لندن للموضة.',
    'Where are your garments made?': 'أين تُصنع ملابسكم؟',
    'All garments are made with love, using high-quality premium materials in our locally owned atelier shops by the best of the best.': 'تُصنع جميع القطع بحب من مواد فاخرة عالية الجودة في ورش الأتيليه المحلية التي نملكها، على يد أفضل الحرفيين.',
    'What is your return policy?': 'ما سياسة الاسترجاع؟',
    'Need to return an item? We make it easy. Email us and we\'ll send you a free return label with instructions on how to return': 'تريد إرجاع قطعة؟ الأمر سهل. راسلنا عبر البريد وسنرسل لك ملصق إرجاع مجاني مع التعليمات.',
    'Do you sell gift cards?': 'هل تبيعون بطاقات الهدايا؟',
    'Yes, give the gift of choice in any denomination!': 'نعم، أهدِ حرية الاختيار بأي قيمة تريدها!',
    'The Luxury Edit': 'اختيارات الفخامة',
    'Everything you need to feel luxurious at the office or in the living room.': 'كل ما تحتاجه لتشعر بالفخامة في المكتب أو المنزل.',
    'Stay Connected': 'ابقَ على تواصل',
    'Join our community.': 'انضم إلى مجتمعنا.',
    'likes': 'إعجاب',
    'Our world famous Dali leather purse is back in stock. Limited supplies exist so get them vast!': 'حقيبة دالي الجلدية الشهيرة عادت للمخزون. الكميات محدودة، احصل عليها قبل نفادها!',
    'Our cotton is sourced from only the finest Egyptian mills. Each bolt is made by a team of artisan weavers.': 'قطننا من أجود مطاحن مصر. كل لفافة تُصنع على يد فريق من النساجين الحرفيين.',
    'The Tolna linen suit seen here is the perfect combination of luxury and leisure. Limited quantities.': 'طقم تولنا الكتاني هنا هو المزيج المثالي بين الفخامة والراحة. كميات محدودة.',
    'Our latest runaway shop is now live on the website. Watch and enjoy in the comfort of your living room.': 'أحدث عرض أزياء لنا متاح الآن على الموقع. شاهد واستمتع من منزلك.',
    'The 2025 lookbook is now live. We\'ve successfully scaled the heights of NYC style.': 'لوك بوك 2025 متاح الآن. وصلنا إلى قمة أناقة نيويورك.',
    'Company': 'الشركة',
    'Story': 'قصتنا',
    'Shipping': 'الشحن',
    'Returns': 'الاسترجاع',
    'Collections': 'المجموعات',
    'Favorites': 'المفضلة',
    'Newsletter': 'النشرة البريدية',
    'Subscribe for store updates and discounts.': 'اشترك لتصلك تحديثات المتجر والخصومات.',
    'Payment': 'الدفع',
    'Copyright © 2026,': 'حقوق النشر © 2026،',
    'Powered by Shopify': '',
    'Availability': 'التوفر',

    // shop
    'Products': 'المنتجات',
    'Filter': 'تصفية',
    'Sort': 'ترتيب',
    'Clear filters': 'مسح الفلاتر',
    'You\'re viewing 1-12 of 23 products': 'تعرض 1-12 من 23 منتجاً',
    'Clear': 'مسح',
    'In stock': 'متوفر',
    'Out of stock': 'غير متوفر',
    'Product type': 'نوع المنتج',
    'Pants': 'بناطيل',
    'Price': 'السعر',
    'The highest price is $599.00': 'أعلى سعر $599.00',
    'From': 'من',
    'To': 'إلى',
    'Apply': 'تطبيق',
    'Clear all': 'مسح الكل',
    'Featured': 'مميز',
    'Most relevant': 'الأكثر صلة',
    'Best selling': 'الأكثر مبيعاً',
    'Alphabetically, A-Z': 'أبجدياً أ-ي',
    'Alphabetically, Z-A': 'أبجدياً ي-أ',
    'Price, low to high': 'السعر من الأقل للأعلى',
    'Price, high to low': 'السعر من الأعلى للأقل',
    'Date, old to new': 'الأقدم أولاً',
    'Date, new to old': 'الأحدث أولاً',
    'Founded by three women in the fall of 2019 with a philosophy of leisure in luxury.': 'أسستها ثلاث نساء في خريف 2019 بفلسفة الرفاهية والأناقة.',
    'Founded in 2019': 'تأسست في 2019',
    'A vision conceived from the idea of designing functionally refined pieces to exist in the space between contemporary elegance and nonchalance.': 'رؤية وُلدت من فكرة تصميم قطع عملية راقية تعيش في المساحة بين الأناقة المعاصرة والبساطة.',
    'Our Values': 'قيمنا',
    'Our values inform everything that we do. From our founding we knew that we had to do everything a little bit differently if were to live up to our own standards.': 'قيمنا تحكم كل ما نفعله. منذ التأسيس عرفنا أننا يجب أن نفعل كل شيء بطريقة مختلفة قليلاً لنصل إلى معاييرنا.',
    'Sustainability': 'الاستدامة',
    'Every piece is sustainably made: from the labour that we use to the materials.': 'كل قطعة تُصنع باستدامة: من العمالة التي نستخدمها إلى المواد.',
    'Transparency': 'الشفافية',
    'We\'re transparent about costs and work with our customers to deliver exceptional value.': 'نحن شفافون في التكاليف ونعمل مع عملائنا لتقديم قيمة استثنائية.',
    'Fairness': 'الإنصاف',
    'We treat all of our stakeholders with an enduring sense of fairness and integrity.': 'نعامل جميع شركائنا بإحساس دائم بالإنصاف والنزاهة.',
    '"Absolutely unparalleled products and service. I\'m confident that they\'ll be the next big thing in its industry, and that its products will be timeless."': '«منتجات وخدمة بلا منافس. أنا واثق أنهم سيكونون الاسم الكبير القادم في مجالهم، وأن منتجاتهم ستظل خالدة.»',
    'All product imagery and descriptions belong to and have been graciously provided by': 'جميع صور المنتجات وأوصافها مملوكة ومقدمة بكرم من',
    'and are displayed for demonstration purposes only. You can buy their products on their': 'وتُعرض لأغراض العرض فقط. يمكنك شراء منتجاتهم من',
    'online store': 'المتجر الإلكتروني',
    'Lara and Matt Fells founded St. Agni in 2014, with the intention of creating pieces they couldn’t find. A vision conceived from the idea of designing functionally refined pieces to exist in the space between the progressive contemporary and nonchalance.': 'أسست لارا ومات فيلز St. Agni في 2014 بهدف ابتكار قطع لم يجدوها. رؤية وُلدت من فكرة تصميم قطع عملية راقية تعيش بين المعاصرة الجريئة والبساطة.',
    'St. Agni spans across tailoring, outerwear, knitwear, footwear and accessories in modern silhouettes and natural fabrications maintaining their fundamental values of responsible business and considered design.': 'تمتد St. Agni عبر الخياطة الراقية والمعاطف والتريكو والأحذية والإكسسوارات بقصات عصرية وأقمشة طبيعية، مع الحفاظ على قيمها الأساسية في المسؤولية والتصميم المدروس.',
    'Meet the Designers': 'تعرّف على المصممين',
    'May 6, 2025': '6 مايو 2025',
    'Our Partners, Our Commitment': 'شركاؤنا والتزامنا',
    'Free Shipping': 'شحن مجاني',
    'Free shipping on all orders over $100. Pieces are shipped via next day delivery anywhere in the USA.': 'شحن مجاني لكل الطلبات فوق 100 دولار. تُشحن القطع بتوصيل اليوم التالي في أي مكان بالولايات المتحدة.',
    'Every piece of Falconette is beautifully wrapped. Each piece is a gift even if that gift is to yourself.': 'كل قطعة من Falconette مغلفة بأناقة. كل قطعة هي هدية، حتى لو كانت لك.',
    'All product imagery and descriptions have been graciously provided by': 'جميع صور المنتجات وأوصافها مقدمة بكرم من',
    'and are displayed for demonstration purposes only. You can buy their products on their': 'وتُعرض لأغراض العرض فقط. يمكنك شراء منتجاتهم من',
    ' The contact form below is purely for demonstration.': ' نموذج التواصل أدناه للعرض فقط.',
    'Name': 'الاسم',
    'Email': 'البريد الإلكتروني',
    'Phone Number': 'رقم الهاتف',
    'Message': 'الرسالة',
    'Send message': 'إرسال الرسالة',
    'Our store': 'متجرنا',
    '123 Water St.': '123 شارع ووتر',
    'Vancouver, BC F1L 2U3': 'فانكوفر، كولومبيا البريطانية F1L 2U3',
    '(604) 000-000': '(604) 000-000',
    'Weekdays: 10am – 5pm': 'أيام الأسبوع: 10 صباحاً – 5 مساءً',
    'Saturdays: 11am – 5pm': 'السبت: 11 صباحاً – 5 مساءً',
    'Sundays: 12pm – 4pm': 'الأحد: 12 ظهراً – 4 مساءً',
    'Fall Collection': 'مجموعة الخريف',
    'Drawing from a diverse collection of inspiration, our fall lookbook combines minimalist flair with sustainable fabrics.': 'مستوحاة من مجموعة متنوعة من الإلهام، يجمع لوك بوك الخريف بين البساطة والأقمشة المستدامة.',
    'Inspiration': 'الإلهام',
    'Our fall lookbook is inspired by the transition of seasons': 'لوك بوك الخريف مستوحى من تحول الفصول',
    'A refined and minimal': 'مجموعة راقية وبسيطة',
    'collection of dresses': 'من الفساتين',
    'shop now': 'تسوّق الآن',
    'Introducing the Portugese Linen Blazer.': 'نقدّم بليزر الكتان البرتغالي.',
    'Our digital runway.': 'منصة عرضنا الرقمية.',
    'watch now': 'شاهد الآن',
    'The all new marino collection.': 'مجموعة مارينو الجديدة كلياً.',
    '"I wanted each piece of express something and to communicate something about its wearer that was mysterious and beautiful."': '«أردت أن تعبّر كل قطعة عن شيء، وأن تنقل عن من ترتديها شيئاً غامضاً وجميلاً.»',
    'Falconette\'s Lead Designer': 'المصمم الرئيسي في Falconette',
    'Balance': 'التوازن',
    'The whole collection has been designed to form the bedrock of a new wardrobe. The entire collection is wearable from the day one.': 'صُممت المجموعة كاملة لتكون أساس خزانة جديدة، وكل قطعها قابلة للارتداء من اليوم الأول.',
    'Harmony': 'الانسجام',
    'It\'s always in the details. Each piece carries the mark of its maker. We wouldn\'t have it any other way.': 'التفاصيل هي كل شيء. كل قطعة تحمل بصمة صانعها، ولا نريدها بأي طريقة أخرى.',
    'Our new luxury sustainable basics.': 'أساسياتنا الفاخرة المستدامة الجديدة.',
    'Complete sets to perfect look.': 'أطقم كاملة لإطلالة مثالية.',
    'Strapless or no — everything is covered.': 'بدون حمالات أو معها — كل شيء مغطى.',
    'shop dresses': 'تسوّق الفساتين',
    'There\'s always more to discover.': 'هناك دائماً المزيد لاكتشافه.',
    'Thanks for watching': 'شكراً للمشاهدة',
    'Items from our fall lookbook will be in stock shortly. Stay tuned below for more updates.': 'قطع لوك بوك الخريف ستتوفر قريباً. تابعنا بالأسفل للمزيد.',
    'Shop now': 'تسوّق الآن',
    'Welcome to Fall': 'أهلاً بالخريف',
    'Our new collection is ready for pre-order.': 'مجموعتنا الجديدة جاهزة للطلب المسبق.',

    // product page
    'Your payment information is processed securely. We do not store credit card details nor have access to your credit card information.': 'تُعالج معلومات الدفع بأمان. نحن لا نخزّن بيانات بطاقتك ولا نصل إليها.',
    'We want you to be completely satisfied with your online purchase. If you change your mind for any reason, we’ll gladly accept a return within 21 days of purchase.': 'نريدك راضياً تماماً عن مشترياتك. إذا غيّرت رأيك لأي سبب، نقبل الاسترجاع خلال 21 يوماً من الشراء.',
    'All orders placed prior to 11am will be dispatched the same day. Domestic and international rates are approximations. Exact rates will be provided at checkout.': 'كل الطلبات قبل الساعة 11 صباحاً تُشحن في نفس اليوم. أسعار الشحن المحلي والدولي تقديرية، ويتحدد السعر النهائي عند إتمام الشراء.',
    'Estimate shipping': 'احسب الشحن',
    'Shipping estimator': 'حاسبة الشحن',
    'Postal/Zip Code': 'الرمز البريدي',
    'Province': 'المحافظة',
    'Get rates': 'عرض الأسعار',
    'Stock': 'المخزون',
    'Size guide': 'دليل المقاسات',
    'Women\'s Apparel Sizing Chart': 'جدول مقاسات الملابس النسائية',
    'Chest': 'الصدر',
    'Length': 'الطول',
    'Waist': 'الخصر',
    'Hip': 'الورك',
    'All measurements are in cm. If you are unsure of fit, please do not hesitate to contact us.': 'جميع القياسات بالسنتيمتر. إذا لم تكن متأكداً من المقاس، تواصل معنا.',
    'Materials': 'المواد',
    'Fit Guide': 'دليل القياس',
    'Care Guide': 'العناية',
    'Adding product to your cart': 'جارٍ إضافة المنتج إلى سلتك',
    'Recommended': 'مقترحات',
    'You might want to take a closer look.': 'قد ترغب في إلقاء نظرة أقرب.',
    'An enduring collection of wardrobe staples.': 'مجموعة خالدة من أساسيات الخزانة.',
    'Sale': 'خصم',
    'Sold out': 'نفدت الكمية',
    'New': 'جديد',

    // product titles
    'Akabe Top': 'توب أكابي',
    'Alba Top': 'توب ألبا',
    'Amo Trousers': 'بنطال آمو',
    'Aude Trousers': 'بنطال أود',
    'Dore Knit Top': 'توب دور التريكو',
    'Leal Dress': 'فستان ليال',
    'Lora Dress': 'فستان لورا',
    'Lyon Dress': 'فستان ليون',
    'Milan Trousers': 'بنطال ميلانو',
    'Min Knit Dress': 'فستان مين التريكو',
    'Min Knit Pants': 'بنطال مين التريكو',
    'Min Knit Tank Top': 'توب مين التريكو',
    'Teos Knit Leggings': 'ليجنز تيوس التريكو',
    'Tolna Knit Tunic': 'تونيك تولنا التريكو',
    'Ugo Trousers': 'بنطال أوغو',
    'Vas Knit Dress': 'فستان فاس التريكو',
    'Vas Knit Tank Top': 'توب فاس التريكو',
    'Yeva Top': 'توب ييفا',
    'Yon Blazer': 'بليزر يون',
    'Zola Knit Long Shorts': 'شورت زولا التريكو الطويل',
    'Zola Knit Pants': 'بنطال زولا التريكو',
    'Zola Knit Shorts': 'شورت زولا التريكو',
    'Paris Dress': 'فستان باريس',

    // colours
    'Black': 'أسود',
    'Tan': 'بيج',
    'Floral white': 'أبيض مزهّر',
    'Light Fawn': 'بيج فاتح',
    'Oak': 'بلوط',
    'White': 'أبيض',
    'Ivory': 'عاجي',
  };

  var attributeMap = {
    'Search': 'بحث',
    'Clear search': 'مسح البحث',
    'Email address': 'البريد الإلكتروني',
    'What are you looking for?': 'عن ماذا تبحث؟',
    'Open menu modal': 'فتح القائمة',
    'Open search modal': 'فتح البحث',
    'Open cart modal': 'فتح السلة',
    'Close': 'إغلاق',
    'Add product quantity': 'زيادة الكمية',
    'Subtract product quantity': 'تقليل الكمية',
    'Remove': 'إزالة',
    'Quantity': 'الكمية',
    'Postal/Zip Code': 'الرمز البريدي',
  };

  var extraPhrases = [
    ['Sold out', 'نفدت الكمية'],
    ['Add to cart', 'أضف إلى السلة'],
    ['View the full product details', 'عرض تفاصيل المنتج'],
    ['Regular price', 'السعر العادي'],
    ['Unit price', 'سعر الوحدة'],
    ['Subscribe', 'اشترك'],
    ['Checkout', 'إتمام الشراء'],
    ['Continue shopping', 'متابعة التسوق'],
  ];

  function normalize(s) {
    return String(s || '').replace(/\s+/g, ' ').trim();
  }

  function translateTextNodes(root) {
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null, false);
    var node;
    while ((node = walker.nextNode())) {
      var raw = node.nodeValue;
      var key = normalize(raw);
      if (!key) continue;
      var translated = AR[key];
      if (translated !== undefined) {
        node.nodeValue = raw.replace(key, translated);
        continue;
      }
      for (var i = 0; i < extraPhrases.length; i++) {
        if (key.indexOf(extraPhrases[i][0]) !== -1) {
          node.nodeValue = raw.replace(extraPhrases[i][0], extraPhrases[i][1]);
          break;
        }
      }
    }
  }

  function translateAttributes(root) {
    root.querySelectorAll('[placeholder],[aria-label],[title],[alt]').forEach(function (el) {
      ['placeholder', 'aria-label', 'title', 'alt'].forEach(function (attr) {
        var v = el.getAttribute(attr);
        if (v && attributeMap[v]) el.setAttribute(attr, attributeMap[v]);
      });
    });
  }

  function apply() {
    if (lang === 'ar') {
      document.documentElement.lang = 'ar';
      document.documentElement.dir = 'rtl';
      document.body.classList.add('spark-ar');
      translateTextNodes(document.body);
      translateAttributes(document.body);
      // meta / titles can remain bilingual; translate primary nav items only.
      document.dispatchEvent(new CustomEvent('spark:language-applied', { detail: { lang: 'ar' } }));
    } else {
      document.documentElement.lang = 'en';
      document.documentElement.dir = 'ltr';
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', apply);
  } else {
    apply();
  }

  window.SparkI18n = { apply: apply, map: AR };
})();
