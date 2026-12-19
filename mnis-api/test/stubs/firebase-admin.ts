/**
 * Test stand-in for every `firebase-admin/*` entry point. Tests never talk to Firebase: with no
 * apps and no credentials, FirebaseAdminService runs in its "disabled" mode exactly as it does
 * on a developer machine without a service account.
 */
const disabled = () => {
  throw new Error('firebase-admin is not available in tests');
};
export const getApps = () => [];
export const initializeApp = disabled;
export const cert = disabled;
export const applicationDefault = disabled;
export const getAuth = disabled;
export const getFirestore = disabled;
export const getMessaging = disabled;
export const FieldValue = { serverTimestamp: () => null, increment: (n: number) => n };
export type App = unknown;
export type ServiceAccount = Record<string, unknown>;
