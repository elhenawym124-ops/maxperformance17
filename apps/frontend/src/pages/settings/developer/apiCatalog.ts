/**
 * Curated public API catalog for the Developer Hub documentation.
 *
 * Only endpoints that are deliberately exposed on /api/v1/public/ext are
 * listed here
 * - internal/admin routes are never part of this catalog. The catalog feeds
 * three outputs: the in-app reference, the cURL samples, and the downloadable
 * Postman / OpenAPI documents.
 */
export interface DevApiParam {
  name: string;
  type: "string" | "number" | "boolean" | "date";
  required?: boolean;
  description_ar: string;
  description_en: string;
  example?: string;
}

export interface DevApiEndpoint {
  id: string;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  scope: string;
  summary_ar: string;
  summary_en: string;
  description_ar: string;
  description_en: string;
  params?: DevApiParam[];
  requestBodyExample?: unknown;
  responseExample: unknown;
}

export interface DevApiGroup {
  id: string;
  name_ar: string;
  name_en: string;
  endpoints: DevApiEndpoint[];
}

export const API_BASE_PATH = "/api/v1/public/ext";

/** Header name used across samples and exports (HTTP header names are case-insensitive). */
export const PRESENTED_HEADER = "authorization";

const paginationExample = { page: 1, limit: 20, total: 42, pages: 3 };

