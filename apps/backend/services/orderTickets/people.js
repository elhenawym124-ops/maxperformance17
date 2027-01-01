'use strict';

const { isUserActiveInCompany } = require('../../utils/activeStaffFilter');
const { MANAGER_ROLES } = require('./policy');

/** Accounts that belong to a company without being its staff. */
const OUTSIDE_ROLES = ['MERCHANT', 'AFFILIATE', 'CUSTOMER', 'CLIENT'];

const roleOf = (member) => member.roleRef?.key || member.role;
const nameOf = (user) => `${user?.firstName || ''} ${user?.lastName || ''}`.trim() || user?.email || 'موظف';

const membersOf = (prisma, companyId, userId) => prisma.userCompany.findMany({
  where: { companyId, isActive: true, user: { isActive: true }, ...(userId ? { userId } : {}) },
  select: {
    userId: true,
    role: true,
    roleRef: { select: { key: true } },
    user: { select: { firstName: true, lastName: true, email: true } },
  },
  orderBy: { createdAt: 'asc' },
});

/** The staff of a company, the ones who can be given a ticket. */
const staff = async (prisma, companyId) =>
  (await membersOf(prisma, companyId))
    .filter((member) => !OUTSIDE_ROLES.includes(roleOf(member)))
    .map((member) => ({ id: member.userId, name: nameOf(member.user), role: roleOf(member) }));

/** One active member of staff, or null for anybody else. */
const staffMember = async (prisma, companyId, userId) => {
  if (!userId) return null;
  const member = (await membersOf(prisma, companyId, String(userId)))[0];
  if (!member || OUTSIDE_ROLES.includes(roleOf(member))) return null;
  if (!(await isUserActiveInCompany(prisma, companyId, member.userId))) return null;
  return { id: member.userId, name: nameOf(member.user), role: roleOf(member) };
};

const managers = async (prisma, companyId) =>
  (await staff(prisma, companyId)).filter((person) => MANAGER_ROLES.includes(person.role));

/** Whoever holds the order, then whoever holds the chat, then a manager. */
const ownerFor = async (prisma, { companyId, order, conversationId }) => {
  const holder = await staffMember(prisma, companyId, order.assignedTo);
  if (holder) return holder;
  if (conversationId) {
    const chat = await prisma.conversation.findFirst({
      where: { id: conversationId, companyId }, select: { assignedUserId: true },
    });
    const answering = await staffMember(prisma, companyId, chat?.assignedUserId);
    if (answering) return answering;
  }
  const all = await managers(prisma, companyId);
  for (const role of MANAGER_ROLES) {
    const person = all.find((one) => one.role === role);
    if (person) return person;
  }
  return null;
};

module.exports = { staff, staffMember, managers, ownerFor };
