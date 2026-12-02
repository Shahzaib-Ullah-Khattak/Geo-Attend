export async function parseJsonSafe<T = Record<string, unknown>>(
  res: Response
): Promise<{ data: T | null; errorText: string | null }> {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const raw = await res.text();
  if (!raw) {
    return {
      data: null,
      errorText: res.ok ? null : `Server returned an empty response (HTTP ${res.status}).`,
    };
  }

  const trimmed = raw.trimStart();
  if (
    res.redirected ||
    contentType.includes('text/html') ||
    trimmed.startsWith('<!doctype') ||
    trimmed.startsWith('<!DOCTYPE') ||
    trimmed.startsWith('<html')
  ) {
    return {
      data: null,
      errorText:
        'Preview session refreshed or returned an HTML page instead of API JSON. Please reload this page and retry.',
    };
  }

  try {
    const parsed = JSON.parse(raw) as T;
    return { data: parsed, errorText: null };
  } catch {
    return {
      data: null,
      errorText: `Unexpected server response (HTTP ${res.status}). Please retry.`,
    };
  }
}
