import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

function createFirestoreDb(): Firestore {
  const databaseId = firebaseConfig.firestoreDatabaseId;
  try {
    return initializeFirestore(
      app,
      {
        experimentalAutoDetectLongPolling: true,
        ignoreUndefinedProperties: true,
      },
      databaseId
    );
  } catch {
    return getFirestore(app, databaseId);
  }
}

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/tasks',
] as const;

export const db = createFirestoreDb();
export const auth = getAuth(app);

// Basic Google sign-in provider — no Calendar/Tasks scopes so any student can log in.
export const googleBasicProvider = new GoogleAuthProvider();
googleBasicProvider.setCustomParameters({ prompt: 'select_account' });

// Optional Google Workspace provider — only invoked by Admin-approved accounts.
export const googleWorkspaceProvider = new GoogleAuthProvider();
for (const scope of WORKSPACE_SCOPES) {
  googleWorkspaceProvider.addScope(scope);
}
googleWorkspaceProvider.setCustomParameters({ prompt: 'select_account' });

// In-memory only cache for Google Workspace OAuth access token (never localStorage/sessionStorage).
let cachedWorkspaceAccessToken: string | null = null;

export function setWorkspaceAccessToken(token: string | null): void {
  cachedWorkspaceAccessToken = token;
}

export function getWorkspaceAccessToken(): string | null {
  return cachedWorkspaceAccessToken;
}

export function clearWorkspaceAccessToken(): void {
  cachedWorkspaceAccessToken = null;
}

export const BOOTSTRAPPED_ADMIN_EMAILS = [
  'chandra.oms@gmail.com',
  'srijan1725j@gmail.com',
] as const;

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

let connectionCheckStarted = false;

export async function testConnection(): Promise<void> {
  if (connectionCheckStarted || !auth.currentUser) return;
  connectionCheckStarted = true;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await getDocFromServer(doc(db, 'test', 'connection'));
      return;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      const isOffline =
        msg.includes('the client is offline') ||
        msg.includes('unavailable') ||
        msg.includes('Could not reach Cloud Firestore backend');
      if (isOffline && attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        continue;
      }
      if (isOffline) {
        console.warn(
          'Firestore backend is temporarily unreachable; operating in offline/local mode until connectivity resumes.'
        );
      }
      return;
    }
  }
}