export const DEV_API_GROUPS: DevApiGroup[] = [
  {
    id: "connection",
    name_ar: "الاتصال",
    name_en: "Connection",
    endpoints: [
      {
        id: "me",
        method: "GET",
        path: "/me",
        scope: "",
        summary_ar: "بيانات المفتاح الحالي",
        summary_en: "Current key info",
        description_ar: "يعيد اسم المفتاح وصلاحياته وهوية الشركة - للتحقق من صحة الإعداد.",
        description_en: "Returns the key name, scopes and company identity - a quick setup check.",
        params: [],
        responseExample: {
          success: true,
          key: { id: "cm123…", name: "Postman", maskedKey: "mxp_live_a1b2c3d4••••••••", scopes: ["products:read"], rateLimitPerMin: 60 },
          companyId: "cm_company…",
        },
      },
      {
        id: "api-status",
        method: "GET",
        path: "/status",
        scope: "",
        summary_ar: "حالة الـ API والإصدارات",
        summary_en: "API Status & Versions",
        description_ar: "فحص الجاهزية والإصدارات المدعومة وسقف الترقيم (حتى 250 أو Cursor).",
        description_en: "Public health check, supported API versions and cursor pagination limits.",
        responseExample: { success: true, status: "operational", currentVersion: "2026-10" },
      },
      {
        id: "api-changelog",
        method: "GET",
        path: "/changelog",
        scope: "",
        summary_ar: "سجل تغييرات الـ API",
        summary_en: "API Changelog & Policy",
        description_ar: "تاريخ التحديثات ربع السنوية وسياسة الدعم لمدة 12 شهراً قبل الإهلاك.",
        description_en: "Quarterly version changelog and 12-month deprecation policy.",
        responseExample: { success: true, currentVersion: "2026-10", changelog: [] },
      },
      {
        id: "api-errors",
        method: "GET",
        path: "/errors",
        scope: "",
        summary_ar: "كتالوج الأخطاء و 429",
        summary_en: "Error Codes & Rate Limit Catalog",
        description_ar: "مرجع أكواد الأخطاء (401/403/422/429) ورؤوس Retry-After.",
        description_en: "Full reference of error codes and 429 Retry-After headers.",
        responseExample: { success: true, errors: [] },
      },
    ],
  },
  {
    id: "products",
    name_ar: "المنتجات",
    name_en: "Products",
    endpoints: [
      {
        id: "products-list",
        method: "GET",
        path: "/products",
        scope: "products:read",
        summary_ar: "قائمة المنتجات",
        summary_en: "List products",
        description_ar: "قائمة منتجات الشركة مع بحث وترقيم صفحات.",
        description_en: "Company products with search and pagination.",
        params: [
          { name: "search", type: "string", description_ar: "بحث بالاسم أو الكود", description_en: "Search by name or SKU", example: "حذاء" },
          { name: "page", type: "number", description_ar: "رقم الصفحة (تبدأ من 1)", description_en: "Page number (starts at 1)", example: "1" },
          { name: "limit", type: "number", description_ar: "عدد النتائج بالصفحة (حتى 100)", description_en: "Page size (max 100)", example: "20" },
          { name: "active", type: "boolean", description_ar: "فلترة على المنتجات النشطة/المتوقفة", description_en: "Filter by active state", example: "true" },
        ],
        responseExample: {
          success: true,
          data: [{ id: "prod_1", name: "حذاء رياضي", sku: "SH-001", price: "799.00", stock: 12, isActive: true, mainImage: "https://…", categoryId: "cat_1", createdAt: "2026-09-01T10:00:00.000Z" }],
          pagination: paginationExample,
        },
      },
      {
        id: "products-get",
        method: "GET",
        path: "/products/{id}",
        scope: "products:read",
        summary_ar: "تفاصيل منتج",
        summary_en: "Product details",
        description_ar: "تفاصيل كاملة لمنتج واحد.",
        description_en: "Full details for a single product.",
        params: [
          { name: "id", type: "string", required: true, description_ar: "معرّف المنتج", description_en: "Product id", example: "prod_1" },
        ],
        responseExample: {
          success: true,
          data: { id: "prod_1", name: "حذاء رياضي", description: "…", sku: "SH-001", price: "799.00", stock: 12, isActive: true, images: "url1,url2", barcode: "6221031…", createdAt: "2026-09-01T10:00:00.000Z" },
        },
      },
      {
        id: "products-create",
        method: "POST",
        path: "/products",
        scope: "products:write",
        summary_ar: "إنشاء منتج",
        summary_en: "Create product",
        description_ar: "إضافة منتج جديد للمتجر وإطلاق ويب هوك products/create.",
        description_en: "Create a new product and emit products/create webhook.",
        requestBodyExample: { name: "حذاء رياضي كلاسيك", sku: "SH-002", price: 650, stock: 25, isActive: true },
        responseExample: { success: true, data: { id: "prod_2", name: "حذاء رياضي كلاسيك", sku: "SH-002", price: "650.00" } },
      },
      {
        id: "products-update",
        method: "PUT",
        path: "/products/{id}",
        scope: "products:write",
        summary_ar: "تعديل منتج",
        summary_en: "Update product",
        description_ar: "تعديل بيانات أو سعر أو حالة منتج وإطلاق products/update.",
        description_en: "Update an existing product and emit products/update.",
        params: [{ name: "id", type: "string", required: true, description_ar: "معرّف المنتج", description_en: "Product id", example: "prod_1" }],
        requestBodyExample: { price: 720, isActive: true },
        responseExample: { success: true, data: { id: "prod_1", price: "720.00" } },
      },
      {
        id: "products-delete",
        method: "DELETE",
        path: "/products/{id}",
        scope: "products:write",
        summary_ar: "أرشفة/حذف منتج",
        summary_en: "Delete product",
        description_ar: "حذف مرن للمنتج وإطلاق products/delete.",
        description_en: "Soft-delete product and emit products/delete.",
        params: [{ name: "id", type: "string", required: true, description_ar: "معرّف المنتج", description_en: "Product id", example: "prod_1" }],
        responseExample: { success: true, data: { id: "prod_1", deleted: true } },
      },
    ],
  },
  {
    id: "inventory",
    name_ar: "المخزون",
    name_en: "Inventory",
    endpoints: [
      {
        id: "inventory-list",
        method: "GET",
        path: "/inventory",
        scope: "inventory:read",
        summary_ar: "مستويات المخزون",
        summary_en: "Stock levels",
        description_ar: "أرصدة المخزون مرتبة من الأقل للأعلى مع ملخص إجمالي.",
        description_en: "Stock levels sorted ascending with a totals summary.",
        params: [
          { name: "lowStock", type: "boolean", description_ar: "أرجع فقط الأصناف تحت الحد", description_en: "Only items under the threshold", example: "true" },
          { name: "lowStockThreshold", type: "number", description_ar: "حد المخزون المنخفض (افتراضي 5)", description_en: "Low-stock threshold (default 5)", example: "5" },
          { name: "page", type: "number", description_ar: "رقم الصفحة", description_en: "Page number", example: "1" },
          { name: "limit", type: "number", description_ar: "عدد النتائج بالصفحة", description_en: "Page size", example: "20" },
        ],
        responseExample: {
          success: true,
          data: [{ id: "prod_1", name: "حذاء رياضي", sku: "SH-001", stock: 2, isActive: true, trackInventory: true }],
          summary: { totalProducts: 42, totalStock: 310, lowStockThreshold: 5 },
          pagination: paginationExample,
        },
      },
      {
        id: "inventory-adjust",
        method: "POST",
        path: "/inventory/adjust",
        scope: "inventory:write",
        summary_ar: "تحديث رصيد المخزون",
        summary_en: "Adjust inventory level",
        description_ar: "تعديل الرصيد بالزيادة/النقصان (mode: delta) أو التعيين المباشر (mode: set).",
        description_en: "Adjust stock delta or set exact stock count inside a transaction.",
        requestBodyExample: { productId: "prod_1", mode: "delta", quantity: 10, reason: "stock_restock" },
        responseExample: { success: true, data: { productId: "prod_1", previousStock: 2, stock: 12, delta: 10 } },
      },
    ],
  },
  {
    id: "orders",
    name_ar: "الطلبات",
    name_en: "Orders",
    endpoints: [
      {
        id: "orders-list",
        method: "GET",
        path: "/orders",
        scope: "orders:read",
        summary_ar: "قائمة الطلبات",
        summary_en: "List orders",
        description_ar: "طلبات الشركة مع فلترة بالحالة والتاريخ، وحقول التسليم والربط الإعلاني ومجموع القطع.",
        description_en: "Company orders with status/date filters, delivery timestamps, marketing attribution, and item quantities.",
        params: [
          { name: "status", type: "string", description_ar: "حالة الطلب (مثال: PENDING)", description_en: "Order status (e.g. PENDING)", example: "PENDING" },
          { name: "paymentStatus", type: "string", description_ar: "حالة الدفع", description_en: "Payment status", example: "PAID" },
          { name: "from", type: "date", description_ar: "من تاريخ (ISO)", description_en: "From date (ISO)", example: "2026-09-01" },
          { name: "to", type: "date", description_ar: "إلى تاريخ (ISO)", description_en: "To date (ISO)", example: "2026-09-30" },
          { name: "page", type: "number", description_ar: "رقم الصفحة", description_en: "Page number", example: "1" },
          { name: "limit", type: "number", description_ar: "عدد النتائج بالصفحة", description_en: "Page size", example: "20" },
        ],
        responseExample: {
          success: true,
          data: [
            {
              id: "ord_1",
              orderNumber: "1024",
              status: "DELIVERED",
              paymentStatus: "PAID",
              paymentMethod: "CASH",
              subtotal: 799,
              shipping: 50,
              discount: 0,
              total: 849,
              currency: "EGP",
              customerName: "أحمد محمد",
              customerPhone: "01012345678",
              city: "القاهرة",
              governorate: "القاهرة",
              confirmedAt: "2026-10-01T09:30:00.000Z",
              createdAt: "2026-10-01T09:00:00.000Z",
              totalQuantity: 2,
              deliveredAt: "2026-10-03T14:15:00.000Z",
              collectedCodAmount: 849,
              attribution: {
                utmSource: "facebook",
                utmMedium: "cpc",
                utmCampaign: "winter_clearance",
                utmTerm: null,
                utmContent: "video_ad_1",
                campaignId: "cmp_123456789",
                adSetId: "adset_987654321",
                adId: "ad_555666777",
                fbclid: "fb_click_xyz",
                gclid: null,
                couponCode: "WINTER10",
              },
              rejectionReason: null,
            },
          ],
          pagination: paginationExample,
        },
      },
      {
        id: "orders-get",
        method: "GET",
        path: "/orders/{id}",
        scope: "orders:read",
        summary_ar: "تفاصيل طلب",
        summary_en: "Order details",
        description_ar: "بيانات الطلب مع بنود المنتجات ومجموع القطع وحقول التسليم والربط الإعلاني.",
        description_en: "Order details including line items, total quantity, delivery timestamps, and marketing attribution.",
        params: [
          { name: "id", type: "string", required: true, description_ar: "معرّف الطلب أو رقمه", description_en: "Order id or order number", example: "ord_1" },
        ],
        responseExample: {
          success: true,
          data: {
            id: "ord_1",
            orderNumber: "1024",
            status: "DELIVERED",
            customStatusCode: null,
            paymentStatus: "PAID",
            paymentMethod: "CASH",
            subtotal: 799,
            tax: 0,
            shipping: 50,
            discount: 0,
            total: 849,
            currency: "EGP",
            customerName: "أحمد محمد",
            customerPhone: "01012345678",
            customerEmail: "ahmed@example.com",
            city: "القاهرة",
            governorate: "القاهرة",
            notes: null,
            confirmedAt: "2026-10-01T09:30:00.000Z",
            createdAt: "2026-10-01T09:00:00.000Z",
            updatedAt: "2026-10-03T14:15:00.000Z",
            items: [
              {
                id: "item_1",
                productId: "prod_1",
                productName: "حذاء رياضي",
                quantity: 2,
                price: "399.50",
              },
            ],
            totalQuantity: 2,
            deliveredAt: "2026-10-03T14:15:00.000Z",
            collectedCodAmount: 849,
            attribution: {
              utmSource: "facebook",
              utmMedium: "cpc",
              utmCampaign: "winter_clearance",
              utmTerm: null,
              utmContent: "video_ad_1",
              campaignId: "cmp_123456789",
              adSetId: "adset_987654321",
              adId: "ad_555666777",
              fbclid: "fb_click_xyz",
              gclid: null,
              couponCode: "WINTER10",
            },
            rejectionReason: null,
          },
        },
      },
      {
        id: "orders-create",
        method: "POST",
        path: "/orders",
        scope: "orders:write",
        summary_ar: "إنشاء طلب جديد",
        summary_en: "Create order",
        description_ar: "إنشاء طلب مع خصم تلقائي من المخزون وإطلاق ويب هوك order.created.",
        description_en: "Create an order with atomic inventory deduction and trigger order.created.",
        requestBodyExample: {
          customerName: "أحمد محمد",
          customerPhone: "01012345678",
          city: "القاهرة",
          shipping: 50,
          items: [{ productId: "prod_1", quantity: 2 }],
        },
        responseExample: { success: true, data: { id: "ord_new_1", orderNumber: "EXT-1001", status: "PENDING", total: 1648 } },
      },
      {
        id: "orders-update-status",
        method: "PATCH",
        path: "/orders/{id}/status",
        scope: "orders:write",
        summary_ar: "تحديث حالة الطلب والدفع والشحن",
        summary_en: "Update order status",
        description_ar: "تغيير حالة الطلب أو الدفع أو رقم التتبع وإطلاق أحداث status_updated / fulfillments / refunds.",
        description_en: "Transition order/payment status or tracking number and trigger domain webhooks.",
        params: [{ name: "id", type: "string", required: true, description_ar: "معرّف الطلب أو رقمه", description_en: "Order ID or number", example: "ord_1" }],
        requestBodyExample: { status: "SHIPPED", trackingNumber: "TRB-987654", paymentStatus: "COMPLETED" },
        responseExample: { success: true, data: { id: "ord_1", status: "SHIPPED", paymentStatus: "COMPLETED" } },
      },
    ],
  },
  {
    id: "customers",
    name_ar: "العملاء",
    name_en: "Customers",
    endpoints: [
      {
        id: "customers-list",
        method: "GET",
        path: "/customers",
        scope: "customers:read",
        summary_ar: "قائمة العملاء",
        summary_en: "List customers",
        description_ar: "عملاء الشركة مع بحث بالاسم أو الهاتف أو البريد.",
        description_en: "Company customers with name, phone or email search.",
        params: [
          { name: "search", type: "string", description_ar: "بحث بالاسم/الهاتف/البريد", description_en: "Search by name/phone/email", example: "أحمد" },
          { name: "status", type: "string", description_ar: "حالة العميل", description_en: "Customer status", example: "CUSTOMER" },
          { name: "cursor", type: "string", description_ar: "مؤشر التصفح التالي", description_en: "Cursor from pagination.nextCursor" },
          { name: "limit", type: "number", description_ar: "حتى 250 في الصفحة", description_en: "Up to 250 per page", example: "20" },
        ],
        responseExample: {
          success: true,
          data: [{ id: "cust_1", firstName: "أحمد", lastName: "محمد", email: "a@example.com", phone: "010…", status: "CUSTOMER", createdAt: "2026-08-01T10:00:00.000Z" }],
          pagination: paginationExample,
        },
      },
      {
        id: "customers-create",
        method: "POST",
        path: "/customers",
        scope: "customers:write",
        summary_ar: "إضافة عميل",
        summary_en: "Create customer",
        description_ar: "إنشاء عميل جديد وإطلاق ويب هوك customers/create.",
        description_en: "Create customer record and emit customers/create webhook.",
        requestBodyExample: { firstName: "سارة", lastName: "علي", phone: "01099887766", email: "sara@example.com" },
        responseExample: { success: true, data: { id: "cust_2", firstName: "سارة", phone: "01099887766" } },
      },
    ],
  },
  {
    id: "webhooks-api",
    name_ar: "الويب هوك (API)",
    name_en: "Webhooks API",
    endpoints: [
      {
        id: "webhooks-list",
        method: "GET",
        path: "/webhooks",
        scope: "webhooks:read",
        summary_ar: "قائمة اشتراكات الويب هوك",
        summary_en: "List webhooks",
        description_ar: "استعراض اشتراكات الويب هوك الخاصة بالشركة (السر مقنّع).",
        description_en: "Lists webhook subscriptions with masked secrets.",
        responseExample: { success: true, data: [] },
      },
      {
        id: "webhooks-create",
        method: "POST",
        path: "/webhooks",
        scope: "webhooks:write",
        summary_ar: "تسجيل اشتراك ويب هوك",
        summary_en: "Create webhook",
        description_ar: "إنشاء ويب هوك بموضوعات محددة + includeFields + filters.",
        description_en: "Subscribe to topics with optional includeFields projection and event filters.",
        requestBodyExample: {
          name: "ERP Sync",
          url: "https://erp.example.com/webhooks/maxp",
          events: "order.created,order.status_updated,inventory_levels/update",
          includeFields: "order.orderNumber,order.status,order.customer.phone",
          filters: { statuses: ["CONFIRMED", "DELIVERED"], minTotal: 200 },
        },
        responseExample: { success: true, data: { id: "whk_1", secretOnce: "whsec_..." } },
      },
    ],
  },
  {
    id: "coupons",
    name_ar: "الكوبونات",
    name_en: "Coupons",
    endpoints: [
      {
        id: "coupons-list",
        method: "GET",
        path: "/coupons",
        scope: "coupons:read",
        summary_ar: "قائمة الكوبونات",
        summary_en: "List coupons",
        description_ar: "كوبونات الخصم مع صلاحيات الاستخدام.",
        description_en: "Discount coupons with usage limits.",
        params: [
          { name: "active", type: "boolean", description_ar: "الكوبونات النشطة فقط", description_en: "Active coupons only", example: "true" },
          { name: "page", type: "number", description_ar: "رقم الصفحة", description_en: "Page number", example: "1" },
          { name: "limit", type: "number", description_ar: "عدد النتائج بالصفحة", description_en: "Page size", example: "20" },
        ],
        responseExample: {
          success: true,
          data: [{ id: "cpn_1", code: "WELCOME10", name: "خصم ترحيبي", type: "PERCENTAGE", value: "10", usageLimit: 100, usageCount: 12, isActive: true, validFrom: "2026-09-01T00:00:00.000Z", validTo: "2026-12-31T23:59:59.000Z" }],
          pagination: paginationExample,
        },
      },
    ],
  },
  {
    id: "analytics",
    name_ar: "التحليلات",
    name_en: "Analytics",
    endpoints: [
      {
        id: "analytics-summary",
        method: "GET",
        path: "/analytics/summary",
        scope: "analytics:read",
        summary_ar: "ملخص الأداء",
        summary_en: "Performance summary",
        description_ar: "ملخص سريع: عدد الطلبات والإيرادات والمنتجات والعملاء.",
        description_en: "Quick summary: orders, revenue, active products and customers.",
        params: [
          { name: "days", type: "number", description_ar: "عدد الأيام (افتراضي 30)", description_en: "Window in days (default 30)", example: "30" },
        ],
        responseExample: {
          success: true,
          data: {
            windowDays: 30,
            orders: 128,
            revenue: "48250.00",
            activeProducts: 42,
            customers: 310,
            recentOrders: [{ id: "ord_1", orderNumber: "1024", total: "899.00", status: "PENDING", createdAt: "2026-10-01T09:00:00.000Z" }],
          },
        },
      },
    ],
  },
  {
    id: "agents",
    name_ar: "وكلاء الذكاء الاصطناعي",
    name_en: "AI Agents",
    endpoints: [
      {
        id: "agents-list",
        method: "GET",
        path: "/agents",
        scope: "agents:read",
        summary_ar: "قائمة وكلاء الشركة الذكاء الاصطناعي",
        summary_en: "List Company AI Agents",
        description_ar: "قائمة الوكلاء المتاحين للشركة مع الوكيل التنفيذي الافتراضي والصلاحيات والقنوات.",
        description_en: "Available AI agents with default copilot status and allowed channels.",
        params: [],
        responseExample: {
          success: true,
          data: {
            defaultAgentSlug: "executive-assistant-agent",
            agents: [
              {
                id: "executive-assistant-agent",
                slug: "executive-assistant-agent",
                name: "سليم - المساعد التنفيذي",
                role: "EXECUTIVE_ASSISTANT",
                title: "المساعد التنفيذي للمنصة وإدارة العمليات",
                description: "المتابعة التنفيذية الشاملة، مؤشرات الأداء، الأوردرات والمخزون، وتفويض المهام.",
                badge: "المساعد التنفيذي",
                isDefault: true,
                allowedChannels: ["DASHBOARD", "WHATSAPP", "EXTERNAL_API"],
                suggestedPrompts: [
                  "أعطني ملخصاً تنفيذياً لحالة البيزنس والمبيعات اليوم",
                  "ما هي أهم النواقص أو العمليات المعلقة التي تحتاج تدخلاً فوري؟",
                ],
              },
              {
                id: "facebook-media-buyer-agent",
                slug: "facebook-media-buyer-agent",
                name: "الميديا باير المحترف",
                role: "MEDIA_BUYER",
                title: "خبير إعلانات ميتا وفيسبوك",
                description: "إدارة الميزانيات، صياغة زوايا البيع، مراقبة الـ CPA وقرارات SCALE و KILL.",
                badge: "إعلانات وتسويق",
                isDefault: false,
                allowedChannels: ["DASHBOARD", "EXTERNAL_API"],
              },
            ],
          },
        },
      },
      {
        id: "agents-chat",
        method: "POST",
        path: "/agents/chat",
        scope: "agents:chat",
        summary_ar: "محادثة مباشرة مع وكيل الشركة",
        summary_en: "Chat with Company Agent",
        description_ar: "إرسال رسالة مباشرة إلى وكيل الشركة الذكي والحصول على الرد الفوري وتنفيذ الأدوات والاحتفاظ بسياق المحادثة عبر sessionId.",
        description_en: "Send a direct message to the company AI agent, get immediate response, and maintain multi-turn memory.",
        params: [
          { name: "message", type: "string", required: true, description_ar: "نص الرسالة أو الاستفسار أو الطلب", description_en: "User message or inquiry", example: "أعطني ملخصاً تنفيذياً لحالة الطلبات والمخزون اليوم" },
          { name: "agentId", type: "string", description_ar: "معرّف الوكيل (اختياري، الافتراضي هو وكيل الشركة المعتمد)", description_en: "Target agent id or slug", example: "executive-assistant-agent" },
          { name: "sessionId", type: "string", description_ar: "معرّف الجلسة لحفظ سياق المحادثة", description_en: "Session ID for multi-turn conversational context", example: "ext_sess_1001" },
        ],
        requestBodyExample: {
          message: "أعطني ملخصاً تنفيذياً لحالة الطلبات والمخزون اليوم",
          agentId: "executive-assistant-agent",
          sessionId: "ext_sess_1001",
          context: {
            channel: "external_crm",
            priority: "high",
          },
        },
        responseExample: {
          success: true,
          data: {
            reply: "إليك ملخص اليوم: إجمالي الطلبات 42 طلب، منها 35 تم تأكيدها و 7 قيد المراجعة. المخزون بحالة جيدة باستثناء منتجين أقل من حد الأمان.",
            agent: {
              id: "executive-assistant-agent",
              name: "سليم - المساعد التنفيذي",
            },
            sessionId: "ext_sess_1001",
            toolCalls: [],
            model: "gemini-2.5-flash",
          },
        },
      },
      {
        id: "agents-history",
        method: "GET",
        path: "/agents/chat/history",
        scope: "agents:read",
        summary_ar: "سجل محادثة الجلسة",
        summary_en: "Session Message History",
        description_ar: "استرجاع تاريخ رسائل جلسة محادثة معينة لمعرفة الحوار السابق.",
        description_en: "Retrieve conversation history for a given sessionId.",
        params: [
          { name: "sessionId", type: "string", required: true, description_ar: "معرّف الجلسة المطلوب استرجاعها", description_en: "Session ID to retrieve", example: "ext_sess_1001" },
        ],
        responseExample: {
          success: true,
          data: {
            sessionId: "ext_sess_1001",
            messages: [
              {
                id: "msg_1",
                role: "user",
                text: "أعطني ملخصاً تنفيذياً لحالة الطلبات اليوم",
                createdAt: "2026-10-22T14:00:00.000Z",
              },
              {
                id: "msg_2",
                role: "assistant",
                text: "إليك ملخص اليوم: إجمالي الطلبات 42 طلب...",
                createdAt: "2026-10-22T14:00:03.000Z",
              },
            ],
          },
        },
      },
      {
        id: "partner-agents-list",
        method: "GET",
        path: "/partner/agents",
        scope: "agents:write",
        summary_ar: "قائمة إيجنتات الشريك",
        summary_en: "List partner agent submissions",
        description_ar: "استعراض مسودات وتقديمات الإيجنت الخاصة بالشريك المعتمد.",
        description_en: "Lists the authenticated agent partner's agent submissions.",
        responseExample: { success: true, data: [] },
      },
      {
        id: "partner-agents-create",
        method: "POST",
        path: "/partner/agents",
        scope: "agents:write",
        summary_ar: "إنشاء مسودة إيجنت شريك",
        summary_en: "Create partner agent submission",
        description_ar: "رفع عقد إيجنت جديد للمتاجر كمسودة قابلة للتجربة والمراجعة (يتطلب شريكاً معتمداً).",
        description_en: "Creates a new partner agent contract draft for testing and review (approved partners only).",
        requestBodyExample: {
          contract: {
            slug: "partner-support-bot",
            name: "وكيل دعم ذكي",
            role: "SUPPORT",
            allowedTools: ["product_search", "order_lookup"],
            marketplace: { category: "support", tier: "pro", priceMonthly: 300, channels: ["whatsapp"] },
            files: { "SOUL.md": "تعليمات الوكيل..." },
          },
        },
        responseExample: { success: true, validation: { valid: true, issues: [] }, data: { id: "sub_123", status: "DRAFT" } },
      },
      {
        id: "partner-agents-update",
        method: "PUT",
        path: "/partner/agents/{id}",
        scope: "agents:write",
        summary_ar: "تعديل مسودة إيجنت شريك",
        summary_en: "Update partner agent submission",
        description_ar: "تحديث عقد مسودة إيجنت قائمة قبل إرسالها للمراجعة.",
        description_en: "Updates an existing partner agent draft prior to submission.",
        params: [
          { name: "id", type: "string", required: true, description_ar: "معرّف التقديم", description_en: "Submission ID", example: "sub_123" },
        ],
        requestBodyExample: { contract: { name: "وكيل دعم محدّث" } },
        responseExample: { success: true, validation: { valid: true, issues: [] }, data: { id: "sub_123", status: "DRAFT" } },
      },
      {
        id: "partner-agents-submit",
        method: "POST",
        path: "/partner/agents/{id}/submit",
        scope: "agents:write",
        summary_ar: "إرسال الإيجنت للمراجعة",
        summary_en: "Submit agent for review",
        description_ar: "تقديم مسودة الإيجنت للمراجعة والاعتماد في السوق.",
        description_en: "Submits a validated draft for marketplace review.",
        params: [
          { name: "id", type: "string", required: true, description_ar: "معرّف التقديم", description_en: "Submission ID", example: "sub_123" },
        ],
        responseExample: { success: true, data: { id: "sub_123", status: "PENDING_REVIEW" } },
      },
    ],
  },
  {
    id: "metafields",
    title_ar: "الحقول المخصصة (Metafields)",
    title_en: "Resource Metafields",
    endpoints: [
      {
        id: "metafields-list",
        method: "GET",
        path: "/metafields",
        scope: "metafields:read",
        summary_ar: "قائمة الحقول المخصصة",
        summary_en: "List resource metafields",
        description_ar: "جلب الحقول المخصصة للمنتجات أو الطلبات أو العملاء (PRODUCT / ORDER / CUSTOMER).",
        description_en: "Lists typed metafields filtered by ownerType, ownerId, and namespace.",
        params: [
          { name: "ownerType", type: "string", required: false, description_ar: "PRODUCT | ORDER | CUSTOMER", description_en: "Resource type", example: "PRODUCT" },
          { name: "ownerId", type: "string", required: false, description_ar: "معرّف المورد", description_en: "Resource ID", example: "prod_123" },
        ],
        responseExample: { success: true, data: [{ id: "mf_1", ownerType: "PRODUCT", ownerId: "prod_123", namespace: "custom", key: "fabric", type: "single_line_text_field", value: "Cotton 100%" }] },
      },
      {
        id: "metafields-upsert",
        method: "POST",
        path: "/metafields",
        scope: "metafields:write",
        summary_ar: "إنشاء أو تحديث حقل مخصص",
        summary_en: "Create or upsert metafield",
        description_ar: "تخزين أو تحديث حقل مخصص بمفتاح فريد لكل مورد (يدعم json, integer, decimal, boolean).",
        description_en: "Upserts a typed metafield keyed by (ownerType, ownerId, namespace, key).",
        requestBodyExample: { ownerType: "PRODUCT", ownerId: "prod_123", namespace: "custom", key: "fabric", type: "single_line_text_field", value: "Cotton 100%" },
        responseExample: { success: true, data: { id: "mf_1", namespace: "custom", key: "fabric", parsedValue: "Cotton 100%" } },
      },
    ],
  },
];

