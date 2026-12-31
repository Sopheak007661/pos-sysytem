import test from 'node:test';
import assert from 'node:assert/strict';
import {
    DEFAULT_STAFF_PAGE_SIZE,
    buildActiveAttendanceFilterChips,
    buildAttendanceCsv,
    buildAttendanceKioskUrl,
    buildDailyAttendanceCsv,
    calculateDistanceMeters,
    checkGeofence,
    countSecondaryAttendanceFilters,
    createStaffQrValue,
    detectAttendanceDatePreset,
    evaluateAttendanceStatus,
    formatDistanceMeters,
    formatWorkedDuration,
    getAttendanceDatePresetRange,
    groupAttendanceByStaffDay,
    markRapidDuplicateScans,
    parseStaffQrValue,
    sanitizeStaffPerPage,
    staffInitials,
    validateLocationSettings,
    validateStaffDraft
} from './staffAttendanceUtils.js';

const SAMPLE_TOKEN = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4';

test('createStaffQrValue and parseStaffQrValue round-trip prefixed and raw tokens safely', () => {
    const encoded = createStaffQrValue(SAMPLE_TOKEN);
    assert.equal(encoded, `goodday-staff:${SAMPLE_TOKEN}`);
    assert.equal(parseStaffQrValue(encoded), SAMPLE_TOKEN);
    assert.equal(parseStaffQrValue(SAMPLE_TOKEN.toUpperCase()), SAMPLE_TOKEN);
    assert.equal(parseStaffQrValue(''), '');
    assert.equal(parseStaffQrValue('not-a-valid-token!'), '');
    assert.equal(parseStaffQrValue('goodday-staff:short'), '');
});

test('validateStaffDraft accepts valid staff record and rejects bad inputs', () => {
    assert.equal(validateStaffDraft({
        fullName: 'Sokha Chan',
        employeeCode: 'STF-001',
        scheduleStart: '08:00',
        scheduleEnd: '17:00',
        lateGraceMinutes: 10
    }).valid, true);

    const invalid = validateStaffDraft({
        fullName: '   ',
        scheduleStart: '25:99',
        scheduleEnd: 'bad',
        lateGraceMinutes: 250
    });
    assert.equal(invalid.valid, false);
    assert.ok(invalid.errors.fullName);
    assert.ok(invalid.errors.scheduleStart);
    assert.ok(invalid.errors.scheduleEnd);
    assert.ok(invalid.errors.lateGraceMinutes);
});

test('evaluateAttendanceStatus handles grace boundary, late arrival, early leave, and completion', () => {
    assert.deepEqual(
        evaluateAttendanceStatus({ action: 'check_in', timeHHMM: '08:10', scheduleStart: '08:00', lateGraceMinutes: 10 }),
        { status: 'on_time', lateMinutes: 0 }
    );
    assert.deepEqual(
        evaluateAttendanceStatus({ action: 'check_in', timeHHMM: '08:15', scheduleStart: '08:00', lateGraceMinutes: 10 }),
        { status: 'late', lateMinutes: 15 }
    );
    assert.deepEqual(
        evaluateAttendanceStatus({ action: 'check_out', timeHHMM: '16:40', scheduleEnd: '17:00' }),
        { status: 'early_leave', lateMinutes: 0 }
    );
    assert.deepEqual(
        evaluateAttendanceStatus({ action: 'check_out', timeHHMM: '17:05', scheduleEnd: '17:00' }),
        { status: 'completed', lateMinutes: 0 }
    );
});

test('sanitizeStaffPerPage and buildAttendanceKioskUrl return expected defaults', () => {
    assert.equal(sanitizeStaffPerPage(10), DEFAULT_STAFF_PAGE_SIZE);
    assert.equal(sanitizeStaffPerPage(50), 50);
    assert.equal(sanitizeStaffPerPage(100), 100);
    assert.equal(
        buildAttendanceKioskUrl('https://pos.example.com/', 'Goodday-Cafe'),
        'https://pos.example.com/attendance/goodday-cafe'
    );
});

