const GOOGLE_MAPS_HOST_RE = /(^|\.)(google\.[a-z.]+|goo\.gl|maps\.app\.goo\.gl)$/i;

export function getOrderCoordinates(order) {
    if (!order) return null;
    const rawLat = order.latitude;
    const rawLng = order.longitude;
    if (rawLat !== null && rawLat !== undefined && rawLat !== '' && rawLng !== null && rawLng !== undefined && rawLng !== '') {
        const lat = Number(rawLat);
        const lng = Number(rawLng);
        if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
            return { lat, lng };
        }
    }

    const address = String(order.deliveryAddress || '');
    const coordMatch = address.match(/(-?\d{1,2}\.\d{4,})\s*,\s*(-?\d{1,3}\.\d{4,})/);
    if (coordMatch) {
        const lat = Number(coordMatch[1]);
        const lng = Number(coordMatch[2]);
        if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
            return { lat, lng };
        }
    }

    return null;
}

export function getOrderMapsUrl(order) {
    if (!order) return '';

    const serverUrl = String(order.mapsUrl || '').trim();
    if (/^https:\/\//i.test(serverUrl)) {
        return serverUrl;
    }

    const coords = getOrderCoordinates(order);
    if (coords) {
        return `https://maps.google.com/?q=${encodeURIComponent(`${coords.lat},${coords.lng}`)}`;
    }

    const address = String(order.deliveryAddress || '').trim();
    const urlMatch = address.match(/https?:\/\/[^\s]+/i);
    if (urlMatch) {
        try {
            const parsed = new URL(urlMatch[0]);
            if ((parsed.protocol === 'https:' || parsed.protocol === 'http:') && GOOGLE_MAPS_HOST_RE.test(parsed.hostname)) {
                return parsed.toString();
            }
        } catch {
            // fall through to address search query
        }
    }

    if (address && (order.fulfillmentType === 'delivery' || order.orderType === 'online')) {
        return `https://maps.google.com/?q=${encodeURIComponent(address)}`;
    }

    return '';
}

export function hasDeliveryDetails(order) {
    if (!order) return false;
    return Boolean(
        order.fulfillmentType === 'delivery'
        || String(order.deliveryAddress || '').trim()
        || getOrderCoordinates(order)
        || String(order.mapsUrl || '').trim()
    );
}

export function getFulfillmentLabel(order, tUI = text => text) {
    if (!order) return '';
    const type = String(order.fulfillmentType || '').toLowerCase();
    if (type === 'delivery') return tUI('Delivery');
    if (type === 'dine_in') {
        return order.tableCode ? `${tUI('Dine-in')} · ${tUI('Table')} ${order.tableCode}` : tUI('Dine-in');
    }
    if (type === 'pickup') return tUI('Pickup');
    if (order.tableCode) return `${tUI('Dine-in')} · ${tUI('Table')} ${order.tableCode}`;
    if (order.orderType === 'online') return tUI('Online');
    return '';
}

export function buildDeliveryShareText(order, tUI = text => text) {
    if (!order) return '';
    const mapsUrl = getOrderMapsUrl(order);
    const lines = [
        `${tUI('Invoice')}: ${order.invoice || '-'}`,
    ];
    const fulfillment = getFulfillmentLabel(order, tUI);
    if (fulfillment) lines.push(`${tUI('Order type')}: ${fulfillment}`);
    if (order.customerName) lines.push(`${tUI('Customer')}: ${order.customerName}`);
    if (order.customerPhone) lines.push(`${tUI('Phone')}: ${order.customerPhone}`);
    if (order.deliveryAddress) lines.push(`${tUI('Delivery Address')}: ${order.deliveryAddress}`);
    if (mapsUrl) lines.push(`${tUI('Map link')}: ${mapsUrl}`);
    if (order.customerNotes) lines.push(`${tUI('Notes')}: ${order.customerNotes}`);
    return lines.join('\n');
}
