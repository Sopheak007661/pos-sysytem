import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Flashlight, FlashlightOff, Focus, RefreshCw, RotateCw, ScanBarcode, ScanLine, QrCode, ZoomIn } from 'lucide-react';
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

function computeCoverMapping(videoEl, viewportEl) {
    const vw = videoEl.videoWidth;
    const vh = videoEl.videoHeight;
    if (!vw || !vh) return null;
    const viewW = viewportEl.clientWidth;
    const viewH = viewportEl.clientHeight;
    if (!viewW || !viewH) return null;

    const videoAspect = vw / vh;
    const viewAspect = viewW / viewH;
    let renderedW;
    let renderedH;
    let offsetX;
    let offsetY;

    if (videoAspect > viewAspect) {
        renderedH = viewH;
        renderedW = renderedH * videoAspect;
        offsetX = (renderedW - viewW) / 2;
        offsetY = 0;
    } else {
        renderedW = viewW;
        renderedH = renderedW / videoAspect;
        offsetX = 0;
        offsetY = (renderedH - viewH) / 2;
    }

    return {
        vw,
        vh,
        viewW,
        viewH,
        renderedW,
        renderedH,
        offsetX,
        offsetY,
        scaleX: renderedW / vw,
        scaleY: renderedH / vh
    };
}

function videoRectToViewportPct(rect, mapping) {
    if (!rect || !mapping) return null;
    const leftPx = rect.x * mapping.scaleX - mapping.offsetX;
    const topPx = rect.y * mapping.scaleY - mapping.offsetY;
    const widthPx = rect.width * mapping.scaleX;
    const heightPx = rect.height * mapping.scaleY;

    const clampedLeft = Math.max(0, Math.min(mapping.viewW - 12, leftPx));
    const clampedTop = Math.max(0, Math.min(mapping.viewH - 12, topPx));
    const clampedRight = Math.max(clampedLeft + 12, Math.min(mapping.viewW, leftPx + widthPx));
    const clampedBottom = Math.max(clampedTop + 12, Math.min(mapping.viewH, topPx + heightPx));

    return {
        leftPct: (clampedLeft / mapping.viewW) * 100,
        topPct: (clampedTop / mapping.viewH) * 100,
        widthPct: ((clampedRight - clampedLeft) / mapping.viewW) * 100,
        heightPct: ((clampedBottom - clampedTop) / mapping.viewH) * 100,
        centerXPct: (((clampedLeft + clampedRight) / 2) / mapping.viewW) * 100,
        centerYPct: (((clampedTop + clampedBottom) / 2) / mapping.viewH) * 100,
        fracW: (clampedRight - clampedLeft) / mapping.viewW,
        fracH: (clampedBottom - clampedTop) / mapping.viewH
    };
}

function getBoxRectInVideoCoords(videoEl, viewportEl, boxEl) {
    const mapping = computeCoverMapping(videoEl, viewportEl);
    if (!mapping || !boxEl) return null;

    const viewW = mapping.viewW;
    const viewH = mapping.viewH;
    const boxW = boxEl.offsetWidth || viewW * 0.72;
    const boxH = boxEl.offsetHeight || viewH * 0.36;
    const boxLeft = (viewW - boxW) / 2;
    const boxTop = (viewH - boxH) / 2;

    const invX = 1 / mapping.scaleX;
    const invY = 1 / mapping.scaleY;
    const sx = Math.max(0, (boxLeft + mapping.offsetX) * invX);
    const sy = Math.max(0, (boxTop + mapping.offsetY) * invY);
    const sw = Math.min(mapping.vw - sx, boxW * invX);
    const sh = Math.min(mapping.vh - sy, boxH * invY);
    if (sw < 24 || sh < 24) return null;
    return { x: sx, y: sy, width: sw, height: sh };
}

