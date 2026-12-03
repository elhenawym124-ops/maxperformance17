/**
 * Production seed for the "دكانزا test" store (support@dukkanza.com).
 *
 * Fills the tenant with a realistic Egyptian grocery dataset:
 *   8 categories · 60 products (with images) · 8 suppliers · 6 employees
 *   4 departments + positions · 15 customers · ~160 backdated orders (90 days)
 *
 * Idempotent: re-running only creates what is missing.
 *   node scripts/seed_dukkanza_store.js [--orders=160] [--dry-run]
 */
const path = require('path');
const { PrismaClient } = require('../prisma/generated/postgresql_v2');
require('dotenv').config({ path: path.join(__dirname, '..', '.env.production'), quiet: true });
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

const prisma = new PrismaClient({
  datasources: { db: { url: process.env.POSTGRES_URL || process.env.DATABASE_URL } },
  log: ['error'],
});

const DATA = require('./data/dukkanza_store_seed.json');

const argv = process.argv.slice(2);
const DRY_RUN = argv.includes('--dry-run');
const ORDERS_ARG = argv.find((a) => a.startsWith('--orders='));
const ORDERS_COUNT = ORDERS_ARG ? Number(ORDERS_ARG.split('=')[1]) : 160;
const ORDER_PREFIX = 'DKZ-';
const DAYS_BACK = 90;

const stats = { categories: 0, products: 0, suppliers: 0, customers: 0, employees: 0, departments: 0, orders: 0 };

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = (rand, list) => list[Math.floor(rand() * list.length)];
const round2 = (n) => Math.round(n * 100) / 100;
const slugify = (value) =>
  String(value)
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '') || 'item';

async function resolveCompany() {
  let company = await prisma.company.findFirst({ where: { email: DATA.company.email } });
  if (!company && DATA.company.slug) {
    company = await prisma.company.findFirst({ where: { slug: DATA.company.slug } });
  }
  if (!company) throw new Error(`Company not found for ${DATA.company.email} / ${DATA.company.slug}`);
  const owner = await prisma.user.findFirst({ where: { email: DATA.company.email } });
  return { company, owner };
}

async function seedCategories(companyId) {
  const map = new Map();
  for (const cat of DATA.categories) {
    let existing = await prisma.category.findFirst({ where: { companyId, name: cat.name } });
    if (!existing && !DRY_RUN) {
      existing = await prisma.category.create({
        data: {
          companyId,
          name: cat.name,
          nameEn: cat.nameEn,
          slug: slugify(cat.nameEn || cat.name),
          sortOrder: cat.sortOrder,
          isActive: true,
        },
      });
      stats.categories += 1;
    } else if (!existing) {
      existing = { id: `dry-${cat.name}` };
      stats.categories += 1;
    }
    map.set(cat.name, existing.id);
  }
  console.log(`📂 categories: ${stats.categories} created / ${DATA.categories.length} total`);
  return map;
}

async function seedProducts(companyId, categoryMap, ownerId) {
  for (const p of DATA.products) {
    const existing = await prisma.product.findUnique({
      where: { companyId_sku: { companyId, sku: p.sku } },
      select: { id: true },
    });
    if (existing) continue;
    if (DRY_RUN) {
      stats.products += 1;
      continue;
    }
    const payload = {
      companyId,
      name: p.name,
      sku: p.sku,
      barcode: p.barcode,
      slug: `${p.sku.toLowerCase()}-${slugify(p.name)}`.slice(0, 90),
      description: p.desc,
      price: p.price,
      comparePrice: p.comparePrice || null,
      cost: p.cost,
      stock: p.stock,
      trackInventory: true,
      categoryId: categoryMap.get(p.category) || null,
      images: JSON.stringify([p.image]),
      mainImage: p.image,
      isActive: true,
      isFeatured: Boolean(p.featured),
      tags: JSON.stringify([p.category, p.brand]),
      metadata: JSON.stringify({ unit: p.unit, brand: p.brand, seeded: true }),
      createdBy: ownerId || null,
    };
    await prisma.product.create({ data: payload });
    stats.products += 1;
  }
  console.log(`📦 products: ${stats.products} created / ${DATA.products.length} total`);
}

