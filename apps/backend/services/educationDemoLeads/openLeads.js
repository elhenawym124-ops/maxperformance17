// A booking can still be confirmed only while its event is ahead. Attendance is often never
// recorded after an event, so the status alone keeps finished bookings "open" forever.
// demo_days.scheduledAt is stored as UTC without a time zone.
const upcomingEventSql = (alias) => `EXISTS (
  SELECT 1 FROM "education_demo_days" ev
  WHERE ev.id = ${alias}."demoDayId" AND ev."companyId" = ${alias}."companyId"
    AND UPPER(COALESCE(ev.status, 'SCHEDULED')) NOT IN ('CANCELLED', 'COMPLETED')
    AND ev."scheduledAt" + make_interval(mins => COALESCE(ev."durationMinutes", 60)) > (NOW() AT TIME ZONE 'UTC'))`;

module.exports = { upcomingEventSql };
