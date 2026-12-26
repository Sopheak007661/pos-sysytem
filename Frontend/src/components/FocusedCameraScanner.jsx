import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Flashlight, FlashlightOff, RefreshCw, RotateCw, ScanBarcode, ScanLine, QrCode, ZoomIn } from 'lucide-react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';

const BARCODE_ONLY_FORMATS = [
    Html5QrcodeSupportedFormats.EAN_13,
    Html5QrcodeSupportedFormats.UPC_A
];

const POS_BARCODE_FORMATS = [
    Html5QrcodeSupportedFormats.EAN_13,
    Html5QrcodeSupportedFormats.EAN_8,
    Html5QrcodeSupportedFormats.UPC_A,
    Html5QrcodeSupportedFormats.UPC_E,
    Html5QrcodeSupportedFormats.CODE_128
];

const POS_AUTO_FORMATS = [
    Html5QrcodeSupportedFormats.QR_CODE,
    ...POS_BARCODE_FORMATS
];

const QR_ONLY_FORMATS = [
    Html5QrcodeSupportedFormats.QR_CODE
];

const NATIVE_FORMAT_MAP = new Map([
    [Html5QrcodeSupportedFormats.QR_CODE, 'qr_code'],
    [Html5QrcodeSupportedFormats.EAN_13, 'ean_13'],
    [Html5QrcodeSupportedFormats.EAN_8, 'ean_8'],
    [Html5QrcodeSupportedFormats.UPC_A, 'upc_a'],
    [Html5QrcodeSupportedFormats.UPC_E, 'upc_e'],
    [Html5QrcodeSupportedFormats.CODE_128, 'code_128']
]);

const MODE_LABELS = {
    auto: 'Auto',
    horizontal: 'Horizontal',
    vertical: 'Vertical',
    qr: 'QR'
};

const MODE_ICONS = {
    auto: ScanLine,
    horizontal: ScanBarcode,
    vertical: RotateCw,
    qr: QrCode
};

function getFormatsForMode(mode, barcodeFormatsOnly) {
    if (mode === 'qr') return QR_ONLY_FORMATS;
    if (barcodeFormatsOnly) return BARCODE_ONLY_FORMATS;
    if (mode === 'horizontal' || mode === 'vertical') return POS_BARCODE_FORMATS;
    return POS_AUTO_FORMATS;
}

function getFormatsKey(formats) {
    return formats.join(',');
}

function pickDefaultCameraId(cameras) {
    if (!Array.isArray(cameras) || !cameras.length) return '';
    const rearCameras = cameras.filter(cam => /back|rear|environment/i.test(cam.label || ''));
    if (rearCameras.length) {
        const mainRear = rearCameras.find(cam => !/ultra|wide|macro|tele|depth|0\.5x/i.test(cam.label || ''));
        return (mainRear || rearCameras[0]).id;
    }
    return cameras[0].id;
}

async function listVideoCameras() {
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.enumerateDevices !== 'function') {
        return [];
    }
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices
        .filter(device => device.kind === 'videoinput' && device.deviceId)
        .map((device, index) => ({
            id: device.deviceId,
            label: device.label || `Camera ${index + 1}`
        }));
}

function pickCenteredBarcode(results, canvasWidth, canvasHeight) {
    if (!Array.isArray(results) || !results.length) return null;
    if (results.length === 1) return results[0];

    const cx = canvasWidth / 2;
    const cy = canvasHeight / 2;
    let best = results[0];
    let bestDist = Infinity;

    for (const item of results) {
        const box = item.boundingBox;
        if (!box) continue;
        const ix = box.x + box.width / 2;
        const iy = box.y + box.height / 2;
        const dist = (ix - cx) ** 2 + (iy - cy) ** 2;
        if (dist < bestDist) {
            bestDist = dist;
            best = item;
        }
    }
    return best;
}

function canvasToFile(canvas, quality = 0.92) {
    return new Promise(resolve => {
        canvas.toBlob(blob => {
            if (!blob) {
                resolve(null);
                return;
            }
            resolve(new File([blob], 'scan-crop.jpg', { type: 'image/jpeg' }));
        }, 'image/jpeg', quality);
    });
}

