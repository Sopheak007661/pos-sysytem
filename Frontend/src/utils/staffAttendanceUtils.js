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
