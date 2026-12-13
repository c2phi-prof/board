import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { TARGET_ACCOUNT_EMAIL } from '../types/board';

export const DRIVE_SCOPES = ['https://www.googleapis.com/auth/drive.readonly'];

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);

// Tab-level session storage key to retain token across page reloads during the same tab session
const SESSION_TOKEN_KEY = 'driveboard_gdrive_access_token';
const SESSION_TIMESTAMP_KEY = 'driveboard_gdrive_token_ts';
const TOKEN_TTL_MS = 50 * 60 * 1000; // 50 minutes (Google OAuth tokens expire at 60 mins)

let cachedAccessToken: string | null = null;
let isSigningIn = false;

export function getStoredAccessToken(): string | null {
  try {
    const token = sessionStorage.getItem(SESSION_TOKEN_KEY);
    const tsStr = sessionStorage.getItem(SESSION_TIMESTAMP_KEY);
    if (!token || !tsStr) return null;
    const ts = parseInt(tsStr, 10);
    if (isNaN(ts) || Date.now() - ts > TOKEN_TTL_MS) {
      clearStoredToken();
      return null;
    }
    return token;
  } catch {
    return null;
  }
}

export function setStoredAccessToken(token: string): void {
  try {
    sessionStorage.setItem(SESSION_TOKEN_KEY, token);
    sessionStorage.setItem(SESSION_TIMESTAMP_KEY, Date.now().toString());
  } catch {
    // sessionStorage could be unavailable in strict private modes
  }
}

export function clearStoredToken(): void {
  try {
    sessionStorage.removeItem(SESSION_TOKEN_KEY);
    sessionStorage.removeItem(SESSION_TIMESTAMP_KEY);
  } catch {
    // ignore
  }
}

function createProvider(
  forceAccountSelect = false,
  emailHint = TARGET_ACCOUNT_EMAIL
): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  for (const scope of DRIVE_SCOPES) {
    provider.addScope(scope);
  }
  const customParams: Record<string, string> = {};
  if (forceAccountSelect) {
    customParams.prompt = 'select_account';
  }
  if (emailHint) {
    customParams.login_hint = emailHint;
  }
  if (Object.keys(customParams).length > 0) {
    provider.setCustomParameters(customParams);
  }
  return provider;
}

export function initAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: (user: User | null) => void
): () => void {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      const token = cachedAccessToken || getStoredAccessToken();
      if (token) {
        cachedAccessToken = token;
        onAuthSuccess?.(user, token);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.(user);
      }
    } else {
      clearStoredToken();
      cachedAccessToken = null;
      onAuthFailure?.(null);
    }
  });
}

export async function googleSignIn(
  forceAccountSelect = false,
  emailHint = TARGET_ACCOUNT_EMAIL
): Promise<{ user: User; accessToken: string }> {
  try {
    isSigningIn = true;
    const provider = createProvider(forceAccountSelect, emailHint);
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error(
        "Impossible d'obtenir le jeton d'accès Google Drive. Veuillez autoriser l'accès aux fichiers pour continuer."
      );
    }
    cachedAccessToken = credential.accessToken;
    setStoredAccessToken(cachedAccessToken);
    return {
      user: result.user,
      accessToken: cachedAccessToken,
    };
  } catch (err: unknown) {
    const error = err as { code?: string; message?: string };
    if (error?.code === 'auth/popup-blocked') {
      throw new Error(
        "La fenêtre de validation Google a été bloquée par votre navigateur. Veuillez autoriser les fenêtres pop-up (icône dans la barre d'adresse) puis recliquer sur le bouton."
      );
    }
    if (error?.code === 'auth/popup-closed-by-user') {
      throw new Error(
        "La fenêtre de connexion a été fermée avant la validation. Veuillez cliquer pour valider l'accès au dossier play."
      );
    }
    if (error?.code === 'auth/cancelled-popup-request') {
      throw new Error(
        "Une demande de connexion est déjà en cours. Veuillez patienter ou recliquer."
      );
    }
    if (error?.code === 'auth/network-request-failed') {
      throw new Error(
        "Erreur réseau avec Google. Veuillez vérifier votre connexion Internet et réessayer."
      );
    }
    if (error?.code === 'auth/unauthorized-domain') {
      throw new Error(
        "Ce domaine n'est pas encore autorisé dans Firebase Console (Authentication > Paramètres > Domaines autorisés)."
      );
    }
    throw err instanceof Error ? err : new Error(String(err));
  } finally {
    isSigningIn = false;
  }
}

export function getAccessToken(): string | null {
  return cachedAccessToken || getStoredAccessToken();
}

export function clearCachedToken(): void {
  clearStoredToken();
  cachedAccessToken = null;
}

export async function logout(): Promise<void> {
  clearStoredToken();
  cachedAccessToken = null;
  await auth.signOut();
}
