function normalizeApiBaseUrl(rawUrl) {
    const trimmed = String(rawUrl || '/api').trim().replace(/\/+$/, '');
    if (!trimmed) return '/api';
    if (trimmed === '/api' || /\/api$/i.test(trimmed)) return trimmed;
    return `${trimmed}/api`;
}

function resolveApiBaseUrl(rawUrl) {
    const normalized = normalizeApiBaseUrl(rawUrl);
    if (typeof window !== 'undefined' && /^https?:\/\//i.test(normalized)) {
        const host = window.location.hostname;
        const useProxy = host === 'localhost' || host === '127.0.0.1' || /\.run\.app$/i.test(host);
        if (useProxy) {
            return '/api';
        }
    }
    return normalized;
}

const API_BASE_URL = resolveApiBaseUrl(import.meta.env.VITE_API_URL);
const TOKEN_KEY = 'goodday.apiToken';
const ACTIVE_SHOP_KEY = 'goodday.activeShopId';
const LANGUAGE_KEY = 'goodday.language';
let upgradeRequiredListener = null;

function getAppLanguage() {
    if (typeof window === 'undefined') return 'km';
    try {
        const raw = window.localStorage.getItem(LANGUAGE_KEY);
        if (!raw) return 'km';
        let parsed = raw;
        try {
            parsed = JSON.parse(raw);
        } catch {
            parsed = raw;
        }
        return String(parsed).trim().toLowerCase() === 'en' ? 'en' : 'km';
    } catch {
        return 'km';
    }
}

export function setUpgradeRequiredHandler(handler) {
    upgradeRequiredListener = typeof handler === 'function' ? handler : null;
}

export function getActiveShopId() {
    const raw = window.sessionStorage.getItem(ACTIVE_SHOP_KEY);
    return raw && /^\d+$/.test(raw) ? raw : null;
}

export function setActiveShopId(shopId) {
    if (shopId !== null && shopId !== undefined && String(shopId).trim() !== '') {
        window.sessionStorage.setItem(ACTIVE_SHOP_KEY, String(shopId));
    } else {
        window.sessionStorage.removeItem(ACTIVE_SHOP_KEY);
    }
}

async function fetchApiResponse(url, options) {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 60000);
    try {
        return await fetch(url, { ...options, signal: controller.signal });
    } catch (cause) {
        const message = cause?.name === 'AbortError'
            ? 'The request timed out. Check whether it completed before trying again.'
            : 'Unable to connect to the cafe server. Check your internet connection and try again.';
        const error = new Error(message);
        error.cause = cause;
        throw error;
    } finally {
        window.clearTimeout(timeout);
    }
}

export function getToken() {
    return window.localStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
    if (token) window.localStorage.setItem(TOKEN_KEY, token);
    else window.localStorage.removeItem(TOKEN_KEY);
}

export function assetUrl(path) {
    if (!path) return '';
    const trimmed = String(path).trim();
    if (!trimmed) return '';
    if (trimmed.startsWith('blob:')) return trimmed;
    if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
        try {
            const parsed = new URL(trimmed);
            if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
                return parsed.href;
            }
            return '';
        } catch {
            return '';
        }
    }
    const apiOrigin = new URL(API_BASE_URL, window.location.origin).origin;
    return new URL(trimmed, `${apiOrigin}/`).href;
}

function buildApiError(response, data) {
    if (response.status >= 500) {
        const error = new Error('The cafe server ran into an error. Please try again in a moment.');
        error.status = response.status;
        return error;
    }
    const validationMessage = data?.errors && Object.values(data.errors).flat()[0];
    const error = new Error(validationMessage || data?.message || `API request failed (${response.status}).`);
    error.status = response.status;
    error.code = data?.code || null;
    error.data = data;
    return error;
}

export async function apiRequest(path, { method = 'GET', body } = {}) {
    const isPublicRead = method.toUpperCase() === 'GET' && (
        path.startsWith('/m/')
        || path.startsWith('/menu-hub/')
        || path.startsWith('/app-branding')
    );
    const headers = { Accept: 'application/json' };
    if (!isPublicRead) {
        headers['X-App-Language'] = getAppLanguage();
    }
    const token = getToken();
    if (token && !isPublicRead) headers.Authorization = `Bearer ${token}`;
    const activeShopId = getActiveShopId();
    if (activeShopId && !path.startsWith('/m/') && !path.startsWith('/menu-hub/')) {
        headers['X-Shop-Id'] = activeShopId;
    }
    const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
    if (body !== undefined && !isFormData) headers['Content-Type'] = 'application/json';

    const response = await fetchApiResponse(`${API_BASE_URL}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : isFormData ? body : JSON.stringify(body)
    });
    const data = await response.json().catch(() => null);

    if (!response.ok) {
        const error = buildApiError(response, data);
        if (response.status === 403 && error.code === 'PLAN_UPGRADE_REQUIRED' && upgradeRequiredListener) {
            upgradeRequiredListener({
                message: error.message,
                requiredPlan: data?.requiredPlan || 'pro',
                currentPlan: data?.currentPlan || 'starter'
            });
        }
        throw error;
    }

    return data;
}

export async function downloadApiFile(path, fallbackFilename) {
    const headers = { Accept: 'text/csv', 'X-App-Language': getAppLanguage() };
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    const activeShopId = getActiveShopId();
    if (activeShopId && !path.startsWith('/m/') && !path.startsWith('/menu-hub/')) {
        headers['X-Shop-Id'] = activeShopId;
    }

    const response = await fetchApiResponse(`${API_BASE_URL}${path}`, { headers });
    if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw buildApiError(response, data);
    }

    const blob = await response.blob();
    const contentDisposition = response.headers.get('Content-Disposition') || '';
    const filename = contentDisposition.match(/filename="?([^";]+)"?/i)?.[1] || fallbackFilename;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function setBilingualSearchParams(params, query, getSearchTerms) {
    const trimmedQuery = String(query || '').trim();
    if (!trimmedQuery) return;
    params.set('search', trimmedQuery);
    getSearchTerms(trimmedQuery).forEach(term => params.append('searchTerms[]', term));
}

export const api = {
    get: path => apiRequest(path),
    post: (path, body) => apiRequest(path, { method: 'POST', body }),
    postForm: (path, body) => apiRequest(path, { method: 'POST', body }),
    put: (path, body) => apiRequest(path, { method: 'PUT', body }),
    patch: (path, body) => apiRequest(path, { method: 'PATCH', body }),
    delete: path => apiRequest(path, { method: 'DELETE' }),
    download: downloadApiFile
};
