/** The church's other apps (same sign-in account everywhere). */
export const CONNECT_URL = 'https://plcc-connect.vercel.app/';
export const VAULT_URL = 'https://plcc-opal.vercel.app/';
/** PLCC ONE launcher — the home screen with every PLCC app (lives in the Vault). */
export const AWC_ONE_URL = 'https://plcc-opal.vercel.app/#/launcher';

/** The launcher uses the channel only as a destination hint. Ka Link still checks access. */
export function canaanCallUrl(base: string, channelId?: string): string {
  if (!channelId || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(channelId)) return base;
  const url = new URL(base);
  if (url.origin !== new URL(VAULT_URL).origin) return base;
  const [route, query] = (url.hash.slice(1) || '/').split('?');
  const params = new URLSearchParams(query);
  params.set('returnKaLink', channelId);
  url.hash = `${route}?${params}`;
  return url.href;
}
