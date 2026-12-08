import type { Db, MongoClient } from 'mongodb';
import type { ProviderName } from './config.js';
import { HttpError } from './errors.js';

export interface EmbedConfig {
  provider: ProviderName;
  apiKey: string;
  model: string;
  dims: number;
  endpoint: string;
}

export interface Session {
  client: MongoClient;
  db: Db;
  dbName: string;
  embed: EmbedConfig | null;
  serverVersion: string;
  isAtlas: boolean;
}

// Secrets live only in this process's memory for the lifetime of the session.
let current: Session | null = null;

export function peekSession(): Session | null {
  return current;
}

export function getSession(): Session {
  if (!current) throw new HttpError(400, 'Not connected. Run "Test Connection" on the Setup page first.');
  return current;
}

export function requireEmbedConfig(session: Session): EmbedConfig {
  if (!session.embed) throw new HttpError(400, 'Embedding is not configured. Use the Search Setup page before running Search or Vector features.');
  return session.embed;
}

export async function setSession(next: Session): Promise<void> {
  const prev = current;
  current = next;
  if (prev && prev.client !== next.client) await prev.client.close().catch(() => undefined);
}
