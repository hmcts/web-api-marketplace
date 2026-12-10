import { assertEntraConfigured, entraConfig } from './config';
import { SecretGetter, loadEntraClientSecret, secretClientFor } from './secret';

// The secret is loaded first, as it may come from Key Vault, before every setting is checked.
export async function prepareEntra(clientFor: (vaultUrl: string) => SecretGetter = secretClientFor): Promise<string> {
  if (!entraConfig.enabled) {
    return 'Entra sign in is switched off (ENTRA_ENABLED=false): sign in will say it is unavailable';
  }

  const source = await loadEntraClientSecret(clientFor);
  assertEntraConfigured();
  return `Entra client secret from ${source}`;
}
