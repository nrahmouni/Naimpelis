import { verifyLocalJwt } from './localAuthService.ts';

export interface VerifiedFirebaseUser {
  uid: string;
  email?: string;
  emailVerified: boolean;
  name?: string;
}

/**
 * Verifies a self-hosted HS256 JWT issued by `/api/auth/login` or `/api/auth/register`.
 * Preserves the exported function signature for WebSocket room authentication without
 * making any external network calls to Google or Firebase.
 */
export async function verifyFirebaseIdToken(
  idToken: string
): Promise<VerifiedFirebaseUser | null> {
  const verified = verifyLocalJwt(idToken);
  if (!verified) return null;
  return {
    uid: verified.uid,
    email: verified.email,
    emailVerified: verified.emailVerified,
    name: verified.name,
  };
}
