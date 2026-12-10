import { EntraClaims } from './Entra';
import { SignedInUser } from './SignIn';

// Nothing about the person is stored here; Entra holds who they are.

export function normalise(email: string): string {
  return email.trim().toLowerCase();
}

export function toSignedInUser(claims: EntraClaims, id: number, userReference: string): SignedInUser {
  return {
    id,
    userReference,
    oid: claims.oid,
    email: normalise(claims.email ?? ''),
    name: (claims.name ?? '').trim(),
    roles: claims.roles,
  };
}
