import { createClient } from 'redis';

import { Logger } from '../logging';
import { RedisOptions } from '../session';

const logger = Logger.getLogger('store');

// A stand-in for missing backend endpoints; read-modify-write is not atomic, so keep it temporary.
export interface DataStore {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown, ttlSeconds?: number): Promise<void>;
  delete(key: string): Promise<void>;
}

// Lost on restart and not shared between replicas.
export class MemoryStore implements DataStore {
  private readonly documents = new Map<string, { json: string; expiresAt?: number }>();

  public get<T>(key: string): Promise<T | undefined> {
    const document = this.documents.get(key);

    if (!document) {
      return Promise.resolve(undefined);
    }
    if (document.expiresAt !== undefined && document.expiresAt <= Date.now()) {
      this.documents.delete(key);
      return Promise.resolve(undefined);
    }
    // Stored as JSON so mutating what was read cannot change the stored copy, as with Redis.
    return Promise.resolve(JSON.parse(document.json) as T);
  }

  public set(key: string, value: unknown, ttlSeconds?: number): Promise<void> {
    this.documents.set(key, {
      json: JSON.stringify(value),
      expiresAt: ttlSeconds ? Date.now() + ttlSeconds * 1000 : undefined,
    });
    return Promise.resolve();
  }

  public delete(key: string): Promise<void> {
    this.documents.delete(key);
    return Promise.resolve();
  }
}

// Narrow so the store does not depend on the Redis client's generics.
export interface KeyValueClient {
  get(key: string): Promise<unknown>;
  set(key: string, value: string, options?: { EX: number }): Promise<unknown>;
  del(key: string): Promise<unknown>;
}

export class RedisStore implements DataStore {
  constructor(
    private readonly client: KeyValueClient,
    private readonly prefix = 'apim-marketplace-web:data:'
  ) {}

  public async get<T>(key: string): Promise<T | undefined> {
    const json = await this.client.get(this.prefix + key);
    return typeof json === 'string' ? (JSON.parse(json) as T) : undefined;
  }

  public async set(key: string, value: unknown, ttlSeconds?: number): Promise<void> {
    const json = JSON.stringify(value);
    await this.client.set(this.prefix + key, json, ttlSeconds ? { EX: ttlSeconds } : undefined);
  }

  public async delete(key: string): Promise<void> {
    await this.client.del(this.prefix + key);
  }
}

let current: DataStore = new MemoryStore();

export function dataStore(): DataStore {
  return current;
}

export function useDataStore(store: DataStore): void {
  current = store;
}

// Redis, as memory is per replica and more than one replica serves this service.
const redisClients = new Map<string, { isReady: boolean }>();

export function trackRedisClient(name: string, client: { isReady: boolean }): void {
  redisClients.set(name, client);
}

// True with no clients configured, as the service then runs on memory.
export function redisReady(): boolean {
  return [...redisClients.values()].every(client => client.isReady);
}

// Azure Cache for Redis drops connections idle for 10 minutes; a 5-minute ping keeps them alive.
export const REDIS_PING_INTERVAL_MS = 300_000;
export const REDIS_CONNECT_TIMEOUT_MS = 5_000;

export function configureDataStore(redis: RedisOptions): void {
  const { host, port, key, tls } = redis;

  if (!host) {
    logger.info('No REDIS_HOST configured, holding marketplace records in memory for this process only');
    redisClients.delete('records');
    current = new MemoryStore();
    return;
  }

  const client = createClient({
    url: `${tls ? 'rediss' : 'redis'}://${host}:${port}`,
    password: key || undefined,
    socket: tls
      ? { tls: true, servername: host, connectTimeout: REDIS_CONNECT_TIMEOUT_MS }
      : { connectTimeout: REDIS_CONNECT_TIMEOUT_MS },
    pingInterval: REDIS_PING_INTERVAL_MS,
    // Fail while disconnected, so a page shows an error rather than waiting for Redis to come back.
    disableOfflineQueue: true,
  });

  client.on('error', error => logger.error(`Redis connection error: ${error.message}`));
  client.connect().catch(error => logger.error(`Could not connect to Redis at ${host}: ${error.message}`));
  trackRedisClient('records', client);

  current = new RedisStore({
    get: storeKey => client.get(storeKey),
    set: (storeKey, value, options) => (options ? client.set(storeKey, value, options) : client.set(storeKey, value)),
    del: storeKey => client.del(storeKey),
  });
}
