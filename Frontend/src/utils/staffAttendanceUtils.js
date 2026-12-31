export const STAFF_QR_PREFIX = 'goodday-staff:';
export const DEFAULT_STAFF_PAGE_SIZE = 20;
export const STAFF_PAGE_SIZES = [20, 50, 100];

export function createStaffQrValue(qrToken) {
    const clean = String(qrToken || '').trim();
    if (!clean) return '';
    return `${STAFF_QR_PREFIX}${encodeURIComponent(clean)}`;
}

export function parseStaffQrValue(rawValue) {
    const text = String(rawValue || '').trim();
    if (!text) return '';
    let candidate = text;
    if (text.startsWith(STAFF_QR_PREFIX)) {
        try {
            candidate = decodeURIComponent(text.slice(STAFF_QR_PREFIX.length)).trim();
        } catch {
            return '';
        }
    }
    return /^[a-f0-9]{24,64}$/i.test(candidate) ? candidate.toLowerCase() : '';
}

export function sanitizeStaffPerPage(value) {
    const parsed = Number(value);
    if (STAFF_PAGE_SIZES.includes(parsed)) return parsed;
    return DEFAULT_STAFF_PAGE_SIZE;
}

export function isValidTimeHHMM(value) {
    return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value || '').trim());
}

export function validateStaffDraft(draft = {}) {
    const errors = {};
    const fullName = String(draft.fullName || '').trim();
    if (!fullName) {
        errors.fullName = 'Enter the staff member name.';
    } else if (fullName.length > 120) {
        errors.fullName = 'Name must be 120 characters or fewer.';
    }

    const employeeCode = String(draft.employeeCode || '').trim();
    if (employeeCode && employeeCode.length > 32) {
        errors.employeeCode = 'Code must be 32 characters or fewer.';
    }

    const scheduleStart = String(draft.scheduleStart || '').trim();
    if (scheduleStart && !isValidTimeHHMM(scheduleStart)) {
        errors.scheduleStart = 'Use HH:MM format (e.g. 08:00).';
    }

    const scheduleEnd = String(draft.scheduleEnd || '').trim();
    if (scheduleEnd && !isValidTimeHHMM(scheduleEnd)) {
        errors.scheduleEnd = 'Use HH:MM format (e.g. 17:00).';
    }

    const grace = draft.lateGraceMinutes === '' || draft.lateGraceMinutes === null || draft.lateGraceMinutes === undefined
        ? 10
        : Number(draft.lateGraceMinutes);
    if (!Number.isInteger(grace) || grace < 0 || grace > 180) {
        errors.lateGraceMinutes = 'Grace minutes must be between 0 and 180.';
    }

    return {
        valid: Object.keys(errors).length === 0,
        errors
    };
}

export function evaluateAttendanceStatus({ action = 'check_in', timeHHMM = '08:00', scheduleStart = '08:00', scheduleEnd = '17:00', lateGraceMinutes = 10 }) {
    const toMinutes = hhmm => {
        const [h, m] = String(hhmm || '00:00').split(':').map(Number);
        if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
        return h * 60 + m;
    };

    const current = toMinutes(timeHHMM);
    if (action === 'check_in') {
        const start = toMinutes(scheduleStart);
        const grace = Math.max(0, Number(lateGraceMinutes) || 0);
        if (current > start + grace) {
            return { status: 'late', lateMinutes: Math.max(1, current - start) };
        }
        return { status: 'on_time', lateMinutes: 0 };
    }

    const end = toMinutes(scheduleEnd);
    if (current < end) {
        return { status: 'early_leave', lateMinutes: 0 };
    }
    return { status: 'completed', lateMinutes: 0 };
}

export function attendanceStatusMeta(status) {
    switch (String(status || '').toLowerCase()) {
        case 'on_time':
            return { label: 'On Time', tone: 'is-success' };
        case 'late':
            return { label: 'Late', tone: 'is-warning' };
        case 'early_leave':
            return { label: 'Early Leave', tone: 'is-info' };
        case 'completed':
            return { label: 'Completed', tone: 'is-success' };
        case 'present':
            return { label: 'Checked In', tone: 'is-success' };
        case 'checked_out':
            return { label: 'Checked Out', tone: 'is-neutral' };
        default:
            return { label: 'Not In Yet', tone: 'is-muted' };
    }
}

export function buildAttendanceKioskUrl(origin, slug) {
    const cleanOrigin = String(origin || '').replace(/\/+$/, '');
    const cleanSlug = encodeURIComponent(String(slug || '').trim().toLowerCase());
    return `${cleanOrigin}/attendance/${cleanSlug}`;
}

export function calculateDistanceMeters(lat1, lng1, lat2, lng2) {
    const a1 = Number(lat1);
    const o1 = Number(lng1);
    const a2 = Number(lat2);
    const o2 = Number(lng2);
    if (![a1, o1, a2, o2].every(Number.isFinite)) return null;

    const toRad = deg => (deg * Math.PI) / 180;
    const earthRadius = 6371000;
    const dLat = toRad(a2 - a1);
    const dLng = toRad(o2 - o1);
    const sinLat = Math.sin(dLat / 2);
    const sinLng = Math.sin(dLng / 2);
    const h = sinLat * sinLat + Math.cos(toRad(a1)) * Math.cos(toRad(a2)) * sinLng * sinLng;
    return Math.round(2 * earthRadius * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h))));
}

export function formatDistanceMeters(meters) {
    const val = Number(meters);
    if (!Number.isFinite(val) || val < 0) return '—';
    if (val >= 1000) {
        return `${(val / 1000).toFixed(2)} km`;
    }
    return `${Math.round(val)} m`;
}

export function checkGeofence(userLat, userLng, shopLat, shopLng, radiusMeters = 100) {
    const distance = calculateDistanceMeters(userLat, userLng, shopLat, shopLng);
    const radius = Math.max(10, Number(radiusMeters) || 100);
    if (distance === null) {
        return { allowed: false, distanceMeters: null, radiusMeters: radius, code: 'LOCATION_REQUIRED' };
    }
    const allowed = distance <= radius;
    return {
        allowed,
        distanceMeters: distance,
        radiusMeters: radius,
        code: allowed ? 'IN_RANGE' : 'LOCATION_TOO_FAR'
    };
}

export function validateLocationSettings(draft = {}) {
    const errors = {};
    const required = Boolean(draft.required);
    const rawLat = String(draft.latitude ?? '').trim();
    const rawLng = String(draft.longitude ?? '').trim();
    const hasLat = rawLat !== '';
    const hasLng = rawLng !== '';

    if (hasLat !== hasLng) {
        errors.latitude = 'Enter both latitude and longitude.';
    }
    if (required && (!hasLat || !hasLng)) {
        errors.latitude = 'Set the shop location before requiring GPS attendance.';
    }
    if (hasLat) {
        const lat = Number(rawLat);
        if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
            errors.latitude = 'Latitude must be between -90 and 90.';
        }
    }
    if (hasLng) {
        const lng = Number(rawLng);
        if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
            errors.longitude = 'Longitude must be between -180 and 180.';
        }
    }

    const radius = Number(draft.radiusMeters);
    if (!Number.isInteger(radius) || radius < 10 || radius > 5000) {
        errors.radiusMeters = 'Allowed distance must be between 10 and 5000 meters.';
    }

    return {
        valid: Object.keys(errors).length === 0,
        errors
    };
}