function pickBestNativeResult(results, vw, vh) {
    if (!Array.isArray(results) || !results.length) return null;
    if (results.length === 1) return results[0];

    const cx = vw / 2;
    const cy = vh / 2;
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

/**
 * Fast (< 2ms) pure-JS gradient detector to spot 1D barcodes & QR codes anywhere in the frame
 * on browsers without native BarcodeDetector (Desktop Chrome, Firefox, older iOS Safari).
 */
function detectCodeCluster(videoEl, probeCanvas, mode) {
    const vw = videoEl.videoWidth;
    const vh = videoEl.videoHeight;
    if (!vw || !vh) return null;

    const pw = 256;
    const ph = Math.max(96, Math.round((vh / vw) * pw));
    if (probeCanvas.width !== pw || probeCanvas.height !== ph) {
        probeCanvas.width = pw;
        probeCanvas.height = ph;
    }

    const ctx = probeCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(videoEl, 0, 0, pw, ph);

    const img = ctx.getImageData(0, 0, pw, ph).data;
    const gray = new Uint8Array(pw * ph);
    for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
        gray[i] = (img[p] * 77 + img[p + 1] * 150 + img[p + 2] * 29) >> 8;
    }

    const cell = 16;
    const cols = Math.floor(pw / cell);
    const rows = Math.floor(ph / cell);
    if (cols < 4 || rows < 3) return null;

    const cellHScore = new Float32Array(cols * rows);
    const cellVScore = new Float32Array(cols * rows);
    const cellQScore = new Float32Array(cols * rows);

    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const x0 = c * cell;
            const y0 = r * cell;
            let sumGx = 0;
            let sumGy = 0;
            let minL = 255;
            let maxL = 0;
            let samples = 0;

            for (let y = y0 + 1; y < y0 + cell - 1; y += 2) {
                const rowOff = y * pw;
                for (let x = x0 + 1; x < x0 + cell - 1; x += 2) {
                    const idx = rowOff + x;
                    const l = gray[idx];
                    if (l < minL) minL = l;
                    if (l > maxL) maxL = l;
                    sumGx += Math.abs(gray[idx + 1] - gray[idx - 1]);
                    sumGy += Math.abs(gray[idx + pw] - gray[idx - pw]);
                    samples++;
                }
            }

            const contrast = maxL - minL;
            if (contrast < 56 || samples === 0) continue;

            const meanGx = sumGx / samples;
            const meanGy = sumGy / samples;
            const ci = r * cols + c;

            if (meanGx > 22 && meanGx / (meanGy + 8) > 1.75) {
                cellHScore[ci] = meanGx * (meanGx / (meanGy + 10));
            }
            if (meanGy > 22 && meanGy / (meanGx + 8) > 1.75) {
                cellVScore[ci] = meanGy * (meanGy / (meanGx + 10));
            }
            if (meanGx > 26 && meanGy > 26) {
                const ratio = meanGx / (meanGy + 1);
                if (ratio >= 0.45 && ratio <= 2.2) {
                    cellQScore[ci] = (meanGx + meanGy) * 0.65;
                }
            }
        }
    }

    const extractBest = (scores, orientation) => {
        const visited = new Uint8Array(cols * rows);
        let best = null;
        const centerCol = (cols - 1) / 2;
        const centerRow = (rows - 1) / 2;

        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                const start = r * cols + c;
                if (visited[start] || scores[start] <= 0) continue;

                const queue = [start];
                visited[start] = 1;
                let minC = c;
                let maxC = c;
                let minR = r;
                let maxR = r;
                let count = 0;
                let energy = 0;

                while (queue.length) {
                    const cur = queue.pop();
                    const cr = Math.floor(cur / cols);
                    const cc = cur % cols;
                    count++;
                    energy += scores[cur];
                    if (cc < minC) minC = cc;
                    if (cc > maxC) maxC = cc;
                    if (cr < minR) minR = cr;
                    if (cr > maxR) maxR = cr;

                    const neighbors = [
                        cr > 0 ? cur - cols : -1,
                        cr < rows - 1 ? cur + cols : -1,
                        cc > 0 ? cur - 1 : -1,
                        cc < cols - 1 ? cur + 1 : -1
                    ];
                    for (const nb of neighbors) {
                        if (nb >= 0 && !visited[nb] && scores[nb] > 0) {
                            visited[nb] = 1;
                            queue.push(nb);
                        }
                    }
                }

                const bw = maxC - minC + 1;
                const bh = maxR - minR + 1;
                const fill = count / (bw * bh);

                if (orientation === 'horizontal' && (count < 4 || bw < 3 || fill < 0.35 || bw / bh < 1.15)) continue;
                if (orientation === 'vertical' && (count < 4 || bh < 3 || fill < 0.35 || bh / bw < 1.15)) continue;
                if (orientation === 'qr' && (count < 6 || bw < 2 || bh < 2 || fill < 0.48)) continue;

                // Reject clusters that cover almost the whole cluttered room/background
                if ((bw * bh) / (cols * rows) > 0.62) continue;

                const midC = (minC + maxC) / 2;
                const midR = (minR + maxR) / 2;
                const distNorm = Math.hypot((midC - centerCol) / cols, (midR - centerRow) / rows);
                const rank = energy * (1.25 - distNorm * 0.55);

                if (!best || rank > best.rank) {
                    const padC = orientation === 'horizontal' ? 1.15 : 0.7;
                    const padR = orientation === 'vertical' ? 1.15 : 0.7;
                    const x0 = Math.max(0, (minC - padC) * cell) * (vw / pw);
                    const y0 = Math.max(0, (minR - padR) * cell) * (vh / ph);
                    const x1 = Math.min(vw, (maxC + 1 + padC) * cell) * (vw / pw);
                    const y1 = Math.min(vh, (maxR + 1 + padR) * cell) * (vh / ph);
                    best = {
                        x: x0,
                        y: y0,
                        width: x1 - x0,
                        height: y1 - y0,
                        orientation,
                        rank
                    };
                }
            }
        }
        return best;
    };

    const candidates = [];
    if (mode === 'horizontal' || mode === 'auto') {
        const h = extractBest(cellHScore, 'horizontal');
        if (h) candidates.push(h);
    }
    if (mode === 'vertical' || mode === 'auto') {
        const v = extractBest(cellVScore, 'vertical');
        if (v) candidates.push(v);
    }
    if (mode === 'qr' || mode === 'auto') {
        const q = extractBest(cellQScore, 'qr');
        if (q) candidates.push(q);
    }

    if (!candidates.length) return null;
    candidates.sort((a, b) => b.rank - a.rank);
    return candidates[0];
}

