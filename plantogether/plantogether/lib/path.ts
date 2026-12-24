/** Only same-site relative paths, to prevent open redirects. */
export const safePath = (p: string | null | undefined, fallback = '/dashboard') =>
  p && p.startsWith('/') && !p.startsWith('//') && !p.includes('\\') ? p : fallback;
