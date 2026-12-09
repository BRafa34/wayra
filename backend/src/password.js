import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const deriveKey = promisify(scrypt);
const options = { N: 32768, r: 8, p: 3, maxmem: 40 * 1024 * 1024 };
const hashPattern = /^scrypt-v1\$([a-f0-9]{32})\$([a-f0-9]{128})$/;
const dummySalt = Buffer.alloc(16);
export const minimumPasswordLength = 12;

export function validPassword(password) {
  return typeof password === 'string' && password.length > 0 && Buffer.byteLength(password) <= 1024;
}

export function validNewPassword(password) {
  return validPassword(password) && [...password].length >= minimumPasswordLength;
}

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await deriveKey(password, salt, 64, options);
  return `scrypt-v1$${salt.toString('hex')}$${key.toString('hex')}`;
}

export async function verifyPassword(password, encodedHash) {
  const match = hashPattern.exec(encodedHash ?? '');
  const salt = match ? Buffer.from(match[1], 'hex') : dummySalt;
  const key = await deriveKey(password, salt, 64, options);
  return Boolean(match && timingSafeEqual(key, Buffer.from(match[2], 'hex')));
}
