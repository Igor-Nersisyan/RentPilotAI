import { nanoid } from "nanoid";

const BROWSER_ID_KEY = "app_browser_id";
let syncPromise: Promise<void> | null = null;

/**
 * Get or create a persistent browser ID stored in localStorage
 * This survives browser restarts and allows users to recover their session
 */
export function getBrowserId(): string {
  try {
    let browserId = localStorage.getItem(BROWSER_ID_KEY);
    if (!browserId) {
      browserId = nanoid();
      localStorage.setItem(BROWSER_ID_KEY, browserId);
      console.log("[BrowserID] Created new browser ID:", browserId);
    } else {
      console.log("[BrowserID] Recovered browser ID:", browserId);
    }
    return browserId;
  } catch (error) {
    // localStorage might not be available, generate a temporary ID
    console.error("[BrowserID] Error accessing localStorage:", error);
    return nanoid();
  }
}

/**
 * Sync the browser ID with the server to recover session
 * Returns a promise that resolves when sync is complete
 */
export async function syncBrowserIdWithServer(): Promise<void> {
  // If already syncing, wait for the existing promise
  if (syncPromise) {
    return syncPromise;
  }

  syncPromise = (async () => {
    try {
      const browserId = getBrowserId();
      console.log("[BrowserID] Starting sync with browserId:", browserId);
      
      const response = await fetch("/api/sync-browser-id", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ browserId }),
        credentials: "include",
      });

      if (!response.ok) {
        console.warn("[BrowserID] Failed to sync with server:", response.statusText);
      } else {
        const data = await response.json();
        console.log("[BrowserID] Successfully synced with server:", data);
      }
    } catch (error) {
      console.error("[BrowserID] Error syncing with server:", error);
    }
  })();

  return syncPromise;
}