function drawCroppedRegion(videoEl, boxEl, targetCanvas, rotate90 = false) {
    const vw = videoEl.videoWidth;
    const vh = videoEl.videoHeight;
    if (!vw || !vh) return false;

    const videoRect = videoEl.getBoundingClientRect();
    const boxRect = boxEl.getBoundingClientRect();
    if (!videoRect.width || !videoRect.height || !boxRect.width || !boxRect.height) return false;

    // Exact object-fit: cover mapping from visible scan box to native video sensor pixels
    const videoAspect = vw / vh;
    const viewAspect = videoRect.width / videoRect.height;
    let renderedW;
    let renderedH;
    let offsetX;
    let offsetY;

    if (videoAspect > viewAspect) {
        renderedH = videoRect.height;
        renderedW = renderedH * videoAspect;
        offsetX = (renderedW - videoRect.width) / 2;
        offsetY = 0;
    } else {
        renderedW = videoRect.width;
        renderedH = renderedW / videoAspect;
        offsetX = 0;
        offsetY = (renderedH - videoRect.height) / 2;
    }

    const scaleX = vw / renderedW;
    const scaleY = vh / renderedH;
    const rawSx = (boxRect.left - videoRect.left + offsetX) * scaleX;
    const rawSy = (boxRect.top - videoRect.top + offsetY) * scaleY;
    const rawSw = boxRect.width * scaleX;
    const rawSh = boxRect.height * scaleY;

    const sx = Math.max(0, rawSx);
    const sy = Math.max(0, rawSy);
    const sw = Math.min(vw - sx, rawSw - (sx - rawSx));
    const sh = Math.min(vh - sy, rawSh - (sy - rawSy));
    if (sw < 24 || sh < 24) return false;

    // Keep native sensor detail sharp while capping size for fast mobile decoding
    const maxEdge = 960;
    const resizeRatio = Math.min(1, maxEdge / Math.max(sw, sh));
    const drawW = Math.max(32, Math.round(sw * resizeRatio));
    const drawH = Math.max(32, Math.round(sh * resizeRatio));

    // White quiet zone helps EAN-13/UPC-A decode even when dark shapes touch the bars
    const pad = 20;
    const outW = (rotate90 ? drawH : drawW) + pad * 2;
    const outH = (rotate90 ? drawW : drawH) + pad * 2;

    targetCanvas.width = outW;
    targetCanvas.height = outH;
    const ctx = targetCanvas.getContext('2d', { willReadFrequently: false });
    if (!ctx) return false;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, outW, outH);
    ctx.save();
    if (rotate90) {
        ctx.translate(outW / 2, outH / 2);
        ctx.rotate(Math.PI / 2);
        ctx.drawImage(videoEl, sx, sy, sw, sh, -drawW / 2, -drawH / 2, drawW, drawH);
    } else {
        ctx.drawImage(videoEl, sx, sy, sw, sh, pad, pad, drawW, drawH);
    }
    ctx.restore();
    return true;
}

