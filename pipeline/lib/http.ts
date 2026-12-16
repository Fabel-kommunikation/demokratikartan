/**
 * Nätanrop för pipelinen: återförsök med växande väntetid och en enkel
 * hastighetsbegränsning (SCB tillåter 30 anrop per 10 sekunder).
 */
import { createHash } from "node:crypto";

const MIN_INTERVAL_MS = 400;
let last = 0;

async function throttle() {
  const wait = last + MIN_INTERVAL_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  last = Date.now();
}

export async function fetchWithRetry(url: string, init?: RequestInit, attempts = 5): Promise<Response> {
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    await throttle();
    try {
      const res = await fetch(url, init);
      if (res.ok) return res;
      // 429 och 5xx är tillfälliga, övriga fel är det inte.
      if (res.status !== 429 && res.status < 500) {
        throw new Error(`${res.status} ${res.statusText} från ${url}: ${(await res.text()).slice(0, 300)}`);
      }
      lastError = new Error(`${res.status} från ${url}`);
    } catch (e) {
      lastError = e;
      if (e instanceof Error && /^\d{3} /.test(e.message)) throw e;
    }
    await new Promise((r) => setTimeout(r, 1000 * 2 ** i));
  }
  throw lastError;
}

export const sha256 = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");
