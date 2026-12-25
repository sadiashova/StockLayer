import type { CookieOptions, Response } from 'express';

export const SESSION_COOKIE = 'sl_session';
export const CSRF_COOKIE = 'sl_csrf';
export const CSRF_HEADER = 'x-csrf-token';

/** Sessions last 12 hours, then the user logs in again. */
export const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

const isProduction = () => process.env.NODE_ENV === 'production';

function base(): CookieOptions {
  return { sameSite: 'lax', secure: isProduction(), path: '/' };
}

/** httpOnly: JavaScript in the page can never read the session token (protects against XSS theft). */
export function setSessionCookie(res: Response, token: string): void {
  res.cookie(SESSION_COOKIE, token, { ...base(), httpOnly: true, maxAge: SESSION_TTL_MS });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, { ...base(), httpOnly: true });
}

/** Readable by the page on purpose: the page copies it into the X-CSRF-Token header. */
export function setCsrfCookie(res: Response, token: string): void {
  res.cookie(CSRF_COOKIE, token, { ...base(), httpOnly: false, maxAge: SESSION_TTL_MS });
}
