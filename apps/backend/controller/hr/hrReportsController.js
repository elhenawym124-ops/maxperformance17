const hrReportsService = require("../../services/hr/hrReportsService");

/** Falls back to the current month when the request has no valid month or year. */
function periodOf(query) {
  const now = new Date();
  const month = Number(query.month);
  const year = Number(query.year);
  return {
    month: Number.isInteger(month) && month >= 1 && month <= 12 ? month : now.getMonth() + 1,
    year: Number.isInteger(year) && year >= 2000 && year <= 2100 ? year : now.getFullYear(),
  };
}

const respondWith = (build, failure) => async (req, res) => {
  try {
    const { month, year } = periodOf(req.query);
    res.json({ success: true, report: await build(req.user.companyId, year, month) });
  } catch (error) {
    console.error(`❌ [HR reports] ${failure}:`, error);
    res.status(500).json({ success: false, error: failure });
  }
};

module.exports = {
  getTurnoverReport: respondWith(hrReportsService.getTurnoverReport, "حدث خطأ أثناء جلب تقرير الدوران"),
  getOvertimeReport: respondWith(hrReportsService.getOvertimeReport, "حدث خطأ أثناء جلب تقرير العمل الإضافي"),
  getLateAbsenceReport: respondWith(hrReportsService.getLateAbsenceReport, "حدث خطأ أثناء جلب تقرير التأخير والغياب"),
};
