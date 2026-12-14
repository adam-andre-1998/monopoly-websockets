import { neon } from '@neondatabase/serverless';
import postgres from 'postgres';

const url = process.env.DATABASE_URL?.trim();
export const savesEnabled = !!url;
const local = url && process.env.NODE_ENV !== 'production'
  && ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname)
  ? postgres(url, { max: 4, idle_timeout: 10, connect_timeout: 10, onnotice: () => {} })
  : undefined;

// Keep Neon's HTTP transport on Render. The local Postgres container speaks TCP.
export async function sql(strings: TemplateStringsArray, ...values: (string | number)[]) {
  if (local) return [...await local(strings, ...values)];
  if (!url) throw new Error('Missing DATABASE_URL');
  return neon(url, { fetchOptions: { signal: AbortSignal.timeout(12000) } })(strings, ...values);
}
