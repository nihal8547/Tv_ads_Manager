import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const derive = (password: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) => scrypt(password, salt, 64, (err, key) => (err ? reject(err) : resolve(key))));

export const MIN_PASSWORD = 8;
export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
export const randomToken = () => randomBytes(32).toString('base64url');

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await derive(password, salt)).toString('hex')}`;
}

const NOBODY = `${'00'.repeat(16)}:${'00'.repeat(64)}`;
/** Takes as long for an unknown account as for a wrong password. */
export async function checkPassword(password: string, stored: string | null | undefined) {
  const [salt, key] = (stored || NOBODY).split(':');
  const got = await derive(password, Buffer.from(salt, 'hex'));
  return timingSafeEqual(got, Buffer.from(key, 'hex')) && Boolean(stored);
}
