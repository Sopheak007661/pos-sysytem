import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
    AlertTriangle,
    Camera,
    CheckCircle2,
    Clock,
    LogIn,
    LogOut,
    QrCode,
    RefreshCw,
    Upload,
    UserCheck
} from 'lucide-react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { api, assetUrl } from '../services/api';
import { playLoyaltyVerifySound, playScanErrorSound, unlockAudio } from '../utils/sound';
import FocusedCameraScanner from './FocusedCameraScanner';
import { LanguageSwitch, ThemeSwitch } from './common';
import { attendanceStatusMeta, parseStaffQrValue } from '../utils/staffAttendanceUtils';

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

    const fileInputRef = useRef(null);
    const uploadDecoderRef = useRef(null);
    const lastScanRef = useRef({ token: '', at: 0 });
    const submittingRef = useRef(false);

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
            const res = await api.post(`/attendance/${encodeURIComponent(slug)}/scan`, {
                qrToken: token,
                method,
                action: actionMode
            });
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
            setResult({
                ok: false,
                code: err?.code || null,
                message: err?.message || 'Could not verify this QR code.'
            });
        } finally {
            submittingRef.current = false;
            setSubmitting(false);
        }
    }, [slug, actionMode]);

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
                                    {result.record && (
                                        <>
                                            <div className="attendance-result-name">
                                                {result.record.staffName} <span>({result.record.employeeCode})</span>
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
                                            </div>
                                        </>
                                    )}
                                </div>
                            </div>
                        )}

                        {inputMode === 'camera' ? (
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
