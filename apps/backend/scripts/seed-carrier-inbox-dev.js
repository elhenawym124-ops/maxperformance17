#!/usr/bin/env node
/**
 * Local-only fixture for /shipping/carrier-inbox.
 *
 * Creates the canonical test tenant (سوفي / sofy@gmail.com), installs the
 * order-shipping-turbo app, one order and a set of carrier tickets that cover
 * every inbox state (unread, linked order, long thread, manual-only carrier, closed).
 *
 * HARD GUARD: refuses to run against anything but a localhost database.
 * Usage: node scripts/seed-carrier-inbox-dev.js [--reset]
 */
const crypto = require('crypto');
const path = require('path');
const bcrypt = require('bcryptjs');

require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });

const { Client } = require('pg');

const DATABASE_URL = process.env.DATABASE_URL || '';
const RESET = process.argv.includes('--reset');

const PASSWORD = 'Sofy3132003@';
const EMAIL = 'sofy@gmail.com';
const COMPANY_ID = 'carrier_inbox_dev_company';
const APP_ID = 'carrier_inbox_dev_app';
const PROVIDER = 'TURBO';

function assertLocalDatabase() {
  const isLocal = /@(127\.0\.0\.1|localhost)[:/]/.test(DATABASE_URL);
  if (!isLocal) {
    console.error('❌ Refusing to run: DATABASE_URL is not a localhost database.');
    process.exit(1);
  }
}

