import { AsyncLocalStorage } from 'node:async_hooks';

interface RequestContext {
  correlationId: string;
  azureRef?: string;
}

const storage = new AsyncLocalStorage<RequestContext>();

export function runWithCorrelationId<T>(correlationId: string, callback: () => T, azureRef?: string): T {
  return storage.run({ correlationId, azureRef }, callback);
}

export function getCorrelationId(): string | undefined {
  return storage.getStore()?.correlationId;
}

// Front Door's own reference for the request, as its error pages and logs show it.
export function getAzureRef(): string | undefined {
  return storage.getStore()?.azureRef;
}
