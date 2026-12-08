/**
 * @file webhookStandbyChannel.test.js
 * @description Regression guard for the Messenger standby channel.
 *
 * Incident (2026-12-08, company CodeTreps): conversations created by Meta's own
 * comment→DM automation were answered on Facebook's side; the customer's messages
 * arrived on `entry.standby` and the webhook handler only read `entry.messaging`,
 * so the inbox showed page replies with no customer messages at all.
 */

const { collectEntryEvents } = require('../../utils/messengerEntryEvents');

describe('collectEntryEvents — Messenger standby channel', () => {
  test('returns messaging events unchanged when there is no standby array', () => {
    const messaging = [{ sender: { id: '1' }, message: { mid: 'm1', text: 'hi' } }];
    expect(collectEntryEvents({ messaging })).toEqual(messaging);
    expect(collectEntryEvents({ messaging })[0]).not.toHaveProperty('_viaStandby');
  });

  test('merges standby events after messaging events and flags them', () => {
    const messaging = [{ sender: { id: '1' }, message: { mid: 'm1', text: 'hi' } }];
    const standby = [{ sender: { id: '2' }, message: { mid: 'm2', text: 'standby' } }];

    const events = collectEntryEvents({ messaging, standby });

    expect(events).toHaveLength(2);
    expect(events[0].message.mid).toBe('m1');
    expect(events[1].message.mid).toBe('m2');
    expect(events[1]._viaStandby).toBe(true);
    // Original payload must not be mutated
    expect(standby[0]).not.toHaveProperty('_viaStandby');
  });

  test('handles standby-only entries (thread fully owned by another app)', () => {
    const standby = [{ sender: { id: '2' }, message: { mid: 'm2', text: 'typing' } }];

    const events = collectEntryEvents({ standby });

    expect(events).toHaveLength(1);
    expect(events[0].message.text).toBe('typing');
    expect(events[0]._viaStandby).toBe(true);
  });

  test('never throws on malformed entries', () => {
    expect(collectEntryEvents(undefined)).toEqual([]);
    expect(collectEntryEvents({})).toEqual([]);
    expect(collectEntryEvents({ messaging: null, standby: null })).toEqual([]);
    // 3 raw entries, only the object with sender/message survives
    expect(collectEntryEvents({ messaging: 'nope', standby: [null, 3, {}] })).toHaveLength(0);
    expect(collectEntryEvents({ standby: [null, 3, {}, { sender: { id: '1' } }] })).toHaveLength(1);
  });

  test('flattens a nested standby.messaging wrapper defensively', () => {
    const events = collectEntryEvents({
      standby: [{ messaging: [{ sender: { id: '1' }, message: { mid: 'm1' } }] }],
    });

    expect(events).toHaveLength(1);
    expect(events[0].message.mid).toBe('m1');
    expect(events[0]._viaStandby).toBe(true);
  });
});
