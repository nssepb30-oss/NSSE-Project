import type { UserRole } from '../types';

// Keep signed session token strictly in memory (never localStorage)
let inMemorySessionToken: string | null = null;

export function setSessionToken(token: string | null): void {
  inMemorySessionToken = token;
}

export function getSessionToken(): string | null {
  return inMemorySessionToken;
}

async function parseJsonResponse<T>(res: Response): Promise<T> {
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error(
      'Authentication backend is unavailable. Please ensure the Express server (server.ts) is running to hash and verify portal passwords.'
    );
  }
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export async function hashPasswordOnServer(
  password: string
): Promise<{ hash: string; salt: string }> {
  const res = await fetch('/api/auth/hash', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  return parseJsonResponse<{ hash: string; salt: string }>(res);
}

export async function verifyPasswordOnServer(params: {
  password: string;
  hash: string;
  salt: string;
  userId?: string;
  username?: string;
  displayName?: string;
  role?: UserRole;
}): Promise<{ valid: boolean; token?: string }> {
  const res = await fetch('/api/auth/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return parseJsonResponse<{ valid: boolean; token?: string }>(res);
}

export async function issueSessionToken(params: {
  userId: string;
  username: string;
  displayName: string;
  role: UserRole;
}): Promise<{ token: string; expiresAt: number }> {
  const res = await fetch('/api/auth/session/issue', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return parseJsonResponse<{ token: string; expiresAt: number }>(res);
}