function enhanceGrayscaleContrast(ctx, width, height) {
    const img = ctx.getImageData(0, 0, width, height);
    const data = img.data;
    const hist = new Uint32Array(256);
    const total = width * height;
    const step = total > 80000 ? 2 : 1;
    let counted = 0;

    for (let i = 0; i < data.length; i += 4 * step) {
        const l = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
        hist[l]++;
        counted++;
    }

    const lowTarget = Math.floor(counted * 0.02);
    const highTarget = Math.floor(counted * 0.98);
    let acc = 0;
    let low = 0;
    let high = 255;

    for (let i = 0; i < 256; i++) {
        acc += hist[i];
        if (acc >= lowTarget) {
            low = i;
            break;
        }
    }
    acc = 0;
    for (let i = 255; i >= 0; i--) {
        acc += hist[i];
        if (counted - acc <= highTarget) {
            high = i;
            break;
        }
    }

    const span = Math.max(24, high - low);
    const scale = 255 / span;

    for (let i = 0; i < data.length; i += 4) {
        const l = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
        let v = (l - low) * scale;
        if (v < 0) v = 0;
        else if (v > 255) v = 255;
        data[i] = v;
        data[i + 1] = v;
        data[i + 2] = v;
    }

    ctx.putImageData(img, 0, 0);
}

function drawRegionToCanvas(videoEl, region, targetCanvas, rotate90 = false, enhance = false) {
    const vw = videoEl.videoWidth;
    const vh = videoEl.videoHeight;
    if (!vw || !vh || !region) return false;

    const sx = Math.max(0, region.x);
    const sy = Math.max(0, region.y);
    const sw = Math.min(vw - sx, region.width);
    const sh = Math.min(vh - sy, region.height);
    if (sw < 20 || sh < 20) return false;

    const maxEdge = 880;
    const resizeRatio = Math.min(1, maxEdge / Math.max(sw, sh));
    const drawW = Math.max(32, Math.round(sw * resizeRatio));
    const drawH = Math.max(32, Math.round(sh * resizeRatio));

    const pad = 22;
    const outW = (rotate90 ? drawH : drawW) + pad * 2;
    const outH = (rotate90 ? drawW : drawH) + pad * 2;

    targetCanvas.width = outW;
    targetCanvas.height = outH;
    const ctx = targetCanvas.getContext('2d', { willReadFrequently: enhance });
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

    if (enhance) {
        enhanceGrayscaleContrast(ctx, outW, outH);
    }
    return true;
}

