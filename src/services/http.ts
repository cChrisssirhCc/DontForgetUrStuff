export type ApiProvider = 'AeroDataBox' | 'Mapbox';

export type ApiErrorCode =
  | 'network'
  | 'timeout'
  | 'unauthorized'
  | 'quota'
  | 'bad_request'
  | 'server'
  | 'no_data'
  | 'unknown';

export class ApiRequestError extends Error {
  readonly provider: ApiProvider;
  readonly code: ApiErrorCode;
  readonly status?: number;

  constructor(
    provider: ApiProvider,
    code: ApiErrorCode,
    message: string,
    status?: number,
  ) {
    super(message);
    this.name = 'ApiRequestError';
    this.provider = provider;
    this.code = code;
    this.status = status;
  }
}

interface FetchJsonOptions {
  url: string;
  provider: ApiProvider;
  headers?: Record<string, string>;
  timeoutMs?: number;
}

function providerMessage(provider: ApiProvider, status: number): string {
  if (status === 401 || status === 403) {
    return provider === 'AeroDataBox'
      ? 'AeroDataBox rejected the API key. Check the key and make sure the RapidAPI subscription is active.'
      : 'Mapbox rejected the token. Check the public token in API settings.';
  }
  if (status === 429) {
    return `${provider} quota or rate limit exceeded. Try again later or check the plan limits.`;
  }
  if (status >= 500) {
    return `${provider} is temporarily unavailable. Try again shortly.`;
  }
  return `${provider} rejected the request.`;
}

function bodyMessage(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') {
    return null;
  }
  const record = payload as Record<string, unknown>;
  if (typeof record.message === 'string' && record.message.trim()) {
    return record.message.trim();
  }
  if (typeof record.error === 'string' && record.error.trim()) {
    return record.error.trim();
  }
  return null;
}

export async function fetchJson<T>({
  url,
  provider,
  headers,
  timeoutMs = 20_000,
}: FetchJsonOptions): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        ...headers,
      },
      signal: controller.signal,
    });

    const text = await response.text();
    let payload: unknown = null;
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch {
        payload = text;
      }
    }

    if (!response.ok) {
      const serverMessage = bodyMessage(payload);
      if (response.status === 401 || response.status === 403) {
        throw new ApiRequestError(
          provider,
          'unauthorized',
          providerMessage(provider, response.status),
          response.status,
        );
      }
      if (response.status === 429) {
        throw new ApiRequestError(
          provider,
          'quota',
          providerMessage(provider, response.status),
          response.status,
        );
      }
      if (response.status >= 500) {
        throw new ApiRequestError(
          provider,
          'server',
          providerMessage(provider, response.status),
          response.status,
        );
      }
      throw new ApiRequestError(
        provider,
        response.status === 400 || response.status === 404 || response.status === 422
          ? 'bad_request'
          : 'unknown',
        serverMessage ?? providerMessage(provider, response.status),
        response.status,
      );
    }

    if (response.status === 204 || !text) {
      return null;
    }
    if (typeof payload === 'string') {
      throw new ApiRequestError(
        provider,
        'no_data',
        `${provider} returned an unexpected response.`,
        response.status,
      );
    }
    return payload as T;
  } catch (error) {
    if (error instanceof ApiRequestError) {
      throw error;
    }
    if (error instanceof Error && error.name === 'AbortError') {
      throw new ApiRequestError(
        provider,
        'timeout',
        `${provider} request timed out. Check your connection and try again.`,
      );
    }
    throw new ApiRequestError(
      provider,
      'network',
      `Could not reach ${provider}. Check your internet connection and try again.`,
    );
  } finally {
    clearTimeout(timer);
  }
}
