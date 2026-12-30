/**
 * حاسبة فواتير الوكالة — المصدر الوحيد لأرقام كشف الحساب.
 *
 * كانت جوه agencyController، والكرون كان بيحسب المتأخرات بمعادلة تانية،
 * فالإشعار كان بيقول رقم والفواتير بتقول رقم مختلف. دلوقتي الاتنين بيستخدموا
 * نفس الدالة دي: أي تعديل على معادلة الأتعاب بيحصل في مكان واحد.
 */

const agencyFinanceBridge = require('./agencyFinanceBridgeService');

/** العملة الافتراضية لو الوكالة مااختارتش — نفس افتراضي إعدادات الوكالة. */
const DEFAULT_CURRENCY = 'ج.م';

/** الخدمات المتعاقد عليها الشهرية (ONE_TIME مش بتتكرر كل شهر). */
function monthlyServicesTotal(client) {
    const services = Array.isArray(client.services) ? client.services : [];
    return services
        .filter((s) => s && s.status !== 'paused' && s.billing !== 'ONE_TIME')
        .reduce((sum, s) => sum + (Number(s.price) || 0), 0);
}

function calculateClientFee(client, perf = {}, currency = DEFAULT_CURRENCY) {
    const pricingModel = client.pricingModel || 'RETAINER';
    const currencyLabel = currency || DEFAULT_CURRENCY;
    const spend = Number(perf.adSpend !== undefined ? perf.adSpend : (client.currentSpend || 0));
    const sales = Number(perf.salesRevenue !== undefined ? perf.salesRevenue : (client.monthlySales || 0));
    const orders = Number(perf.ordersCount !== undefined ? perf.ordersCount : (client.monthlyOrders || 0));
    const units = Number(perf.unitsSold !== undefined ? perf.unitsSold : (client.monthlyUnits || 0));

    const rate = Number(client.pricingRate || 0);
    const feePerOrder = Number(client.feePerOrder || 0);
    const feePerItem = Number(client.feePerItem || 0);
    const baseRetainer = Number(client.baseRetainer !== undefined ? client.baseRetainer : (client.monthlyRetainer || 0));

    let fee = 0;
    let calculationExplanation = '';

    switch (pricingModel) {
        case 'PERCENT_SPEND':
            fee = Math.round(spend * (rate / 100));
            calculationExplanation = `${rate}% من إجمالي الإنفاق الإعلاني (${spend.toLocaleString()} ${currencyLabel})`;
            break;
        case 'PERCENT_SALES':
            fee = Math.round(sales * (rate / 100));
            calculationExplanation = `${rate}% من إجمالي المبيعات (${sales.toLocaleString()} ${currencyLabel})`;
            break;
        case 'FIXED_ORDER':
            fee = Math.round(orders * feePerOrder);
            calculationExplanation = `${feePerOrder} ${currencyLabel} لكل طلب × ${orders} طلب`;
            break;
        case 'FIXED_ITEM':
            fee = Math.round(units * feePerItem);
            calculationExplanation = `${feePerItem} ${currencyLabel} لكل قطعة مباعة × ${units} قطعة`;
            break;
        case 'HYBRID': {
            const hybridType = client.hybridType || 'PERCENT_SPEND';
            let commission = 0;
            let commExp = '';
            if (hybridType === 'PERCENT_SPEND') {
                commission = Math.round(spend * (rate / 100));
                commExp = `+ عمولة ${rate}% من الإنفاق (${commission.toLocaleString()} ${currencyLabel})`;
            } else if (hybridType === 'PERCENT_SALES') {
                commission = Math.round(sales * (rate / 100));
                commExp = `+ عمولة ${rate}% من المبيعات (${commission.toLocaleString()} ${currencyLabel})`;
            } else if (hybridType === 'FIXED_ORDER') {
                commission = Math.round(orders * feePerOrder);
                commExp = `+ عمولة ${feePerOrder} ${currencyLabel} لكل طلب × ${orders} (${commission.toLocaleString()} ${currencyLabel})`;
            }
            fee = baseRetainer + commission;
            calculationExplanation = `اشتراك ثابت (${baseRetainer.toLocaleString()} ${currencyLabel}) ${commExp}`;
            break;
        }
        case 'RETAINER':
        default:
            fee = baseRetainer;
            calculationExplanation = `اشتراك شهري ثابت (${baseRetainer.toLocaleString()} ${currencyLabel})`;
            break;
    }

    return { fee, calculationExplanation, spend, sales, orders, units };
}

