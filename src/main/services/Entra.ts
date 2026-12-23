import crypto from 'node:crypto';

import { JWTPayload, JWTVerifyGetKey, createRemoteJWKSet, decodeJwt, jwtVerify } from 'jose';

import { entraConfig } from '../modules/entra/config';

// A slow Entra fails the request quickly, so the caller can ask the user to sign in again.
const ENTRA_TIMEOUT_MS = 5_000;

// Entra hosts the sign-in pages, so no password ever reaches this service.

// `oid` is the key for our records: it never changes.
export interface EntraClaims {
  oid: string;
  email?: string;
  name?: string;
  // Absent when the person holds no roles, which is every ordinary user.
  roles?: string[];
}

// `login` forces the form even with an Entra session; `create` opens on create-account.
export type EntraPrompt = 'login' | 'create';

export function isEntraPrompt(value: unknown): value is EntraPrompt {
  return value === 'login' || value === 'create';
}

// PKCE (RFC 7636): the verifier stays in the session, only its SHA-256 goes to Entra.
export interface Pkce {
  verifier: string;
  challenge: string;
}

export function newPkce(): Pkce {
  const verifier = crypto.randomBytes(32).toString('base64url');
  return { verifier, challenge: pkceChallenge(verifier) };
}

export function pkceChallenge(verifier: string): string {
  return crypto.createHash('sha256').update(verifier).digest('base64url');
}

// response_type=code: the browser only ever carries a single-use code, never a token.
export function authorizeUrl(state: string, nonce: string, codeChallenge: string, prompt?: EntraPrompt): string {
  const url = new URL(entraConfig.authorizeEndpoint);
  url.searchParams.set('client_id', entraConfig.clientId);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('redirect_uri', entraConfig.redirectUri);
  url.searchParams.set('response_mode', 'query');
  url.searchParams.set('scope', entraConfig.scope);
  url.searchParams.set('state', state);
  url.searchParams.set('nonce', nonce);
  url.searchParams.set('code_challenge', codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  if (prompt) {
    url.searchParams.set('prompt', prompt);
  }
  return url.toString();
}

export interface ExchangedTokens {
  idToken: string;
  // Present when the tenant honours offline_access; rotated on every refresh.
  refreshToken?: string;
}

export async function exchangeCodeForTokens(code: string, codeVerifier: string): Promise<ExchangedTokens> {
  return tokensFrom({
    code,
    code_verifier: codeVerifier,
    redirect_uri: entraConfig.redirectUri,
    grant_type: 'authorization_code',
  });
}

// RS256 only: trusting the header's alg lets `alg: none` and HS256 key-confusion forgeries in.
export async function verifiedClaims(idToken: string, expectedNonce: string | undefined): Promise<EntraClaims> {
  const payload = await verifiedPayload(idToken);

  if (!expectedNonce || payload.nonce !== expectedNonce) {
    throw new Error('nonce does not match this sign in');
  }
  return claimsFrom(payload);
}

// No nonce check: a refresh is server to server, so there is no sign in to replay into.
export async function refreshedClaims(idToken: string): Promise<EntraClaims> {
  return claimsFrom(await verifiedPayload(idToken));
}

// The app a token was issued to, for calls Entra makes to us. Such a token is for an API, so its audience is not ours.
export async function verifiedApiCaller(token: string, audience: string): Promise<unknown> {
  return (await verifiedPayload(token, audience)).azp;
}

async function verifiedPayload(token: string, audience = entraConfig.clientId): Promise<JWTPayload> {
  const { issuer, keys } = await tenant();
  const { payload } = await jwtVerify(token, keys, {
    algorithms: ['RS256'],
    issuer,
    audience,
    clockTolerance: 60,
  });
  return payload;
}

function claimsFrom(payload: JWTPayload): EntraClaims {
  if (typeof payload.oid !== 'string' || !payload.oid) {
    throw new Error('no oid claim');
  }

  const emails = payload.emails as string[] | undefined;
  return {
    oid: payload.oid,
    // External ID returns an array in some configurations.
    email: (payload.email as string | undefined) || emails?.[0],
    name: payload.name as string | undefined,
    roles: rolesIn(payload.roles),
  };
}

// Only for a token already verified, so decoding without verifying is safe.
export function expiryOf(idToken: string): number | undefined {
  try {
    return decodeJwt(idToken).exp;
  } catch {
    return undefined;
  }
}

// Entra rotates refresh tokens, so the returned one must replace the one spent.
export async function refreshTokens(refreshToken: string): Promise<ExchangedTokens> {
  return tokensFrom({ refresh_token: refreshToken, grant_type: 'refresh_token' });
}

async function tokensFrom(grant: Record<string, string>): Promise<ExchangedTokens> {
  const response = await fetch(entraConfig.tokenEndpoint, {
    method: 'POST',
    signal: AbortSignal.timeout(ENTRA_TIMEOUT_MS),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: entraConfig.clientId,
      client_secret: entraConfig.clientSecret ?? '',
      scope: entraConfig.scope,
      ...grant,
    }),
  });
  const body = (await response.json()) as {
    id_token?: string;
    refresh_token?: string;
    error?: string;
    error_description?: string;
  };

  if (!response.ok || !body.id_token) {
    // Never include the request in the error: it carries the secret and the credential.
    throw new Error(`${response.status} ${body.error ?? 'no id_token'}: ${body.error_description ?? ''}`.trim());
  }
  return { idToken: body.id_token, refreshToken: body.refresh_token };
}

// Any unexpected shape means no roles: this claim gates the admin screens.
function rolesIn(claim: unknown): string[] | undefined {
  if (!Array.isArray(claim)) {
    return undefined;
  }
  const roles = claim.filter((role): role is string => typeof role === 'string');
  return roles.length ? roles : undefined;
}

// Signs out of Entra too, or the next sign in goes straight through as the same person.
export async function logoutUrl(): Promise<string> {
  if (!entraConfig.enabled) {
    return '/';
  }
  try {
    const { endSessionEndpoint } = await tenant();
    if (!endSessionEndpoint) {
      return '/';
    }
    const url = new URL(endSessionEndpoint);
    url.searchParams.set('post_logout_redirect_uri', entraConfig.postLogoutRedirectUri);
    return url.toString();
  } catch {
    return '/';
  }
}

interface Tenant {
  issuer: string;
  keys: JWTVerifyGetKey;
  endSessionEndpoint?: string;
}

// The JWKS refetches on an unseen `kid` (key rotation); a failed discovery fetch is not cached.
let tenantPromise: Promise<Tenant> | undefined;
let tenantFrom: string | undefined;

function tenant(): Promise<Tenant> {
  // A different discovery address is a different tenant.
  if (tenantFrom !== entraConfig.discoveryEndpoint) {
    tenantPromise = undefined;
    tenantFrom = entraConfig.discoveryEndpoint;
  }
  tenantPromise ??= fetchTenant().catch(error => {
    tenantPromise = undefined;
    throw error;
  });
  return tenantPromise;
}

async function fetchTenant(): Promise<Tenant> {
  const endpoint = entraConfig.discoveryEndpoint;
  const response = await fetch(endpoint, { signal: AbortSignal.timeout(ENTRA_TIMEOUT_MS) });

  if (!response.ok) {
    throw new Error(`discovery failed: ${response.status} from ${endpoint}`);
  }
  const document = (await response.json()) as { issuer: string; jwks_uri: string; end_session_endpoint?: string };
  return {
    issuer: document.issuer,
    keys: createRemoteJWKSet(new URL(document.jwks_uri)),
    endSessionEndpoint: document.end_session_endpoint,
  };
}
