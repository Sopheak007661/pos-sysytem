export const ONLINE_ORDER_LATE_MS = 60 * 60 * 1000;

export function isUnconfirmedOnlineOrder(order) {
    if (!order) return false;
    const isOnline = order.orderType === 'online' || order.source === 'online';
    if (!isOnline) return false;
    const status = String(order.status || '').trim().toLowerCase();
    return status === 'new' || status === 'pending';
}

export function isLateOnlineOrder(order, nowMs = Date.now()) {
    if (!order) return false;
    const status = String(order.status || '').trim().toLowerCase();
    if (status === 'late') return true;
    if (!isUnconfirmedOnlineOrder(order)) return false;
    const createdMs = order.createdAt ? new Date(order.createdAt).getTime() : NaN;
    if (!Number.isFinite(createdMs)) return false;
    return nowMs - createdMs >= ONLINE_ORDER_LATE_MS;
}

export function resolveOrderDisplayStatus(order, nowMs = Date.now()) {
    if (!order) return 'Complete';
    if (isLateOnlineOrder(order, nowMs)) return 'Late';
    return order.status || 'Complete';
}

export function getOrderStatusClass(status) {
    const normalized = String(status || '').trim().toLowerCase();
    if (normalized === 'complete' || normalized === 'completed' || normalized === 'ready') {
        return 'is-complete';
    }
    if (normalized === 'late') {
        return 'is-late';
    }
    if (normalized === 'new' || normalized === 'pending') {
        return 'is-pending';
    }
    return '';
}
