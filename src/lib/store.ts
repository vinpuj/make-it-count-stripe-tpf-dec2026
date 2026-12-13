import { Redis } from '@upstash/redis';
import type { Order, Payment } from './compliance';

// Persistence. Uses Upstash Redis (the successor of Vercel KV) when the env vars exist,
// and an in-memory store otherwise so local runs work with zero setup.

const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

const redis = url && token ? new Redis({ url, token }) : null;

import fs from 'node:fs';
import path from 'node:path';

// Local fallback: a JSON file in .data/. Survives dev server restarts and is shared by every route,
// unlike module memory. If the disk is read-only (hosted without Redis) it degrades to memory.
type Db = { kv: Record<string, unknown>; lists: Record<string, string[]> };
const FILE = path.join(process.cwd(), '.data', 'store.json');
const g = globalThis as unknown as { __exportsyncDb?: Db };

function load(): Db {
  try {
    return JSON.parse(fs.readFileSync(FILE, 'utf8')) as Db;
  } catch {
    return (g.__exportsyncDb ??= { kv: {}, lists: {} });
  }
}
function save(db: Db) {
  g.__exportsyncDb = db;
  try {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(db));
  } catch { /* read-only disk, memory copy in globalThis is used */ }
}

export const storeMode: 'redis' | 'file' = redis ? 'redis' : 'file';

async function get<T>(key: string): Promise<T | null> {
  if (redis) return ((await redis.get<T>(key)) as T | null) ?? null;
  return (load().kv[key] as T | undefined) ?? null;
}
async function set(key: string, value: unknown): Promise<void> {
  if (redis) { await redis.set(key, value); return; }
  const db = load(); db.kv[key] = JSON.parse(JSON.stringify(value)); save(db);
}
async function incr(key: string): Promise<number> {
  if (redis) return await redis.incr(key);
  const db = load(); const n = ((db.kv[key] as number | undefined) ?? 0) + 1; db.kv[key] = n; save(db); return n;
}
async function lpush(key: string, v: string): Promise<void> {
  if (redis) { await redis.lpush(key, v); return; }
  const db = load(); (db.lists[key] ??= []).unshift(v); save(db);
}
async function lrange(key: string, n: number): Promise<string[]> {
  if (redis) return (await redis.lrange(key, 0, n - 1)) as string[];
  return (load().lists[key] ?? []).slice(0, n);
}

export const orderKey = (id: string) => `order:${id}`;
export const paymentKey = (id: string) => `payment:${id}`;

export async function nextSeq(name: 'order' | 'invoice'): Promise<number> {
  return incr(`seq:${name}`);
}
export async function saveOrder(o: Order) { await set(orderKey(o.orderId), o); }
export async function getOrder(id: string) { return get<Order>(orderKey(id)); }
export async function savePayment(p: Payment) { await set(paymentKey(p.orderId), p); }
export async function getPayment(id: string) { return get<Payment>(paymentKey(id)); }
export async function indexOrder(id: string) { await lpush('orders:index', id); }
export async function listOrderIds(n = 25) { return lrange('orders:index', n); }

export interface WebhookLog { at: string; type: string; orderId?: string; note: string }
export async function logEvent(e: WebhookLog) { await lpush('events:log', JSON.stringify(e)); }
export async function listEvents(n = 15): Promise<WebhookLog[]> {
  const raw = await lrange('events:log', n);
  return raw.map((r) => (typeof r === 'string' ? JSON.parse(r) : (r as unknown as WebhookLog)));
}
