/** The lab works on Egypt's days, whatever clock the device is set to. */
export const LAB_TIME_ZONE = "Africa/Cairo";

/** Today in Egypt, at noon on the device's own clock: read its day, month and year only. */
export const labToday = (): Date => {
  const day = new Date().toLocaleDateString("en-CA", { timeZone: LAB_TIME_ZONE });
  return new Date(`${day}T12:00:00`);
};
