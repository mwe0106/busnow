/**
 * Plain-HTTP guard (05 §11, 06 F10, 07 F-F03). Development builds may talk to any http(s) server
 * (a dummy server on localhost, the emulator host or the same Wi‑Fi). Release builds accept https://
 * only — Android 9+ blocks clear text in release builds anyway, so the app refuses it up front with a
 * CONFIG error instead of failing as NETWORK. Demo servers are hosted on HTTPS; local servers are
 * checked with a development build (`npx expo run:android`).
 */
export function isAllowedBaseUrl(url: string, isDev: boolean): boolean {
  const match = /^(https?):\/\/([^/:?#]+)(:\d+)?(\/.*)?$/i.exec(url.trim());
  if (!match) return false;
  if (isDev) return true;
  return match[1].toLowerCase() === 'https';
}
