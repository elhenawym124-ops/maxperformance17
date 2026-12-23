import os from 'os';
import crypto from 'crypto';
import { getAppVersion } from './version';

/**
 * Stable per machine + OS user, so reinstalling the app does not create a second device row,
 * while two colleagues on the same machine (different OS users) stay distinct.
 */
export function getDeviceFingerprint(): string {
  const raw = [os.hostname(), os.userInfo().username, process.platform, os.arch()].join('|');
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export function describeDevice(): {
  fingerprint: string;
  deviceName: string;
  clientType: string;
  osVersion: string;
  appVersion: string;
} {
  return {
    fingerprint: getDeviceFingerprint(),
    deviceName: os.hostname(),
    clientType: 'agent_desktop',
    osVersion: `${os.type()} ${os.release()}`,
    appVersion: getAppVersion(),
  };
}

export function getPlatform(): string {
  return `${process.platform} ${os.release()} · Electron ${process.versions.electron} · v${getAppVersion()}`;
}
