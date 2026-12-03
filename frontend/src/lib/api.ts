import type { ApiErrorBody, FieldErrors } from '@jotia/shared';

// The ONE way the frontend talks to the backend. Same origin, so the session cookie is sent
// automatically (httpOnly: JavaScript never sees it).
// - success: the parsed JSON (or undefined for 204)
// - failure: throws ApiError with the server's CODE (translated by the UI, see lib/errors.ts)
// - 503: retried once quietly (the server says "busy, try again")

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    public readonly fields?: FieldErrors,
    public readonly details?: Record<string, string>, // e.g. ACCOUNT_BANNED → { reason }
  ) {
    super(code);
  }
}

interface ApiOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
}

export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const response = await send(path, options);
  if (response.status === 503) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    return handle<T>(await send(path, options));
  }
  return handle<T>(response);
}

async function send(path: string, { method = 'GET', body, signal }: ApiOptions) {
  try {
    return await fetch(`/api${path}`, {
      method,
      signal,
      credentials: 'same-origin',
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error; // cancelled on purpose
    throw new ApiError(0, 'NETWORK');
  }
}

async function handle<T>(response: Response): Promise<T> {
  if (response.status === 204) return undefined as T;
  const data = (await response.json().catch(() => null)) as unknown;
  if (!response.ok) {
    const error = (data as ApiErrorBody | null)?.error;
    throw new ApiError(
      response.status,
      error?.code ?? 'INTERNAL_ERROR',
      error?.fields,
      error?.details,
    );
  }
  return data as T;
}

// Builds "?a=1&b=2" from an object, skipping empty values.
export function toQueryString(
  params: Record<string, string | number | boolean | undefined | null>,
) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}
