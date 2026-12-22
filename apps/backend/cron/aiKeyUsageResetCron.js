/**
 * تصفير عدّاد الاستخدام اليومي لمفاتيح الذكاء الاصطناعي.
 * ai_keys.currentUsage يُقارن بـ maxRequestsPerDay، وبدون التصفير يتوقف المفتاح نهائياً بعد بلوغ الحد.
 * التحديث idempotent، فتشغيله من أكثر من instance آمن.
 */

const cron = require('node-cron');
const { getSharedPrismaClient } = require('../services/sharedDatabase');

async function resetAiKeyDailyUsage(prisma = getSharedPrismaClient()) {
  const { count } = await prisma.aiKey.updateMany({
    where: { currentUsage: { gt: 0 } },
    data: { currentUsage: 0 },
  });
  return count;
}

function startAiKeyUsageResetCron() {
  cron.schedule('0 0 * * *', async () => {
    try {
      const count = await resetAiKeyDailyUsage();
      console.log(`✅ [AI-KEY-USAGE-RESET] Reset daily usage for ${count} key(s)`);
    } catch (error) {
      console.error('❌ [AI-KEY-USAGE-RESET] Failed:', error.message);
    }
  }, { timezone: 'Africa/Cairo' });
  console.log('✅ [AI-KEY-USAGE-RESET] Daily AI key usage reset cron started');
}

module.exports = { startAiKeyUsageResetCron, resetAiKeyDailyUsage };
