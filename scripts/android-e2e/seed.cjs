// A test company with an owner, an employee, one order and one chat. Runs behind guard.cjs, so only on the throwaway database.
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const backend = path.join(__dirname, '../../apps/backend');
const { PrismaClient } = require(path.join(backend, 'prisma/generated/postgresql_v2'));
const bcrypt = require(require.resolve('bcryptjs', { paths: [backend] }));
const { seed: seedPermissions } = require(path.join(backend, 'prisma/seeds/seedPermissions.js'));

const APPS = ['internal-courier-fleet', 'hr-basic', 'order-core', 'facebook-pages-connect', 'unified-inbox', 'crm-lite', 'manual-orders-pro'];
const account = (email) => ({ email, password: `Tt1!${crypto.randomBytes(9).toString('base64url')}` });

(async () => {
  const db = new PrismaClient();
  await seedPermissions();
  const accounts = { owner: account('owner@test.local'), employee: account('employee@test.local') };

  await db.company.create({ data: { id: 't-co', name: 'شركة تجربة', slug: 't-co', email: 'co@test.local', isActive: true } });
  await db.hRSettings.create({ data: { companyId: 't-co', geofenceEnabled: true, officeLatitude: 30.0444, officeLongitude: 31.2357, geofenceRadius: 200 } });
  for (const [id, role, firstName] of [['owner', 'OWNER', 'منى'], ['employee', 'AGENT', 'كريم']]) {
    const password = await bcrypt.hash(accounts[id].password, 10);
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

  fs.writeFileSync(path.join(os.tmpdir(), 'e2e-accounts.json'), JSON.stringify(accounts));
  console.log('seeded');
  process.exit(0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
