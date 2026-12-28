import { api, assetUrl } from '../services/api';

const BRANDING_CACHE_KEY = 'goodday.appBranding';
let activeManifestBlobUrl = null;

export const DEFAULT_APP_BRANDING = {
    platformName: 'Goodday SaaS POS',
    shortName: 'Goodday POS',
    appLogoUrl: '',
    themeColor: '#009944',
    backgroundColor: '#08120c',
    updatedAt: '',
    iconsReady: false
};

export function isValidBrandingImageUrl(value) {
    const trimmed = String(value || '').trim();
    if (!trimmed) return true;
    if (trimmed.startsWith('/storage/') && !trimmed.includes('..')) return true;
    try {
        const parsed = new URL(trimmed);
        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
        return false;
    }
}

export function normalizeAppBranding(raw) {
    if (!raw || typeof raw !== 'object') return { ...DEFAULT_APP_BRANDING };
    const platformName = String(raw.platformName || DEFAULT_APP_BRANDING.platformName).trim() || DEFAULT_APP_BRANDING.platformName;
    const rawShort = String(raw.shortName || raw.appShortName || '').trim();
    const shortName = rawShort || platformName.slice(0, 12);
    const rawLogo = String(raw.appLogoUrl || '').trim();
    const appLogoUrl = rawLogo && isValidBrandingImageUrl(rawLogo) ? rawLogo : '';
    const themeColor = /^#[0-9a-fA-F]{6}$/.test(String(raw.themeColor || raw.appThemeColor || ''))
        ? String(raw.themeColor || raw.appThemeColor).toLowerCase()
        : DEFAULT_APP_BRANDING.themeColor;
    const backgroundColor = /^#[0-9a-fA-F]{6}$/.test(String(raw.backgroundColor || raw.appBackgroundColor || ''))
        ? String(raw.backgroundColor || raw.appBackgroundColor).toLowerCase()
        : DEFAULT_APP_BRANDING.backgroundColor;
    const updatedAt = String(raw.updatedAt || raw.appLogoUpdatedAt || '').trim();
    const iconsReady = Boolean(raw.iconsReady || (appLogoUrl && appLogoUrl.startsWith('/storage/platform/')));

    return { platformName, shortName, appLogoUrl, themeColor, backgroundColor, updatedAt, iconsReady };
}

export function readCachedAppBranding() {
    try {
        const raw = window.localStorage.getItem(BRANDING_CACHE_KEY);
        if (!raw) return { ...DEFAULT_APP_BRANDING };
        return normalizeAppBranding(JSON.parse(raw));
    } catch {
        return { ...DEFAULT_APP_BRANDING };
    }
}

export function writeCachedAppBranding(branding) {
    try {
        window.localStorage.setItem(BRANDING_CACHE_KEY, JSON.stringify(normalizeAppBranding(branding)));
    } catch {
        // Ignore storage quota errors in private browsing.
    }
}

function setHeadMeta(name, content) {
    let el = document.querySelector(`meta[name="${name}"]`);
    if (!el) {
        el = document.createElement('meta');
        el.setAttribute('name', name);
        document.head.appendChild(el);
    }
    el.setAttribute('content', content);
}

function setHeadLink(selector, attrs) {
    let el = document.querySelector(selector);
    if (!el) {
        el = document.createElement('link');
        document.head.appendChild(el);
    }
    Object.entries(attrs).forEach(([key, value]) => {
        if (value === null || value === undefined || value === '') {
            el.removeAttribute(key);
        } else {
            el.setAttribute(key, value);
        }
    });
}

function guessIconMime(url) {
    const clean = String(url || '').split('?')[0].toLowerCase();
    if (clean.endsWith('.jpg') || clean.endsWith('.jpeg')) return 'image/jpeg';
    if (clean.endsWith('.webp')) return 'image/webp';
    return 'image/png';
}