const id = (prefix) => `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
const minutesAgo = (minutes) => new Date(Date.now() - minutes * 60 * 1000);

async function main() {
  assertLocalDatabase();

  const client = new Client({ connectionString: DATABASE_URL });
  await client.connect();

  try {
    await client.query('BEGIN');

    if (RESET) {
      const deleted = await client.query('DELETE FROM carrier_ticket_messages WHERE "companyId" = $1', [COMPANY_ID]);
      await client.query('DELETE FROM carrier_tickets WHERE "companyId" = $1', [COMPANY_ID]);
      await client.query('DELETE FROM orders WHERE "companyId" = $1', [COMPANY_ID]);
      await client.query('DELETE FROM customers WHERE "companyId" = $1', [COMPANY_ID]);
      console.log(`♻️  cleared carrier fixtures (${deleted.rowCount} messages)`);
    }

    // ── Tenant ──────────────────────────────────────────────────────────────
    await client.query(
      `INSERT INTO companies (id, name, email, slug, "turboEnabled", "updatedAt")
       VALUES ($1, 'سوفي', $2, 'swfy', true, NOW())
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, slug = 'swfy', "turboEnabled" = true, "updatedAt" = NOW()`,
      [COMPANY_ID, EMAIL],
    );

    const passwordHash = await bcrypt.hash(PASSWORD, 12);
    await client.query(
      `INSERT INTO users (id, email, password, "firstName", "lastName", role, "companyId", "isActive", "updatedAt")
       VALUES ($1, $2, $3, 'سفيان', 'أحمد', 'OWNER', $4, true, NOW())
       ON CONFLICT (email) DO UPDATE SET password = EXCLUDED.password, "companyId" = EXCLUDED."companyId",
         role = 'OWNER', "isActive" = true, "updatedAt" = NOW()`,
      ['carrier_inbox_dev_user', EMAIL, passwordHash, COMPANY_ID],
    );

    // ── Marketplace app install (required by AppAccessRoute) ────────────────
    await client.query(
      `INSERT INTO marketplace_apps (id, slug, name, description, "monthlyPrice", "yearlyPrice", "pricingModel", "isActive", "isPublic", "updatedAt")
       VALUES ($1, 'order-shipping-turbo', 'تربو للشحن', 'ربط شحنات تربو وتذاكر شركات الشحن', 0, 0, 'FREE', true, true, NOW())
       ON CONFLICT (slug) DO UPDATE SET "isActive" = true, "updatedAt" = NOW()`,
      [APP_ID],
    );

    const appRow = await client.query('SELECT id FROM marketplace_apps WHERE slug = $1', ['order-shipping-turbo']);
    const appId = appRow.rows[0].id;

    await client.query(
      `INSERT INTO company_apps (id, "companyId", "appId", status, "activePricingModel", "updatedAt")
       VALUES ($1, $2, $3, 'ACTIVE', 'FREE', NOW())
       ON CONFLICT ("companyId", "appId") DO UPDATE SET status = 'ACTIVE', "updatedAt" = NOW()`,
      ['carrier_inbox_dev_install', COMPANY_ID, appId],
    );

    // ── Customer + order for the order-context bar ──────────────────────────
    await client.query(
      `INSERT INTO customers (id, "firstName", "lastName", phone, "companyId", "updatedAt")
       VALUES ('carrier_inbox_dev_customer', 'منى', 'سالم', '01001234567', $1, NOW())
       ON CONFLICT (id) DO UPDATE SET "updatedAt" = NOW()`,
      [COMPANY_ID],
    );

    await client.query(
      `INSERT INTO orders (id, "orderNumber", "customerId", "companyId", status, subtotal, total, "customerName", "customerPhone", city, governorate, "updatedAt")
       VALUES ('carrier_inbox_dev_order', 'ORD-9001', 'carrier_inbox_dev_customer', $1, 'CONFIRMED', 1250, 1250, 'منى سالم', '01001234567', 'المعادي', 'القاهرة', NOW())
       ON CONFLICT (id) DO UPDATE SET total = 1250, "updatedAt" = NOW()`,
      [COMPANY_ID],
    );

    // ── Tickets ─────────────────────────────────────────────────────────────
    const tickets = [
      {
        key: 'carrier_inbox_dev_t1',
        providerKey: PROVIDER,
        externalId: '3180128',
        code: 'ORD-9001',
        subject: 'تأكيد عنوان الشحنة وموعد التسليم',
        status: 'PENDING_MERCHANT',
        unreadCount: 2,
        lastMessageAt: minutesAgo(6),
        messages: [
          {
            direction: 'INBOUND',
            body: 'المندوب حاول التسليم ولم يجد أحداً. برجاء تأكيد العنوان ورقم الهاتف.',
            authorName: 'خدمة عملاء تربو',
            at: minutesAgo(35),
          },
          {
            direction: 'INBOUND',
            body: 'الشحنة معلقة في فرع المعادي حتى التأكيد.',
            authorName: 'مندوب تربو',
            at: minutesAgo(6),
          },
        ],
      },
      {
        key: 'carrier_inbox_dev_t2',
        providerKey: PROVIDER,
        externalId: '3180129',
        code: 'ORD-9002',
        subject: 'استفسار عن تكلفة الإرجاع',
        status: 'OPEN',
        unreadCount: 0,
        lastMessageAt: minutesAgo(90),
        messages: Array.from({ length: 60 }).map((_, index) => ({
          direction: index % 2 === 0 ? 'INBOUND' : 'OUTBOUND',
          body: `رسالة رقم ${index + 1} في محادثة طويلة لاختبار عرض أحدث 50 رسالة.`,
          authorName: index % 2 === 0 ? 'خدمة عملاء تربو' : 'المتجر',
          at: minutesAgo(400 - index * 5),
        })),
      },
      {
        key: 'carrier_inbox_dev_t3',
        providerKey: 'BOSTA',
        externalId: 'BOS-771',
        code: 'ORD-9003',
        subject: 'شحنة بوسطة بانتظار تأكيد',
        status: 'OPEN',
        unreadCount: 1,
        lastMessageAt: minutesAgo(20),
        messages: [
          {
            direction: 'INBOUND',
            body: 'برجاء تأكيد بيانات المستلم لاستكمال الشحنة.',
            authorName: 'بوسطة',
            at: minutesAgo(20),
          },
        ],
      },
      {
        key: 'carrier_inbox_dev_t4',
        providerKey: PROVIDER,
        externalId: '3180130',
        code: 'ORD-9004',
        subject: 'تم حل مشكلة التسليم',
        status: 'CLOSED',
        unreadCount: 0,
        lastMessageAt: minutesAgo(60 * 26),
        messages: [
          {
            direction: 'INBOUND',
            body: 'تم التسليم بنجاح، شكراً لتعاونكم.',
            authorName: 'خدمة عملاء تربو',
            at: minutesAgo(60 * 27),
          },
        ],
      },
      {
        // Local-only: proves the successful reply path without a live carrier API key.
        key: 'carrier_inbox_dev_t5',
        providerKey: 'DEMO',
        externalId: 'demo-ticket-001',
        code: 'QA-SHIP-001',
        subject: 'تذكرة تجريبية لاختبار الإرسال',
        status: 'OPEN',
        unreadCount: 1,
        lastMessageAt: minutesAgo(12),
        messages: [
          {
            direction: 'INBOUND',
            body: 'برجاء تأكيد رقم الهاتف وموعد التسليم للتسليم غداً.',
            authorName: 'شركة الشحن (تجريبي)',
            at: minutesAgo(12),
          },
        ],
      },
    ];

    let messageCount = 0;

    for (const ticket of tickets) {
      await client.query(
        `INSERT INTO carrier_tickets (id, "companyId", "providerKey", "externalId", code, subject, status, "unreadCount", "lastMessageAt", "orderId", "createdAt", "updatedAt")
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW(), NOW())
         ON CONFLICT ("companyId", "providerKey", "externalId") DO UPDATE SET
           code = EXCLUDED.code, subject = EXCLUDED.subject, status = EXCLUDED.status,
           "unreadCount" = EXCLUDED."unreadCount", "lastMessageAt" = EXCLUDED."lastMessageAt", "updatedAt" = NOW()`,
        [
          ticket.key,
          COMPANY_ID,
          ticket.providerKey,
          ticket.externalId,
          ticket.code,
          ticket.subject,
          ticket.status,
          ticket.unreadCount,
          ticket.lastMessageAt,
          ticket.code === 'ORD-9001' ? 'carrier_inbox_dev_order' : null,
        ],
      );

      let sequence = 0;
      for (const message of ticket.messages) {
        sequence += 1;
        await client.query(
          `INSERT INTO carrier_ticket_messages (id, "ticketId", "companyId", direction, "externalId", body, "authorName", "sentAt", "createdAt")
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           ON CONFLICT ("companyId", "ticketId", "externalId") DO UPDATE SET body = EXCLUDED.body`,
          [
            `${ticket.key}_m${sequence}`,
            ticket.key,
            COMPANY_ID,
            message.direction,
            `fixture-${ticket.externalId}-${sequence}`,
            message.body,
            message.authorName,
            message.at,
            message.at,
          ],
        );
        messageCount += 1;
      }
    }

    await client.query('COMMIT');
    console.log(`✅ carrier inbox fixture ready — ${tickets.length} tickets, ${messageCount} messages`);
    console.log(`   login: ${EMAIL} / ${PASSWORD}`);
    console.log(`   company: ${COMPANY_ID} (سوفي / swfy)`);
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error('❌ fixture failed:', error.message);
  process.exit(1);
});
