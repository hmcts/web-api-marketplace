import { DefaultAzureCredential } from '@azure/identity';
import { SecretClient } from '@azure/keyvault-secrets';

import { entraConfig } from './config';

// Narrow so tests can hand in a fake key vault.
export interface SecretGetter {
  getSecret(name: string): Promise<{ value?: string }>;
}

export const vaultUrlFor = (vaultName: string): string => `https://${vaultName}.vault.azure.net`;

// Workload identity in AKS, `az login` locally, so no secret is needed to get the secret.
export function secretClientFor(vaultUrl: string): SecretGetter {
  return new SecretClient(vaultUrl, new DefaultAzureCredential());
}

// The secret is kept in this process's environment only, never in a file or a log.
export async function loadEntraClientSecret(
  clientFor: (vaultUrl: string) => SecretGetter = secretClientFor
): Promise<string | undefined> {
  if (entraConfig.clientSecret) {
    return 'environment';
  }

  const vault = process.env.ENTRA_KEY_VAULT;
  const name = process.env.ENTRA_KEY_VAULT_SECRET;
  if (!vault || !name) {
    return undefined;
  }

  let value: string | undefined;
  try {
    ({ value } = await clientFor(vaultUrlFor(vault)).getSecret(name));
  } catch (error) {
    throw new Error(
      [
        `Cannot start: could not read the Entra client secret from Key Vault ${vault}/${name}.`,
        '',
        `  ${(error as Error).message.split('\n')[0]}`,
        '',
        "Locally, run 'az login' with an account that can read that secret. In AKS, check the",
        "pod's workload identity is one of the secret's readers.",
      ].join('\n'),
      { cause: error }
    );
  }
  if (!value) {
    throw new Error(`Cannot start: Key Vault ${vault}/${name} is empty.`);
  }

  process.env.ENTRA_CLIENT_SECRET = value;
  return `Key Vault ${vault}/${name}`;
}