export function resolveHomeScreenIconSrc(branding, variant = '180.png') {
    const normalized = normalizeAppBranding(branding);
    const version = encodeURIComponent(normalized.updatedAt || '1');
    if (normalized.appLogoUrl && normalized.iconsReady) {
        return `/api/app-icon/${variant}?v=${version}`;
    }
    if (normalized.appLogoUrl) {
        return assetUrl(normalized.appLogoUrl);
    }
    const defaults = {
        'favicon.png': '/favicon-32x32.png',
        '180.png': '/apple-touch-icon.png',
        '192.png': '/pwa-192x192.png',
        '512.png': '/pwa-512x512.png',
        'maskable-512.png': '/pwa-maskable-512x512.png'
    };
    return defaults[variant] || '/apple-touch-icon.png';
}

export function applyAppBrandingToDocument(rawBranding) {
    if (typeof document === 'undefined') return;
    const branding = normalizeAppBranding(rawBranding);
    const version = encodeURIComponent(branding.updatedAt || '1');

    // Update page metadata used by iOS Safari, Android Chrome, and Desktop browsers.
    setHeadMeta('theme-color', branding.themeColor);
    setHeadMeta('apple-mobile-web-app-title', branding.shortName);
    setHeadMeta('application-name', branding.shortName);

    const appleIconHref = resolveHomeScreenIconSrc(branding, '180.png');
    const faviconHref = resolveHomeScreenIconSrc(branding, 'favicon.png');

    setHeadLink('link[rel="apple-touch-icon"]', {
        rel: 'apple-touch-icon',
        sizes: '180x180',
        href: appleIconHref
    });
    setHeadLink('link[rel="icon"][type="image/png"]', {
        rel: 'icon',
        type: guessIconMime(faviconHref),
        sizes: '32x32',
        href: faviconHref
    });
    if (branding.appLogoUrl) {
        // Hide SVG icon fallback when a custom raster logo is active so desktop tabs show the custom logo.
        const svgIcon = document.querySelector('link[rel="icon"][type="image/svg+xml"]');
        if (svgIcon) svgIcon.setAttribute('href', faviconHref);
    } else {
        setHeadLink('link[rel="icon"][type="image/svg+xml"]', {
            rel: 'icon',
            type: 'image/svg+xml',
            href: '/icon.svg'
        });
    }

    // Update Web App Manifest for Android & Desktop install prompts.
    if (activeManifestBlobUrl) {
        URL.revokeObjectURL(activeManifestBlobUrl);
        activeManifestBlobUrl = null;
    }

    if (branding.appLogoUrl && branding.iconsReady) {
        setHeadLink('link[rel="manifest"]', {
            rel: 'manifest',
            href: `/api/manifest.webmanifest?v=${version}`
        });
    } else if (branding.appLogoUrl) {
        const iconUrl = assetUrl(branding.appLogoUrl);
        const iconType = guessIconMime(iconUrl);
        const manifestObj = {
            id: '/',
            name: branding.platformName,
            short_name: branding.shortName,
            description: 'Multi-tenant cafe & restaurant POS system for orders, menus, stock alerts, and reports.',
            start_url: '/',
            scope: '/',
            display: 'standalone',
            orientation: 'any',
            theme_color: branding.themeColor,
            background_color: branding.backgroundColor,
            icons: [
                { src: iconUrl, sizes: '192x192', type: iconType, purpose: 'any' },
                { src: iconUrl, sizes: '512x512', type: iconType, purpose: 'any' }
            ]
        };
        const blob = new Blob([JSON.stringify(manifestObj)], { type: 'application/manifest+json' });
        activeManifestBlobUrl = URL.createObjectURL(blob);
        setHeadLink('link[rel="manifest"]', {
            rel: 'manifest',
            href: activeManifestBlobUrl
        });
    } else {
        setHeadLink('link[rel="manifest"]', {
            rel: 'manifest',
            href: '/manifest.webmanifest'
        });
    }

    if (branding.platformName) {
        document.title = branding.platformName;
    }
}

export async function fetchAppBranding() {
    const res = await api.get('/app-branding');
    const normalized = normalizeAppBranding(res);
    writeCachedAppBranding(normalized);
    applyAppBrandingToDocument(normalized);
    return normalized;
}
