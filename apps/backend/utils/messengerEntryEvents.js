/**
 * @file messengerEntryEvents.js
 * @description Normalizes a Messenger webhook `entry` into one event stream.
 *
 * Messenger Handover Protocol: when another app (or Meta's own Business AI /
 * automation) owns a thread, Meta delivers that thread's events on
 * `entry.standby` instead of `entry.messaging`. Reading only `messaging`
 * silently drops those conversations — the customer's messages never reach
 * the platform while the page keeps replying from Facebook's side.
 */

function collectEntryEvents(entry) {
  const messaging = Array.isArray(entry?.messaging) ? entry.messaging : [];
  const standby = Array.isArray(entry?.standby) ? entry.standby : [];
  if (standby.length === 0) return messaging;

  const normalized = [];
  for (const evt of standby) {
    if (!evt || typeof evt !== 'object') continue;
    // Meta sends standby events flat; stay tolerant of a nested `messaging` wrapper.
    if (Array.isArray(evt.messaging)) {
      normalized.push(...evt.messaging.filter((inner) => inner && typeof inner === 'object').map((inner) => ({ ...inner, _viaStandby: true })));
      continue;
    }
    if (!evt.sender && !evt.message) continue;
    normalized.push({ ...evt, _viaStandby: true });
  }

  return [...messaging, ...normalized];
}

module.exports = { collectEntryEvents };