test('calculateDistanceMeters and checkGeofence enforce shop radius accurately', () => {
    // Same point -> 0 m
    assert.equal(calculateDistanceMeters(11.5564, 104.9282, 11.5564, 104.9282), 0);

    // ~55 m north in Phnom Penh
    const near = checkGeofence(11.5569, 104.9282, 11.5564, 104.9282, 100);
    assert.equal(near.allowed, true);
    assert.equal(near.code, 'IN_RANGE');
    assert.ok(near.distanceMeters > 45 && near.distanceMeters < 65);

    // ~556 m north -> rejected when radius is 100 m
    const far = checkGeofence(11.5614, 104.9282, 11.5564, 104.9282, 100);
    assert.equal(far.allowed, false);
    assert.equal(far.code, 'LOCATION_TOO_FAR');
    assert.ok(far.distanceMeters > 500 && far.distanceMeters < 620);

    assert.equal(formatDistanceMeters(48), '48 m');
    assert.equal(formatDistanceMeters(1250), '1.25 km');
});

test('validateLocationSettings validates required coordinates and radius range', () => {
    assert.equal(validateLocationSettings({
        required: true,
        latitude: '11.5564',
        longitude: '104.9282',
        radiusMeters: 100
    }).valid, true);

    assert.equal(validateLocationSettings({
        required: true,
        latitude: '',
        longitude: '',
        radiusMeters: 100
    }).valid, false);

    assert.equal(validateLocationSettings({
        required: false,
        latitude: '11.5564',
        longitude: '104.9282',
        radiusMeters: 5
    }).valid, false);
});

test('getAttendanceDatePresetRange and detectAttendanceDatePreset compute Today, This Week, This Month, and Custom', () => {
    // 2026-12-31 is Thursday -> Monday is 2026-12-28
    assert.deepEqual(getAttendanceDatePresetRange('today', '2026-12-31'), { fromDate: '2026-12-31', toDate: '2026-12-31' });
    assert.deepEqual(getAttendanceDatePresetRange('week', '2026-12-31'), { fromDate: '2026-12-28', toDate: '2026-12-31' });
    assert.deepEqual(getAttendanceDatePresetRange('month', '2026-12-31'), { fromDate: '2026-12-01', toDate: '2026-12-31' });
    assert.equal(detectAttendanceDatePreset('2026-12-31', '2026-12-31', '2026-12-31'), 'today');
    assert.equal(detectAttendanceDatePreset('2026-12-28', '2026-12-31', '2026-12-31'), 'week');
    assert.equal(detectAttendanceDatePreset('2026-12-01', '2026-12-31', '2026-12-31'), 'month');
    assert.equal(detectAttendanceDatePreset('2026-12-10', '2026-12-15', '2026-12-31'), 'custom');
    assert.equal(detectAttendanceDatePreset('', '', '2026-12-31'), '');
});

test('markRapidDuplicateScans flags rapid repeat scans for same staff and action without dropping rows', () => {
    const logs = [
        { id: 1, staffMemberId: 10, employeeCode: 'STF-001', action: 'check_in', attendanceDate: '2027-01-01', scannedAtLocal: '01:18:42' },
        { id: 2, staffMemberId: 10, employeeCode: 'STF-001', action: 'check_out', attendanceDate: '2027-01-01', scannedAtLocal: '01:18:41' },
        { id: 3, staffMemberId: 10, employeeCode: 'STF-001', action: 'check_out', attendanceDate: '2027-01-01', scannedAtLocal: '01:18:39' },
        { id: 4, staffMemberId: 10, employeeCode: 'STF-001', action: 'check_out', attendanceDate: '2027-01-01', scannedAtLocal: '01:16:43' },
        { id: 5, staffMemberId: 10, employeeCode: 'STF-001', action: 'check_in', attendanceDate: '2027-01-01', scannedAtLocal: '01:15:42' }
    ];
    const marked = markRapidDuplicateScans(logs, 120);
    assert.equal(marked.length, 5);
    assert.equal(marked[0].isDuplicate, false);
    assert.equal(marked[1].isDuplicate, false);
    assert.equal(marked[2].isDuplicate, true);
    assert.equal(marked[2].duplicateGapSeconds, 2);
    assert.equal(marked[3].isDuplicate, true); // 116s after 01:18:39
    assert.equal(marked[4].isDuplicate, false); // 180s after 01:18:42
});

