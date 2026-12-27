// A test company with an owner, an employee, one order and one chat, and one person for each portal app. Runs behind guard.cjs, so only on the throwaway database.
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const backend = path.join(__dirname, '../../apps/backend');
const { PrismaClient } = require(path.join(backend, 'prisma/generated/postgresql_v2'));
const bcrypt = require(require.resolve('bcryptjs', { paths: [backend] }));
const { seed: seedPermissions } = require(path.join(backend, 'prisma/seeds/seedPermissions.js'));

const APPS = ['internal-courier-fleet', 'hr-basic', 'order-core', 'facebook-pages-connect', 'unified-inbox', 'crm-lite', 'manual-orders-pro', 'academy-app'];
const account = (email) => ({ email, password: `Tt1!${crypto.randomBytes(9).toString('base64url')}` });

(async () => {
  const db = new PrismaClient();
  await seedPermissions();
  const accounts = {};
  for (const who of ['owner', 'employee', 'client', 'parent', 'teacher']) accounts[who] = account(`${who}@test.local`);
  accounts.courier = { phone: '01000000001', pin: String(crypto.randomInt(1000, 10000)) };
  const hash = (value) => bcrypt.hash(value, 10);

  await db.company.create({ data: { id: 't-co', name: 'شركة تجربة', slug: 't-co', email: 'co@test.local', isActive: true } });
  await db.hRSettings.create({ data: { companyId: 't-co', geofenceEnabled: true, officeLatitude: 30.0444, officeLongitude: 31.2357, geofenceRadius: 200 } });
  for (const [id, role, firstName] of [['owner', 'OWNER', 'منى'], ['employee', 'AGENT', 'كريم']]) {
    const password = await hash(accounts[id].password);
    await db.user.create({ data: { id: `t-${id}`, email: accounts[id].email, password, firstName, lastName: 'تجربة', role, companyId: 't-co', isActive: true, isEmailVerified: true } });
    const staffRole = await db.role.findFirst({ where: { key: role } });
    await db.userCompany.create({ data: { userId: `t-${id}`, companyId: 't-co', role, roleId: staffRole?.id, isActive: true, isDefault: true } });
  }
  for (const slug of APPS) {
    const app = await db.marketplaceApp.create({ data: { slug, name: slug, description: slug, category: 'OPERATIONS', monthlyPrice: 0, yearlyPrice: 0 } });
    await db.companyApp.create({ data: { companyId: 't-co', appId: app.id, status: 'ACTIVE' } });
  }

  const customer = { customerName: 'عميل تجربة', customerPhone: '01000000000', customerAddress: 'شارع التجربة', city: 'القاهرة' };
  await db.customer.create({ data: { id: 't-customer', firstName: 'عميل', lastName: 'تجربة', phone: customer.customerPhone, companyId: 't-co' } });
  await db.product.create({ data: { id: 't-product', name: 'منتج تجربة', price: 100, companyId: 't-co' } });
  await db.order.create({ data: { id: 't-order', orderNumber: 'T-1001', customerId: 't-customer', ...customer, subtotal: 200, total: 200, companyId: 't-co', createdBy: 't-employee' } });
  await db.orderItem.create({ data: { orderId: 't-order', productId: 't-product', productName: 'منتج تجربة', quantity: 2, price: 100, total: 200 } });
  await db.conversation.create({ data: { id: 't-chat', customerId: 't-customer', companyId: 't-co', channel: 'FACEBOOK', status: 'ACTIVE', lastMessageAt: new Date(), lastMessagePreview: 'السلام عليكم', lastMessageIsFromCustomer: true } });
  await db.message.create({ data: { conversationId: 't-chat', content: 'السلام عليكم', type: 'TEXT', isFromCustomer: true } });

  // One person for each portal app
  await db.merchant.create({ data: { id: 't-merchant', companyId: 't-co', name: 'متجر تجربة', email: accounts.client.email, commissionRate: 10, isActive: true } });
  await db.user.create({ data: { id: 't-client', email: accounts.client.email, password: await hash(accounts.client.password), firstName: 'متجر', lastName: 'تجربة', role: 'SHIPPING_CLIENT', companyId: 't-co', merchantId: 't-merchant', isActive: true } });
  await db.courier.create({ data: { id: 't-courier', companyId: 't-co', name: 'مندوب تجربة', phone: accounts.courier.phone, pinHash: await hash(accounts.courier.pin), isActive: true } });
  await db.customer.create({ data: { id: 't-parent', companyId: 't-co', firstName: 'ولي أمر', lastName: 'تجربة', email: accounts.parent.email, password: await hash(accounts.parent.password), phone: '01000000002' } });
  await db.educationStudent.create({ data: { id: 't-student', companyId: 't-co', customerId: 't-parent', firstName: 'طالب', lastName: 'تجربة' } });
  await db.educationTeacher.create({ data: { id: 't-teacher', companyId: 't-co', name: 'مدرس تجربة', email: accounts.teacher.email, password: await hash(accounts.teacher.password), isActive: true } });

  fs.writeFileSync(path.join(os.tmpdir(), 'e2e-accounts.json'), JSON.stringify(accounts));
  console.log('seeded');
  process.exit(0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
