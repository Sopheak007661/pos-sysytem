const STORAGE_PREFIX = 'goodday.bgTheme.v1';
const DEFAULT_STORAGE_KEY = `${STORAGE_PREFIX}.default`;

export const DEFAULT_BACKGROUND_SETTINGS = {
    id: 'default',
    dim: 28,
    blur: 0,
    glass: true
};

export const BACKGROUND_CATEGORIES = [
    { id: 'all', label: 'All' },
    { id: 'animated', label: 'Animated' },
    { id: 'heritage', label: 'Heritage' },
    { id: 'cafe', label: 'Cafe' }
];

export const BACKGROUND_TEMPLATES = [
    {
        id: 'default',
        label: 'Clean Default',
        category: 'all',
        type: 'none',
        tone: 'auto',
        preview: 'linear-gradient(135deg, #e2e8f0 0%, #f8fafc 50%, #0f172a 50%, #1e293b 100%)'
    },
    {
        id: 'tech-grid',
        label: 'Tech Network',
        category: 'animated',
        type: 'canvas',
        tone: 'dark',
        recommendedDim: 16,
        preview: 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 160 100\'%3E%3Cdefs%3E%3ClinearGradient id=\'g\' x1=\'0\' y1=\'0\' x2=\'1\' y2=\'1\'%3E%3Cstop stop-color=\'%23040d21\'/%3E%3Cstop offset=\'.6\' stop-color=\'%2309204d\'/%3E%3Cstop offset=\'1\' stop-color=\'%23041230\'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width=\'160\' height=\'100\' fill=\'url(%23g)\'/%3E%3Cpath d=\'M0 20h160M0 40h160M0 60h160M0 80h160M20 0v100M45 0v100M70 0v100M95 0v100M120 0v100M145 0v100\' stroke=\'%2360a5fa\' stroke-opacity=\'.18\'/%3E%3Cpath d=\'M28 68L62 38L108 54L134 24M62 38L94 18M28 68L72 82L108 54\' stroke=\'%2338bdf8\' stroke-opacity=\'.6\' stroke-width=\'1.2\' fill=\'none\'/%3E%3Cg fill=\'%2338e0f5\'%3E%3Ccircle cx=\'28\' cy=\'68\' r=\'3\'/%3E%3Ccircle cx=\'62\' cy=\'38\' r=\'3.5\'/%3E%3Ccircle cx=\'108\' cy=\'54\' r=\'3\'/%3E%3Ccircle cx=\'134\' cy=\'24\' r=\'2.6\'/%3E%3Ccircle cx=\'94\' cy=\'18\' r=\'2.2\'/%3E%3Ccircle cx=\'72\' cy=\'82\' r=\'2.4\'/%3E%3C/g%3E%3C/svg%3E")'
    },
    {
        id: 'blue-wave',
        label: 'Blue Wave',
        category: 'animated',
        type: 'canvas',
        tone: 'dark',
        recommendedDim: 18,
        preview: 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 160 100\'%3E%3Cdefs%3E%3ClinearGradient id=\'g\' x1=\'0\' y1=\'0\' x2=\'1\' y2=\'1\'%3E%3Cstop stop-color=\'%2302081c\'/%3E%3Cstop offset=\'.55\' stop-color=\'%23071d56\'/%3E%3Cstop offset=\'1\' stop-color=\'%230284c7\'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width=\'160\' height=\'100\' fill=\'url(%23g)\'/%3E%3Cg fill=\'none\' stroke-linecap=\'round\'%3E%3Cpath d=\'M-10 72C35 28 80 92 170 28\' stroke=\'%2338bdf8\' stroke-opacity=\'.8\' stroke-width=\'1.5\'/%3E%3Cpath d=\'M-10 78C38 34 86 98 170 36\' stroke=\'%2360a5fa\' stroke-opacity=\'.65\' stroke-width=\'1.2\'/%3E%3Cpath d=\'M-10 64C32 22 76 82 170 20\' stroke=\'%237dd3fc\' stroke-opacity=\'.55\' stroke-width=\'1\'/%3E%3Cpath d=\'M-10 85C42 44 92 104 170 46\' stroke=\'%230ea5e9\' stroke-opacity=\'.6\' stroke-width=\'1.2\'/%3E%3Cpath d=\'M-10 56C28 16 72 72 170 12\' stroke=\'%2338bdf8\' stroke-opacity=\'.35\' stroke-width=\'1\'/%3E%3Cpath d=\'M-10 92C46 52 96 108 170 54\' stroke=\'%23bae6fd\' stroke-opacity=\'.45\' stroke-width=\'1\'/%3E%3C/g%3E%3C/svg%3E")'
    },
    {
        id: 'purple-wave',
        label: 'Purple Neon',
        category: 'animated',
        type: 'canvas',
        tone: 'dark',
        recommendedDim: 18,
        preview: 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 160 100\'%3E%3Cdefs%3E%3ClinearGradient id=\'g\' x1=\'0\' y1=\'0\' x2=\'1\' y2=\'1\'%3E%3Cstop stop-color=\'%230c0521\'/%3E%3Cstop offset=\'.55\' stop-color=\'%233b0764\'/%3E%3Cstop offset=\'1\' stop-color=\'%2386198f\'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width=\'160\' height=\'100\' fill=\'url(%23g)\'/%3E%3Cg fill=\'none\' stroke-linecap=\'round\'%3E%3Cpath d=\'M-10 74C38 24 88 94 170 26\' stroke=\'%23e879f9\' stroke-opacity=\'.85\' stroke-width=\'1.5\'/%3E%3Cpath d=\'M-10 80C40 32 92 100 170 36\' stroke=\'%23c084fc\' stroke-opacity=\'.68\' stroke-width=\'1.2\'/%3E%3Cpath d=\'M-10 66C34 18 82 84 170 18\' stroke=\'%23f0abfc\' stroke-opacity=\'.5\' stroke-width=\'1\'/%3E%3Cpath d=\'M-10 86C44 42 96 106 170 46\' stroke=\'%23a855f7\' stroke-opacity=\'.62\' stroke-width=\'1.2\'/%3E%3Cpath d=\'M-10 58C30 12 78 72 170 10\' stroke=\'%23d946ef\' stroke-opacity=\'.4\' stroke-width=\'1\'/%3E%3C/g%3E%3C/svg%3E")'
    },
    {
        id: 'aurora-mesh',
        label: 'Aurora Mesh',
        category: 'animated',
        type: 'css',
        tone: 'dark',
        recommendedDim: 20,
        preview: 'radial-gradient(circle at 20% 25%, rgba(6,182,212,.92) 0%, transparent 52%), radial-gradient(circle at 80% 30%, rgba(124,58,237,.92) 0%, transparent 54%), radial-gradient(circle at 52% 88%, rgba(236,72,153,.88) 0%, transparent 58%), linear-gradient(135deg, #090d24 0%, #111827 100%)'
    },
    {
        id: 'cyber-dots',
        label: 'Cyber Dots',
        category: 'animated',
        type: 'canvas',
        tone: 'dark',
        recommendedDim: 18,
        preview: 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 160 100\'%3E%3Cdefs%3E%3ClinearGradient id=\'g\' x1=\'0\' y1=\'0\' x2=\'0\' y2=\'1\'%3E%3Cstop stop-color=\'%23040717\'/%3E%3Cstop offset=\'.6\' stop-color=\'%230e1033\'/%3E%3Cstop offset=\'1\' stop-color=\'%231e1b4b\'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width=\'160\' height=\'100\' fill=\'url(%23g)\'/%3E%3Cg opacity=\'.9\'%3E%3Ccircle cx=\'14\' cy=\'62\' r=\'2\' fill=\'%2322d3ee\'/%3E%3Ccircle cx=\'30\' cy=\'54\' r=\'2.2\' fill=\'%2338bdf8\'/%3E%3Ccircle cx=\'46\' cy=\'50\' r=\'2.4\' fill=\'%2360a5fa\'/%3E%3Ccircle cx=\'62\' cy=\'54\' r=\'2.5\' fill=\'%23818cf8\'/%3E%3Ccircle cx=\'78\' cy=\'62\' r=\'2.6\' fill=\'%23a78bfa\'/%3E%3Ccircle cx=\'94\' cy=\'68\' r=\'2.6\' fill=\'%23c084fc\'/%3E%3Ccircle cx=\'110\' cy=\'64\' r=\'2.5\' fill=\'%23d946ef\'/%3E%3Ccircle cx=\'126\' cy=\'56\' r=\'2.4\' fill=\'%23e879f9\'/%3E%3Ccircle cx=\'142\' cy=\'50\' r=\'2.2\' fill=\'%23f472b6\'/%3E%3Ccircle cx=\'18\' cy=\'78\' r=\'2.4\' fill=\'%2306b6d4\'/%3E%3Ccircle cx=\'36\' cy=\'70\' r=\'2.6\' fill=\'%233b82f6\'/%3E%3Ccircle cx=\'54\' cy=\'66\' r=\'2.8\' fill=\'%236366f1\'/%3E%3Ccircle cx=\'72\' cy=\'70\' r=\'3\' fill=\'%238b5cf6\'/%3E%3Ccircle cx=\'90\' cy=\'78\' r=\'3\' fill=\'%23a855f7\'/%3E%3Ccircle cx=\'108\' cy=\'82\' r=\'3\' fill=\'%23c084fc\'/%3E%3Ccircle cx=\'126\' cy=\'74\' r=\'2.8\' fill=\'%23d946ef\'/%3E%3Ccircle cx=\'144\' cy=\'66\' r=\'2.6\' fill=\'%23ec4899\'/%3E%3C/g%3E%3C/svg%3E")'
    },
    {
        id: 'coral-glow',
        label: 'Coral Glow',
        category: 'animated',
        type: 'css',
        tone: 'dark',
        recommendedDim: 20,
        preview: 'radial-gradient(circle at 22% 72%, rgba(244,63,94,.92) 0%, transparent 50%), radial-gradient(circle at 78% 28%, rgba(99,102,241,.92) 0%, transparent 52%), radial-gradient(circle at 55% 55%, rgba(168,85,247,.82) 0%, transparent 54%), linear-gradient(135deg, #110b29 0%, #240f36 100%)'
    },
    {
        id: 'angkor-lotus',
        label: 'Angkor Lotus',
        category: 'heritage',
        type: 'image',
        tone: 'light',
        image: '/backgrounds/angkor-lotus.webp',
        position: 'center 35%',
        recommendedDim: 18,
        preview: 'url(/backgrounds/angkor-lotus.webp)'
    },
    {
        id: 'angkor-sunset',
        label: 'Angkor Sunset',
        category: 'heritage',
        type: 'image',
        tone: 'dark',
        image: '/backgrounds/angkor-sunset.webp',
        position: 'center',
        recommendedDim: 22,
        preview: 'url(/backgrounds/angkor-sunset.webp)'
    },
    {
        id: 'angkor-ivory',
        label: 'Angkor Ivory',
        category: 'heritage',
        type: 'image',
        tone: 'light',
        image: '/backgrounds/angkor-ivory.webp',
        position: 'center',
        recommendedDim: 14,
        preview: 'url(/backgrounds/angkor-ivory.webp)'
    },
    {
        id: 'khmer-gold',
        label: 'Khmer Gold',
        category: 'heritage',
        type: 'image',
        tone: 'light',
        image: '/backgrounds/khmer-gold.webp',
        position: 'center 92%',
        recommendedDim: 14,
        preview: 'url(/backgrounds/khmer-gold.webp)'
    },
    {
        id: 'cafe-neon',
        label: "Don't Stress Cafe",
        category: 'cafe',
        type: 'image',
        tone: 'dark',
        image: '/backgrounds/cafe-neon.webp',
        position: 'center 38%',
        recommendedDim: 24,
        preview: 'url(/backgrounds/cafe-neon.webp)'
    },
    {
        id: 'cafe-sunny',
        label: 'Sunny Coffee Shop',
        category: 'cafe',
        type: 'image',
        tone: 'light',
        image: '/backgrounds/cafe-sunny.webp',
        position: 'center 42%',
        recommendedDim: 20,
        preview: 'url(/backgrounds/cafe-sunny.webp)'
    },
    {
        id: 'cafe-golden',
        label: 'Golden Hour Cafe',
        category: 'cafe',
        type: 'image',
        tone: 'light',
        image: '/backgrounds/cafe-golden.webp',
        position: 'center 62%',
        recommendedDim: 18,
        preview: 'url(/backgrounds/cafe-golden.webp)'
    }
];

