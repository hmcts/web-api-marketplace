import config from 'config';

// Read on every use, not at import, so environment set after load is honoured.
export const entraConfig = {
  // Off only for exactly `false`, so forgotten settings still stop the server at startup.
  get enabled(): boolean {
    return process.env.ENTRA_ENABLED !== 'false';
  },
  get clientId(): string {
    return process.env.ENTRA_CLIENT_ID || config.get<string>('entra.clientId');
  },
  get clientSecret(): string | undefined {
    return process.env.ENTRA_CLIENT_SECRET || config.get<string>('entra.clientSecret') || undefined;
  },
  get tenantId(): string {
    return process.env.ENTRA_TENANT_ID || config.get<string>('entra.tenantId');
  },
  get authorizeEndpoint(): string {
    return (
      process.env.ENTRA_AUTHORIZE_ENDPOINT ||
      config.get<string>('entra.authorizeEndpoint') ||
      tenantEndpoint('authorize')
    );
  },
  get tokenEndpoint(): string {
    return process.env.ENTRA_TOKEN_ENDPOINT || config.get<string>('entra.tokenEndpoint') || tenantEndpoint('token');
  },
  // Derived from the token endpoint, since both hang off the same authority.
  get discoveryEndpoint(): string {
    return (
      process.env.ENTRA_DISCOVERY_ENDPOINT ||
      entraConfig.tokenEndpoint.replace(/\/oauth2\/v2\.0\/token$/, '/v2.0/.well-known/openid-configuration')
    );
  },
  // Must match the app registration exactly, or Entra fails with AADSTS50011.
  get redirectUri(): string {
    return process.env.ENTRA_REDIRECT_URI || config.get<string>('entra.redirectUri');
  },
  // Must also be registered on the app registration.
  get postLogoutRedirectUri(): string {
    return process.env.ENTRA_POST_LOGOUT_REDIRECT_URI || config.get<string>('entra.postLogoutRedirectUri');
  },
  // offline_access gets a refresh token, so a session can outlive the hour-long ID token.
  scope: 'openid profile email offline_access',
};

// Empty without a tenant ID, so the missing setting is reported.
function tenantEndpoint(name: string): string {
  const tenantId = entraConfig.tenantId;
  return tenantId ? `https://${tenantId}.ciamlogin.com/${tenantId}/oauth2/v2.0/${name}` : '';
}

const REQUIRED: [string, () => string | undefined][] = [
  ['ENTRA_CLIENT_ID', () => entraConfig.clientId],
  ['ENTRA_CLIENT_SECRET', () => entraConfig.clientSecret],
  ['ENTRA_AUTHORIZE_ENDPOINT', () => entraConfig.authorizeEndpoint],
  ['ENTRA_TOKEN_ENDPOINT', () => entraConfig.tokenEndpoint],
  ['ENTRA_REDIRECT_URI', () => entraConfig.redirectUri],
  ['ENTRA_POST_LOGOUT_REDIRECT_URI', () => entraConfig.postLogoutRedirectUri],
];

// At startup, so a missing setting is named then, not found by a user mid sign in.
export function assertEntraConfigured(): void {
  const missing = REQUIRED.filter(([, value]) => !value()).map(([name]) => name);

  if (!missing.length) {
    return;
  }

  throw new Error(
    [
      `Cannot start: ${missing.join(', ')} ${missing.length === 1 ? 'is' : 'are'} not set.`,
      '',
      'Locally only the secret is needed — everything else defaults to the HMCTS sandbox tenant:',
      '',
      '  export ENTRA_CLIENT_SECRET=...   # from the Entra app registration',
      '',
      'Or read it from Key Vault: set ENTRA_KEY_VAULT and ENTRA_KEY_VAULT_SECRET.',
      '',
      'A deployed environment must set every ENTRA_* value for its own tenant. Never put the secret in a file here.',
      'ENTRA_TENANT_ID alone sets both endpoints; in AKS it is mounted from the tenant’s key vault.',
    ].join('\n')
  );
}
