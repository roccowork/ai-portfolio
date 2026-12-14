// Shared client helpers for /api/ai/* endpoints.

export interface Meta {
  model: string;
  tokens_in: number;
  tokens_out: number;
  cost: number;
  seconds: number;
}

async function handle<T>(r: Response): Promise<T> {
  if (r.ok) return (await r.json()) as T;
  let detail = '';
  try {
    detail = ((await r.json()) as { detail?: unknown }).detail as string;
  } catch {
    // Non-JSON response (e.g. gateway timeout)
  }
  if (typeof detail !== 'string' || !detail) {
    detail =
      r.status === 429
        ? 'Too many requests, please try again later.'
        : `Service unavailable (${r.status})`;
  }
  throw new Error(detail);
}

export async function postJSON<T>(url: string, body: unknown): Promise<T> {
  return handle<T>(
    await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
}

export async function getJSON<T>(url: string): Promise<T> {
  return handle<T>(await fetch(url));
}
