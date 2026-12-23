import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  EmailAuthProvider,
  browserLocalPersistence,
  browserSessionPersistence,
  setPersistence,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  verifyPasswordResetCode,
  confirmPasswordReset,
  applyActionCode,
  updateProfile,
  linkWithPopup,
  linkWithCredential,
  reauthenticateWithPopup,
  signOut as firebaseSignOut,
  connectAuthEmulator,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
  connectFirestoreEmulator,
} from 'firebase/firestore';
import { getFunctions, connectFunctionsEmulator } from 'firebase/functions';
import { getStorage, connectStorageEmulator } from 'firebase/storage';
import rawFirebaseConfig from '../firebase-applet-config.json';
import { validateClientFirebaseConfig } from './lib/firebaseConfig.ts';

const viteEnv = ((import.meta as unknown as { env?: Record<string, unknown> }).env) || {};

export const firebaseConfig = validateClientFirebaseConfig(rawFirebaseConfig, viteEnv);
export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIRESTORE_DATABASE_ID = firebaseConfig.firestoreDatabaseId;
export const FIREBASE_STORAGE_BUCKET = firebaseConfig.storageBucket;
export const FIREBASE_FUNCTIONS_REGION = 'asia-northeast1';

export const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

export const db = getFirestore(app, FIRESTORE_DATABASE_ID);
export const auth = getAuth(app);
export const functions = getFunctions(app, FIREBASE_FUNCTIONS_REGION);
export const storage = getStorage(app);

let emulatorsConnected = false;
if (
  !emulatorsConnected &&
  viteEnv.VITE_USE_FIREBASE_EMULATORS === 'true' &&
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  connectFunctionsEmulator(functions, '127.0.0.1', 5001);
  connectStorageEmulator(storage, '127.0.0.1', 9199);
  emulatorsConnected = true;
}

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const GMAIL_SCOPES = [
  'https://mail.google.com/',
  'https://www.googleapis.com/auth/gmail.addons.current.action.compose',
  'https://www.googleapis.com/auth/gmail.addons.current.message.action',
  'https://www.googleapis.com/auth/gmail.addons.current.message.metadata',
  'https://www.googleapis.com/auth/gmail.addons.current.message.readonly',
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/gmail.insert',
  'https://www.googleapis.com/auth/gmail.labels',
  'https://www.googleapis.com/auth/gmail.metadata',
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.settings.basic',
  'https://www.googleapis.com/auth/gmail.settings.sharing',
] as const;

// In-memory only OAuth access token cache (never persisted to localStorage/sessionStorage).
let cachedGmailAccessToken: string | null = null;
let cachedGmailTokenAccount: string | null = null;

export function getCachedGmailAccessToken(): string | null {
  return cachedGmailAccessToken;
}

export function getCachedGmailTokenAccount(): string | null {
  return cachedGmailTokenAccount;
}

export function clearCachedGmailAccessToken(): void {
  cachedGmailAccessToken = null;
  cachedGmailTokenAccount = null;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

if (typeof window !== 'undefined') {
  void setPersistence(auth, browserLocalPersistence).catch(() => {
    // Non-fatal in private browsing contexts that restrict IndexedDB/localStorage
  });
}

export async function signInWithGoogle(loginHint?: string) {
  const provider = new GoogleAuthProvider();
  const params: Record<string, string> = { prompt: 'select_account' };
  const cleanedHint = loginHint?.trim();
  if (cleanedHint) {
    params.login_hint = cleanedHint;
  }
  provider.setCustomParameters(params);
  try {
    return await signInWithPopup(auth, provider);
  } catch (err: any) {
    const code = typeof err?.code === 'string' ? err.code : '';
    if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
      await signInWithRedirect(auth, provider);
      return null;
    }
    throw err;
  }
}

export async function completeGoogleRedirectResult() {
  return getRedirectResult(auth);
}

export async function registerWithEmailPassword(
  email: string,
  password: string,
  displayName?: string
) {
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  const cleanedName = displayName?.trim();
  if (cleanedName) {
    await updateProfile(cred.user, { displayName: cleanedName }).catch(() => {});
  }
  await sendEmailVerification(cred.user).catch(() => {});
  return cred;
}

export async function signInWithEmailPassword(
  email: string,
  password: string,
  rememberMe: boolean = true
) {
  await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence).catch(
    () => {
      // Fallback silently in restricted private browsing modes
    }
  );
  return signInWithEmailAndPassword(auth, email.trim(), password);
}

export async function sendResetPasswordEmail(email: string) {
  return sendPasswordResetEmail(auth, email.trim());
}

export async function verifyResetActionCode(oobCode: string): Promise<string> {
  return verifyPasswordResetCode(auth, oobCode.trim());
}

export async function completePasswordResetAction(oobCode: string, newPassword: string): Promise<void> {
  return confirmPasswordReset(auth, oobCode.trim(), newPassword);
}

export async function applyEmailVerificationCode(oobCode: string): Promise<void> {
  return applyActionCode(auth, oobCode.trim());
}

export async function resendVerificationEmail() {
  if (!auth.currentUser) {
    throw new Error('Please sign in first to resend the verification email.');
  }
  return sendEmailVerification(auth.currentUser);
}

export async function reloadCurrentUser() {
  if (!auth.currentUser) return null;
  await auth.currentUser.reload();
  await auth.currentUser.getIdToken(true);
  return auth.currentUser;
}

export async function linkGoogleToCurrentUser() {
  if (!auth.currentUser) {
    throw new Error('Sign in with your existing account first before linking Google.');
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return linkWithPopup(auth.currentUser, provider);
}

export async function linkPasswordToCurrentUser(newPassword: string) {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('You must be signed in with a verified email account to add a password.');
  }
  const alreadyLinked = user.providerData.some((p) => p.providerId === 'password');
  if (alreadyLinked) {
    const err = new Error('A password is already linked to this account.') as Error & { code?: string };
    err.code = 'auth/provider-already-linked';
    throw err;
  }
  const credential = EmailAuthProvider.credential(user.email, newPassword);
  try {
    return await linkWithCredential(user, credential);
  } catch (err: any) {
    if (err?.code === 'auth/requires-recent-login') {
      const hasGoogle = user.providerData.some((p) => p.providerId === 'google.com');
      if (hasGoogle) {
        const provider = new GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account', login_hint: user.email });
        await reauthenticateWithPopup(user, provider);
        return linkWithCredential(user, credential);
      }
    }
    throw err;
  }
}

export async function connectGmailWithGoogle(loginHint?: string): Promise<{
  user: import('firebase/auth').User;
  accessToken: string;
}> {
  const provider = new GoogleAuthProvider();
  for (const scope of GMAIL_SCOPES) {
    provider.addScope(scope);
  }
  const params: Record<string, string> = { prompt: 'consent select_account' };
  const cleanedHint = loginHint?.trim() || auth.currentUser?.email || '';
  if (cleanedHint) {
    params.login_hint = cleanedHint;
  }
  provider.setCustomParameters(params);

  const result = await signInWithPopup(auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('Google did not return a Gmail access token. Please allow pop-ups and try again.');
  }
  cachedGmailAccessToken = credential.accessToken;
  cachedGmailTokenAccount = result.user.email || result.user.uid;
  return { user: result.user, accessToken: credential.accessToken };
}

export async function signOutGoogle() {
  clearCachedGmailAccessToken();
  return firebaseSignOut(auth);
}

export async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

if (typeof window !== 'undefined') {
  void testConnection();
}
