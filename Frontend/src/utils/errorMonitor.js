let activeReporter = null;

const stripQuery = value => {
    if (!value) return '';
    try {
        const origin = typeof window === 'undefined' ? 'https://local.invalid' : window.location.origin;
        return new URL(String(value), origin).pathname.slice(0, 1000);
    } catch {
        return String(value).split(/[?#]/, 1)[0].slice(0, 1000);
    }
};

export function sanitizeBrowserError(error, details = {}) {
    const message = String(error?.message || error || 'Unknown browser error')
        .replace(/\b\d{6,}:[A-Za-z0-9_-]{20,}\b/g, '[redacted bot token]')
        .replace(/\b(access[_ -]?token|api[_ -]?key|secret|password|passwd|token|otp|phone|chat[_ -]?id)\s*[:=]\s*["']?[^,\s;"']+/gi, '$1=[redacted]')
        .replace(/\botp(?:\s+code)?\s*(?:is|:|=)?\s*#?\d{4,8}\b/gi, 'otp [redacted]')
        .replace(/(?<!\d)\+?\d[\d\s().-]{7,}\d(?!\d)/g, '[redacted phone]')
        .slice(0, 1000);
    return {
        message,
        file: stripQuery(details.file || error?.fileName || ''),
        line: Number.isInteger(details.line) ? details.line : Number.isInteger(error?.lineNumber) ? error.lineNumber : null,
        stack: String(details.stack || error?.stack || '').slice(0, 16000),
        page: stripQuery(typeof window === 'undefined' ? '' : window.location.pathname),
        ...(details.testCode ? { test: true, test_code: details.testCode } : {})
    };
}

export function installErrorMonitor({ isEnabled, send }) {
    const reporter = payload => {
        if (!isEnabled()) return Promise.resolve(false);
        return Promise.resolve().then(() => send(payload)).then(result => result?.recorded !== false).catch(error => {
            console.warn('Error monitor could not submit a browser error.', error);
            return false;
        });
    };
    activeReporter = reporter;

    const onError = event => {
        const error = event.error || event.message || 'Unknown browser error';
        void reporter(sanitizeBrowserError(error, {
            file: event.filename,
            line: event.lineno,
            stack: event.error?.stack
        }));
    };
    const onRejection = event => {
        void reporter(sanitizeBrowserError(event.reason || 'Unhandled promise rejection'));
    };
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);

    return () => {
        window.removeEventListener('error', onError);
        window.removeEventListener('unhandledrejection', onRejection);
        if (activeReporter === reporter) activeReporter = null;
    };
}

export function reportBrowserError(error, details = {}) {
    if (!activeReporter) return Promise.resolve(false);
    return activeReporter(sanitizeBrowserError(error, details));
}

export function makeTestErrorCode() {
    const bytes = new Uint8Array(12);
    if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
    else for (let index = 0; index < bytes.length; index++) bytes[index] = Math.floor(Math.random() * 256);
    return Array.from(bytes, byte => String.fromCharCode(65 + (byte % 26))).join('');
}
