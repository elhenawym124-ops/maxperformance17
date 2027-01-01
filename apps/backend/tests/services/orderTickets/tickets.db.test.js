const mockNotify = { changed: jest.fn(), assigned: jest.fn(), answered: jest.fn(), overdue: jest.fn() };
jest.mock('../../../services/orderTickets/notify', () => mockNotify);

// These tests write, so they run only on a database of this computer whose name says "test". Prisma reads
// apps/backend/.env by itself, so an address that nobody passed here can still be set.
const urls = [process.env.DATABASE_URL, process.env.POSTGRES_URL, process.env.DIRECT_URL].filter(Boolean);
const onTestDatabase =
  urls.length > 0 && urls.every((url) => /@(localhost|127\.0\.0\.1)(:\d+)?\/[^?]*test/i.test(url));

const HOUR = 60 * 60 * 1000;

(onTestDatabase ? describe : describe.skip)('order tickets on a real database', () => {
  let prisma;
  let tickets;
  let follow;
  let seq = 0;
  let c1;
  let c2;
  let boss;
  let seller;
  let gone;

  const actor = (user) => ({ id: user.id, name: user.firstName });
  const uid = (name) => `${name}-${Date.now()}-${(seq += 1)}`;

  const person = async (company, firstName, role, extra = {}) => {
    const user = await prisma.user.create({
      data: {
        email: `${uid('u')}@tickets.test`, password: 'x', firstName, lastName: '', role, companyId: company.id, ...extra,
      },
    });
    await prisma.userCompany.create({ data: { userId: user.id, companyId: company.id, role } });
    return user;
  };
  const makeCompany = () => prisma.company.create({ data: { name: uid('c'), slug: uid('c'), email: `${uid('c')}@tickets.test` } });
  const makeCustomer = (company) => prisma.customer.create({
    data: { companyId: company.id, firstName: 'منى', lastName: '', phone: `010${String(Date.now() + (seq += 1)).slice(-8)}` },
  });
  const makeOrder = async (company, data = {}) => prisma.order.create({
    data: {
      companyId: company.id, orderNumber: uid('T'), customerId: data.customerId || (await makeCustomer(company)).id,
      status: 'SHIPPED', subtotal: 100, total: 100, customerName: 'منى', customerPhone: '01000000000', ...data,
    },
  });
  const open = (order, input = {}, who = boss, company = c1) => tickets.create({
    companyId: company.id, actor: actor(who), input: { orderRef: order.orderNumber, kind: 'EXCHANGE', ...input },
  });
  const read = (id) => prisma.orderTicket.findUnique({ where: { id } });
  const eventsOf = async (id) => (await prisma.orderTicketEvent.findMany({ where: { ticketId: id }, orderBy: { createdAt: 'asc' } }))
    .map((event) => event.type);

  beforeAll(async () => {
    prisma = require('../../../services/sharedDatabase').getSharedPrismaClient();
    tickets = require('../../../services/orderTickets');
    follow = require('../../../services/orderTickets/follow');
    c1 = await makeCompany();
    c2 = await makeCompany();
    boss = await person(c1, 'المدير', 'MANAGER');
    seller = await person(c1, 'سارة', 'AGENT');
    gone = await person(c1, 'مشي', 'AGENT', { isActive: false });
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { endsWith: '@tickets.test' } } });
    await prisma.company.deleteMany({ where: { email: { endsWith: '@tickets.test' } } });
    await prisma.$disconnect();
  });
  beforeEach(() => jest.clearAllMocks());

  test('goes to whoever holds the order, then the chat, then a manager', async () => {
    const held = await open(await makeOrder(c1, { assignedTo: seller.id }));
    expect(held.ticket).toMatchObject({ assignedTo: seller.id, assignedToName: 'سارة', status: 'NEW' });
    expect(Math.round((held.ticket.dueAt - held.ticket.createdAt) / HOUR)).toBe(24);

    const customer = await makeCustomer(c1);
    const chat = await prisma.conversation.create({ data: { companyId: c1.id, customerId: customer.id, assignedUserId: seller.id } });
    const fromChat = await open(await makeOrder(c1, { assignedTo: gone.id }), { conversationId: chat.id, source: 'CHAT' });
    expect(fromChat.ticket).toMatchObject({ assignedTo: seller.id, conversationId: chat.id, source: 'CHAT' });

    const nobody = await open(await makeOrder(c1));
    expect(nobody.ticket.assignedTo).toBe(boss.id);
    expect(mockNotify.assigned).toHaveBeenCalledTimes(3);
  });

  test('refuses a person who is not active staff of the company', async () => {
    const order = await makeOrder(c1);
    const stranger = await person(c2, 'غريب', 'MANAGER');
    await expect(open(order, { assignedTo: stranger.id })).rejects.toMatchObject({ statusCode: 400 });
    await expect(open(order, { assignedTo: gone.id })).rejects.toMatchObject({ statusCode: 400 });
    await expect(open(order, { kind: 'NOPE' })).rejects.toMatchObject({ statusCode: 400 });
  });

  test('one open ticket per problem, also when several people press at once', async () => {
    const order = await makeOrder(c1);
    const all = await Promise.all([1, 2, 3, 4, 5].map((n) => open(order, { note: `مرة ${n}` })));
    expect(new Set(all.map((one) => one.ticket.id)).size).toBe(1);
    expect(all.filter((one) => !one.existed)).toHaveLength(1);
    expect((await eventsOf(all[0].ticket.id)).filter((type) => type === 'NOTE')).toHaveLength(4);

    const kinds = await Promise.all(['LATE', 'DAMAGED', 'MONEY'].map((kind) => open(order, { kind })));
    expect(new Set(kinds.map((one) => one.ticket.number)).size).toBe(3);
  });

  test('a company never reaches the tickets or orders of another', async () => {
    const { ticket } = await open(await makeOrder(c1));
    await expect(tickets.detail({ companyId: c2.id, id: ticket.id })).rejects.toMatchObject({ statusCode: 404 });
    await expect(tickets.solve({ companyId: c2.id, id: ticket.id, actor: actor(boss) })).rejects.toMatchObject({ statusCode: 404 });
    await expect(open(await makeOrder(c1), {}, boss, c2)).rejects.toMatchObject({ statusCode: 404 });
    expect((await tickets.list({ companyId: c2.id, userId: boss.id, view: 'open' })).tickets).toHaveLength(0);
  });

  test('lists by view and finds by order number, name and ticket number', async () => {
    const order = await makeOrder(c1, { assignedTo: seller.id, customerName: 'اسم نادر' });
    const { ticket } = await open(order);
    await prisma.orderTicket.update({ where: { id: ticket.id }, data: { dueAt: new Date(Date.now() - HOUR) } });
    const ids = async (query) => (await tickets.list({ companyId: c1.id, userId: seller.id, ...query })).tickets.map((row) => row.id);
    expect(await ids({ view: 'late' })).toContain(ticket.id);
    expect(await ids({ view: 'open', q: order.orderNumber.toLowerCase() })).toEqual([ticket.id]);
    expect(await ids({ view: 'open', q: 'نادر' })).toEqual([ticket.id]);
    expect(await ids({ view: 'open', q: String(ticket.number) })).toContain(ticket.id);
    expect(await ids({ view: 'open', kind: 'MONEY', q: 'نادر' })).toEqual([]);
    expect(await ids({ view: 'waiting' })).not.toContain(ticket.id);
  });

  test('the first note of its owner starts it, a note of others does not', async () => {
    const { ticket } = await open(await makeOrder(c1, { assignedTo: seller.id }));
    const base = { companyId: c1.id, id: ticket.id };
    expect((await tickets.addNote({ ...base, actor: actor(boss), text: 'بسرعة' })).status).toBe('NEW');
    expect((await tickets.addNote({ ...base, actor: actor(seller), text: 'كلمتها' })).status).toBe('WORKING');
  });

  test('a customer answer after the wait brings it back, an older one does not', async () => {
    const customer = await makeCustomer(c1);
    const chat = await prisma.conversation.create({
      data: { companyId: c1.id, customerId: customer.id, lastMessageIsFromCustomer: true, lastMessageAt: new Date(Date.now() - HOUR) },
    });
    const { ticket } = await open(await makeOrder(c1, { customerId: customer.id, conversationId: chat.id }));
    const waiting = await tickets.setStatus({ companyId: c1.id, id: ticket.id, actor: actor(boss), status: 'WAITING', waitingFor: 'CUSTOMER' });
    expect(Math.round((waiting.dueAt - Date.now()) / HOUR)).toBe(48);
    await follow.sweep();
    expect((await read(ticket.id)).status).toBe('WAITING');

    await prisma.conversation.update({ where: { id: chat.id }, data: { lastMessageAt: new Date(Date.now() + 1000) } });
    await Promise.all([follow.sweep(), follow.sweep()]);
    const back = await read(ticket.id);
    expect(back).toMatchObject({ status: 'WORKING', waitingFor: null });
    expect(Math.round((back.dueAt - Date.now()) / HOUR)).toBe(4);
    expect(mockNotify.answered.mock.calls.filter(([row]) => row.id === ticket.id)).toHaveLength(1);
  });

  test('a carrier ticket opened from it is linked, and its answer brings it back', async () => {
    const order = await makeOrder(c1, { turboTrackingNumber: uid('TRK') });
    const { ticket } = await open(order, { kind: 'LATE' });
    const thread = await prisma.carrierTicket.create({
      data: { companyId: c1.id, providerKey: 'TURBO', externalId: uid('ext'), code: order.turboTrackingNumber },
    });
    const { links, ticket: started } = await tickets.detail({ companyId: c1.id, id: ticket.id });
    expect(links).toMatchObject([{ kind: 'CARRIER', provider: 'TURBO', state: 'OPEN' }]);
    expect(started.status).toBe('WORKING');

    await tickets.setStatus({ companyId: c1.id, id: ticket.id, actor: actor(boss), status: 'WAITING', waitingFor: 'CARRIER' });
    await prisma.carrierTicketMessage.create({
      data: { companyId: c1.id, ticketId: thread.id, direction: 'OUTBOUND', externalId: uid('m'), body: 'فين الشحنة' },
    });
    await follow.sweep();
    expect((await read(ticket.id)).status).toBe('WAITING');
    await prisma.carrierTicketMessage.create({
      data: { companyId: c1.id, ticketId: thread.id, direction: 'INBOUND', externalId: uid('m'), body: 'هتوصل بكرة' },
    });
    await follow.sweep();
    expect((await read(ticket.id)).status).toBe('WORKING');
  });

  test('the exchange order closes it when it is delivered', async () => {
    const order = await makeOrder(c1, { status: 'DELIVERED' });
    const before = await makeOrder(c1, { customerId: order.customerId, metadata: JSON.stringify({ originalOrderId: order.id }) });
    await prisma.order.update({ where: { id: before.id }, data: { createdAt: new Date(Date.now() - HOUR), status: 'DELIVERED' } });
    const { ticket } = await open(order);
    await makeOrder(c1, { customerId: order.customerId, metadata: '{broken' });
    await follow.sweep();
    expect(await eventsOf(ticket.id)).toEqual(['CREATED']);

    const swap = await makeOrder(c1, { customerId: order.customerId, metadata: JSON.stringify({ originalOrderId: order.id }) });
    await follow.sweep();
    expect((await read(ticket.id)).status).toBe('WORKING');
    await prisma.order.update({ where: { id: swap.id }, data: { status: 'DELIVERED' } });
    await Promise.all([follow.sweep(), follow.sweep()]);
    expect(await read(ticket.id)).toMatchObject({ status: 'SOLVED', solvedByName: 'النظام' });
    expect(await eventsOf(ticket.id)).toEqual(['CREATED', 'LINK', 'SOLVED']);
  });

  test('an exchange known by the order number alone is found, and is not shown as a return too', async () => {
    const order = await makeOrder(c1, { status: 'DELIVERED' });
    const { ticket } = await open(order, { kind: 'DAMAGED' });
    const swap = await makeOrder(c1, { customerId: order.customerId, metadata: JSON.stringify({ originalOrderNumber: order.orderNumber }) });
    await makeOrder(c1, { customerId: order.customerId, metadata: JSON.stringify({ originalOrderId: 'x', note: order.orderNumber }) });
    await prisma.returnRequest.create({
      data: { companyId: c1.id, orderId: order.id, customerId: order.customerId, status: 'APPROVED', adminNotes: '{"type":"exchange"}' },
    });
    const { links } = await tickets.detail({ companyId: c1.id, id: ticket.id });
    expect(links).toMatchObject([{ kind: 'EXCHANGE', targetId: swap.id, label: swap.orderNumber }]);
  });

  test('a return is linked with its review, and a person closes the ticket', async () => {
    const order = await makeOrder(c1, { status: 'DELIVERED' });
    const old = await open(order, { kind: 'MONEY' });
    const back = await prisma.returnRequest.create({ data: { companyId: c1.id, orderId: order.id, customerId: order.customerId } });
    const { ticket } = await open(order, { kind: 'RETURN' });
    const state = async (id) => {
      const data = await tickets.detail({ companyId: c1.id, id });
      return [data.ticket.status, data.links[0]?.state];
    };
    // Made after the first ticket, so its work started; it was there before the second.
    expect(await state(old.ticket.id)).toEqual(['WORKING', 'PENDING']);
    expect(await state(ticket.id)).toEqual(['NEW', 'PENDING']);
    await prisma.returnRequest.update({ where: { id: back.id }, data: { isReviewed: true, status: 'COMPLETED' } });
    await follow.sweep();
    expect(await state(ticket.id)).toEqual(['NEW', 'REVIEWED']);
  });

  test('a late order closes its ticket only when it is delivered after it', async () => {
    const order = await makeOrder(c1, { status: 'DELIVERED' });
    await prisma.orderStatusHistory.create({
      data: { orderId: order.id, status: 'DELIVERED', oldStatus: 'SHIPPED', createdAt: new Date(Date.now() - HOUR) },
    });
    const { ticket } = await open(order, { kind: 'LATE' });
    await prisma.orderStatusHistory.create({ data: { orderId: order.id, status: 'DELIVERED', oldStatus: 'DELIVERED', createdAt: new Date(Date.now() + 1000) } });
    await follow.sweep();
    expect((await read(ticket.id)).status).toBe('NEW');
    await prisma.orderStatusHistory.create({ data: { orderId: order.id, status: 'DELIVERED', oldStatus: 'SHIPPED', createdAt: new Date(Date.now() + 1000) } });
    await follow.sweep();
    expect((await read(ticket.id)).status).toBe('SOLVED');
  });

  test('tells about a late ticket once, and again only after a new time passed', async () => {
    const { ticket } = await open(await makeOrder(c1));
    const told = () => mockNotify.overdue.mock.calls.filter(([row]) => row.id === ticket.id).length;
    await prisma.orderTicket.update({ where: { id: ticket.id }, data: { dueAt: new Date(Date.now() - 1000) } });
    await Promise.all([follow.sweep(), follow.sweep()]);
    await follow.sweep();
    expect(told()).toBe(1);
    await tickets.setDue({ companyId: c1.id, id: ticket.id, actor: actor(boss), dueAt: new Date(Date.now() + HOUR).toISOString() });
    await prisma.orderTicket.update({ where: { id: ticket.id }, data: { dueAt: new Date(Date.now() - 1000) } });
    await follow.sweep();
    expect(told()).toBe(2);
    await expect(tickets.setDue({ companyId: c1.id, id: ticket.id, actor: actor(boss), dueAt: 'x' })).rejects.toMatchObject({ statusCode: 400 });
  });

  test('a closed ticket takes no work, and reopening respects the one opened meanwhile', async () => {
    const order = await makeOrder(c1);
    const { ticket } = await open(order);
    const base = { companyId: c1.id, id: ticket.id, actor: actor(boss) };
    await tickets.solve({ ...base, resolution: 'اتحلت' });
    await expect(tickets.assign({ ...base, userId: seller.id })).rejects.toMatchObject({ statusCode: 409 });
    const second = await open(order);
    expect(second.existed).toBe(false);
    await expect(tickets.reopen(base)).rejects.toMatchObject({ statusCode: 409 });
    await tickets.solve({ ...base, id: second.ticket.id });
    expect(await tickets.reopen(base)).toMatchObject({ status: 'WORKING', resolution: null, solvedAt: null });
  });
});
