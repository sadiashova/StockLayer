import { hash, verify } from '@node-rs/argon2';

// Argon2id (the library default) with its recommended memory/time cost.
// Only the hash is stored; the plain password is never saved or logged.

export function hashPassword(plain: string): Promise<string> {
  return hash(plain);
}

export async function verifyPassword(storedHash: string | null | undefined, plain: string): Promise<boolean> {
  if (!storedHash) return false;
  try {
    return await verify(storedHash, plain);
  } catch {
    return false;
  }
}

/**
 * A real Argon2 hash of a random value, used when the email does not exist,
 * so a failed login takes about the same time either way (no user enumeration by timing).
 */
let dummyHash: Promise<string> | undefined;
export function getDummyHash(): Promise<string> {
  dummyHash ??= hash(`dummy-${Math.random()}-${Date.now()}`);
  return dummyHash;
}
