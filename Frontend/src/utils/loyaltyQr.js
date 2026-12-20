const LOYALTY_QR_PREFIX = 'goodday-points:';

export function createLoyaltyQrValue(code) {
    return `${LOYALTY_QR_PREFIX}${encodeURIComponent(String(code || ''))}`;
}

export function parseLoyaltyQrValue(value) {
    const text = String(value || '').trim();
    if (!text) return '';
    if (!text.startsWith(LOYALTY_QR_PREFIX)) return text;

    try {
        return decodeURIComponent(text.slice(LOYALTY_QR_PREFIX.length)).trim();
    } catch {
        return '';
    }
}
