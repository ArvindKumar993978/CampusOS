import { handleFirebaseFallbackRequest } from "./firebaseBackend";

const API_BASE = import.meta.env.VITE_API_URL ?? "/api/v1";

let activeBackendMode: "api" | "firebase" = "api";

export function getBackendMode(): "api" | "firebase" {
  return activeBackendMode;
}

export function getToken(): string | null {
  return localStorage.getItem("campusos_token");
}

export function setToken(token: string | null): void {
  if (token) {
    localStorage.setItem("campusos_token", token);
  } else {
    localStorage.removeItem("campusos_token");
  }
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken();
  const isFirebaseHost =
    typeof window !== "undefined" &&
    (window.location.hostname.endsWith(".web.app") ||
      window.location.hostname.endsWith(".firebaseapp.com")) &&
    !import.meta.env.VITE_API_URL;

  if (isFirebaseHost || token?.startsWith("fb_")) {
    activeBackendMode = "firebase";
    return handleFirebaseFallbackRequest<T>(path, init, token);
  }

  const headers = new Headers(init.headers);
  headers.set("Content-Type", "application/json");
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  try {
    const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
    const contentType = res.headers.get("content-type") ?? "";

    // Static hosting / offline proxy returns non-JSON 404/5xx when no Express server is running
    if ((res.status === 404 || res.status >= 500) && !contentType.includes("application/json")) {
      activeBackendMode = "firebase";
      return handleFirebaseFallbackRequest<T>(path, init, token);
    }

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((data as { error?: string }).error ?? `Request failed (${res.status})`);
    }
    activeBackendMode = "api";
    return data as T;
  } catch (err) {
    if (err instanceof TypeError) {
      // Network error (no local Express server running) -> use Firebase Cloud Backend seamlessly
      activeBackendMode = "firebase";
      return handleFirebaseFallbackRequest<T>(path, init, token);
    }
    throw err;
  }
}
