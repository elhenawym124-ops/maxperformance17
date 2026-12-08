/**
 * حارس منع الانحراف بين قائمة الحالات النظامية في الواجهة (VALID_RULE_SYSTEM_STATUSES)
 * ومصدر الحقيقة في الباك-إند (VALID_ORDER_STATUS_ENUM) بعد استبعاد TRASH.
 *
 * يعمل مباشرة عبر `node --test apps/backend/tests/orderStatusAutomationMirror.test.js`
 * بدون الحاجة إلى أي node_modules.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");
const FRONTEND_PAGE_PATH = path.join(
  REPO_ROOT,
  "apps",
  "frontend",
  "src",
  "pages",
  "orders",
  "OrderStatusAutomationPage.tsx"
);
const BACKEND_ENUM_PATH = path.join(
  REPO_ROOT,
  "apps",
  "backend",
  "utils",
  "orderStatusEnum.js"
);

/**
 * يستخرج مصفوفة القيم النصية داخل `const <constName> = new Set([ ... ])`
 * من `const` وحتى `]`.
 */
function extractSetValuesFromSource(filePath, constName) {
  const source = fs.readFileSync(filePath, "utf8");
  const pattern = new RegExp(`const\\s+${constName}\\s*=\\s*new\\s+Set\\s*\\(\\s*\\[([\\s\\S]*?)\\]`);
  const match = source.match(pattern);

  assert.ok(
    match,
    `تعذّر استخراج المجموعة ${constName} من الملف ${path.relative(REPO_ROOT, filePath)}`
  );

  const values = [];
  const stringLiteralPattern = /["']([^"']+)["']/g;
  let token;
  while ((token = stringLiteralPattern.exec(match[1])) !== null) {
    values.push(token[1]);
  }

  assert.ok(
    values.length > 0,
    `المجموعة ${constName} فارغة في الملف ${path.relative(REPO_ROOT, filePath)}`
  );

  return values;
}

test("تطابق VALID_RULE_SYSTEM_STATUSES في الواجهة مع VALID_ORDER_STATUS_ENUM في الباك-إند (باستثناء TRASH)", () => {
  const frontendValues = extractSetValuesFromSource(
    FRONTEND_PAGE_PATH,
    "VALID_RULE_SYSTEM_STATUSES"
  );
  const backendValues = extractSetValuesFromSource(
    BACKEND_ENUM_PATH,
    "VALID_ORDER_STATUS_ENUM"
  );

  const frontendSet = new Set(frontendValues);
  const backendSet = new Set(backendValues);

  assert.equal(
    frontendSet.size,
    frontendValues.length,
    "توجد حالات مكررة داخل VALID_RULE_SYSTEM_STATUSES في OrderStatusAutomationPage.tsx"
  );
  assert.equal(
    backendSet.size,
    backendValues.length,
    "توجد حالات مكررة داخل VALID_ORDER_STATUS_ENUM في orderStatusEnum.js"
  );

  assert.equal(
    frontendSet.has("TRASH"),
    false,
    "يجب استبعاد الحالة TRASH من VALID_RULE_SYSTEM_STATUSES في الواجهة"
  );

  const expectedBackendWithoutTrash = new Set(
    [...backendSet].filter((status) => status !== "TRASH")
  );

  const missingInFrontend = [...expectedBackendWithoutTrash].filter(
    (status) => !frontendSet.has(status)
  );
  const extraInFrontend = [...frontendSet].filter(
    (status) => !expectedBackendWithoutTrash.has(status)
  );

  const errors = [];
  if (missingInFrontend.length > 0) {
    errors.push(
      `حالات موجودة في الباك-إند (orderStatusEnum.js) وناقصة من الواجهة (OrderStatusAutomationPage.tsx): ${missingInFrontend.join("، ")}`
    );
  }
  if (extraInFrontend.length > 0) {
    errors.push(
      `حالات موجودة في الواجهة (OrderStatusAutomationPage.tsx) وغير معتمدة في الباك-إند (orderStatusEnum.js): ${extraInFrontend.join("، ")}`
    );
  }

  assert.equal(
    errors.length,
    0,
    `انحراف بين قائمة الحالات النظامية في الواجهة والباك-إند:\n- ${errors.join("\n- ")}`
  );
});
