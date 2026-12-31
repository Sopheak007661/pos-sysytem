import test from 'node:test';
import assert from 'node:assert/strict';
import {
    DEFAULT_STAFF_PAGE_SIZE,
    buildAttendanceKioskUrl,
    calculateDistanceMeters,
    checkGeofence,
    createStaffQrValue,
    evaluateAttendanceStatus,
    formatDistanceMeters,
    parseStaffQrValue,
    sanitizeStaffPerPage,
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