/** كشف حساب عميل واحد — المصدر الوحيد لأرقام الفواتير (الشاشة/التصدير/الرابط العام/الكرون). */
function buildClientStatement(
    client,
    month,
    treasuryStatusMap = new Map(),
    currency = DEFAULT_CURRENCY,
    custodyThreshold = 0,
) {
    const logs = Array.isArray(client.monthlyLogs) ? client.monthlyLogs : [];
    // الأرقام المباشرة على العميل (currentSpend …) بتخص الشهر الحالي فقط.
    // قبل كده كانت بتتستخدم كـfallback لأي شهر، فالتقارير التاريخية كانت بتكرر أرقام الشهر الحالي.
    const isCurrentMonth = month === new Date().toISOString().slice(0, 7);
    const monthLog = logs.find((l) => l.month === month) || {
        month,
        adSpend: isCurrentMonth ? client.currentSpend || 0 : 0,
        salesRevenue: isCurrentMonth ? client.monthlySales || 0 : 0,
        ordersCount: isCurrentMonth ? client.monthlyOrders || 0 : 0,
        unitsSold: isCurrentMonth ? client.monthlyUnits || 0 : 0,
        isPaid: false,
    };

    const feeInfo = calculateClientFee(client, monthLog, currency);
    const extraServices = Array.isArray(client.extraServices) ? client.extraServices : [];
    const monthExtras = extraServices.filter((s) => !s.month || s.month === month);
    const extraServicesSum = monthExtras.reduce((sum, s) => sum + (Number(s.amount) || 0), 0);

    const subscribedServices = (Array.isArray(client.services) ? client.services : []).filter(
        (s) => s && s.status !== 'paused'
    );
    const servicesSum = monthlyServicesTotal(client);

    const totalAmount = feeInfo.fee + extraServicesSum + servicesSum;
    const legacyPaid = Boolean(monthLog.isPaid);

    // الدفعات هي المصدر؛ isPaid القديم يفضل fallback للبيانات قبل الميزة
    // دفعات تمويل الإعلانات أمانة عند الوكالة — مش سداد فاتورة، فما تدخلش في paidAmount
    const payments = Array.isArray(client.payments) ? client.payments : [];
    const monthPayments = payments.filter((p) => p && p.month === month);
    const feePayments = monthPayments.filter((p) => p.kind !== 'AD_FUNDING');
    const adFundingPayments = monthPayments.filter((p) => p.kind === 'AD_FUNDING');
    const paidAmount = feePayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    const adsFunded = adFundingPayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    const remainingAmount = Math.max(0, totalAmount - paidAmount);
    const paymentStatus =
        (totalAmount > 0 || paidAmount > 0) && paidAmount >= totalAmount
            ? 'paid'
            : paidAmount > 0
                ? 'partial'
                : legacyPaid
                    ? 'paid'
                    : 'unpaid';
    const isPaid = paymentStatus === 'paid';
    const lastPayment = feePayments
        .slice()
        .sort((a, b) => String(b.createdAt || b.date || '').localeCompare(String(a.createdAt || a.date || '')))[0];

    const spend = feeInfo.spend;
    const sales = feeInfo.sales;
    const orders = feeInfo.orders;
    const units = feeInfo.units;
    const roas = spend > 0 ? Number((sales / spend).toFixed(2)) : 0;
    const cpa = orders > 0 ? Math.round(spend / orders) : 0;
    const aov = orders > 0 ? Math.round(sales / orders) : 0;

    return {
        clientId: client.id,
        clientName: client.name,
        contactPerson: client.contactPerson,
        phone: client.phone,
        email: client.email,
        pricingModel: client.pricingModel || 'RETAINER',
        isOffPlatform: Boolean(client.isOffPlatform),
        month,
        performance: {
            spend,
            sales,
            orders,
            units,
            roas,
            cpa,
            aov,
        },
        baseAgencyFee: feeInfo.fee,
        calculationExplanation: feeInfo.calculationExplanation,
        extraServices: monthExtras,
        extraServicesSum,
        subscribedServices,
        servicesSum,
        totalAmount,
        isPaid,
        paidAt: monthLog.paidAt || (lastPayment ? lastPayment.createdAt || lastPayment.date || null : null),
        paidAmount,
        remainingAmount,
        paymentStatus,
        adFunding: {
            funded: adsFunded,
            spent: spend,
            balance: Math.round((adsFunded - spend) * 100) / 100,
            paymentsCount: adFundingPayments.length,
        },
        // رصيد الأمانة عبر كل الشهور (مش الشهر المختار) + تنبيه النفاد
        adCustody: agencyFinanceBridge.summarizeCustody(client, custodyThreshold),
        payments: monthPayments.map((p) => {
            const state = treasuryStatusMap.get(String(p.id)) || {};
            return {
                ...p,
                treasuryStatus: state.status || 'NONE',
                treasuryPostingId: state.postingId || null,
            };
        }),
        treasury: {
            postedAmount: monthPayments.reduce((sum, p) => {
                const state = treasuryStatusMap.get(String(p.id));
                return state && state.status === 'POSTED' ? sum + (Number(p.amount) || 0) : sum;
            }, 0),
            pendingCount: monthPayments.filter((p) => {
                const state = treasuryStatusMap.get(String(p.id));
                return Boolean(state && state.status === 'PENDING_CONFIRM');
            }).length,
            postedCount: monthPayments.filter((p) => {
                const state = treasuryStatusMap.get(String(p.id));
                return Boolean(state && state.status === 'POSTED');
            }).length,
        },
    };
}

module.exports = {
    DEFAULT_CURRENCY,
    monthlyServicesTotal,
    calculateClientFee,
    buildClientStatement,
};
