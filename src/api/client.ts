// Centralized API Client Layer for Permitrack React Application

let rawBaseUrl = (import.meta.env.VITE_API_BASE_URL || (import.meta.env as any).API_BASE_URL || '/api/v1').trim();
rawBaseUrl = rawBaseUrl.replace(/\/api\/vi\/?$/i, '/api/v1');
export const API_BASE_URL = rawBaseUrl.replace(/\/+$/, '');

export class ApiError extends Error {
  status: number;
  data: any;

  constructor(status: number, message: string, data?: any) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

export const getApiToken = (): string | null => {
  return localStorage.getItem('permitrack_api_token');
};

export const setApiToken = (token: string): void => {
  localStorage.setItem('permitrack_api_token', token);
};

export const clearApiToken = (): void => {
  localStorage.removeItem('permitrack_api_token');
  localStorage.removeItem('permitrack_active_role');
};

export const getActiveRole = (): string | null => {
  return localStorage.getItem('permitrack_active_role');
};

export const setActiveRole = (role: string): void => {
  localStorage.setItem('permitrack_active_role', role);
};

export const clearActiveRole = (): void => {
  localStorage.removeItem('permitrack_active_role');
};

function buildApiUrl(endpoint: string): string {
  let url: string;
  if (endpoint.startsWith('http')) {
    url = endpoint;
  } else {
    const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
    if (API_BASE_URL.endsWith('/api/v1') && cleanEndpoint.startsWith('/api/v1/')) {
      url = `${API_BASE_URL.replace(/\/api\/v1$/, '')}${cleanEndpoint}`;
    } else {
      url = `${API_BASE_URL}${cleanEndpoint}`;
    }
  }
  if (typeof window !== 'undefined' && window.location.protocol === 'https:' && url.startsWith('http://')) {
    url = url.replace('http://', 'https://');
  }
  return url;
}

function buildAuthHeaders(extraHeaders?: Record<string, string>, isFormData = false): Record<string, string> {
  const token = getApiToken();
  const activeRole = getActiveRole();
  const headers: Record<string, string> = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...extraHeaders,
  };
  if (token) {
    headers['X-API-Token'] = token;
  }
  if (activeRole) {
    headers['X-Active-Role'] = activeRole;
  }
  return headers;
}

export async function request<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const headers = buildAuthHeaders(options.headers as Record<string, string> | undefined, isFormData);
  const url = buildApiUrl(endpoint);

  try {
    const response = await fetch(url, {
      ...options,
      headers,
    });

    const data = await response.json().catch(() => ({}));

    if (response.status === 401) {
      clearApiToken();
      const msg = data.message || (endpoint.includes('/login') ? 'Invalid username or password. Please verify your credentials and try again.' : 'Session expired. Please log in again.');
      throw new ApiError(401, msg, data);
    }

    if (!response.ok) {
      throw new ApiError(
        response.status,
        data.message || `Request failed with status ${response.status}`,
        data
      );
    }

    return data as T;
  } catch (err: any) {
    if (err instanceof ApiError) {
      throw err;
    }
    const isNetworkError = err.message === 'Failed to fetch' || err.name === 'TypeError';
    const errorMsg = isNetworkError 
      ? 'Backend service is starting up or unreachable. Please verify VITE_API_BASE_URL (HTTPS) and try again in 10-20 seconds.'
      : (err.message || 'Network error occurred. Please check your connection.');
    throw new ApiError(500, errorMsg);
  }
}

export async function fetchProtectedBlob(endpoint: string): Promise<Blob> {
  const response = await fetch(buildApiUrl(endpoint), {
    method: 'GET',
    headers: buildAuthHeaders({}, true),
  });
  if (response.status === 401) {
    clearApiToken();
    throw new ApiError(401, 'Session expired. Please log in again.');
  }
  if (!response.ok) {
    const errData = await response.json().catch(() => ({}));
    throw new ApiError(response.status, errData.message || `Download failed (${response.status})`);
  }
  return response.blob();
}

export async function openProtectedFile(endpoint: string): Promise<void> {
  const blob = await fetchProtectedBlob(endpoint);
  const objectUrl = URL.createObjectURL(blob);
  window.open(objectUrl, '_blank', 'noopener,noreferrer');
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
}

export async function downloadProtectedFile(endpoint: string, filename: string): Promise<void> {
  const blob = await fetchProtectedBlob(endpoint);
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
}

export const client = {
  get: <T>(endpoint: string, headers?: Record<string, string>, signal?: AbortSignal) =>
    request<T>(endpoint, { method: 'GET', headers, signal }),

  post: <T>(endpoint: string, body?: any, headers?: Record<string, string>) =>
    request<T>(endpoint, {
      method: 'POST',
      body: typeof FormData !== 'undefined' && body instanceof FormData ? body : JSON.stringify(body),
      headers,
    }),

  put: <T>(endpoint: string, body?: any, headers?: Record<string, string>) =>
    request<T>(endpoint, { method: 'PUT', body: JSON.stringify(body), headers }),

  delete: <T>(endpoint: string, headers?: Record<string, string>) =>
    request<T>(endpoint, { method: 'DELETE', headers }),
};