export const ALL_CATALOG_ENDPOINTS = DEV_API_GROUPS.flatMap((group) => group.endpoints);

export const findEndpoint = (id: string): DevApiEndpoint | undefined =>
  ALL_CATALOG_ENDPOINTS.find((endpoint) => endpoint.id === id);

export const requireEndpoint = (id: string): DevApiEndpoint => {
  const found = findEndpoint(id);
  if (found) return found;
  const fallback = ALL_CATALOG_ENDPOINTS[0];
  if (fallback) return fallback;
  throw new Error("API catalog is empty");
};

// ─── cURL ───────────────────────────────────────────────────────────────────
export const buildCurl = (endpoint: DevApiEndpoint, baseUrl: string, presentedKey: string): string => {
  const url = `${baseUrl}${API_BASE_PATH}${endpoint.path.replace("{id}", endpoint.params?.find((p) => p.required)?.example || "id")}`;
  const query = (endpoint.params || [])
    .filter((param) => !param.required && param.example)
    .map((param) => `${param.name}=${encodeURIComponent(param.example as string)}`)
    .join("&");
  const fullUrl = query ? `${url}?${query}` : url;
  const key = presentedKey || "YOUR_API_KEY";
  const lines = [
    `curl -X ${endpoint.method} "${fullUrl}" \\`,
    `  -H "${PRESENTED_HEADER}: Bearer ${key}"`,
  ];
  if (["POST", "PUT", "PATCH"].includes(endpoint.method)) {
    lines.push(`  -H "Content-Type: application/json"`);
    if (endpoint.requestBodyExample) {
      lines.push(`  -d '${JSON.stringify(endpoint.requestBodyExample, null, 2)}'`);
    }
  }
  return lines.join(" \\\n");
};

