import { FirebaseApp, getApps, initializeApp } from "firebase/app";
import { Analytics, getAnalytics, isSupported, logEvent } from "firebase/analytics";
import { Firestore, getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "AIzaSyDEaDp4oAgKvNxHhhV2gY3HYdYqSn_EmEk",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "arvind-web-tools-2026.firebaseapp.com",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "arvind-web-tools-2026",
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "arvind-web-tools-2026.firebasestorage.app",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "402150801135",
  appId: import.meta.env.VITE_FIREBASE_APP_ID || "1:402150801135:web:6a9b02db65ea0a9b15e51a",
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || "G-L38T1NCFHX",
};

let app: FirebaseApp | null = null;
let db: Firestore | null = null;
let analyticsPromise: Promise<Analytics | null> | null = null;

export function getFirebaseApp(): FirebaseApp {
  if (!app) {
    app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
  }
  return app;
}

export function getFirebaseDb(): Firestore {
  if (!db) {
    db = getFirestore(getFirebaseApp());
  }
  return db;
}

export function initAnalytics(): Promise<Analytics | null> {
  if (!analyticsPromise) {
    analyticsPromise = isSupported()
      .then((supported) => (supported ? getAnalytics(getFirebaseApp()) : null))
      .catch(() => null);
  }
  return analyticsPromise;
}

export function trackEvent(eventName: string, params?: Record<string, string | number | boolean>): void {
  void initAnalytics().then((analytics) => {
    if (!analytics) return;
    try {
      logEvent(analytics, eventName, params);
    } catch {
      // ignore blocked analytics in restricted browsers
    }
  });
}

export function trackPageView(tabName: string, role?: string): void {
  trackEvent("page_view", {
    page_title: `CampusOS - ${tabName}`,
    page_location: typeof window !== "undefined" ? `${window.location.origin}/#${tabName}` : "",
    ...(role ? { user_role: role } : {}),
  });
}
