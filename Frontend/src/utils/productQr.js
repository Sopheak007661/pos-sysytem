const PRODUCT_QR_PREFIX = 'goodday-product:';

export function createProductQrValue(productId) {
    return `${PRODUCT_QR_PREFIX}${encodeURIComponent(String(productId))}`;
}

export function parseProductQrValue(value) {
    const text = String(value || '').trim();
    if (!text.startsWith(PRODUCT_QR_PREFIX)) return null;

    try {
        const productId = decodeURIComponent(text.slice(PRODUCT_QR_PREFIX.length));
        return productId || null;
    } catch {
        return null;
    }
}
