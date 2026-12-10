import { ApplicationDraft } from '../services/Applications';
import { Email } from '../services/Notify';
import { SignedInUser } from '../services/SignIn';

declare module 'express-session' {
  interface SessionData {
    user?: SignedInUser;
    returnTo?: string;
    // A sign-in still at Entra: state guards the callback, nonce stops ID token replay.
    entraSignIn?: { state: string; nonce: string; codeVerifier: string };
    // The last email that would have been sent, previewed on the next page.
    outbox?: Email;
    // Forwarded to the API, so it verifies the caller itself rather than trusting a header.
    idToken?: string;
    // Entra rotates it on every use.
    refreshToken?: string;
    // Epoch seconds.
    idTokenExpiresAt?: number;
    csrfToken?: string;
    // Shown once on the next page, then cleared.
    notice?: { success: boolean; title: string; text: string };
    // Read once and cleared; clientId stops it surfacing on another application's page.
    regeneratedSecret?: { clientId: string; clientSecret: string; secretExpiresAt: string };
    applicationDraft?: ApplicationDraft;
    productionDraft?: Record<string, string | string[]>;
    newApiDraft?: Record<string, string | string[]>;
  }
}
