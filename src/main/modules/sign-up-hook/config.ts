import config from 'config';

export interface SignUpHookConfig {
  clientId: string;
  allowedDomains: string[];
}

// The client ID is blank where Entra has no hook. Where it has one, an empty domain list would block every sign-up.
export function signUpHookConfig(): SignUpHookConfig {
  const clientId = config.get<string>('signUpHook.clientId');
  const allowedDomains = config
    .get<string>('signUpHook.allowedDomains')
    .split(',')
    .map(domain => domain.trim().toLowerCase())
    .filter(Boolean);

  if (clientId && !allowedDomains.length) {
    throw new Error('Cannot start: SIGN_UP_HOOK_CLIENT_ID is set but SIGN_UP_HOOK_ALLOWED_DOMAINS is empty.');
  }
  return { clientId, allowedDomains };
}
