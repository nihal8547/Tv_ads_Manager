import { headers } from 'next/headers';

/** What to type on the TV, without https:// because TVs add it. */
export async function tvAddress() {
  const from = process.env.APP_URL?.replace(/^https?:\/\//, '').replace(/\/$/, '');
  return `${from || (await headers()).get('host') || ''}/tv`;
}
