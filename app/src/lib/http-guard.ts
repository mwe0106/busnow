/**
 * Plain-HTTP guard (05 §11, 06 F10). Development builds may talk to any server. Release builds
 * accept https:// anywhere, and http:// only for loopback / private-network hosts (a dummy server on
 * the same Wi‑Fi). A public http:// server is refused so a release build never sends data in clear text
 * over the internet.
 */
const PRIVATE_HOST = [
  /^localhost$/i,
  /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/,
  /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/,
  /^192\.168\.\d{1,3}\.\d{1,3}$/,
  /^172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/,
];

export function isAllowedBaseUrl(url: string, isDev: boolean): boolean {
  const match = /^(https?):\/\/([^/:?#]+)(:\d+)?(\/.*)?$/i.exec(url.trim());
  if (!match) return false;
  if (isDev) return true;
  const [, scheme, host] = match;
  if (scheme.toLowerCase() === 'https') return true;
  return PRIVATE_HOST.some((re) => re.test(host));
}
