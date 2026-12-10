import { createClient, type Client, type InValue } from "@libsql/client/web";

/**
 * Visit analytics store: one table, prach_events, in a Turso (libSQL) database.
 * Off unless TURSO_DATABASE_URL and TURSO_AUTH_TOKEN are set. No IP address or
 * typed text is stored; visitors are random ids kept in the visitor's browser.
 */

export const analyticsReady = () => !!process.env.TURSO_DATABASE_URL && !!process.env.TURSO_AUTH_TOKEN;

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS prach_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts INTEGER NOT NULL,
    env TEXT NOT NULL,
    visitor TEXT NOT NULL,
    session TEXT NOT NULL,
    kind TEXT NOT NULL,
    name TEXT,
    path TEXT,
    query TEXT,
    ref TEXT,
    country TEXT,
    region TEXT,
    city TEXT,
    device TEXT,
    browser TEXT,
    os TEXT,
    screen TEXT,
    lang TEXT,
    ms INTEGER,
    props TEXT
  )`,
  "CREATE INDEX IF NOT EXISTS prach_events_ts ON prach_events (ts)",
  "CREATE INDEX IF NOT EXISTS prach_events_session ON prach_events (session)",
  // AI and Maps spend on the deployed site (serverless has no lasting disk), so the budget cap holds.
  `CREATE TABLE IF NOT EXISTS prach_ai_usage (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    t TEXT NOT NULL,
    provider TEXT NOT NULL,
    endpoint TEXT,
    model TEXT NOT NULL,
    feature TEXT,
    in_tok INTEGER,
    out_tok INTEGER,
    usd REAL NOT NULL,
    ms INTEGER,
    status TEXT,
    note TEXT
  )`,
];

let client: Client | null = null;
let ready: Promise<unknown> | null = null;

export async function db(): Promise<Client> {
  client ??= createClient({ url: process.env.TURSO_DATABASE_URL!, authToken: process.env.TURSO_AUTH_TOKEN });
  ready ??= client.batch(SCHEMA, "write").catch((e) => {
    ready = null;
    throw e;
  });
  await ready;
  return client;
}

export type Row = Record<string, InValue>;

export async function all<T = Row>(sql: string, args: InValue[] = []): Promise<T[]> {
  const r = await (await db()).execute({ sql, args });
  return r.rows.map((row) => Object.fromEntries(r.columns.map((c) => [c, row[c] as InValue]))) as T[];
}
