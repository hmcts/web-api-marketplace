import axios from 'axios';
import config from 'config';

import { Logger } from '../modules/logging';

const logger = Logger.getLogger('api-catalogue');

const CACHE_TTL_MS = 10 * 60 * 1000;
const FETCH_TIMEOUT_MS = 5000;

export interface CatalogueApi {
  shortCode: string;
  title: string;
  summary?: string;
  team?: string;
  domain?: string;
  platform?: string;
  subscribable?: boolean;
}

export interface CatalogueApiDetail extends CatalogueApi {
  catalogueName?: string;
  description?: string;
  docsUrl?: string;
  repoUrl?: string;
  gatewayPath?: string;
  portalUrl?: string;
  resourceAppId?: string;
  role?: string;
}

let cache: { apis: CatalogueApi[]; fetchedAt: number } | null = null;
const details = new Map<string, { api?: CatalogueApiDetail; fetchedAt: number }>();

// The backend returns only listed APIs, so there is nothing to filter.
export async function getCatalogueApis(): Promise<CatalogueApi[]> {
  if (cache && Date.now() - cache.fetchedAt < CACHE_TTL_MS) {
    return cache.apis;
  }

  const url = `${backendUrl()}/catalogue`;
  try {
    const response = await axios.get<CatalogueApi[]>(url, { timeout: FETCH_TIMEOUT_MS });
    const apis = [...(response.data ?? [])].sort((a, b) => a.title.localeCompare(b.title));

    logger.info(`Loaded ${apis.length} APIs from the catalogue at ${url}`);
    cache = { apis, fetchedAt: Date.now() };
    return apis;
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'Unknown error';
    logger.error(`Could not load the catalogue from ${url}: ${detail}`);
    return cache?.apis ?? [];
  }
}

// Undefined only for an unknown short code; other errors throw, as a down backend is not a 404.
export async function getCatalogueApi(shortCode: string): Promise<CatalogueApiDetail | undefined> {
  const cached = details.get(shortCode);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached.api;
  }

  const url = `${backendUrl()}/catalogue/${encodeURIComponent(shortCode)}`;
  try {
    const response = await axios.get<CatalogueApiDetail>(url, { timeout: FETCH_TIMEOUT_MS });
    details.set(shortCode, { api: response.data, fetchedAt: Date.now() });
    return response.data;
  } catch (error) {
    if ((error as { response?: { status?: number } }).response?.status === 404) {
      // Not cached: only real APIs are kept, so made-up short codes cannot grow the cache.
      return undefined;
    }
    throw new Error(`Could not read ${url}: ${error instanceof Error ? error.message : 'Unknown error'}`, {
      cause: error,
    });
  }
}

// Unlisted APIs an application still has stay, so saving the form does not revoke them.
export function includingSubscribed(
  catalogue: CatalogueApi[],
  subscribed: { shortCode: string; apiTitle: string }[]
): CatalogueApi[] {
  const missing = subscribed
    .filter(api => !catalogue.some(listed => listed.shortCode === api.shortCode))
    .map(api => ({ shortCode: api.shortCode, title: api.apiTitle }));

  return missing.length ? [...catalogue, ...missing].sort((a, b) => a.title.localeCompare(b.title)) : catalogue;
}

// Line breaks inside a paragraph are just wrapping.
export function paragraphsOf(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map(paragraph => paragraph.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

// For tests only: the module-level caches otherwise leak between cases.
export function clearCatalogueCache(): void {
  cache = null;
  details.clear();
}

function backendUrl(): string {
  return process.env.API_URL || config.get<string>('backend.url');
}