export default function FocusedCameraScanner({
    scannerId,
    tUI,
    modes = ['auto', 'horizontal', 'vertical', 'qr'],
    defaultMode = 'auto',
    barcodeFormatsOnly = false,
    onDecode,
    onCameraError
}) {
    const validDefault = modes.includes(defaultMode) ? defaultMode : modes[0];
    const [scanMode, setScanMode] = useState(validDefault);
    const [cameras, setCameras] = useState([]);
    const [requestedCameraId, setRequestedCameraId] = useState('');
    const [activeCameraId, setActiveCameraId] = useState('');
    const [restartCount, setRestartCount] = useState(0);
    const [cameraReady, setCameraReady] = useState(false);
    const [cameraError, setCameraError] = useState('');
    const [torchSupported, setTorchSupported] = useState(false);
    const [torchOn, setTorchOn] = useState(false);
    const [zoomRange, setZoomRange] = useState(null);
    const [zoomValue, setZoomValue] = useState(1);
    const [detectPulse, setDetectPulse] = useState(false);
    const [focusPulse, setFocusPulse] = useState(false);

    const videoRef = useRef(null);
    const scanBoxRef = useRef(null);
    const streamRef = useRef(null);
    const trackRef = useRef(null);
    const cropCanvasRef = useRef(null);
    const decoderRef = useRef({ key: '', instance: null });
    const nativeDetectorRef = useRef({ key: '', supported: null, detector: null });
    const supportedNativeFormatsRef = useRef(null);
    const scanModeRef = useRef(scanMode);
    const onDecodeRef = useRef(onDecode);
    const onCameraErrorRef = useRef(onCameraError);
    const pulseTimerRef = useRef(null);
    const focusTimerRef = useRef(null);
    const lastRotateFlipRef = useRef(0);

    const decoderElementId = `${scannerId}-decoder`;
    const activeFormats = useMemo(
        () => getFormatsForMode(scanMode, barcodeFormatsOnly),
        [scanMode, barcodeFormatsOnly]
    );
    const activeFormatsKey = useMemo(() => getFormatsKey(activeFormats), [activeFormats]);

    useEffect(() => {
        scanModeRef.current = scanMode;
    }, [scanMode]);

    useEffect(() => {
        onDecodeRef.current = onDecode;
    }, [onDecode]);

    useEffect(() => {
        onCameraErrorRef.current = onCameraError;
    }, [onCameraError]);

    useEffect(() => () => {
        if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
        if (focusTimerRef.current !== null) window.clearTimeout(focusTimerRef.current);
    }, []);

    const stopStream = useCallback(() => {
        const stream = streamRef.current;
        if (stream) {
            stream.getTracks().forEach(track => {
                try {
                    track.stop();
                } catch {
                    // Ignore already-stopped track errors
                }
            });
        }
        streamRef.current = null;
        trackRef.current = null;
        if (videoRef.current) {
            try {
                videoRef.current.srcObject = null;
            } catch {
                // Ignore detach errors
            }
        }
        setCameraReady(false);
        setTorchOn(false);
    }, []);

    const getDecoderInstance = useCallback(() => {
        if (decoderRef.current.key === activeFormatsKey && decoderRef.current.instance) {
            return decoderRef.current.instance;
        }
        try {
            if (decoderRef.current.instance) {
                decoderRef.current.instance.clear();
            }
        } catch {
            // Ignore cleanup errors
        }
        const instance = new Html5Qrcode(decoderElementId, {
            formatsToSupport: activeFormats,
            useBarCodeDetectorIfSupported: false,
            verbose: false
        });
        decoderRef.current = { key: activeFormatsKey, instance };
        return instance;
    }, [activeFormats, activeFormatsKey, decoderElementId]);

    const getNativeDetector = useCallback(async () => {
        if (typeof window === 'undefined' || !('BarcodeDetector' in window)) return null;
        if (nativeDetectorRef.current.key === activeFormatsKey) {
            return nativeDetectorRef.current.detector;
        }
        try {
            if (supportedNativeFormatsRef.current === null) {
                supportedNativeFormatsRef.current = typeof window.BarcodeDetector.getSupportedFormats === 'function'
                    ? await window.BarcodeDetector.getSupportedFormats()
                    : [];
            }
            const supportedSet = new Set(supportedNativeFormatsRef.current || []);
            const requested = activeFormats
                .map(fmt => NATIVE_FORMAT_MAP.get(fmt))
                .filter(name => name && supportedSet.has(name));

            if (!requested.length) {
                nativeDetectorRef.current = { key: activeFormatsKey, detector: null };
                return null;
            }
            const detector = new window.BarcodeDetector({ formats: requested });
            nativeDetectorRef.current = { key: activeFormatsKey, detector };
            return detector;
        } catch {
            nativeDetectorRef.current = { key: activeFormatsKey, detector: null };
            return null;
        }
    }, [activeFormats, activeFormatsKey]);

    // Start / switch camera stream (never calls Html5Qrcode.getCameras() which kills iOS Safari rear streams)
    useEffect(() => {
        let cancelled = false;

        async function startCamera() {
            setCameraError('');
            setCameraReady(false);
            stopStream();

            if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
                const msg = 'Camera access requires HTTPS or localhost.';
                setCameraError(msg);
                if (onCameraErrorRef.current) onCameraErrorRef.current(msg);
                return;
            }

            try {
                const baseVideo = {
                    width: { ideal: 1920 },
                    height: { ideal: 1080 }
                };

                const videoConstraints = requestedCameraId
                    ? { ...baseVideo, deviceId: { exact: requestedCameraId } }
                    : { ...baseVideo, facingMode: { ideal: 'environment' } };

                let stream;
                try {
                    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: videoConstraints });
                } catch {
                    try {
                        stream = await navigator.mediaDevices.getUserMedia({
                            audio: false,
                            video: requestedCameraId
                                ? { deviceId: { exact: requestedCameraId } }
                                : { facingMode: { ideal: 'environment' } }
                        });
                    } catch {
                        stream = await navigator.mediaDevices.getUserMedia({
                            audio: false,
                            video: true
                        });
                    }
                }

                if (cancelled) {
                    stream.getTracks().forEach(track => track.stop());
                    return;
                }

                streamRef.current = stream;
                const videoEl = videoRef.current;
                if (videoEl) {
                    // Explicit iOS Safari inline playback attributes prevent black screen / fullscreen jump
                    videoEl.setAttribute('playsinline', 'true');
                    videoEl.setAttribute('webkit-playsinline', 'true');
                    videoEl.muted = true;
                    videoEl.autoplay = true;
                    videoEl.srcObject = stream;

                    await new Promise(resolve => {
                        if (videoEl.readyState >= 1 && videoEl.videoWidth > 0) {
                            resolve();
                            return;
                        }
                        const timer = window.setTimeout(resolve, 1500);
                        const done = () => {
                            window.clearTimeout(timer);
                            videoEl.removeEventListener('loadedmetadata', done);
                            videoEl.removeEventListener('canplay', done);
                            resolve();
                        };
                        videoEl.addEventListener('loadedmetadata', done, { once: true });
                        videoEl.addEventListener('canplay', done, { once: true });
                    });

                    if (cancelled) {
                        stream.getTracks().forEach(track => track.stop());
                        return;
                    }

                    await videoEl.play().catch(() => {});
                }

                const track = stream.getVideoTracks()[0] || null;
                trackRef.current = track;

                if (track) {
                    track.addEventListener('ended', () => {
                        if (!cancelled) {
                            setCameraReady(false);
                            setCameraError('Camera stopped. Tap reload to try again.');
                        }
                    }, { once: true });
                }

                // Read capabilities safely without stalling initial video frames
                if (track && typeof track.getCapabilities === 'function') {
                    const caps = track.getCapabilities() || {};
                    setTorchSupported(Boolean(caps.torch));
                    if (caps.zoom && typeof caps.zoom.min === 'number' && typeof caps.zoom.max === 'number' && caps.zoom.max > caps.zoom.min) {
                        const step = caps.zoom.step && caps.zoom.step > 0 ? caps.zoom.step : 0.1;
                        const currentSettings = typeof track.getSettings === 'function' ? track.getSettings() : {};
                        const initialZoom = typeof currentSettings.zoom === 'number' ? currentSettings.zoom : caps.zoom.min;
                        setZoomRange({ min: caps.zoom.min, max: Math.min(caps.zoom.max, 4), step });
                        setZoomValue(initialZoom);
                    } else {
                        setZoomRange(null);
                        setZoomValue(1);
                    }

                    if (typeof track.applyConstraints === 'function' && Array.isArray(caps.focusMode) && caps.focusMode.includes('continuous')) {
                        window.setTimeout(() => {
                            if (!cancelled && trackRef.current === track && track.readyState === 'live') {
                                track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
                            }
                        }, 350);
                    }
                } else {
                    setTorchSupported(false);
                    setZoomRange(null);
                }

                // Use enumerateDevices() directly so we NEVER open a second conflicting camera stream
                try {
                    const list = await listVideoCameras();
                    if (!cancelled && list.length) {
                        setCameras(list);
                        const currentDeviceId = track && typeof track.getSettings === 'function'
                            ? (track.getSettings().deviceId || '')
                            : '';
                        if (currentDeviceId) {
                            setActiveCameraId(currentDeviceId);
                        } else {
                            setActiveCameraId(pickDefaultCameraId(list));
                        }
                    }
                } catch {
                    // Camera list is optional
                }

                if (!cancelled) setCameraReady(true);
            } catch (err) {
                if (cancelled) return;
                const msg = err?.message || 'Unable to start the camera scanner.';
                setCameraError(msg);
                if (onCameraErrorRef.current) onCameraErrorRef.current(msg);
            }
        }

        startCamera();

        return () => {
            cancelled = true;
            stopStream();
        };
    }, [requestedCameraId, restartCount, stopStream]);

    // Cleanup hidden decoder on unmount
    useEffect(() => () => {
        try {
            if (decoderRef.current.instance) {
                decoderRef.current.instance.clear();
                decoderRef.current.instance = null;
            }
        } catch {
            // Ignore cleanup errors
        }
    }, []);

    // Strictly cropped scan loop (ONLY pixels inside the visible scan box are ever decoded)
    useEffect(() => {
        if (!cameraReady) return undefined;
        if (!cropCanvasRef.current) {
            cropCanvasRef.current = document.createElement('canvas');
        }

        let cancelled = false;
        let timerId = null;

        const scheduleNext = delayMs => {
            if (!cancelled) {
                timerId = window.setTimeout(runScanTick, delayMs);
            }
        };

        const emitDecoded = text => {
            const value = String(text || '').trim();
            if (!value || cancelled) return false;
            setDetectPulse(true);
            if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
            pulseTimerRef.current = window.setTimeout(() => setDetectPulse(false), 380);
            if (onDecodeRef.current) {
                onDecodeRef.current(value);
            }
            return true;
        };

        const tryDecodeCanvas = async (canvas, nativeDetector, zxingDecoder) => {
            if (nativeDetector) {
                try {
                    const results = await nativeDetector.detect(canvas);
                    const hit = pickCenteredBarcode(results, canvas.width, canvas.height);
                    if (hit?.rawValue) return hit.rawValue;
                } catch {
                    // Fall through to ZXing fallback
                }
            }
            const file = await canvasToFile(canvas, 0.92);
            if (!file || cancelled) return '';
            try {
                const decoded = await zxingDecoder.scanFileV2(file, false);
                return decoded?.decodedText || '';
            } catch {
                return '';
            }
        };

        const runScanTick = async () => {
            if (cancelled) return;
            const videoEl = videoRef.current;
            const boxEl = scanBoxRef.current;
            if (!videoEl || !boxEl || videoEl.readyState < 2 || !videoEl.videoWidth) {
                scheduleNext(120);
                return;
            }

            const mode = scanModeRef.current;
            const canvas = cropCanvasRef.current;
            const nativeDetector = await getNativeDetector();
            const zxingDecoder = getDecoderInstance();
            if (cancelled) return;

            // Vertical mode rotates the cropped strip 90° so 1D decoders read vertical book/box barcodes cleanly.
            // In horizontal / auto mode, occasionally check a 90°-rotated crop so sideways barcodes still catch automatically.
            let rotate90 = mode === 'vertical';
            if (!rotate90 && (mode === 'horizontal' || mode === 'auto')) {
                lastRotateFlipRef.current = (lastRotateFlipRef.current + 1) % 3;
                if (lastRotateFlipRef.current === 2) rotate90 = true;
            }

            const cropped = drawCroppedRegion(videoEl, boxEl, canvas, rotate90);
            if (cropped) {
                const hit = await tryDecodeCanvas(canvas, nativeDetector, zxingDecoder);
                if (hit && !cancelled) {
                    emitDecoded(hit);
                    scheduleNext(450);
                    return;
                }
            }

            scheduleNext(95);
        };

        scheduleNext(160);

        return () => {
            cancelled = true;
            if (timerId !== null) window.clearTimeout(timerId);
        };
    }, [cameraReady, activeFormatsKey, getDecoderInstance, getNativeDetector]);

    const handleCameraChange = event => {
        const nextId = event.target.value;
        if (!nextId || nextId === activeCameraId) return;
        setActiveCameraId(nextId);
        setRequestedCameraId(nextId);
    };

    const handleRestartCamera = () => {
        setRestartCount(count => count + 1);
    };

    const handleToggleTorch = async () => {
        const track = trackRef.current;
        if (!track || !torchSupported || typeof track.applyConstraints !== 'function') return;
        const next = !torchOn;
        try {
            await track.applyConstraints({ advanced: [{ torch: next }] });
            setTorchOn(next);
        } catch {
            setTorchSupported(false);
            setTorchOn(false);
        }
    };

    const handleZoomChange = event => {
        const nextZoom = Number(event.target.value);
        setZoomValue(nextZoom);
        const track = trackRef.current;
        if (!track || typeof track.applyConstraints !== 'function') return;
        track.applyConstraints({ advanced: [{ zoom: nextZoom }] }).catch(() => {});
    };

    const handleRefocus = () => {
        const track = trackRef.current;
        setFocusPulse(true);
        if (focusTimerRef.current !== null) window.clearTimeout(focusTimerRef.current);
        focusTimerRef.current = window.setTimeout(() => setFocusPulse(false), 450);
        if (!track || typeof track.getCapabilities !== 'function' || typeof track.applyConstraints !== 'function') return;
        const caps = track.getCapabilities() || {};
        if (Array.isArray(caps.focusMode)) {
            const preferred = caps.focusMode.includes('continuous') ? 'continuous' : caps.focusMode[0];
            if (preferred) {
                track.applyConstraints({ advanced: [{ focusMode: preferred }] }).catch(() => {});
            }
        }
    };

    return (
        <div className="focused-scanner">
            {modes.length > 1 && (
                <div className="scanner-mode-switch" role="tablist" aria-label={tUI('Scan mode')}>
                    {modes.map(mode => {
                        const Icon = MODE_ICONS[mode] || ScanLine;
                        const active = scanMode === mode;
                        return (
                            <button
                                key={mode}
                                type="button"
                                role="tab"
                                aria-selected={active}
                                className={`scanner-mode-pill${active ? ' is-active' : ''}`}
                                onClick={() => setScanMode(mode)}
                            >
                                <Icon size={15} strokeWidth={2} aria-hidden="true" />
                                <span>{tUI(MODE_LABELS[mode] || mode)}</span>
                            </button>
                        );
                    })}
                </div>
            )}

            {cameraError && <p className="qr-scanner-error" role="alert">{tUI(cameraError)}</p>}

            <div className="scanner-viewport" onClick={handleRefocus} role="presentation">
                <video ref={videoRef} playsInline muted autoPlay className="scanner-video" />
                <div className="scanner-overlay" aria-hidden="true">
                    <div
                        ref={scanBoxRef}
                        className={`scanner-frame-box is-${scanMode}${detectPulse ? ' is-detected' : ''}${focusPulse ? ' is-focusing' : ''}`}
                    >
                        <span className="scanner-corner tl" />
                        <span className="scanner-corner tr" />
                        <span className="scanner-corner bl" />
                        <span className="scanner-corner br" />
                        <span className={`scanner-laser is-${scanMode}`} />
                    </div>
                </div>
                {!cameraReady && !cameraError && (
                    <div className="scanner-loading">{tUI('Starting camera...')}</div>
                )}
            </div>

            <p className="scanner-box-hint">
                {scanMode === 'vertical'
                    ? tUI('Line up the vertical barcode inside the tall box.')
                    : scanMode === 'qr'
                        ? tUI('Center only the QR code inside the square box.')
                        : tUI('Put only the barcode inside the box.')}
            </p>

            <div className="scanner-controls">
                <div className="scanner-control-row">
                    {cameras.length > 1 && (
                        <label className="scanner-camera-select">
                            <Camera size={15} strokeWidth={1.9} aria-hidden="true" />
                            <select value={activeCameraId} onChange={handleCameraChange} aria-label={tUI('Select camera')}>
                                {cameras.map((cam, index) => (
                                    <option key={cam.id} value={cam.id}>
                                        {cam.label || `${tUI('Camera')} ${index + 1}`}
                                    </option>
                                ))}
                            </select>
                        </label>
                    )}
                    {torchSupported && (
                        <button
                            type="button"
                            className={`scanner-torch-button${torchOn ? ' is-on' : ''}`}
                            onClick={handleToggleTorch}
                            aria-pressed={torchOn}
                        >
                            {torchOn ? <FlashlightOff size={15} strokeWidth={2} aria-hidden="true" /> : <Flashlight size={15} strokeWidth={2} aria-hidden="true" />}
                            <span>{tUI(torchOn ? 'Flash Off' : 'Flash')}</span>
                        </button>
                    )}
                    <button
                        type="button"
                        className="scanner-reload-button"
                        onClick={handleRestartCamera}
                        aria-label={tUI('Reload camera')}
                        title={tUI('Reload camera')}
                    >
                        <RefreshCw size={15} strokeWidth={2} aria-hidden="true" />
                    </button>
                </div>
                {zoomRange && (
                    <label className="scanner-zoom-row">
                        <ZoomIn size={15} strokeWidth={1.9} aria-hidden="true" />
                        <span>{tUI('Zoom')}</span>
                        <input
                            type="range"
                            min={zoomRange.min}
                            max={zoomRange.max}
                            step={zoomRange.step}
                            value={zoomValue}
                            onChange={handleZoomChange}
                        />
                        <strong>{zoomValue.toFixed(1)}×</strong>
                    </label>
                )}
            </div>

            <div id={decoderElementId} className="scanner-hidden-decoder" aria-hidden="true" />
        </div>
    );
}
