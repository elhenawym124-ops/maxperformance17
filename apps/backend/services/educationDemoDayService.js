const { getSharedPrismaClient } = require('./sharedDatabase');
const crypto = require('crypto');

let tablesInitialized = false;

const STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS "education_demo_days" (
    "id" TEXT PRIMARY KEY,
    "companyId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "subjectId" TEXT,
    "teacherId" TEXT,
    "scheduledAt" TIMESTAMP WITH TIME ZONE NOT NULL,
    "durationMinutes" INTEGER NOT NULL DEFAULT 60,
    "locationType" TEXT NOT NULL DEFAULT 'ONLINE',
    "meetingLink" TEXT,
    "room" TEXT,
    "capacity" INTEGER NOT NULL DEFAULT 20,
    "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
    "notes" TEXT,
    "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_edu_demo_days_company" ON "education_demo_days"("companyId")`,
  `CREATE INDEX IF NOT EXISTS "idx_edu_demo_days_scheduled" ON "education_demo_days"("scheduledAt")`,
  `CREATE INDEX IF NOT EXISTS "idx_edu_demo_days_status" ON "education_demo_days"("status")`,

  `CREATE TABLE IF NOT EXISTS "education_demo_attendees" (
    "id" TEXT PRIMARY KEY,
    "companyId" TEXT NOT NULL,
    "demoDayId" TEXT NOT NULL,
    "customerId" TEXT,
    "studentName" TEXT NOT NULL,
    "guardianName" TEXT,
    "phone" TEXT NOT NULL,
    "phone2" TEXT,
    "email" TEXT,
    "age" INTEGER,
    "grade" TEXT,
    "attendanceStatus" TEXT NOT NULL DEFAULT 'REGISTERED',
    "conversionStatus" TEXT NOT NULL DEFAULT 'PENDING',
    "convertedStudentId" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_edu_demo_att_company" ON "education_demo_attendees"("companyId")`,
  `CREATE INDEX IF NOT EXISTS "idx_edu_demo_att_demoday" ON "education_demo_attendees"("demoDayId")`,
  `CREATE INDEX IF NOT EXISTS "idx_edu_demo_att_customer" ON "education_demo_attendees"("customerId")`,
  `CREATE INDEX IF NOT EXISTS "idx_edu_demo_att_phone" ON "education_demo_attendees"("phone")`,
  `CREATE INDEX IF NOT EXISTS "idx_edu_demo_att_status" ON "education_demo_attendees"("attendanceStatus")`,

  `ALTER TABLE "education_demo_days" ADD COLUMN IF NOT EXISTS "branchId" TEXT;`,
  `ALTER TABLE "education_demo_days" ADD COLUMN IF NOT EXISTS "classroomId" TEXT;`,
  `ALTER TABLE "education_demo_days" ADD COLUMN IF NOT EXISTS "googleMapsUrl" TEXT;`,
  `ALTER TABLE "education_demo_days" ADD COLUMN IF NOT EXISTS "eventType" TEXT NOT NULL DEFAULT 'DEMO';`,
  `ALTER TABLE "education_demo_days" ADD COLUMN IF NOT EXISTS "price" DOUBLE PRECISION;`,
  `ALTER TABLE "education_demo_attendees" ADD COLUMN IF NOT EXISTS "branchId" TEXT;`,
  `ALTER TABLE "education_demo_attendees" ADD COLUMN IF NOT EXISTS "conversationId" TEXT;`,
  `ALTER TABLE "education_demo_attendees" ADD COLUMN IF NOT EXISTS "registeredByType" TEXT;`,
  `ALTER TABLE "education_demo_attendees" ADD COLUMN IF NOT EXISTS "registeredByName" TEXT;`,
  `ALTER TABLE "education_demo_attendees" ADD COLUMN IF NOT EXISTS "sourceChannel" TEXT;`,
  `ALTER TABLE "education_demo_attendees" ADD COLUMN IF NOT EXISTS "assignedToId" TEXT;`,
  `ALTER TABLE "education_demo_attendees" ADD COLUMN IF NOT EXISTS "assignedToName" TEXT;`,
  `ALTER TABLE "education_demo_attendees" ADD COLUMN IF NOT EXISTS "assignedAt" TIMESTAMP WITH TIME ZONE;`,
  `CREATE INDEX IF NOT EXISTS "idx_edu_demo_att_assigned" ON "education_demo_attendees"("assignedToId")`,
  `ALTER TABLE "education_students" ADD COLUMN IF NOT EXISTS "age" INTEGER;`,
  `ALTER TABLE "education_students" ADD COLUMN IF NOT EXISTS "branchId" TEXT;`,
  `ALTER TABLE "education_students" ADD COLUMN IF NOT EXISTS "username" TEXT;`,
  `ALTER TABLE "education_students" ADD COLUMN IF NOT EXISTS "plainPassword" TEXT;`,
  `ALTER TABLE "education_enrollments" ADD COLUMN IF NOT EXISTS "paymentMethod" TEXT DEFAULT 'CASH';`,
  `ALTER TABLE "education_enrollments" ADD COLUMN IF NOT EXISTS "installmentCount" INTEGER DEFAULT 1;`,
  `ALTER TABLE "education_enrollments" ADD COLUMN IF NOT EXISTS "installments" JSONB DEFAULT '[]'::jsonb;`,
  `ALTER TABLE "education_enrollments" ADD COLUMN IF NOT EXISTS "discountType" TEXT DEFAULT 'NONE';`,
  `ALTER TABLE "education_enrollments" ADD COLUMN IF NOT EXISTS "discountAmount" DOUBLE PRECISION DEFAULT 0;`,
  `ALTER TABLE "education_enrollments" ADD COLUMN IF NOT EXISTS "finalAmount" DOUBLE PRECISION;`,
  `ALTER TABLE "education_enrollments" ADD COLUMN IF NOT EXISTS "branchId" TEXT;`,
  `ALTER TABLE "education_enrollments" ADD COLUMN IF NOT EXISTS "followUpStatus" TEXT DEFAULT 'NEW';`,
  `CREATE TABLE IF NOT EXISTS "education_demo_requests" (
    "id" TEXT PRIMARY KEY,
    "companyId" TEXT NOT NULL,
    "customerId" TEXT,
    "studentName" TEXT NOT NULL,
    "guardianName" TEXT,
    "phone" TEXT NOT NULL,
    "age" INTEGER,
    "grade" TEXT,
    "locationPreference" TEXT NOT NULL DEFAULT 'ANY',
    "branchId" TEXT,
    "preferredBranch" TEXT,
    "followUpStatus" TEXT NOT NULL DEFAULT 'NEW',
    "assignedDemoDayId" TEXT,
    "assignedAttendeeId" TEXT,
    "assignedAt" TIMESTAMP WITH TIME ZONE,
    "notes" TEXT,
    "sourceChannel" TEXT,
    "registeredByType" TEXT,
    "registeredByName" TEXT,
    "conversationId" TEXT,
    "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_edu_demo_req_company" ON "education_demo_requests"("companyId")`,
  `CREATE INDEX IF NOT EXISTS "idx_edu_demo_req_phone" ON "education_demo_requests"("phone")`,
  `CREATE INDEX IF NOT EXISTS "idx_edu_demo_req_status" ON "education_demo_requests"("followUpStatus")`,
  `CREATE INDEX IF NOT EXISTS "idx_edu_demo_req_created" ON "education_demo_requests"("createdAt")`,
  `ALTER TABLE "education_packages" ADD COLUMN IF NOT EXISTS "packageType" TEXT DEFAULT 'GROUP';`,
  `ALTER TABLE "education_demo_requests" ADD COLUMN IF NOT EXISTS "assignedToId" TEXT;`,
  `ALTER TABLE "education_demo_requests" ADD COLUMN IF NOT EXISTS "assignedToName" TEXT;`,
  `ALTER TABLE "education_demo_requests" ADD COLUMN IF NOT EXISTS "assignedAt" TIMESTAMP WITH TIME ZONE;`,
  `CREATE INDEX IF NOT EXISTS "idx_edu_demo_req_assigned" ON "education_demo_requests"("assignedToId")`,
  `ALTER TABLE "education_packages" ADD COLUMN IF NOT EXISTS "scheduleSlots" JSONB DEFAULT '[]'::jsonb;`,
  `ALTER TABLE "education_packages" ADD COLUMN IF NOT EXISTS "timetable" JSONB DEFAULT '[]'::jsonb;`,
  `ALTER TABLE "education_sessions" ADD COLUMN IF NOT EXISTS "sessionType" TEXT DEFAULT 'PRIVATE';`,

  // Phase 1: Demo Day lead distribution columns (requests + attendees)
  `ALTER TABLE "education_demo_requests" ADD COLUMN IF NOT EXISTS "leadAssignedAt" TIMESTAMP WITH TIME ZONE;`,
  `ALTER TABLE "education_demo_requests" ADD COLUMN IF NOT EXISTS "assignmentStrategy" TEXT;`,
  `ALTER TABLE "education_demo_requests" ADD COLUMN IF NOT EXISTS "firstContactAt" TIMESTAMP WITH TIME ZONE;`,
  `ALTER TABLE "education_demo_requests" ADD COLUMN IF NOT EXISTS "lastCallAttemptAt" TIMESTAMP WITH TIME ZONE;`,
  `ALTER TABLE "education_demo_requests" ADD COLUMN IF NOT EXISTS "callAttempts" INTEGER NOT NULL DEFAULT 0;`,
  `ALTER TABLE "education_demo_requests" ADD COLUMN IF NOT EXISTS "lastCallResult" TEXT;`,
  `ALTER TABLE "education_demo_requests" ADD COLUMN IF NOT EXISTS "nextCallbackAt" TIMESTAMP WITH TIME ZONE;`,
  `ALTER TABLE "education_demo_requests" ADD COLUMN IF NOT EXISTS "callbackRemindedAt" TIMESTAMP WITH TIME ZONE;`,
  `ALTER TABLE "education_demo_requests" ADD COLUMN IF NOT EXISTS "slaEscalatedAt" TIMESTAMP WITH TIME ZONE;`,
  `ALTER TABLE "education_demo_requests" ADD COLUMN IF NOT EXISTS "slaReassignedCount" INTEGER NOT NULL DEFAULT 0;`,
  `ALTER TABLE "education_demo_requests" ADD COLUMN IF NOT EXISTS "cancelReason" TEXT;`,
  `ALTER TABLE "education_demo_requests" ADD COLUMN IF NOT EXISTS "confirmedAt" TIMESTAMP WITH TIME ZONE;`,
  `ALTER TABLE "education_demo_requests" ADD COLUMN IF NOT EXISTS "confirmedBy" TEXT;`,
  `CREATE INDEX IF NOT EXISTS "idx_edu_demo_req_company_assigned" ON "education_demo_requests"("companyId", "assignedToId")`,
  `CREATE INDEX IF NOT EXISTS "idx_edu_demo_req_company_callback" ON "education_demo_requests"("companyId", "nextCallbackAt")`,
  `CREATE INDEX IF NOT EXISTS "idx_edu_demo_req_company_first_contact" ON "education_demo_requests"("companyId", "firstContactAt")`,

  `ALTER TABLE "education_demo_attendees" ADD COLUMN IF NOT EXISTS "leadAssignedAt" TIMESTAMP WITH TIME ZONE;`,
  `ALTER TABLE "education_demo_attendees" ADD COLUMN IF NOT EXISTS "assignmentStrategy" TEXT;`,
  `ALTER TABLE "education_demo_attendees" ADD COLUMN IF NOT EXISTS "firstContactAt" TIMESTAMP WITH TIME ZONE;`,
  `ALTER TABLE "education_demo_attendees" ADD COLUMN IF NOT EXISTS "lastCallAttemptAt" TIMESTAMP WITH TIME ZONE;`,
  `ALTER TABLE "education_demo_attendees" ADD COLUMN IF NOT EXISTS "callAttempts" INTEGER NOT NULL DEFAULT 0;`,
  `ALTER TABLE "education_demo_attendees" ADD COLUMN IF NOT EXISTS "lastCallResult" TEXT;`,
  `ALTER TABLE "education_demo_attendees" ADD COLUMN IF NOT EXISTS "nextCallbackAt" TIMESTAMP WITH TIME ZONE;`,
  `ALTER TABLE "education_demo_attendees" ADD COLUMN IF NOT EXISTS "callbackRemindedAt" TIMESTAMP WITH TIME ZONE;`,
  `ALTER TABLE "education_demo_attendees" ADD COLUMN IF NOT EXISTS "slaEscalatedAt" TIMESTAMP WITH TIME ZONE;`,
  `ALTER TABLE "education_demo_attendees" ADD COLUMN IF NOT EXISTS "slaReassignedCount" INTEGER NOT NULL DEFAULT 0;`,
  `ALTER TABLE "education_demo_attendees" ADD COLUMN IF NOT EXISTS "cancelReason" TEXT;`,
  `ALTER TABLE "education_demo_attendees" ADD COLUMN IF NOT EXISTS "confirmedAt" TIMESTAMP WITH TIME ZONE;`,
  `ALTER TABLE "education_demo_attendees" ADD COLUMN IF NOT EXISTS "confirmedBy" TEXT;`,
  `CREATE INDEX IF NOT EXISTS "idx_edu_demo_att_company_assigned" ON "education_demo_attendees"("companyId", "assignedToId")`,
  `CREATE INDEX IF NOT EXISTS "idx_edu_demo_att_company_callback" ON "education_demo_attendees"("companyId", "nextCallbackAt")`,
  `CREATE INDEX IF NOT EXISTS "idx_edu_demo_att_company_first_contact" ON "education_demo_attendees"("companyId", "firstContactAt")`,

  `CREATE TABLE IF NOT EXISTS "education_demo_lead_assignments" (
    "id" TEXT PRIMARY KEY,
    "companyId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "fromUserId" TEXT,
    "toUserId" TEXT,
    "toUserName" TEXT,
    "assignedBy" TEXT,
    "strategy" TEXT,
    "ruleName" TEXT,
    "reason" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT TRUE,
    "assignedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_edu_demo_la_company" ON "education_demo_lead_assignments"("companyId")`,
  `CREATE INDEX IF NOT EXISTS "idx_edu_demo_la_record" ON "education_demo_lead_assignments"("companyId", "kind", "recordId")`,
  `CREATE INDEX IF NOT EXISTS "idx_edu_demo_la_user" ON "education_demo_lead_assignments"("companyId", "toUserId", "isActive")`,

  `CREATE TABLE IF NOT EXISTS "education_demo_call_logs" (
    "id" TEXT PRIMARY KEY,
    "companyId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "userId" TEXT,
    "userName" TEXT,
    "channel" TEXT NOT NULL,
    "result" TEXT,
    "durationSeconds" INTEGER,
    "notes" TEXT,
    "nextCallbackAt" TIMESTAMP WITH TIME ZONE,
    "telephonySessionId" TEXT,
    "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_edu_demo_call_company" ON "education_demo_call_logs"("companyId")`,
  `CREATE INDEX IF NOT EXISTS "idx_edu_demo_call_record" ON "education_demo_call_logs"("companyId", "kind", "recordId")`,
  `CREATE INDEX IF NOT EXISTS "idx_edu_demo_call_user" ON "education_demo_call_logs"("companyId", "userId")`
];

async function ensureTablesExist(prisma) {
  if (tablesInitialized) return;
  const client = prisma || getSharedPrismaClient();
  try {
    for (const sql of STATEMENTS) {
      await client.$executeRawUnsafe(sql);
    }
    tablesInitialized = true;
  } catch (err) {
    console.error('Failed to initialize education demo day tables:', err);
  }
}

function generateDemoDayId() {
  return `demo_${crypto.randomBytes(8).toString('hex')}`;
}

function generateAttendeeId() {
  return `att_${crypto.randomBytes(8).toString('hex')}`;
}

function generateDemoRequestId() {
  return `dreq_${crypto.randomBytes(8).toString('hex')}`;
}

// اسم القاعة من classrooms (JSON) مع fallback للنص الحر
function resolveClassroomName(classroomId, branchClassrooms, fallbackRoom = null) {
  if (!classroomId) return fallbackRoom || null;
  if (branchClassrooms) {
    try {
      const rooms = typeof branchClassrooms === 'string' ? JSON.parse(branchClassrooms) : branchClassrooms;
      if (Array.isArray(rooms)) {
        const found = rooms.find((room) => String(room.id) === String(classroomId));
        if (found && found.name) return found.name;
      }
    } catch (_) {}
  }
  return classroomId || fallbackRoom || null;
}

module.exports = {
  ensureTablesExist,
  generateDemoDayId,
  generateAttendeeId,
  generateDemoRequestId,
  resolveClassroomName,
};
