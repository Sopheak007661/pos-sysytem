import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
    AlertTriangle,
    Camera,
    CheckCircle2,
    Clock,
    LocateFixed,
    LogIn,
    LogOut,
    MapPin,
    QrCode,
    RefreshCw,
    Upload,
    UserCheck
} from 'lucide-react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { api, assetUrl } from '../services/api';
import { playLoyaltyVerifySound, playScanErrorSound, unlockAudio } from '../utils/sound';
import FocusedCameraScanner from './FocusedCameraScanner';
import StaffAvatar from './StaffAvatar';
import { LanguageSwitch, ThemeSwitch } from './common';
import { attendanceStatusMeta, formatDistanceMeters, parseStaffQrValue } from '../utils/staffAttendanceUtils';

const KIOSK_SCANNER_ID = 'goodday-staff-attendance-scanner';
const UPLOAD_DECODER_ID = 'goodday-staff-qr-upload-decoder';

export default function StaffAttendanceKioskPage({ slug, app }) {
    const { language, changeLanguage, theme, changeTheme, tUI } = app;
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [shopInfo, setShopInfo] = useState(null);
    const [nowTime, setNowTime] = useState(() => new Date());

    const [inputMode, setInputMode] = useState('camera'); // camera | upload
    const [actionMode, setActionMode] = useState('auto'); // auto | check_in | check_out
    const [submitting, setSubmitting] = useState(false);
    const [decodingFile, setDecodingFile] = useState(false);
    const [result, setResult] = useState(null); // { ok, message, record, code }
    const [recentScans, setRecentScans] = useState([]);
    const [cameraError, setCameraError] = useState('');

    const [coords, setCoords] = useState(null); // { latitude, longitude, accuracyMeters }
    const [locationState, setLocationState] = useState('idle'); // idle | checking | in_range | too_far | denied | unavailable | unconfigured
    const [locationCheck, setLocationCheck] = useState(null); // { distanceMeters, radiusMeters, label, code, message, allowed }

    const fileInputRef = useRef(null);
    const uploadDecoderRef = useRef(null);
    const lastScanRef = useRef({ token: '', at: 0 });
    const submittingRef = useRef(false);
    const locationReqRef = useRef(0);

    useEffect(() => {
        const timer = window.setInterval(() => setNowTime(new Date()), 1000);
        return () => window.clearInterval(timer);
    }, []);

    useEffect(() => () => {
        try {
            if (uploadDecoderRef.current) {
                uploadDecoderRef.current.clear();
                uploadDecoderRef.current = null;
            }
        } catch {
            // Ignore cleanup errors
        }
    }, []);

    useEffect(() => {
        let active = true;
        setLoading(true);
        setError(null);
        api.get(`/attendance/${encodeURIComponent(slug)}`)
            .then(data => {
                if (!active) return;
                setShopInfo(data);
            })
            .catch(err => {
                if (!active) return;
                setError({
                    code: err?.code || null,
                    message: err?.message || 'Unable to load this attendance page.'
                });
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => { active = false; };
    }, [slug]);

    const locationConfig = shopInfo?.location || { required: false, configured: false, radiusMeters: 100, label: null };
    const locationRequired = Boolean(locationConfig.required);
    const locationTrackingEnabled = Boolean(locationConfig.required || locationConfig.configured);

    const refreshLocation = useCallback(() => {
        if (!shopInfo) return;
        const cfg = shopInfo.location || {};
        if (cfg.required && !cfg.configured) {
            setCoords(null);
            setLocationState('unconfigured');
            setLocationCheck({
                allowed: false,
                distanceMeters: null,
                radiusMeters: cfg.radiusMeters || 100,
                label: cfg.label || null,
                code: 'LOCATION_NOT_CONFIGURED'
            });
            return;
        }
        if (!cfg.required && !cfg.configured) {
            setLocationState('idle');
            setLocationCheck(null);
            return;
        }
        if (!navigator?.geolocation) {
            setCoords(null);
            setLocationState('unavailable');
            setLocationCheck({
                allowed: false,
                distanceMeters: null,
                radiusMeters: cfg.radiusMeters || 100,
                label: cfg.label || null,
                code: 'LOCATION_UNAVAILABLE'
            });
            return;
        }

        const reqId = locationReqRef.current + 1;
        locationReqRef.current = reqId;
        setLocationState('checking');

        navigator.geolocation.getCurrentPosition(
            async position => {
                if (locationReqRef.current !== reqId) return;
                const nextCoords = {
                    latitude: position.coords.latitude,
                    longitude: position.coords.longitude,
                    accuracyMeters: Number.isFinite(position.coords.accuracy) ? Math.round(position.coords.accuracy) : null
                };
                setCoords(nextCoords);
                try {
                    const check = await api.post(`/attendance/${encodeURIComponent(slug)}/check-location`, nextCoords);
                    if (locationReqRef.current !== reqId) return;
                    setLocationCheck(check);
                    if (check?.code === 'LOCATION_NOT_CONFIGURED') {
                        setLocationState('unconfigured');
                    } else if (check?.allowed === false || check?.code === 'LOCATION_TOO_FAR') {
                        setLocationState('too_far');
                    } else {
                        setLocationState('in_range');
                    }
                } catch {
                    if (locationReqRef.current !== reqId) return;
                    setLocationState('unavailable');
                }
            },
            err => {
                if (locationReqRef.current !== reqId) return;
                setCoords(null);
                setLocationCheck({
                    allowed: false,
                    distanceMeters: null,
                    radiusMeters: cfg.radiusMeters || 100,
                    label: cfg.label || null,
                    code: err?.code === 1 ? 'LOCATION_DENIED' : 'LOCATION_UNAVAILABLE'
                });
                setLocationState(err?.code === 1 ? 'denied' : 'unavailable');
            },
            { enableHighAccuracy: true, timeout: 12000, maximumAge: 15000 }
        );
    }, [shopInfo, slug]);

    useEffect(() => {
        if (!shopInfo) return;
        const cfg = shopInfo.location || {};
        if (cfg.required || cfg.configured) {
            refreshLocation();
        }
    }, [shopInfo, refreshLocation]);

    const scanBlockedByLocation = locationRequired && locationState !== 'in_range';

    const submitAttendanceToken = useCallback(async (rawText, method) => {
        const token = parseStaffQrValue(rawText);
        if (!token) {
            playScanErrorSound(true);
            setResult({
                ok: false,
                code: 'INVALID_QR',
                message: 'Invalid staff QR code. Please scan or upload your personal staff QR card.'
            });
            return;
        }

        if (scanBlockedByLocation) {
            playScanErrorSound(true);
            setResult({
                ok: false,
                code: locationState === 'too_far' ? 'LOCATION_TOO_FAR' : 'LOCATION_REQUIRED',
                message: locationState === 'too_far'
                    ? 'Location is too far'
                    : 'Please turn on your current location (GPS) to scan attendance.'
            });
            return;
        }

        const now = Date.now();
        if (method === 'camera' && lastScanRef.current.token === token && now - lastScanRef.current.at < 3500) {
            return;
        }
        if (submittingRef.current) return;

        lastScanRef.current = { token, at: now };
        submittingRef.current = true;
        setSubmitting(true);
        unlockAudio();

        try {
            const payload = {
                qrToken: token,
                method,
                action: actionMode
            };
            if (coords) {
                payload.latitude = coords.latitude;
                payload.longitude = coords.longitude;
                if (coords.accuracyMeters !== null && coords.accuracyMeters !== undefined) {
                    payload.accuracyMeters = coords.accuracyMeters;
                }
            }
            const res = await api.post(`/attendance/${encodeURIComponent(slug)}/scan`, payload);
            playLoyaltyVerifySound(true);
            const record = res?.record || null;
            setResult({
                ok: true,
                message: res?.message || 'Attendance recorded successfully.',
                record
            });
            if (record) {
                setRecentScans(prev => [record, ...prev.filter(item => item.id !== record.id)].slice(0, 6));
            }
        } catch (err) {
            playScanErrorSound(true);
            const errCode = err?.code || null;
            if (errCode === 'LOCATION_TOO_FAR') {
                setLocationState('too_far');
                setLocationCheck(prev => ({
                    ...prev,
                    allowed: false,
                    code: 'LOCATION_TOO_FAR',
                    distanceMeters: err?.data?.distanceMeters ?? prev?.distanceMeters ?? null,
                    radiusMeters: err?.data?.radiusMeters ?? prev?.radiusMeters ?? locationConfig.radiusMeters
                }));
            } else if (errCode === 'LOCATION_REQUIRED') {
                setLocationState('denied');
            } else if (errCode === 'LOCATION_NOT_CONFIGURED') {
                setLocationState('unconfigured');
            }
            setResult({
                ok: false,
                code: errCode,
                distanceMeters: err?.data?.distanceMeters ?? null,
                radiusMeters: err?.data?.radiusMeters ?? null,
                message: errCode === 'LOCATION_TOO_FAR'
                    ? 'Location is too far'
                    : (err?.message || 'Could not verify this QR code.')
            });
        } finally {
            submittingRef.current = false;
            setSubmitting(false);
        }
    }, [slug, actionMode, coords, scanBlockedByLocation, locationState, locationConfig.radiusMeters]);

    const handleCameraDecode = useCallback(decodedText => {
        submitAttendanceToken(decodedText, 'camera');
    }, [submitAttendanceToken]);

    const handleUploadQrFile = async event => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        unlockAudio();
        setDecodingFile(true);
        setResult(null);

        try {
            if (!uploadDecoderRef.current) {
                uploadDecoderRef.current = new Html5Qrcode(UPLOAD_DECODER_ID, {
                    formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
                    verbose: false
                });
            }
            const decoded = await uploadDecoderRef.current.scanFileV2(file, false);
            const text = decoded?.decodedText || '';
            if (!text) {
                throw new Error('No QR code detected in the selected image.');
            }
            await submitAttendanceToken(text, 'upload');
        } catch {
            playScanErrorSound(true);
            setResult({
                ok: false,
                code: 'QR_READ_FAILED',
                message: 'Could not read a QR code from this image. Try a clearer photo or screenshot.'
            });
        } finally {
            setDecodingFile(false);
        }
    };

    const shopName = shopInfo?.shop?.name || slug;
    const logoSrc = shopInfo?.shop?.logoUrl ? assetUrl(shopInfo.shop.logoUrl) : '';
    const formattedTime = nowTime.toLocaleTimeString(language === 'km' ? 'km-KH' : 'en-US', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
    });
    const formattedDate = nowTime.toLocaleDateString(language === 'km' ? 'km-KH' : 'en-US', {
        weekday: 'short',
        year: 'numeric',
        month: 'short',
        day: 'numeric'
    });

    return (
        <main className="attendance-kiosk-shell">
            <div className="menu-hub-topbar">
                <ThemeSwitch theme={theme} onChange={changeTheme} />
                <LanguageSwitch language={language} onChange={changeLanguage} />
            </div>

            <section className="attendance-kiosk-card">
                {loading ? (
                    <div className="menu-hub-state">
                        <span className="menu-hub-spinner" aria-hidden="true" />
                        <p className="muted-copy">{tUI('Loading attendance scanner...')}</p>
                    </div>
                ) : error ? (
                    <div className="menu-hub-state">
                        <span className="menu-hub-icon is-warning">
                            <AlertTriangle size={28} strokeWidth={1.85} aria-hidden="true" />
                        </span>
                        <h1>
                            {error.code === 'SHOP_EXPIRED'
                                ? tUI('Subscription Expired')
                                : error.code === 'SHOP_SUSPENDED'
                                    ? tUI('Shop Suspended')
                                    : error.code === 'STAFF_PRO_REQUIRED'
                                        ? tUI('Attendance Unavailable')
                                        : tUI('Shop not found')}
                        </h1>
                        <p className="muted-copy">{tUI(error.message)}</p>
                    </div>
                ) : (
                    <>
                        <header className="attendance-kiosk-header">
                            <div className="attendance-kiosk-brand">
                                {logoSrc ? (
                                    <img className="attendance-kiosk-logo" src={logoSrc} alt={shopName} />
                                ) : (
                                    <span className="attendance-kiosk-logo attendance-kiosk-logo-fallback" aria-hidden="true">
                                        {String(shopName).charAt(0).toUpperCase()}
                                    </span>
                                )}
                                <div>
                                    <span className="eyebrow">{tUI('STAFF ATTENDANCE')}</span>
                                    <h1>{shopName}</h1>
                                </div>
                            </div>
                            <div className="attendance-kiosk-clock" aria-live="off">
                                <strong><Clock size={16} strokeWidth={2} aria-hidden="true" /> {formattedTime}</strong>
                                <small>{formattedDate}</small>
                            </div>
                        </header>

                        {locationTrackingEnabled && (
                            <div
                                className={`attendance-location-bar is-${
                                    locationState === 'in_range'
                                        ? 'ok'
                                        : locationState === 'too_far'
                                            ? 'far'
                                            : locationState === 'checking'
                                                ? 'checking'
                                                : 'warn'
                                }`}
                                role={locationState === 'too_far' || locationState === 'denied' ? 'alert' : 'status'}
                            >
                                <span className="attendance-location-icon" aria-hidden="true">
                                    {locationState === 'checking' ? (
                                        <RefreshCw size={19} strokeWidth={2} className="spin-icon" />
                                    ) : locationState === 'in_range' ? (
                                        <CheckCircle2 size={19} strokeWidth={2.1} />
                                    ) : locationState === 'too_far' ? (
                                        <MapPin size={19} strokeWidth={2.1} />
                                    ) : (
                                        <AlertTriangle size={19} strokeWidth={2.1} />
                                    )}
                                </span>
                                <div className="attendance-location-copy">
                                    {locationState === 'checking' && (
                                        <>
                                            <strong>{tUI('Checking your current location...')}</strong>
                                            <small>{tUI('Please allow GPS access when your browser asks.')}</small>
                                        </>
                                    )}
                                    {locationState === 'in_range' && (
                                        <>
                                            <strong>{tUI('Location verified')}</strong>
                                            <small>
                                                {locationCheck?.distanceMeters !== null && locationCheck?.distanceMeters !== undefined
                                                    ? `${formatDistanceMeters(locationCheck.distanceMeters)} / ${formatDistanceMeters(locationCheck.radiusMeters || locationConfig.radiusMeters)}`
                                                    : tUI('Within allowed range')}
                                                {locationConfig.label ? ` · ${locationConfig.label}` : ''}
                                            </small>
                                        </>
                                    )}
                                    {locationState === 'too_far' && (
                                        <>
                                            <strong>{tUI('Location is too far')}</strong>
                                            <small>
                                                {locationCheck?.distanceMeters !== null && locationCheck?.distanceMeters !== undefined
                                                    ? `${tUI('Distance')}: ${formatDistanceMeters(locationCheck.distanceMeters)} · ${tUI('Allowed')}: ${formatDistanceMeters(locationCheck.radiusMeters || locationConfig.radiusMeters)}`
                                                    : tUI('Move closer to the shop and try again.')}
                                            </small>
                                        </>
                                    )}
                                    {(locationState === 'denied' || locationState === 'unavailable') && (
                                        <>
                                            <strong>{tUI('Current location required')}</strong>
                                            <small>{tUI('Please turn on your current location (GPS) to scan attendance.')}</small>
                                        </>
                                    )}
                                    {locationState === 'unconfigured' && (
                                        <>
                                            <strong>{tUI('GPS Not Set')}</strong>
                                            <small>{tUI('Shop attendance location has not been set by admin yet.')}</small>
                                        </>
                                    )}
                                    {locationState === 'idle' && (
                                        <>
                                            <strong>{tUI('Checking your current location...')}</strong>
                                        </>
                                    )}
                                </div>
                                {locationState !== 'unconfigured' && (
                                    <button
                                        type="button"
                                        className="button button-outline button-small attendance-location-retry"
                                        onClick={refreshLocation}
                                        disabled={locationState === 'checking'}
                                    >
                                        <LocateFixed size={14} strokeWidth={2} aria-hidden="true" />
                                        {tUI(locationState === 'in_range' ? 'Refresh' : 'Retry')}
                                    </button>
                                )}
                            </div>
                        )}

                        <div className="attendance-action-toggle" role="tablist" aria-label={tUI('Attendance mode')}>
                            <button
                                type="button"
                                role="tab"
                                aria-selected={actionMode === 'auto'}
                                className={`attendance-action-btn${actionMode === 'auto' ? ' is-active' : ''}`}
                                onClick={() => setActionMode('auto')}
                            >
                                <UserCheck size={15} strokeWidth={2} />
                                {tUI('Auto')}
                            </button>
                            <button
                                type="button"
                                role="tab"
                                aria-selected={actionMode === 'check_in'}
                                className={`attendance-action-btn${actionMode === 'check_in' ? ' is-active' : ''}`}
                                onClick={() => setActionMode('check_in')}
                            >
                                <LogIn size={15} strokeWidth={2} />
                                {tUI('Check In')}
                            </button>
                            <button
                                type="button"
                                role="tab"
                                aria-selected={actionMode === 'check_out'}
                                className={`attendance-action-btn${actionMode === 'check_out' ? ' is-active' : ''}`}
                                onClick={() => setActionMode('check_out')}
                            >
                                <LogOut size={15} strokeWidth={2} />
                                {tUI('Check Out')}
                            </button>
                        </div>

                        <div className="attendance-method-tabs" role="tablist" aria-label={tUI('Scan method')}>
                            <button
                                type="button"
                                role="tab"
                                aria-selected={inputMode === 'camera'}
                                className={`attendance-method-tab${inputMode === 'camera' ? ' is-active' : ''}`}
                                onClick={() => { setInputMode('camera'); setCameraError(''); }}
                            >
                                <Camera size={17} strokeWidth={2} />
                                {tUI('Scan QR Camera')}
                            </button>
                            <button
                                type="button"
                                role="tab"
                                aria-selected={inputMode === 'upload'}
                                className={`attendance-method-tab${inputMode === 'upload' ? ' is-active' : ''}`}
                                onClick={() => setInputMode('upload')}
                            >
                                <Upload size={17} strokeWidth={2} />
                                {tUI('Upload QR Image')}
                            </button>
                        </div>

                        {result && (
                            <div
                                className={`attendance-result-card${result.ok ? ' is-success' : ' is-error'}`}
                                role={result.ok ? 'status' : 'alert'}
                            >
                                <span className="attendance-result-icon" aria-hidden="true">
                                    {result.ok ? <CheckCircle2 size={26} strokeWidth={2.1} /> : <AlertTriangle size={26} strokeWidth={2.1} />}
                                </span>
                                <div className="attendance-result-copy">
                                    <strong>{tUI(result.message)}</strong>
                                    {!result.ok && result.code === 'LOCATION_TOO_FAR' && result.distanceMeters !== null && result.distanceMeters !== undefined && (
                                        <small className="attendance-result-distance-err">
                                            {tUI('Distance')}: {formatDistanceMeters(result.distanceMeters)} · {tUI('Allowed')}: {formatDistanceMeters(result.radiusMeters || locationConfig.radiusMeters)}
                                        </small>
                                    )}
                                    {result.record && (
                                        <>
                                            <div className="attendance-result-person">
                                                <StaffAvatar
                                                    name={result.record.staffName}
                                                    photoUrl={result.record.staffPhotoUrl || result.record.photoUrl}
                                                    size={40}
                                                />
                                                <div className="attendance-result-name">
                                                    {result.record.staffName} <span>({result.record.employeeCode})</span>
                                                </div>
                                            </div>
                                            <div className="attendance-result-meta">
                                                <span className={`staff-action-badge ${result.record.action === 'check_in' ? 'is-in' : 'is-out'}`}>
                                                    {tUI(result.record.action === 'check_in' ? 'Check In' : 'Check Out')}
                                                </span>
                                                <span className={`staff-status-badge ${attendanceStatusMeta(result.record.status).tone}`}>
                                                    {tUI(attendanceStatusMeta(result.record.status).label)}
                                                    {result.record.lateMinutes > 0 ? ` (+${result.record.lateMinutes}m)` : ''}
                                                </span>
                                                <span>{result.record.scannedAtLocal}</span>
                                                {result.record.distanceMeters !== null && result.record.distanceMeters !== undefined && (
                                                    <span className="attendance-result-dist">
                                                        <MapPin size={12} strokeWidth={2.1} aria-hidden="true" />
                                                        {formatDistanceMeters(result.record.distanceMeters)}
                                                    </span>
                                                )}
                                            </div>
                                        </>
                                    )}
                                </div>
                            </div>
                        )}

                        {scanBlockedByLocation ? (
                            <div className={`attendance-blocked-box is-${locationState === 'too_far' ? 'far' : 'warn'}`}>
                                <span className="attendance-blocked-icon" aria-hidden="true">
                                    {locationState === 'checking' ? (
                                        <RefreshCw size={32} strokeWidth={1.9} className="spin-icon" />
                                    ) : locationState === 'too_far' ? (
                                        <MapPin size={34} strokeWidth={1.85} />
                                    ) : (
                                        <AlertTriangle size={34} strokeWidth={1.85} />
                                    )}
                                </span>
                                <h2>
                                    {locationState === 'checking'
                                        ? tUI('Checking your current location...')
                                        : locationState === 'too_far'
                                            ? tUI('Location is too far')
                                            : locationState === 'unconfigured'
                                                ? tUI('GPS Not Set')
                                                : tUI('Please turn on your current location (GPS) to scan attendance.')}
                                </h2>
                                <p>
                                    {locationState === 'too_far'
                                        ? (locationCheck?.distanceMeters !== null && locationCheck?.distanceMeters !== undefined
                                            ? `${tUI('You are')} ${formatDistanceMeters(locationCheck.distanceMeters)} ${tUI('from the shop')}. ${tUI('Allowed distance is')} ${formatDistanceMeters(locationCheck.radiusMeters || locationConfig.radiusMeters)}.`
                                            : tUI('Move closer to the shop and try again.'))
                                        : locationState === 'unconfigured'
                                            ? tUI('Ask your shop admin to configure the shop location and allowed distance in Staff Management.')
                                            : locationState === 'checking'
                                                ? tUI('Verifying that you are within the allowed shop distance before unlocking the scanner.')
                                                : tUI('Scanning and QR upload are unlocked only when your device is at the shop with GPS enabled.')}
                                </p>
                                {locationState !== 'unconfigured' && (
                                    <button
                                        type="button"
                                        className="button button-primary"
                                        onClick={refreshLocation}
                                        disabled={locationState === 'checking'}
                                    >
                                        <LocateFixed size={16} strokeWidth={2} />
                                        {tUI(locationState === 'checking' ? 'Checking...' : 'Enable / Retry Location')}
                                    </button>
                                )}
                            </div>
                        ) : inputMode === 'camera' ? (
                            <div className="attendance-scanner-wrap">
                                {cameraError && (
                                    <p className="qr-scanner-error" role="alert">{tUI(cameraError)}</p>
                                )}
                                <FocusedCameraScanner
                                    scannerId={KIOSK_SCANNER_ID}
                                    tUI={tUI}
                                    modes={['qr']}
                                    defaultMode="qr"
                                    onDecode={handleCameraDecode}
                                    onCameraError={msg => setCameraError(msg || 'Unable to start the camera.')}
                                />
                                <p className="attendance-hint">
                                    {tUI('Hold your personal staff QR card in front of the camera to check in or out automatically.')}
                                </p>
                            </div>
                        ) : (
                            <div className="attendance-upload-zone">
                                <input
                                    ref={fileInputRef}
                                    id="staff-qr-upload-input"
                                    type="file"
                                    accept="image/*"
                                    className="attendance-file-input"
                                    onChange={handleUploadQrFile}
                                />
                                <span className="attendance-upload-icon" aria-hidden="true">
                                    <QrCode size={42} strokeWidth={1.6} />
                                </span>
                                <h2>{tUI('Upload your personal QR image')}</h2>
                                <p>{tUI('Choose a saved screenshot or photo of your staff attendance QR code from your phone.')}</p>
                                <button
                                    type="button"
                                    className="button button-primary attendance-upload-btn"
                                    onClick={() => fileInputRef.current?.click()}
                                    disabled={decodingFile || submitting}
                                >
                                    {decodingFile || submitting ? (
                                        <RefreshCw size={17} strokeWidth={2} className="spin-icon" />
                                    ) : (
                                        <Upload size={17} strokeWidth={2} />
                                    )}
                                    {tUI(decodingFile ? 'Reading QR...' : submitting ? 'Recording...' : 'Choose QR Image')}
                                </button>
                                <small className="attendance-privacy-note">
                                    {tUI('Your QR image is read directly on this device and never uploaded to the server.')}
                                </small>
                            </div>
                        )}

                        <div id={UPLOAD_DECODER_ID} className="attendance-hidden-decoder" aria-hidden="true" />

                        {recentScans.length > 0 && (
                            <div className="attendance-recent-box">
                                <h3>{tUI('Recent check-ins on this device')}</h3>
                                <ul>
                                    {recentScans.map(item => {
                                        const meta = attendanceStatusMeta(item.status);
                                        return (
                                            <li key={item.id}>
                                                <div>
                                                    <strong>{item.staffName}</strong>
                                                    <small>{item.employeeCode} · {item.scannedAtLocal}</small>
                                                </div>
                                                <div className="attendance-recent-badges">
                                                    <span className={`staff-action-badge ${item.action === 'check_in' ? 'is-in' : 'is-out'}`}>
                                                        {tUI(item.action === 'check_in' ? 'In' : 'Out')}
                                                    </span>
                                                    <span className={`staff-status-badge ${meta.tone}`}>
                                                        {tUI(meta.label)}
                                                    </span>
                                                </div>
                                            </li>
                                        );
                                    })}
                                </ul>
                            </div>
                        )}
                    </>
                )}
            </section>
        </main>
    );
}