function canvasToFile(canvas, quality = 0.8) {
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

function computeTargetZoom(boxPct, orientation) {
    if (!boxPct) return 1;
    const isQr = orientation === 'qr';
    const currentFrac = isQr
        ? Math.max(boxPct.fracW, boxPct.fracH)
        : Math.max(boxPct.fracW, boxPct.fracH * 0.9);
    const desiredFrac = isQr ? 0.44 : 0.62;
    if (currentFrac >= desiredFrac * 0.82) return 1;
    const rawZoom = desiredFrac / Math.max(0.14, currentFrac);
    return Math.min(2.6, Math.max(1.18, Number(rawZoom.toFixed(2))));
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
    const [autoZoomEnabled, setAutoZoomEnabled] = useState(true);
    const [zoomRange, setZoomRange] = useState(null);
    const [zoomValue, setZoomValue] = useState(1);
    const [detectPulse, setDetectPulse] = useState(false);
    const [focusPulse, setFocusPulse] = useState(false);
    const [trackedBox, setTrackedBox] = useState(null);
    const [stageZoom, setStageZoom] = useState({ scale: 1, originX: 50, originY: 50 });

    const viewportRef = useRef(null);
    const videoRef = useRef(null);
    const scanBoxRef = useRef(null);
    const streamRef = useRef(null);
    const trackRef = useRef(null);
    const zoomRangeRef = useRef(null);
    const manualZoomRef = useRef(1);
    const hwZoomAppliedRef = useRef(1);
    const lastHwZoomAtRef = useRef(0);
    const probeCanvasRef = useRef(null);
    const cropCanvasRef = useRef(null);
    const decoderRef = useRef({ key: '', instance: null });
    const nativeDetectorRef = useRef({ key: '', detector: null });
    const supportedNativeFormatsRef = useRef(null);
    const scanModeRef = useRef(scanMode);
    const autoZoomRef = useRef(autoZoomEnabled);
    const onDecodeRef = useRef(onDecode);
    const onCameraErrorRef = useRef(onCameraError);
    const pulseTimerRef = useRef(null);
    const focusTimerRef = useRef(null);
    const releaseTimerRef = useRef(null);
    const lastRotateFlipRef = useRef(0);
    const enhanceFlipRef = useRef(0);
    const lockedUntilRef = useRef(0);

    const decoderElementId = `${scannerId}-decoder`;
    const activeFormats = useMemo(
        () => getFormatsForMode(scanMode, barcodeFormatsOnly),
        [scanMode, barcodeFormatsOnly]
    );
    const activeFormatsKey = useMemo(() => getFormatsKey(activeFormats), [activeFormats]);

    useEffect(() => {
        scanModeRef.current = scanMode;
        setTrackedBox(null);
        setStageZoom({ scale: 1, originX: 50, originY: 50 });
    }, [scanMode]);

    useEffect(() => {
        autoZoomRef.current = autoZoomEnabled;
        if (!autoZoomEnabled) {
            setStageZoom({ scale: 1, originX: 50, originY: 50 });
            const track = trackRef.current;
            const range = zoomRangeRef.current;
            if (track && range && typeof track.applyConstraints === 'function') {
                const target = Math.max(range.min, Math.min(range.max, manualZoomRef.current));
                track.applyConstraints({ advanced: [{ zoom: target }] }).catch(() => {});
                hwZoomAppliedRef.current = target;
            }
        }
    }, [autoZoomEnabled]);

    useEffect(() => {
        onDecodeRef.current = onDecode;
    }, [onDecode]);

    useEffect(() => {
        onCameraErrorRef.current = onCameraError;
    }, [onCameraError]);

    useEffect(() => () => {
        if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
        if (focusTimerRef.current !== null) window.clearTimeout(focusTimerRef.current);
        if (releaseTimerRef.current !== null) window.clearTimeout(releaseTimerRef.current);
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
        zoomRangeRef.current = null;
        hwZoomAppliedRef.current = 1;
        if (videoRef.current) {
            try {
                videoRef.current.srcObject = null;
            } catch {
                // Ignore detach errors
            }
        }
        setCameraReady(false);
        setTorchOn(false);
        setTrackedBox(null);
        setStageZoom({ scale: 1, originX: 50, originY: 50 });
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

                if (track && typeof track.getCapabilities === 'function') {
                    const caps = track.getCapabilities() || {};
                    setTorchSupported(Boolean(caps.torch));
                    if (caps.zoom && typeof caps.zoom.min === 'number' && typeof caps.zoom.max === 'number' && caps.zoom.max > caps.zoom.min) {
                        const step = caps.zoom.step && caps.zoom.step > 0 ? caps.zoom.step : 0.1;
                        const currentSettings = typeof track.getSettings === 'function' ? track.getSettings() : {};
                        const initialZoom = typeof currentSettings.zoom === 'number' ? currentSettings.zoom : caps.zoom.min;
                        const range = { min: caps.zoom.min, max: Math.min(caps.zoom.max, 4), step };
                        zoomRangeRef.current = range;
                        manualZoomRef.current = initialZoom;
                        hwZoomAppliedRef.current = initialZoom;
                        setZoomRange(range);
                        setZoomValue(initialZoom);
                    } else {
                        zoomRangeRef.current = null;
                        setZoomRange(null);
                        setZoomValue(1);
                    }

                    if (typeof track.applyConstraints === 'function' && Array.isArray(caps.focusMode) && caps.focusMode.includes('continuous')) {
                        window.setTimeout(() => {
                            if (!cancelled && trackRef.current === track && track.readyState === 'live') {
                                track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
                            }
                        }, 280);
                    }
                } else {
                    setTorchSupported(false);
                    zoomRangeRef.current = null;
                    setZoomRange(null);
                }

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

    // High-speed bank-app-style auto-detect + magnetic auto-zoom scan loop
    useEffect(() => {
        if (!cameraReady) return undefined;
        if (!probeCanvasRef.current) probeCanvasRef.current = document.createElement('canvas');
        if (!cropCanvasRef.current) cropCanvasRef.current = document.createElement('canvas');

        let cancelled = false;
        let timerId = null;

        const scheduleNext = delayMs => {
            if (!cancelled) {
                timerId = window.setTimeout(runScanTick, delayMs);
            }
        };

        const scheduleRelease = (delayMs = 900) => {
            if (releaseTimerRef.current !== null) window.clearTimeout(releaseTimerRef.current);
            releaseTimerRef.current = window.setTimeout(() => {
                if (cancelled) return;
                setTrackedBox(null);
                setStageZoom({ scale: 1, originX: 50, originY: 50 });
                const track = trackRef.current;
                const range = zoomRangeRef.current;
                if (autoZoomRef.current && track && range && typeof track.applyConstraints === 'function') {
                    const backTo = Math.max(range.min, Math.min(range.max, manualZoomRef.current));
                    if (Math.abs(hwZoomAppliedRef.current - backTo) > 0.12) {
                        track.applyConstraints({ advanced: [{ zoom: backTo }] }).catch(() => {});
                        hwZoomAppliedRef.current = backTo;
                        setZoomValue(backTo);
                    }
                }
            }, delayMs);
        };

        const applyAutoZoom = (boxPct, orientation) => {
            if (!autoZoomRef.current || !boxPct) return;
            const target = computeTargetZoom(boxPct, orientation);
            if (target <= 1.08) return;

            const track = trackRef.current;
            const range = zoomRangeRef.current;
            const now = Date.now();

            if (track && range && typeof track.applyConstraints === 'function') {
                // Smoothly drive hardware camera lens zoom on phones that support it
                const desiredHw = Math.max(range.min, Math.min(range.max, manualZoomRef.current * target));
                if (now - lastHwZoomAtRef.current > 220 && desiredHw > hwZoomAppliedRef.current + 0.18) {
                    lastHwZoomAtRef.current = now;
                    const step = Math.min(desiredHw, hwZoomAppliedRef.current + 0.65);
                    track.applyConstraints({ advanced: [{ zoom: step }] }).catch(() => {});
                    hwZoomAppliedRef.current = step;
                    setZoomValue(step);
                }
                const visualRemainder = Math.min(1.6, Math.max(1, target / Math.max(1, hwZoomAppliedRef.current / Math.max(1, manualZoomRef.current))));
                setStageZoom({
                    scale: visualRemainder,
                    originX: boxPct.centerXPct,
                    originY: boxPct.centerYPct
                });
            } else {
                // Instant magnetic digital zoom centered right on the barcode (Desktop / iOS Safari)
                setStageZoom({
                    scale: Math.min(2.2, target),
                    originX: boxPct.centerXPct,
                    originY: boxPct.centerYPct
                });
            }
        };

        const lockOnBox = (rect, videoEl, orientation = 'auto', isConfirmed = false) => {
            const viewportEl = viewportRef.current;
            if (!viewportEl || !rect) return null;
            const mapping = computeCoverMapping(videoEl, viewportEl);
            const pct = videoRectToViewportPct(rect, mapping);
            if (!pct) return null;
            setTrackedBox({ ...pct, orientation, confirmed: isConfirmed });
            applyAutoZoom(pct, orientation);
            scheduleRelease(isConfirmed ? 650 : 820);
            return pct;
        };

        const emitDecoded = (text, rect, videoEl, orientation = 'auto') => {
            const value = String(text || '').trim();
            if (!value || cancelled) return false;
            lockedUntilRef.current = Date.now() + 340;
            if (rect) {
                lockOnBox(rect, videoEl, orientation, true);
            }
            setDetectPulse(true);
            if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
            pulseTimerRef.current = window.setTimeout(() => setDetectPulse(false), 380);
            if (onDecodeRef.current) {
                onDecodeRef.current(value);
            }
            return true;
        };

        const tryZxingOnRegion = async (videoEl, region, zxingDecoder, rotate90, enhance) => {
            const canvas = cropCanvasRef.current;
            const ok = drawRegionToCanvas(videoEl, region, canvas, rotate90, enhance);
            if (!ok) return '';
            const file = await canvasToFile(canvas, 0.78);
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
            const viewportEl = viewportRef.current;
            const boxEl = scanBoxRef.current;

            if (!videoEl || !viewportEl || videoEl.readyState < 2 || !videoEl.videoWidth) {
                scheduleNext(90);
                return;
            }

            // Brief visual hold right after catching a code so user sees the lock-on flash cleanly
            if (Date.now() < lockedUntilRef.current) {
                scheduleNext(60);
                return;
            }

            const mode = scanModeRef.current;
            const nativeDetector = await getNativeDetector();
            if (cancelled) return;

            // STAGE 1: Ultra-fast native BarcodeDetector directly on <video> (zero canvas copy, zero JPEG)
            if (nativeDetector) {
                try {
                    const results = await nativeDetector.detect(videoEl);
                    const hit = pickBestNativeResult(results, videoEl.videoWidth, videoEl.videoHeight);
                    if (hit?.rawValue && !cancelled) {
                        const fmt = String(hit.format || '');
                        const orientation = fmt === 'qr_code'
                            ? 'qr'
                            : (hit.boundingBox && hit.boundingBox.height > hit.boundingBox.width * 1.15 ? 'vertical' : 'horizontal');
                        emitDecoded(hit.rawValue, hit.boundingBox || null, videoEl, orientation);
                        scheduleNext(260);
                        return;
                    }
                } catch {
                    // Fall through to smart ROI software detector
                }
            }

            // STAGE 2: Smart gradient ROI auto-detect anywhere in the frame + tight fast decode
            const cluster = detectCodeCluster(videoEl, probeCanvasRef.current, mode);
            const zxingDecoder = getDecoderInstance();
            if (cancelled) return;

            enhanceFlipRef.current = (enhanceFlipRef.current + 1) % 2;
            const shouldEnhance = enhanceFlipRef.current === 1;

            if (cluster) {
                lockOnBox(cluster, videoEl, cluster.orientation, false);
                const rotate90 = cluster.orientation === 'vertical';
                const hit = await tryZxingOnRegion(videoEl, cluster, zxingDecoder, rotate90, shouldEnhance);
                if (hit && !cancelled) {
                    emitDecoded(hit, cluster, videoEl, cluster.orientation);
                    scheduleNext(260);
                    return;
                }
                scheduleNext(52);
                return;
            }

            // STAGE 3: Fast center-guide fallback so faint/close barcodes inside the guide still read immediately
            const centerRegion = getBoxRectInVideoCoords(videoEl, viewportEl, boxEl);
            if (centerRegion) {
                let rotate90 = mode === 'vertical';
                if (!rotate90 && (mode === 'horizontal' || mode === 'auto')) {
                    lastRotateFlipRef.current = (lastRotateFlipRef.current + 1) % 3;
                    if (lastRotateFlipRef.current === 2) rotate90 = true;
                }
                const hit = await tryZxingOnRegion(videoEl, centerRegion, zxingDecoder, rotate90, shouldEnhance);
                if (hit && !cancelled) {
                    emitDecoded(hit, centerRegion, videoEl, mode === 'qr' ? 'qr' : rotate90 ? 'vertical' : 'horizontal');
                    scheduleNext(260);
                    return;
                }
            }

            scheduleNext(nativeDetector ? 48 : 80);
        };

        scheduleNext(100);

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
        manualZoomRef.current = nextZoom;
        hwZoomAppliedRef.current = nextZoom;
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

            <div ref={viewportRef} className="scanner-viewport" onClick={handleRefocus} role="presentation">
                <div
                    className="scanner-video-stage"
                    style={{
                        transform: `scale(${stageZoom.scale})`,
                        transformOrigin: `${stageZoom.originX}% ${stageZoom.originY}%`
                    }}
                >
                    <video ref={videoRef} playsInline muted autoPlay className="scanner-video" />
                    {trackedBox && (
                        <div
                            className={`scanner-track-box${trackedBox.confirmed || detectPulse ? ' is-confirmed' : ''}`}
                            aria-hidden="true"
                            style={{
                                left: `${trackedBox.leftPct}%`,
                                top: `${trackedBox.topPct}%`,
                                width: `${trackedBox.widthPct}%`,
                                height: `${trackedBox.heightPct}%`
                            }}
                        >
                            <span className="scanner-corner tl" />
                            <span className="scanner-corner tr" />
                            <span className="scanner-corner bl" />
                            <span className="scanner-corner br" />
                        </div>
                    )}
                </div>

                <div className="scanner-overlay" aria-hidden="true">
                    <div
                        ref={scanBoxRef}
                        className={`scanner-frame-box is-${scanMode}${detectPulse ? ' is-detected' : ''}${focusPulse ? ' is-focusing' : ''}${trackedBox ? ' is-tracking' : ''}`}
                    >
                        <span className="scanner-corner tl" />
                        <span className="scanner-corner tr" />
                        <span className="scanner-corner bl" />
                        <span className="scanner-corner br" />
                        <span className={`scanner-laser is-${scanMode}`} />
                    </div>
                </div>

                {autoZoomEnabled && trackedBox && (
                    <span className={`scanner-status-chip${trackedBox.confirmed || detectPulse ? ' is-confirmed' : ''}`}>
                        {tUI(trackedBox.confirmed || detectPulse ? 'Locked!' : 'Auto zooming...')}
                    </span>
                )}

                {!cameraReady && !cameraError && (
                    <div className="scanner-loading">{tUI('Starting camera...')}</div>
                )}
            </div>

            <p className="scanner-box-hint">
                {autoZoomEnabled
                    ? tUI('Point anywhere at the barcode or QR code — it zooms and catches automatically.')
                    : scanMode === 'vertical'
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
                    <button
                        type="button"
                        className={`scanner-torch-button${autoZoomEnabled ? ' is-on' : ''}`}
                        onClick={() => setAutoZoomEnabled(prev => !prev)}
                        aria-pressed={autoZoomEnabled}
                    >
                        <Focus size={15} strokeWidth={2} aria-hidden="true" />
                        <span>{tUI('Auto Zoom')}</span>
                    </button>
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
