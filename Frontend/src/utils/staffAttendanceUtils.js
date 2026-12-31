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

function parseYmdToUtcDate(ymd) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || '').trim());
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    return new Date(Date.UTC(year, month - 1, day));
}

function formatUtcDateYmd(date) {
    const y = date.getUTCFullYear();
    const m = String(date.getUTCMonth() + 1).padStart(2, '0');
    const d = String(date.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

export function getAttendanceDatePresetRange(preset, todayStr) {
    const today = parseYmdToUtcDate(todayStr) || new Date();
    const safeToday = formatUtcDateYmd(today);
    switch (preset) {
        case 'today':
            return { fromDate: safeToday, toDate: safeToday };
        case 'week': {
            const dow = today.getUTCDay(); // 0=Sun..6=Sat
            const diffFromMonday = (dow + 6) % 7;
            const monday = new Date(today.getTime());
            monday.setUTCDate(today.getUTCDate() - diffFromMonday);
            return { fromDate: formatUtcDateYmd(monday), toDate: safeToday };
        }
        case 'month':
            return { fromDate: `${safeToday.slice(0, 7)}-01`, toDate: safeToday };
        default:
            return { fromDate: '', toDate: '' };
    }
}

export function detectAttendanceDatePreset(fromDate, toDate, todayStr) {
    const f = String(fromDate || '').trim();
    const t = String(toDate || '').trim();
    if (!f && !t) return '';
    for (const preset of ['today', 'week', 'month']) {
        const range = getAttendanceDatePresetRange(preset, todayStr);
        if (f === range.fromDate && t === range.toDate) {
            return preset;
        }
    }
    return 'custom';
}

function parseLogTimestampSeconds(log) {
    const datePart = String(log?.attendanceDate || '').trim();
    const timePart = String(log?.scannedAtLocal || '').trim();
    const dMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(datePart);
    const tMatch = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(timePart);
    if (dMatch && tMatch) {
        const ms = Date.UTC(
            Number(dMatch[1]),
            Number(dMatch[2]) - 1,
            Number(dMatch[3]),
            Number(tMatch[1]),
            Number(tMatch[2]),
            Number(tMatch[3] || 0)
        );
        return Math.floor(ms / 1000);
    }
    if (log?.scannedAt) {
        const parsed = Date.parse(log.scannedAt);
        if (Number.isFinite(parsed)) return Math.floor(parsed / 1000);
    }
    return null;
}

export function markRapidDuplicateScans(logs = [], windowSeconds = 120) {
    if (!Array.isArray(logs) || !logs.length) return [];
    const safeWindow = Math.max(1, Number(windowSeconds) || 120);
    const lastSeenByKey = new Map();

    return logs.map((log, index) => {
        const staffKey = String(log?.staffMemberId ?? log?.employeeCode ?? log?.staffName ?? '').trim();
        const actionKey = String(log?.action || '').trim();
        const groupKey = staffKey && actionKey ? `${staffKey}|${actionKey}` : '';
        const ts = parseLogTimestampSeconds(log);

        let isDuplicate = false;
        let duplicateGapSeconds = null;

        if (groupKey && ts !== null) {
            const prev = lastSeenByKey.get(groupKey);
            if (prev && Math.abs(prev.ts - ts) <= safeWindow) {
                isDuplicate = true;
                duplicateGapSeconds = Math.abs(prev.ts - ts);
            }
            lastSeenByKey.set(groupKey, { ts, index });
        }

        return {
            ...log,
            isDuplicate,
            duplicateGapSeconds
        };
    });
}

export function countSecondaryAttendanceFilters({ staffId = '', action = '', status = '', method = '', perPage = DEFAULT_STAFF_PAGE_SIZE } = {}) {
    let count = 0;
    if (String(staffId || '').trim()) count += 1;
    if (String(action || '').trim()) count += 1;
    if (String(status || '').trim()) count += 1;
    if (String(method || '').trim()) count += 1;
    if (sanitizeStaffPerPage(perPage) !== DEFAULT_STAFF_PAGE_SIZE) count += 1;
    return count;
}

export function buildActiveAttendanceFilterChips({
    fromDate = '',
    toDate = '',
    todayStr = '',
    staffId = '',
    staffLabel = '',
    action = '',
    status = '',
    method = '',
    perPage = DEFAULT_STAFF_PAGE_SIZE
} = {}) {
    const chips = [];
    const preset = detectAttendanceDatePreset(fromDate, toDate, todayStr);
    if (preset === 'today') {
        chips.push({ key: 'date', label: 'Date', value: 'Today', translateValue: true });
    } else if (preset === 'week') {
        chips.push({ key: 'date', label: 'Date', value: 'This Week', translateValue: true });
    } else if (preset === 'month') {
        chips.push({ key: 'date', label: 'Date', value: 'This Month', translateValue: true });
    } else if (preset === 'custom') {
        const rangeText = fromDate && toDate
            ? `${fromDate} – ${toDate}`
            : fromDate
                ? `>= ${fromDate}`
                : `<= ${toDate}`;
        chips.push({ key: 'date', label: 'Date', value: rangeText, translateValue: false });
    }

    if (String(staffId || '').trim()) {
        chips.push({ key: 'staff', label: 'Staff', value: staffLabel || String(staffId), translateValue: false });
    }

    if (action === 'check_in' || action === 'check_out') {
        chips.push({ key: 'action', label: 'Action', value: action === 'check_in' ? 'Check In' : 'Check Out', translateValue: true });
    }

    if (status) {
        const meta = attendanceStatusMeta(status);
        chips.push({ key: 'status', label: 'Status', value: meta.label, translateValue: true });
    }

    if (method) {
        const methodLabel = method === 'upload' ? 'QR Upload' : method === 'manual' ? 'Manual' : 'Camera Scan';
        chips.push({ key: 'method', label: 'Method', value: methodLabel, translateValue: true });
    }

    const safeRows = sanitizeStaffPerPage(perPage);
    if (safeRows !== DEFAULT_STAFF_PAGE_SIZE) {
        chips.push({ key: 'perPage', label: 'Rows', value: String(safeRows), translateValue: false });
    }

    return chips;
}

function escapeCsvCell(value) {
    const str = String(value ?? '');
    const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    if (/[",\n\r]/.test(neutralized)) {
        return `"${neutralized.replace(/"/g, '""')}"`;
    }
    return neutralized;
}

export function buildAttendanceCsv(logs = []) {
    const headers = ['Date', 'Time', 'Staff Name', 'Employee Code', 'Role', 'Action', 'Status', 'Late Minutes', 'Distance (m)', 'Accuracy (m)', 'Method', 'Duplicate Scan'];
    const lines = [headers.map(escapeCsvCell).join(',')];
    for (const log of logs) {
        const row = [
            log?.attendanceDate || '',
            log?.scannedAtLocal || '',
            log?.staffName || '',
            log?.employeeCode || '',
            log?.roleTitle || '',
            log?.action === 'check_in' ? 'Check In' : 'Check Out',
            attendanceStatusMeta(log?.status).label,
            Number(log?.lateMinutes || 0),
            log?.distanceMeters ?? '',
            log?.accuracyMeters ?? '',
            log?.method === 'upload' ? 'QR Upload' : log?.method === 'manual' ? 'Manual' : 'Camera Scan',
            log?.isDuplicate ? 'Yes' : 'No'
        ];
        lines.push(row.map(escapeCsvCell).join(','));
    }
    return `\uFEFF${lines.join('\r\n')}`;
}

export function staffInitials(name) {
    const clean = String(name || '').trim();
    if (!clean) return 'ST';
    const parts = clean.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
        return `${Array.from(parts[0])[0] || ''}${Array.from(parts[parts.length - 1])[0] || ''}`.toUpperCase();
    }
    return Array.from(clean).slice(0, 2).join('').toUpperCase();
}

export function formatWorkedDuration(totalSeconds) {
    if (totalSeconds === null || totalSeconds === undefined) return '—';
    const secs = Math.floor(Number(totalSeconds));
    if (!Number.isFinite(secs) || secs < 0) return '—';
    const hours = Math.floor(secs / 3600);
    const minutes = Math.floor((secs % 3600) / 60);
    if (hours === 0 && minutes === 0) {
        return `${secs}s`;
    }
    return `${hours}h ${String(minutes).padStart(2, '0')}m`;
}

export function groupAttendanceByStaffDay(rows = []) {
    if (!Array.isArray(rows) || !rows.length) return [];

    // Already grouped by backend (?view=daily)
    const alreadyDaily = rows.every(r => r && ('checkInTime' in r || 'checkOutTime' in r));
    if (alreadyDaily) {
        return rows.map(row => ({
            ...row,
            formattedDuration: formatWorkedDuration(row.totalSeconds)
        }));
    }

    const groups = new Map();
    for (const log of rows) {
        const dateKey = String(log?.attendanceDate || '').trim();
        const staffKey = String(log?.staffMemberId ?? log?.employeeCode ?? log?.staffName ?? '').trim();
        if (!dateKey || !staffKey) continue;
        const key = `${dateKey}|${staffKey}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(log);
    }

    const daily = [];
    for (const [key, list] of groups.entries()) {
        const sortedAsc = [...list].sort((a, b) => {
            const ta = parseLogTimestampSeconds(a) ?? 0;
            const tb = parseLogTimestampSeconds(b) ?? 0;
            if (ta !== tb) return ta - tb;
            return Number(a?.id || 0) - Number(b?.id || 0);
        });

        const checkIn = sortedAsc.find(item => item.action === 'check_in') || null;
        const checkOuts = sortedAsc.filter(item => item.action === 'check_out');
        const checkOut = checkOuts.length ? checkOuts[checkOuts.length - 1] : null;
        const latest = sortedAsc[sortedAsc.length - 1];
        const withDistance = [...sortedAsc].reverse().find(item => item.distanceMeters !== null && item.distanceMeters !== undefined) || null;
        const withPhoto = [...sortedAsc].reverse().find(item => item.staffPhotoUrl || item.photoUrl) || null;

        let totalSeconds = null;
        if (checkIn && checkOut) {
            const startTs = parseLogTimestampSeconds(checkIn);
            const endTs = parseLogTimestampSeconds(checkOut);
            if (startTs !== null && endTs !== null && endTs >= startTs) {
                totalSeconds = endTs - startTs;
            }
        }

        daily.push({
            id: key,
            staffMemberId: latest.staffMemberId ?? null,
            staffName: latest.staffName || '',
            employeeCode: latest.employeeCode || '',
            roleTitle: latest.roleTitle || '',
            staffPhotoUrl: withPhoto?.staffPhotoUrl || withPhoto?.photoUrl || null,
            attendanceDate: latest.attendanceDate || '',
            checkInTime: checkIn?.scannedAtLocal || null,
            checkInAt: checkIn?.scannedAt || null,
            checkInStatus: checkIn?.status || null,
            lateMinutes: Number(checkIn?.lateMinutes || 0),
            checkOutTime: checkOut?.scannedAtLocal || null,
            checkOutAt: checkOut?.scannedAt || null,
            checkOutStatus: checkOut?.status || null,
            totalSeconds,
            formattedDuration: formatWorkedDuration(totalSeconds),
            method: latest.method || 'camera',
            distanceMeters: withDistance ? withDistance.distanceMeters : null,
            accuracyMeters: withDistance ? withDistance.accuracyMeters : null,
            scanCount: list.length,
            latestTs: parseLogTimestampSeconds(latest) ?? 0,
            scans: [...sortedAsc].reverse()
        });
    }

    return daily.sort((a, b) => {
        if (a.attendanceDate !== b.attendanceDate) {
            return b.attendanceDate.localeCompare(a.attendanceDate);
        }
        return b.latestTs - a.latestTs;
    });
}

export function buildDailyAttendanceCsv(rows = []) {
    const headers = ['Date', 'Staff Name', 'Employee Code', 'Role', 'Check In', 'Check Out', 'Total Time', 'Check-In Status', 'Check-Out Status', 'Late Minutes', 'Method', 'Distance (m)', 'Scans'];
    const lines = [headers.map(escapeCsvCell).join(',')];
    for (const row of rows) {
        const line = [
            row?.attendanceDate || '',
            row?.staffName || '',
            row?.employeeCode || '',
            row?.roleTitle || '',
            row?.checkInTime || '',
            row?.checkOutTime || '',
            row?.formattedDuration || formatWorkedDuration(row?.totalSeconds),
            row?.checkInStatus ? attendanceStatusMeta(row.checkInStatus).label : '',
            row?.checkOutStatus ? attendanceStatusMeta(row.checkOutStatus).label : '',
            Number(row?.lateMinutes || 0),
            row?.method === 'upload' ? 'QR Upload' : row?.method === 'manual' ? 'Manual' : 'Camera Scan',
            row?.distanceMeters ?? '',
            Number(row?.scanCount || 0)
        ];
        lines.push(line.map(escapeCsvCell).join(','));
    }
    return `\uFEFF${lines.join('\r\n')}`;
}

