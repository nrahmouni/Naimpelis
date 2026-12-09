import {
  auth,
  buildAuthHeaders,
  logoutLocalAccount,
  requestLocalAuthModal,
  type User,
} from '../../firebase';
import { StoredProfile } from '../../utils/storage';
import {
  clampString,
  clearCloudSyncCaches,
  sanitizeHexColor,
} from './cloudSyncSanitizers';

export interface GoogleSignInResult {
  user: User | null;
  errorCode?: string;
  hostname?: string;
  redirecting?: boolean;
}

export interface GoogleSignInOptions {
  allowRedirectFallback?: boolean;
  preferRedirect?: boolean;
}

export function checkGoogleRedirectSignInResult(): Promise<GoogleSignInResult> {
  return Promise.resolve({ user: auth.currentUser });
}

export async function signInWithGoogleAccountDetailed(
  _options?: GoogleSignInOptions
): Promise<GoogleSignInResult> {
  const user = await requestLocalAuthModal('login');
  return { user };
}

export async function signInWithGoogleAccount(): Promise<User | null> {
  const res = await signInWithGoogleAccountDetailed();
  return res.user;
}

export async function signOutGoogleAccount(): Promise<void> {
  clearCloudSyncCaches();
  await logoutLocalAccount();
}

export function subscribeAuthState(
  onChange: (user: User | null) => void
): () => void {
  return auth.onAuthStateChanged((user) => {
    if (!user) {
      clearCloudSyncCaches();
    }
    onChange(user);
  });
}

export async function ensureCloudUserProfile(
  user: User,
  localProfile: StoredProfile
): Promise<StoredProfile> {
  const fallbackProfile: StoredProfile = {
    id: user.uid,
    name: clampString(
      localProfile.isCustomized
        ? localProfile.name
        : user.displayName || localProfile.name,
      24,
      'Cineasta'
    ),
    avatar: clampString(localProfile.avatar || '🍿', 16, '🍿'),
    color: sanitizeHexColor(localProfile.color),
    isCustomized: true,
  };

  try {
    const res = await fetch('/api/user/sync', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: buildAuthHeaders(),
    });
    if (!res.ok) return fallbackProfile;
    const json = (await res.json()) as {
      ok?: boolean;
      data?: {
        profile?: { displayName?: string; avatar?: string; color?: string };
      };
    };
    const remote = json?.data?.profile;
    if (remote?.displayName) {
      return {
        id: user.uid,
        name: clampString(remote.displayName, 24, fallbackProfile.name),
        avatar: clampString(remote.avatar, 16, fallbackProfile.avatar),
        color: sanitizeHexColor(remote.color || fallbackProfile.color),
        isCustomized: true,
      };
    }
    await updateCloudUserProfile(fallbackProfile);
    return fallbackProfile;
  } catch {
    return fallbackProfile;
  }
}

export async function updateCloudUserProfile(
  profile: StoredProfile
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;

  const displayName = clampString(profile.name, 40, 'Cineasta');
  const avatar = clampString(profile.avatar || '🍿', 16, '🍿');
  const color = sanitizeHexColor(profile.color);

  try {
    await fetch('/api/user/profile', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ displayName, avatar, color }),
    });
    auth.updateDisplayName(displayName);
  } catch {
    // non-fatal when offline
  }
}