// ─── Downloads ──────────────────────────────────────────────────────────────
export const downloadJsonFile = (filename: string, data: unknown): void => {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
};

// ─── Postman collection (v2.1) ──────────────────────────────────────────────
export const buildPostmanCollection = (baseUrl: string) => ({
  info: {
    name: "MaxP Merchant API",
    description: "Merchant API. Set the maxp_credential variable to a key from Settings → Developer.",
    schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
  },
  variable: [
    { key: "base_url", value: baseUrl },
    { key: "maxp_credential", value: "" },
  ],
  item: DEV_API_GROUPS.map((group) => ({
    name: group.name_en,
    item: group.endpoints.map((endpoint) => ({
      name: endpoint.summary_en,
      request: {
        method: endpoint.method,
        header: [
          { key: PRESENTED_HEADER, value: "Bearer {{maxp_credential}}" },
          ...(endpoint.method === "POST" ? [{ key: "Content-Type", value: "application/json" }] : []),
        ],
        body:
          endpoint.method === "POST" && endpoint.requestBodyExample
            ? {
                mode: "raw",
                raw: JSON.stringify(endpoint.requestBodyExample, null, 2),
                options: { raw: { language: "json" } },
              }
            : undefined,
        url: {
          raw: `{{base_url}}${API_BASE_PATH}${endpoint.path}?${(endpoint.params || [])
            .filter((param) => !param.required && param.example)
            .map((param) => `${param.name}=${param.example}`)
            .join("&")}`,
          host: ["{{base_url}}"],
          path: `${API_BASE_PATH}${endpoint.path}`.split("/").filter(Boolean),
          query: (endpoint.params || [])
            .filter((param) => !param.required && param.example)
            .map((param) => ({ key: param.name, value: String(param.example) })),
        },
        description: endpoint.description_en,
      },
    })),
  })),
});

