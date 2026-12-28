import type { MessagePayload } from 'firebase/messaging';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY;

export function isFirebaseMessagingConfigured() {
  if (import.meta.env.VITE_NEMI_TEST_MODE === 'true') return false;
  return Object.values(firebaseConfig).every(value => Boolean(value)) && Boolean(vapidKey);
}

export async function isFirebaseMessagingSupported() {
  if (
    typeof window === 'undefined'
    || !('Notification' in window)
    || !('serviceWorker' in navigator)
  ) {
    return false;
  }

  const { isSupported } = await import('firebase/messaging');
  return isSupported();
}

async function getMessagingInstance() {
  const [{ getApps, getApp, initializeApp }, { getMessaging }] = await Promise.all([
    import('firebase/app'),
    import('firebase/messaging'),
  ]);
  const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
  return getMessaging(app);
}

export async function getFirebaseMessagingToken() {
  if (!isFirebaseMessagingConfigured()) {
    throw new Error('Firebase Messaging no está configurado.');
  }

  const [{ getToken }, messaging] = await Promise.all([
    import('firebase/messaging'),
    getMessagingInstance(),
  ]);
  return getToken(messaging, { vapidKey });
}

export async function handlePushNotification(callback: (payload: MessagePayload) => void) {
  if (!isFirebaseMessagingConfigured() || !(await isFirebaseMessagingSupported())) {
    return () => undefined;
  }

  const [{ onMessage }, messaging] = await Promise.all([
    import('firebase/messaging'),
    getMessagingInstance(),
  ]);
  return onMessage(messaging, callback);
}
