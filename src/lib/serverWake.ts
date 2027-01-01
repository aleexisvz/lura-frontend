import { API_BASE_URL } from "@/lib/config";

// A free host puts the backend to sleep after a while without requests, and the next one waits up to
// a minute while it starts. That is longer than the normal request timeout, so after a quiet period
// the app first waits here for the server, and then sends the real request.

// Without an answer for this long, the server may be asleep. Render sleeps after 15 minutes.
const IDLE_MS = 10 * 60 * 1000;
// Give up waiting after this long and let the real request report its own error.
const MAX_WAIT_MS = 90 * 1000;
const RETRY_DELAY_MS = 2000;
// A server that is awake answers sooner than this, so the notice is not shown for it.
const NOTICE_DELAY_MS = 2000;

type WakingListener = (waking: boolean) => void;

let lastAnswerAt = 0;
let wake: Promise<void> | null = null;
let waking = false;
const listeners = new Set<WakingListener>();

function setWaking(next: boolean) {
  if (waking === next) return;
  waking = next;
  listeners.forEach((listener) => listener(next));
}

/** Calls the listener when the wait for a sleeping server starts and ends. Returns the unsubscribe. */
export function onServerWaking(listener: WakingListener): () => void {
  listeners.add(listener);
  listener(waking);
  return () => {
    listeners.delete(listener);
  };
}

/** Records that the server answered, so the next requests do not check it again. */
export function markServerAnswered() {
  lastAnswerAt = Date.now();
}

/** Resolves when the server can take requests. It never throws. */
export function ensureServerAwake(): Promise<void> {
  if (Date.now() - lastAnswerAt < IDLE_MS) return Promise.resolve();
  wake ??= waitForServer().finally(() => {
    wake = null;
  });
  return wake;
}

async function waitForServer(): Promise<void> {
  const startedAt = Date.now();
  const deadline = startedAt + MAX_WAIT_MS;
  const notice = setTimeout(() => setWaking(true), NOTICE_DELAY_MS);

  try {
    while (Date.now() < deadline) {
      try {
        const response = await fetch(`${API_BASE_URL}/health`, {
          cache: "no-store",
          signal: AbortSignal.timeout(deadline - Date.now())
        });
        // The host answers 502 or 503 itself while the app is still starting.
        if (response.status < 500) {
          markServerAnswered();
          return;
        }
      } catch {
        // Failing at once means no connection or no server at all, and waiting does not help.
        if (Date.now() - startedAt < NOTICE_DELAY_MS) return;
      }
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    }
  } finally {
    clearTimeout(notice);
    setWaking(false);
  }
}
