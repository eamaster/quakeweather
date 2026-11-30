export function getApiBaseUrl() {
  return (
    import.meta.env.VITE_API_BASE_URL ||
    (import.meta.env.DEV ? '' : 'https://quakeweather-api.smah0085.workers.dev')
  ).replace(/\/$/, '');
}
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
export async function apiFetch<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const response = await fetch(getApiBaseUrl() + path, init);
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      message?: string;
      error?: string;
    } | null;
    throw new ApiError(
      response.status,
      body?.message || body?.error || `HTTP ${response.status}`,
    );
  }
  return response.json();
}
