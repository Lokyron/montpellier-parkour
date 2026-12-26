export class ApiError extends Error {
  constructor(message, status, data = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

export async function apiFetch(path, options = {}) {
  const { body, headers = {}, ...rest } = options;
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;

  const finalHeaders = { ...headers };
  let finalBody = body;

  if (body && !isFormData && typeof body === 'object') {
    finalHeaders['Content-Type'] = 'application/json';
    finalBody = JSON.stringify(body);
  }

  if (typeof path !== 'string' || !path.startsWith('/api/')) {
    throw new Error('Chemin API invalide.');
  }
  const response = await fetch(path, {
    credentials: 'include',
    headers: finalHeaders,
    body: finalBody,
    ...rest,
  });

  const contentType = response.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  const data = isJson ? await response.json().catch(() => null) : await response.text().catch(() => null);

  if (!response.ok) {
    const message =
      (data && typeof data === 'object' && (data.error || data.message)) ||
      `Erreur HTTP ${response.status}`;
    throw new ApiError(message, response.status, data);
  }

  return data;
}

export const api = {
  get: (path, options) => apiFetch(path, { method: 'GET', ...options }),
  post: (path, body, options) => apiFetch(path, { method: 'POST', body, ...options }),
  put: (path, body, options) => apiFetch(path, { method: 'PUT', body, ...options }),
  patch: (path, body, options) => apiFetch(path, { method: 'PATCH', body, ...options }),
  del: (path, options) => apiFetch(path, { method: 'DELETE', ...options }),
  upload: (path, formData, options) => apiFetch(path, { method: 'POST', body: formData, ...options }),
};