// ─── OpenAPI 3.0 document ───────────────────────────────────────────────────
export const buildOpenApiDocument = (baseUrl: string) => ({
  openapi: "3.0.3",
  info: {
    title: "MaxP Merchant API",
    version: "1.0.0",
    description: "Merchant API exposed by the MaxP Developer Hub.",
  },
  servers: [{ url: `${baseUrl}${API_BASE_PATH}` }],
  components: {
    securitySchemes: {
      bearerAuth: { type: "http", scheme: "bearer" },
    },
  },
  security: [{ bearerAuth: [] }],
  paths: ALL_CATALOG_ENDPOINTS.reduce<Record<string, unknown>>((paths, endpoint) => {
    paths[endpoint.path] = {
      [endpoint.method.toLowerCase()]: {
        summary: endpoint.summary_en,
        description: endpoint.description_en,
        tags: [endpoint.id.split("-")[0]],
        parameters: (endpoint.params || []).map((param) => ({
          name: param.name,
          in: endpoint.path.includes(`{${param.name}}`) ? "path" : "query",
          required: Boolean(param.required),
          schema: { type: param.type === "date" ? "string" : param.type },
        })),
        requestBody:
          endpoint.method === "POST" && endpoint.requestBodyExample
            ? {
                required: true,
                content: {
                  "application/json": {
                    schema: { type: "object" },
                    example: endpoint.requestBodyExample,
                  },
                },
              }
            : undefined,
        responses: {
          "200": {
            description: "OK",
            content: {
              "application/json": {
                schema: { type: "object" },
                example: endpoint.responseExample,
              },
            },
          },
        },
      },
    };
    return paths;
  }, {}),
});