async function seedHr(companyId) {
  const deptIds = {};
  const deptCodes = { المبيعات: 'SALES', المحاسبة: 'ACC', المخزن: 'WH', 'خدمة العملاء': 'CS' };
  for (const name of DATA.departments) {
    let dept = await prisma.department.findFirst({ where: { companyId, name } });
    if (!dept && !DRY_RUN) {
      dept = await prisma.department.create({
        data: { companyId, name, code: deptCodes[name] || slugify(name).toUpperCase().slice(0, 10), isActive: true },
      });
      stats.departments += 1;
    } else if (!dept) {
      dept = { id: `dry-${name}` };
      stats.departments += 1;
    }
    deptIds[name] = dept.id;
  }

  const positionIds = {};
  for (const emp of DATA.employees) {
    const code = emp.num.replace('DKZ-', '');
    let position = await prisma.position.findFirst({ where: { companyId, code } });
    if (!position && !DRY_RUN) {
      position = await prisma.position.create({
        data: {
          companyId,
          departmentId: deptIds[emp.dept],
          title: emp.position,
          code,
          minSalary: Math.round(emp.salary * 0.8),
          maxSalary: Math.round(emp.salary * 1.4),
          isActive: true,
        },
      });
    }
    positionIds[emp.num] = position ? position.id : null;

    const existing = await prisma.employee.findFirst({
      where: { companyId, employeeNumber: emp.num },
      select: { id: true },
    });
    if (existing) continue;
    if (DRY_RUN) {
      stats.employees += 1;
      continue;
    }
    await prisma.employee.create({
      data: {
        companyId,
        employeeNumber: emp.num,
        firstName: emp.firstName,
        lastName: emp.lastName,
        email: emp.email,
        phone: emp.phone,
        mobile: emp.phone,
        hireDate: new Date(`${emp.hireDate}T09:00:00.000Z`),
        departmentId: deptIds[emp.dept] || null,
        positionId: positionIds[emp.num] || null,
        baseSalary: emp.salary,
        currency: DATA.currency,
        country: 'Egypt',
        city: 'القاهرة',
        contractType: 'FULL_TIME',
        status: 'ACTIVE',
        annualLeaveBalance: 21,
        sickLeaveBalance: 15,
      },
    });
    stats.employees += 1;
  }
  console.log(`👥 departments: ${stats.departments} · employees: ${stats.employees} created`);
}

async function seedCustomers(companyId) {
  const ids = [];
  for (const c of DATA.customers) {
    let customer = await prisma.customer.findFirst({
      where: { companyId, phoneNormalized: c.phone },
      select: { id: true },
    });
    if (!customer && !DRY_RUN) {
      customer = await prisma.customer.create({
        data: {
          companyId,
          firstName: c.firstName,
          lastName: c.lastName,
          phone: c.phone,
          phoneNormalized: c.phone,
          email: c.email,
          status: 'ACTIVE',
          leadSource: 'OTHER',
          notes: `${c.city} — ${c.address}`,
          metadata: JSON.stringify({ city: c.city, governorate: c.governorate, address: c.address, seeded: true }),
        },
        select: { id: true },
      });
      stats.customers += 1;
    } else if (!customer) {
      customer = { id: `dry-${c.phone}` };
      stats.customers += 1;
    }
    ids.push({ id: customer.id, ...c });
  }
  console.log(`🧑‍🤝‍🧑 customers: ${stats.customers} created / ${DATA.customers.length} total`);
  return ids;
}

async function seedSuppliers(companyId) {
  for (const s of DATA.suppliers) {
    const existing = await prisma.supplier.findFirst({
      where: { companyId, phoneNormalized: s.phone },
      select: { id: true },
    });
    if (existing) continue;
    if (DRY_RUN) {
      stats.suppliers += 1;
      continue;
    }
    await prisma.supplier.create({
      data: {
        companyId,
        name: s.name,
        contactPerson: s.contactPerson,
        phone: s.phone,
        mobile: s.phone,
        phoneNormalized: s.phone,
        city: s.city,
        country: 'Egypt',
        address: s.address,
        taxNumber: s.taxNumber,
        paymentTerms: s.paymentTerms,
        rating: s.rating,
        tags: JSON.stringify(String(s.tags).split(',')),
        isActive: true,
      },
    });
    stats.suppliers += 1;
  }
  console.log(`🚚 suppliers: ${stats.suppliers} created / ${DATA.suppliers.length} total`);
}

function buildOrderPlan(products, customers) {
  const rand = rng(90210);
  const statuses = [
    ...Array(120).fill('DELIVERED'),
    ...Array(16).fill('SHIPPED'),
    ...Array(12).fill('PENDING'),
    ...Array(5).fill('CONFIRMED'),
    ...Array(7).fill('CANCELLED'),
  ];
  const methods = ['CASH', 'CASH', 'CASH', 'INSTAPAY', 'INSTAPAY', 'WALLET', 'CREDIT_CARD'];
  const now = Date.now();
  const plan = [];

  for (let i = 0; i < ORDERS_COUNT; i += 1) {
    const daysAgo = Math.floor((i / ORDERS_COUNT) * DAYS_BACK) + (rand() < 0.35 ? 1 : 0);
    const created = new Date(now - Math.min(daysAgo, DAYS_BACK - 1) * 86400000);
    created.setUTCHours(8 + Math.floor(rand() * 12), Math.floor(rand() * 60), 0, 0);

    const itemCount = 1 + Math.floor(rand() * 4);
    const items = [];
    const used = new Set();
    for (let k = 0; k < itemCount; k += 1) {
      const product = pick(rand, products);
      if (used.has(product.id)) continue;
      used.add(product.id);
      const quantity = 1 + Math.floor(rand() * 3);
      const price = Number(product.price);
      items.push({ product, quantity, price, total: round2(price * quantity) });
    }
    if (!items.length) continue;

    const subtotal = round2(items.reduce((sum, it) => sum + it.total, 0));
    const shipping = subtotal >= 500 ? 0 : 25;
    const discount = rand() < 0.15 ? round2(subtotal * 0.05) : 0;
    const total = round2(subtotal + shipping - discount);
    const status = statuses[i % statuses.length];
    const customer = pick(rand, customers);
    const paymentMethod = pick(rand, methods);

    plan.push({
      orderNumber: `${ORDER_PREFIX}${String(260001 + i)}`,
      status,
      paymentMethod,
      paymentStatus:
        status === 'DELIVERED' ? (rand() < 0.9 ? 'COMPLETED' : 'PENDING') : status === 'CANCELLED' ? 'FAILED' : 'PENDING',
      subtotal,
      shipping,
      discount,
      total,
      createdAt: created,
      deliveredAt: status === 'DELIVERED' ? new Date(created.getTime() + 86400000) : null,
      customer,
      items,
    });
  }
  return plan;
}

