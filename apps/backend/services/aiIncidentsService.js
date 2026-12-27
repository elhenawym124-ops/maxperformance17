/**
 * AI failures from every channel, in one list.
 *
 * The staff chat writes its failures to public.ai_failure_logs, and so does a customer
 * who was left without an answer (see aiSdkClient). A tool that failed while an agent
 * served a customer is only in ai.tool_calls, which the ai-service writes on every call.
 */
const { getSharedPrismaClient } = require('./sharedDatabase');

const CUSTOMER_REPLY_FAILED = 'CUSTOMER_REPLY_FAILED';
/** The tool ran and said no ("not found", "already shipped"): worth reading, not a fault. */
const REFUSED = 'TOOL_REFUSED';
const CALL_ID = /^call_([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i;

/**
 * $1 hours back, $2 company or null, $3 whether customer channels are included.
 * `dashboard` and `chat` are left out of the tool calls: the staff chat already logged those.
 */
const FAILURES = `
  WITH raw AS (
    SELECT l.id, l."companyId" AS company_id, l."conversationId" AS conversation_id, l."errorType" AS error_type,
           l."errorMessage" AS message, l."createdAt" AS at, l.context,
           coalesce(substring(l.context from '^."replyChannel":"([a-z_]+)"'), 'staff') AS channel,
           coalesce(substring(l.context from '"toolName":"([^"]*)"'), '') AS tool_name,
           NULL::jsonb AS input, NULL::int AS latency_ms, NULL::text AS agent_id, '' AS outcome
    FROM public.ai_failure_logs l
    WHERE l."createdAt" >= (now() AT TIME ZONE 'UTC') - make_interval(hours => $1::int)
      AND ($2::text IS NULL OR l."companyId" = $2::text)
      AND ($3::boolean OR l."errorType" <> '${CUSTOMER_REPLY_FAILED}')
    UNION ALL
    SELECT 'call_' || c.id, c.company_id, NULL, 'TOOL_EXECUTION_FAILURE',
           c.error_message, c.created_at AT TIME ZONE 'UTC', NULL,
           CASE lower(t.channel) WHEN 'messenger' THEN 'facebook' WHEN 'merchant' THEN 'staff' ELSE lower(t.channel) END,
           c.tool_name, c.input, c.latency_ms, t.metadata_->>'agent_id', c.status
    FROM ai.tool_calls c
    JOIN ai.threads t ON t.id = c.thread_id
    WHERE $3::boolean AND c.status <> 'success'
      AND c.created_at >= now() - make_interval(hours => $1::int)
      AND ($2::text IS NULL OR c.company_id = $2::text)
      AND lower(t.channel) NOT IN ('dashboard', 'chat')
  ), failures AS (
    SELECT raw.*, coalesce(c.name, raw.company_id) AS company_name,
           replace(lower(raw.tool_name), '.', '_') AS tool,
           CASE
             WHEN raw.outcome = 'validation_error' THEN 'SCHEMA_MISMATCH'
             WHEN raw.message ~* 'timeout|timed out|error 504|econnreset|etimedout|econnrefused' THEN 'UPSTREAM_TIMEOUT'
             WHEN raw.message ~* 'unauthorized|forbidden|api.?key|access.?token|invalid token|expired token|oauth|error 40[13]' THEN 'AUTH_FAIL'
             WHEN raw.message ~* 'insufficient balance|payment required|rate.?limit|too many requests|quota|budget|limit reached|guardrail_blocked|not permitted' THEN 'POLICY_BLOCKED'
             WHEN raw.message ~* 'validation|schema|pydantic|invalid argument|field required' THEN 'SCHEMA_MISMATCH'
             WHEN raw.outcome = 'failed' THEN '${REFUSED}'
             ELSE 'SYSTEM_ERROR'
           END AS category
    FROM raw LEFT JOIN public.companies c ON c.id = raw.company_id
  )`;

/** $4 text to look for or null. */
const MATCHES = `($4::text IS NULL OR concat_ws(' ', tool, tool_name, company_name, message) ILIKE '%' || $4::text || '%')`;

const parseContext = (context) => {
  try {
    return context ? JSON.parse(context) : {};
  } catch {
    return {};
  }
};

const toIncident = (row) => {
  const context = parseContext(row.context);
  return {
    id: row.id,
    companyId: row.company_id,
    companyName: row.company_name,
    conversationId: row.conversation_id,
    errorType: row.error_type,
    errorMessage: row.message,
    createdAt: row.at,
    category: row.category,
    channel: row.channel,
    toolName: row.tool_name || 'system_call',
    tool: row.tool,
    // Only a tool can be switched off or have its state read.
    isTool: row.error_type === 'TOOL_EXECUTION_FAILURE',
    arguments: row.input || context.arguments || {},
    userMessage: context.userMessage || null,
    agentId: row.agent_id || context.agentId || null,
    model: context.model || null,
    latencyMs: row.latency_ms || context.latencyMs || 0,
    stack: context.stack || null,
  };
};

const tally = (rows, field) => {
  const totals = {};
  for (const row of rows) if (row[field]) totals[row[field]] = (totals[row[field]] || 0) + row.count;
  return totals;
};

/**
 * One page of failures, with totals over the whole period rather than over the page.
 * Refusals are counted apart and listed only when asked for.
 */
async function listFailures({ hours, companyId = null, customerChannels, category = null, channel = null, search = null, take, skip }) {
  const prisma = getSharedPrismaClient();
  const scope = [hours, companyId, customerChannels, search];
  const [rows, groups] = await Promise.all([
    prisma.$queryRawUnsafe(
      `${FAILURES}
       SELECT * FROM failures
       WHERE ${MATCHES}
         AND category ${category ? '= $5::text' : `<> $5::text`}
         AND ($6::text IS NULL OR channel = $6::text)
       ORDER BY at DESC, id LIMIT $7::int OFFSET $8::int`,
      ...scope, category || REFUSED, channel, take, skip,
    ),
    prisma.$queryRawUnsafe(
      `${FAILURES}
       SELECT category, channel, CASE WHEN error_type = 'TOOL_EXECUTION_FAILURE' THEN tool END AS tool,
              count(*)::int AS count
       FROM failures WHERE ${MATCHES} GROUP BY 1, 2, 3`,
      ...scope,
    ),
  ]);

  const inChannel = groups.filter((g) => !channel || g.channel === channel);
  const faults = inChannel.filter((g) => g.category !== REFUSED);
  const listed = category ? inChannel.filter((g) => g.category === category) : faults;
  const sum = (list) => list.reduce((total, g) => total + g.count, 0);
  const tools = tally(faults, 'tool');
  return {
    incidents: rows.map(toIncident),
    listed: sum(listed),
    faults: sum(faults),
    categories: tally(inChannel, 'category'),
    channels: tally(category ? groups.filter((g) => g.category === category) : groups.filter((g) => g.category !== REFUSED), 'channel'),
    tools: Object.entries(tools).map(([toolName, failureCount]) => ({ toolName, failureCount })).sort((a, b) => b.failureCount - a.failureCount),
  };
}

/** The failure behind an id from the list, wherever it was written. Null when it is gone. */
async function findFailure(id) {
  const prisma = getSharedPrismaClient();
  const call = CALL_ID.exec(String(id));
  if (call) {
    const [row] = await prisma.$queryRaw`
      SELECT company_id AS "companyId", tool_name AS "toolName", error_message AS "errorMessage", created_at AS "createdAt"
      FROM ai.tool_calls WHERE id = ${call[1]}::uuid
    `;
    return row ? { ...row, errorType: 'TOOL_EXECUTION_FAILURE' } : null;
  }
  const row = await prisma.aiFailureLog.findUnique({ where: { id: String(id) } });
  if (!row) return null;
  return {
    companyId: row.companyId,
    toolName: parseContext(row.context).toolName || null,
    errorMessage: row.errorMessage,
    errorType: row.errorType,
    createdAt: row.createdAt,
  };
}

/** Writes a failure to the log. Never throws: a lost note must not cost anyone a reply. */
async function recordToolIncident({
  companyId,
  conversationId = null,
  customerId = null,
  errorType = 'TOOL_EXECUTION_FAILURE',
  errorMessage,
  toolName = null,
  toolArguments = null,
  agentId = null,
  model = null,
  latencyMs = 0,
  userMessage = null,
  stack = null,
  replyChannel = null,
}) {
  try {
    if (!companyId) return null;
    return await getSharedPrismaClient().aiFailureLog.create({
      data: {
        companyId: String(companyId),
        conversationId: conversationId ? String(conversationId) : null,
        customerId: customerId ? String(customerId) : null,
        errorType: String(errorType),
        errorMessage: String(errorMessage || 'Unknown tool failure').slice(0, 1000),
        context: JSON.stringify({
          // Always first: the list tells the channel from the start of this text.
          ...(replyChannel ? { replyChannel } : {}),
          toolName: toolName || 'unknown_tool',
          arguments: toolArguments || {},
          userMessage: userMessage ? String(userMessage).slice(0, 500) : null,
          agentId: agentId || (replyChannel ? null : 'executive-assistant-agent'),
          model: model || null,
          latencyMs: Number(latencyMs) || 0,
          stack: stack ? String(stack).slice(0, 1000) : null,
        }),
      },
    });
  } catch (err) {
    console.error('[AI-INCIDENTS] Failed to record incident:', err.message);
    return null;
  }
}

module.exports = { CUSTOMER_REPLY_FAILED, REFUSED, listFailures, findFailure, recordToolIncident };