export function findBackgroundTemplate(id) {
    return BACKGROUND_TEMPLATES.find(item => item.id === id) || BACKGROUND_TEMPLATES[0];
}

export function normalizeBackgroundSettings(raw) {
    if (!raw || typeof raw !== 'object') return { ...DEFAULT_BACKGROUND_SETTINGS };
    const template = findBackgroundTemplate(raw.id);
    const dim = Number.isFinite(Number(raw.dim))
        ? Math.max(0, Math.min(85, Math.round(Number(raw.dim))))
        : (template.recommendedDim ?? DEFAULT_BACKGROUND_SETTINGS.dim);
    const blur = Number.isFinite(Number(raw.blur))
        ? Math.max(0, Math.min(16, Math.round(Number(raw.blur))))
        : DEFAULT_BACKGROUND_SETTINGS.blur;
    return {
        id: template.id,
        dim,
        blur,
        glass: raw.glass !== false
    };
}

export function getBackgroundScopeKey(user, shopId) {
    if (!user) return `${STORAGE_PREFIX}.guest`;
    const role = String(user.role || 'user');
    const userId = String(user.id || 'anon');
    const shopPart = shopId ? `.shop.${String(shopId)}` : '';
    return `${STORAGE_PREFIX}.${role}.${userId}${shopPart}`;
}