async function seedOrders(companyId, owner, customers) {
  const products = await prisma.product.findMany({
    where: { companyId, sku: { startsWith: 'DKZ-' } },
    select: { id: true, name: true, price: true, sku: true, mainImage: true },
  });
  if (!products.length) {
    console.log('⚠️ no DKZ products found — skipping orders');
    return;
  }

  const existing = await prisma.order.count({ where: { companyId, orderNumber: { startsWith: ORDER_PREFIX } } });
  if (existing >= ORDERS_COUNT) {
    console.log(`🧾 orders: already ${existing} — skipping`);
    return;
  }

  const plan = buildOrderPlan(products, customers);
  const createdByName = owner ? `${owner.firstName || ''} ${owner.lastName || ''}`.trim() || owner.email : 'Seeded';

  for (const o of plan) {
    const exists = await prisma.order.findFirst({
      where: { companyId, orderNumber: o.orderNumber },
      select: { id: true },
    });
    if (exists) continue;
    if (DRY_RUN) {
      stats.orders += 1;
      continue;
    }
    const address = JSON.stringify({ city: o.customer.city, governorate: o.customer.governorate, fullAddress: o.customer.address, country: 'مصر' });
    await prisma.order.create({
      data: {
        orderNumber: o.orderNumber,
        companyId,
        customerId: o.customer.id,
        status: o.status,
        paymentStatus: o.paymentStatus,
        paymentMethod: o.paymentMethod,
        subtotal: o.subtotal,
        shipping: o.shipping,
        discount: o.discount,
        tax: 0,
        total: o.total,
        currency: DATA.currency,
        customerName: `${o.customer.firstName} ${o.customer.lastName}`,
        customerPhone: o.customer.phone,
        customerEmail: o.customer.email,
        city: o.customer.city,
        governorate: o.customer.governorate,
        customerAddress: o.customer.address,
        shippingAddress: address,
        billingAddress: address,
        notes: 'طلب تجريبي مُحقن ضمن تهيئة بيانات المتجر',
        sourceType: 'internal_import',
        extractionMethod: 'import',
        extractionTimestamp: o.createdAt,
        validationStatus: 'valid',
        confidence: 1,
        orderSource: 'REGULAR',
        createdBy: owner ? owner.id : null,
        createdByName,
        createdAt: o.createdAt,
        deliveredAt: o.deliveredAt,
        orderItems: {
          create: o.items.map((it) => ({
            productId: it.product.id,
            productName: it.product.name,
            productSku: it.product.sku,
            productImage: it.product.mainImage,
            quantity: it.quantity,
            price: it.price,
            total: it.total,
            extractionSource: 'import',
            confidence: 1,
          })),
        },
      },
    });
    stats.orders += 1;
  }
  console.log(`🧾 orders: ${stats.orders} created (${ORDERS_COUNT} target, ${DAYS_BACK} days)`);
}

async function main() {
  const { company, owner } = await resolveCompany();
  console.log(`🏢 company: ${company.name} (${company.id})${DRY_RUN ? ' — DRY RUN' : ''}`);

  const categoryMap = await seedCategories(company.id);
  await seedProducts(company.id, categoryMap, owner ? owner.id : null);
  await seedHr(company.id);
  const customers = await seedCustomers(company.id);
  await seedSuppliers(company.id);
  if (!DRY_RUN) {
    await seedOrders(company.id, owner, customers);
  }

  const [products, orders, suppliers, employees] = await Promise.all([
    prisma.product.count({ where: { companyId: company.id } }),
    prisma.order.count({ where: { companyId: company.id } }),
    prisma.supplier.count({ where: { companyId: company.id } }),
    prisma.employee.count({ where: { companyId: company.id } }),
  ]);

  console.log('\n=== FINAL COUNTS ===');
  console.log(JSON.stringify({ products, orders, suppliers, employees, created: stats }, null, 2));
}

main()
  .catch((e) => {
    console.error('❌ Error:', e.message);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
