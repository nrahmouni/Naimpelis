import {
  auth,
  logoutLocalAccount,
  requestLocalAuthModal,
  type AppAuthUser,
} from '../../firebase';
import type { StoredProfile } from '../../utils/storage';

export interface GoogleSignInOptions {
  mode?: 'login' | 'register';
  preferRedirect?: boolean;
}

export interface GoogleSignInResult {
  ok: boolean;
  user: AppAuthUser | null;
  error?: string;
  cancelled?: boolean;
}

export interface GoogleRedirectCheckResult {
  user: AppAuthUser | null;
  errorCode: string | null;
  hostname?: string;
}

export async function checkGoogleRedirectSignInResult(): Promise<GoogleRedirectCheckResult> {
  return {
    user: auth.currentUser,
    errorCode: null,
    hostname: typeof window !== 'undefined' ? window.location.hostname : '',
  };
}

export async function signInWithGoogleAccountDetailed(
  options: GoogleSignInOptions = {}
): Promise<GoogleSignInResult> {
  try {
    const user = await requestLocalAuthModal(options.mode ?? 'login');
    if (!user) {
      return { ok: false, user: null, cancelled: true };
    }
    return { ok: true, user };
  } catch (err) {
    return {
      ok: false,
      user: null,
      error: err instanceof Error ? err.message : 'No se pudo iniciar sesión.',
    };
  }
}

export async function signInWithGoogleAccount(
  options?: GoogleSignInOptions
): Promise<AppAuthUser | null> {
  const res = await signInWithGoogleAccountDetailed(options);
  return res.user;
}

export async function signOutGoogleAccount(): Promise<void> {
  await logoutLocalAccount();
}

export function subscribeAuthState(listener: (user: AppAuthUser | null) => void): () => void {
  return auth.onAuthStateChanged(listener);
}

export async function ensureCloudUserProfile(
  user: AppAuthUser,
  localProfile: StoredProfile
): Promise<StoredProfile> {
  return {
    ...localProfile,
    id: user.uid || localProfile.id,
    name: localProfile.isCustomized
      ? localProfile.name
      : user.displayName || localProfile.name,
  };
}

export async function updateCloudUserProfile(
  uid: string,
  _profile: Partial<StoredProfile>
): Promise<void> {
  if (!uid) return;
}