test('countSecondaryAttendanceFilters, buildActiveAttendanceFilterChips, and buildAttendanceCsv work cleanly', () => {
    assert.equal(countSecondaryAttendanceFilters({ staffId: '', action: '', status: '', method: '', perPage: 20 }), 0);
    assert.equal(countSecondaryAttendanceFilters({ staffId: '1', action: 'check_out', status: 'late', method: 'manual', perPage: 50 }), 5);

    const chips = buildActiveAttendanceFilterChips({
        fromDate: '2026-12-31',
        toDate: '2026-12-31',
        todayStr: '2026-12-31',
        staffId: '1',
        staffLabel: 'Chan Sokmeta',
        action: '',
        status: 'on_time',
        method: 'camera',
        perPage: 20
    });
    assert.deepEqual(chips.map(c => `${c.label}: ${c.value}`), [
        'Date: Today',
        'Staff: Chan Sokmeta',
        'Status: On Time',
        'Method: Camera Scan'
    ]);

    const csv = buildAttendanceCsv([
        { attendanceDate: '2026-12-31', scannedAtLocal: '08:00:00', staffName: '=Evil, Name', employeeCode: 'STF-001', roleTitle: 'Barista', action: 'check_in', status: 'on_time', lateMinutes: 0, distanceMeters: 24, accuracyMeters: 10, method: 'camera', isDuplicate: false }
    ]);
    assert.ok(csv.includes('"\'=Evil, Name"'));
    assert.ok(csv.includes('Duplicate Scan'));
});

test('groupAttendanceByStaffDay consolidates multiple scans into one row per staff per day', () => {
    const rawLogs = [
        { id: 7, staffMemberId: 2, staffName: 'Sot Meta', employeeCode: 'STF-002', roleTitle: 'Barista', staffPhotoUrl: 'staff-avatars/1/meta.jpg', attendanceDate: '2027-01-01', scannedAtLocal: '01:53:43', action: 'check_out', status: 'early_leave', method: 'camera', distanceMeters: 7, accuracyMeters: 12 },
        { id: 6, staffMemberId: 2, staffName: 'Sot Meta', employeeCode: 'STF-002', roleTitle: 'Barista', attendanceDate: '2027-01-01', scannedAtLocal: '01:50:53', action: 'check_in', status: 'on_time', lateMinutes: 0, method: 'camera', distanceMeters: null },
        { id: 5, staffMemberId: 1, staffName: 'Chan Sokmeta', employeeCode: 'STF-001', roleTitle: 'Barista', attendanceDate: '2027-01-01', scannedAtLocal: '01:18:42', action: 'check_in', status: 'on_time', lateMinutes: 0, method: 'manual' },
        { id: 4, staffMemberId: 1, staffName: 'Chan Sokmeta', employeeCode: 'STF-001', roleTitle: 'Barista', attendanceDate: '2027-01-01', scannedAtLocal: '01:18:41', action: 'check_out', status: 'early_leave', method: 'manual' },
        { id: 3, staffMemberId: 1, staffName: 'Chan Sokmeta', employeeCode: 'STF-001', roleTitle: 'Barista', attendanceDate: '2027-01-01', scannedAtLocal: '01:18:39', action: 'check_out', status: 'early_leave', method: 'manual' },
        { id: 1, staffMemberId: 1, staffName: 'Chan Sokmeta', employeeCode: 'STF-001', roleTitle: 'Barista', attendanceDate: '2027-01-01', scannedAtLocal: '01:15:42', action: 'check_in', status: 'on_time', lateMinutes: 0, method: 'camera' }
    ];

    const daily = groupAttendanceByStaffDay(rawLogs);
    assert.equal(daily.length, 2);

    // Most recent staff activity first (Sot Meta 01:53:43)
    assert.equal(daily[0].staffName, 'Sot Meta');
    assert.equal(daily[0].checkInTime, '01:50:53');
    assert.equal(daily[0].checkOutTime, '01:53:43');
    assert.equal(daily[0].formattedDuration, '0h 02m');
    assert.equal(daily[0].distanceMeters, 7);
    assert.equal(daily[0].staffPhotoUrl, 'staff-avatars/1/meta.jpg');
    assert.equal(daily[0].scanCount, 2);

    // Chan Sokmeta keeps earliest check-in (01:15:42) and latest check-out (01:18:41)
    assert.equal(daily[1].staffName, 'Chan Sokmeta');
    assert.equal(daily[1].checkInTime, '01:15:42');
    assert.equal(daily[1].checkOutTime, '01:18:41');
    assert.equal(daily[1].scanCount, 4);

    assert.equal(staffInitials('Chan Sokmeta'), 'CS');
    assert.equal(staffInitials('Meta'), 'ME');
    assert.equal(formatWorkedDuration(null), '—');
    assert.equal(formatWorkedDuration(42), '42s');
    assert.equal(formatWorkedDuration(2520), '0h 42m');
    assert.equal(formatWorkedDuration(29700), '8h 15m');

    const csv = buildDailyAttendanceCsv(daily);
    assert.ok(csv.includes('Check In,Check Out,Total Time'));
    assert.ok(csv.includes('01:50:53,01:53:43,0h 02m'));
});