function safeReadJson(key) {
    try {
        const raw = window.localStorage.getItem(key);
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
}

function safeWriteJson(key, value) {
    try {
        if (value === null) {
            window.localStorage.removeItem(key);
        } else {
            window.localStorage.setItem(key, JSON.stringify(value));
        }
    } catch {
        // Ignore storage quota or private browsing errors.
    }
}

export function readBackgroundSettings(scopeKey) {
    const scoped = scopeKey ? safeReadJson(scopeKey) : null;
    if (scoped && scoped.id) return normalizeBackgroundSettings(scoped);
    const fallback = safeReadJson(DEFAULT_STORAGE_KEY);
    if (fallback && fallback.id) return normalizeBackgroundSettings(fallback);
    return { ...DEFAULT_BACKGROUND_SETTINGS };
}

export function saveBackgroundSettings(scopeKey, settings) {
    const normalized = normalizeBackgroundSettings(settings);
    if (scopeKey) safeWriteJson(scopeKey, normalized);
    return normalized;
}

export function saveDefaultBackgroundSettings(settings, scopeKey) {
    const normalized = normalizeBackgroundSettings(settings);
    safeWriteJson(DEFAULT_STORAGE_KEY, normalized);
    if (scopeKey) safeWriteJson(scopeKey, normalized);
    return normalized;
}

export function clearBackgroundSettings(scopeKey) {
    if (scopeKey) safeWriteJson(scopeKey, null);
    const fallback = safeReadJson(DEFAULT_STORAGE_KEY);
    if (fallback && fallback.id) return normalizeBackgroundSettings(fallback);
    return { ...DEFAULT_BACKGROUND_SETTINGS };
}

export function applyBackgroundToDocument(settings, theme) {
    const root = document.documentElement;
    const normalized = normalizeBackgroundSettings(settings);
    if (normalized.id === 'default') {
        delete root.dataset.customBg;
        delete root.dataset.bgGlass;
        delete root.dataset.bgTone;
        root.style.removeProperty('--bg-overlay-opacity');
        root.style.removeProperty('--bg-blur');
        return;
    }
    const template = findBackgroundTemplate(normalized.id);
    const tone = template.tone === 'auto' ? (theme === 'dark' ? 'dark' : 'light') : template.tone;
    root.dataset.customBg = normalized.id;
    root.dataset.bgGlass = normalized.glass ? 'true' : 'false';
    root.dataset.bgTone = tone;
    root.style.setProperty('--bg-overlay-opacity', String((normalized.dim / 100).toFixed(2)));
    root.style.setProperty('--bg-blur', `${normalized.blur}px`);
}
