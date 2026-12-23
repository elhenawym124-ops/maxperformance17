import { app } from 'electron';

/** Packaged builds carry their own version; unpackaged runs would report Electron's instead. */
export function getAppVersion(): string {
  if (app.isPackaged) return app.getVersion();
  try {
    return String(process.env.npm_package_version || require('../../../package.json').version);
  } catch {
    return app.getVersion();
  }
}
