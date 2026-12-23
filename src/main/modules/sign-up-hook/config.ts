import config from 'config';

export interface SignUpHookConfig {
  clientId: string;
  allowedDomains: string[];
}

// Undefined when switched off. Checked at startup, as a missing setting would let the wrong people in or keep everyone out.
export function signUpHookConfig(): SignUpHookConfig | undefined {
  if (config.get<boolean>('signUpHook.enabled') !== true) {
    return undefined;
  }

  const clientId = config.get<string>('signUpHook.clientId');
  const allowedDomains = config
    .get<string>('signUpHook.allowedDomains')
    .split(',')
    .map(domain => domain.trim().toLowerCase())
    .filter(Boolean);

  if (!clientId) {
    throw new Error('Cannot start: SIGN_UP_HOOK_ENABLED is true but SIGN_UP_HOOK_CLIENT_ID is not set.');
  }
  if (!allowedDomains.length) {
    throw new Error('Cannot start: SIGN_UP_HOOK_ENABLED is true but SIGN_UP_HOOK_ALLOWED_DOMAINS is empty.');
  }
  return { clientId, allowedDomains };
}
