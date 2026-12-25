// Shared audio utility for loud, crisp POS scan beeps, loyalty verify chimes,
// warning tones, and unmistakable online-order alert bells.
//
// Primary playback uses pre-rendered 16-bit PCM WAV data URLs played through
// module-level HTMLAudioElement instances with soft-clipped RMS loudness so
// beeps stay genuinely loud and reliable even:
//   - on iOS Safari (with audioSession='playback' and camera open/close)
//   - on Android Chrome after getUserMedia interrupts AudioContext
//   - inside async fetch() callbacks after a loyalty QR scan resolves
//   - right as a scanner modal unmounts
// Web Audio API acts as a seamless fallback if HTMLAudioElement playback is
// unavailable or rejected, and also resumes 'interrupted' contexts.

const SCAN_SOUND_STORAGE_KEY = 'goodday.scanSoundSettings';
const SCAN_SOUND_EVENT = 'goodday:scan-sound-change';
const WAV_SAMPLE_RATE = 22050;

export const SCAN_SOUND_LEVELS = ['normal', 'loud', 'max'];

const DEFAULT_SCAN_SOUND_SETTINGS = {
    enabled: true,
    level: 'loud',
    orderScan: true,
    productBarcode: true,
    loyaltyScan: true
};

const LEVEL_MULTIPLIER = {
    normal: 0.48,
    loud: 1.05,
    max: 1.65
};

const WAV_PROFILE = {
    normal: { drive: 1.05, peak: 0.65, volume: 0.72 },
    loud: { drive: 2.0, peak: 0.96, volume: 0.95 },
    max: { drive: 3.1, peak: 0.99, volume: 1.0 }
};

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

let sharedContext = null;
let sharedOutput = null;
let activeOnlineAlertNodes = [];
let cachedSettings = null;

const wavCache = new Map();
let silentWavUrl = null;
let scanAudio = null;
let scanAudioToken = 0;
let scanAudioPrimed = false;
let onlineAlertAudio = null;
let onlineAlertToken = 0;
let onlineAlertPrimed = false;

function sanitizeSettings(raw) {
    const source = raw && typeof raw === 'object' ? raw : {};
    const level = SCAN_SOUND_LEVELS.includes(source.level) ? source.level : DEFAULT_SCAN_SOUND_SETTINGS.level;
    return {
        enabled: source.enabled !== false,
        level,
        orderScan: source.orderScan !== false,
        productBarcode: source.productBarcode !== false,
        loyaltyScan: source.loyaltyScan !== false
    };
}

export function getScanSoundSettings() {
    if (cachedSettings) return cachedSettings;
    try {
        const stored = window.localStorage.getItem(SCAN_SOUND_STORAGE_KEY);
        cachedSettings = sanitizeSettings(stored ? JSON.parse(stored) : DEFAULT_SCAN_SOUND_SETTINGS);
    } catch {
        cachedSettings = { ...DEFAULT_SCAN_SOUND_SETTINGS };
    }
    return cachedSettings;
}

export function saveScanSoundSettings(patch) {
    const current = getScanSoundSettings();
    const next = sanitizeSettings({ ...current, ...(patch || {}) });
    cachedSettings = next;
    try {
        window.localStorage.setItem(SCAN_SOUND_STORAGE_KEY, JSON.stringify(next));
    } catch {
        // Ignore storage write errors (e.g. private mode)
    }
    try {
        window.dispatchEvent(new CustomEvent(SCAN_SOUND_EVENT, { detail: next }));
    } catch {
        // Ignore CustomEvent issues
    }
    return next;
}

export function subscribeScanSoundSettings(listener) {
    if (typeof listener !== 'function') return () => {};
    const handleCustom = event => {
        listener(sanitizeSettings(event?.detail || getScanSoundSettings()));
    };
    const handleStorage = event => {
        if (event.key !== SCAN_SOUND_STORAGE_KEY) return;
        cachedSettings = null;
        listener(getScanSoundSettings());
    };
    window.addEventListener(SCAN_SOUND_EVENT, handleCustom);
    window.addEventListener('storage', handleStorage);
    return () => {
        window.removeEventListener(SCAN_SOUND_EVENT, handleCustom);
        window.removeEventListener('storage', handleStorage);
    };
}

function getScanGainMultiplier(settings = getScanSoundSettings()) {
    return LEVEL_MULTIPLIER[settings.level] ?? LEVEL_MULTIPLIER.loud;
}

function ensurePlaybackAudioSession() {
    try {
        if (typeof navigator !== 'undefined' && navigator.audioSession && navigator.audioSession.type !== 'playback') {
            navigator.audioSession.type = 'playback';
        }
    } catch {
        // Browser does not support navigator.audioSession
    }
}

function bytesToBase64(bytes) {
    if (typeof btoa === 'function') {
        let binary = '';
        const chunkSize = 0x8000;
        for (let i = 0; i < bytes.length; i += chunkSize) {
            binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
        }
        return btoa(binary);
    }
    let output = '';
    for (let i = 0; i < bytes.length; i += 3) {
        const a = bytes[i];
        const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
        const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
        const triple = (a << 16) | (b << 8) | c;
        output += BASE64_CHARS[(triple >> 18) & 63];
        output += BASE64_CHARS[(triple >> 12) & 63];
        output += i + 1 < bytes.length ? BASE64_CHARS[(triple >> 6) & 63] : '=';
        output += i + 2 < bytes.length ? BASE64_CHARS[triple & 63] : '=';
    }
    return output;
}

function encodeSamplesToWavDataUrl(samples, { drive = 1, peak = 0.96, normalize = true } = {}) {
    const length = samples.length;
    const buffer = new ArrayBuffer(44 + length * 2);
    const view = new DataView(buffer);

    const writeString = (offset, text) => {
        for (let i = 0; i < text.length; i++) {
            view.setUint8(offset + i, text.charCodeAt(i));
        }
    };

    writeString(0, 'RIFF');
    view.setUint32(4, 36 + length * 2, true);
    writeString(8, 'WAVE');
    writeString(12, 'fmt ');
    view.setUint32(16, 16, true); // PCM chunk size
    view.setUint16(20, 1, true); // linear PCM
    view.setUint16(22, 1, true); // mono
    view.setUint32(24, WAV_SAMPLE_RATE, true);
    view.setUint32(28, WAV_SAMPLE_RATE * 2, true); // byte rate
    view.setUint16(32, 2, true); // block align
    view.setUint16(34, 16, true); // bits per sample
    writeString(36, 'data');
    view.setUint32(40, length * 2, true);

    let maxAbs = 0;
    if (normalize) {
        for (let i = 0; i < length; i++) {
            const abs = Math.abs(samples[i]);
            if (abs > maxAbs) maxAbs = abs;
        }
    }
    const inputScale = normalize && maxAbs > 0.0001 ? 1 / maxAbs : 1;
    const tanhDrive = Math.tanh(drive) || 1;

    for (let i = 0; i < length; i++) {
        const x = samples[i] * inputScale;
        const shaped = normalize ? (Math.tanh(x * drive) / tanhDrive) * peak : x;
        const clamped = Math.max(-1, Math.min(1, shaped));
        view.setInt16(44 + i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    }

    return `data:audio/wav;base64,${bytesToBase64(new Uint8Array(buffer))}`;
}

function mixToneInto(samples, { type = 'sine', frequency, endFrequency = null, startOffset = 0, duration = 0.16, gain = 0.85 }) {
    const startIdx = Math.max(0, Math.floor(startOffset * WAV_SAMPLE_RATE));
    const count = Math.max(1, Math.floor(duration * WAV_SAMPLE_RATE));
    const endIdx = Math.min(samples.length, startIdx + count);
    const attackCount = Math.max(1, Math.min(Math.floor(0.006 * WAV_SAMPLE_RATE), Math.floor(count * 0.2)));
    const releaseCount = Math.max(1, Math.min(Math.floor(0.018 * WAV_SAMPLE_RATE), Math.floor(count * 0.35)));
    const twoPi = Math.PI * 2;
    let phase = 0;

    for (let i = startIdx; i < endIdx; i++) {
        const local = i - startIdx;
        const progress = count > 1 ? local / (count - 1) : 1;
        const freq = endFrequency !== null
            ? frequency * Math.pow(Math.max(40, endFrequency) / Math.max(40, frequency), progress)
            : frequency;
        phase += (twoPi * freq) / WAV_SAMPLE_RATE;

        let wave;
        if (type === 'square') {
            wave = Math.sin(phase) >= 0 ? 1 : -1;
        } else if (type === 'triangle') {
            wave = (2 / Math.PI) * Math.asin(Math.sin(phase));
        } else if (type === 'sawtooth') {
            const frac = (phase / twoPi) % 1;
            wave = 2 * (frac < 0 ? frac + 1 : frac) - 1;
        } else {
            wave = Math.sin(phase);
        }

        let env = 1;
        if (local < attackCount) {
            env = local / attackCount;
        } else if (count - 1 - local < releaseCount) {
            env = (count - 1 - local) / releaseCount;
        }
        samples[i] += wave * gain * env;
    }
}

function getSilentWavUrl() {
    if (!silentWavUrl) {
        const samples = new Float32Array(Math.floor(WAV_SAMPLE_RATE * 0.02));
        silentWavUrl = encodeSamplesToWavDataUrl(samples, { normalize: false });
    }
    return silentWavUrl;
}

function getToneSpecs(kind, level) {
    const isMax = level === 'max';
    if (kind === 'barcode') {
        const tones = [
            { type: 'square', frequency: 1480, startOffset: 0, duration: 0.12, gain: 0.5 },
            { type: 'sine', frequency: 1480, startOffset: 0, duration: 0.13, gain: 0.92 },
            { type: 'square', frequency: 1975.53, startOffset: 0.14, duration: 0.17, gain: 0.54 },
            { type: 'sine', frequency: 1975.53, startOffset: 0.14, duration: 0.2, gain: 0.96 }
        ];
        if (isMax) {
            tones.push({ type: 'triangle', frequency: 2489.02, startOffset: 0.16, duration: 0.19, gain: 0.58 });
        }
        return { totalSec: 0.4, tones };
    }
    if (kind === 'product') {
        const tones = [
            { type: 'square', frequency: 1760, startOffset: 0, duration: 0.095, gain: 0.5 },
            { type: 'sine', frequency: 1760, startOffset: 0, duration: 0.11, gain: 0.92 },
            { type: 'triangle', frequency: 2349.32, startOffset: 0.085, duration: 0.17, gain: 0.98 }
        ];
        if (isMax) {
            tones.push({ type: 'square', frequency: 2349.32, startOffset: 0.085, duration: 0.15, gain: 0.46 });
        }
        return { totalSec: 0.3, tones };
    }
    if (kind === 'loyalty') {
        const tones = [
            { type: 'triangle', frequency: 1046.5, startOffset: 0, duration: 0.14, gain: 0.85 },
            { type: 'sine', frequency: 1318.51, startOffset: 0.12, duration: 0.16, gain: 0.9 },
            { type: 'triangle', frequency: 1760, startOffset: 0.24, duration: 0.28, gain: 0.98 },
            { type: 'sine', frequency: 2637.02, startOffset: 0.24, duration: 0.25, gain: 0.52 }
        ];
        if (isMax) {
            tones.push({ type: 'square', frequency: 1760, startOffset: 0.24, duration: 0.22, gain: 0.38 });
        }
        return { totalSec: 0.56, tones };
    }
    if (kind === 'error') {
        return {
            totalSec: 0.5,
            tones: [
                { type: 'sawtooth', frequency: 290, endFrequency: 205, startOffset: 0, duration: 0.19, gain: 0.85 },
                { type: 'sawtooth', frequency: 225, endFrequency: 145, startOffset: 0.22, duration: 0.25, gain: 0.95 }
            ]
        };
    }
    if (kind === 'alertTest') {
        return {
            totalSec: 0.38,
            tones: [
                { type: 'triangle', frequency: 987.77, startOffset: 0, duration: 0.14, gain: 0.95 },
                { type: 'sine', frequency: 1318.51, startOffset: 0.12, duration: 0.23, gain: 1.0 }
            ]
        };
    }
    // Online order alert bell
    const tones = [];
    [0, 0.78].forEach(ringOffset => {
        const notes = [
            { freq: 1046.5, offset: 0, dur: 0.22 },
            { freq: 1318.5, offset: 0.12, dur: 0.22 },
            { freq: 1567.98, offset: 0.24, dur: 0.24 },
            { freq: 2093.0, offset: 0.36, dur: 0.38 }
        ];
        notes.forEach(note => {
            tones.push({ type: 'triangle', frequency: note.freq, startOffset: ringOffset + note.offset, duration: note.dur, gain: 1.0 });
            tones.push({ type: 'sine', frequency: note.freq * 2, startOffset: ringOffset + note.offset, duration: note.dur * 0.75, gain: 0.44 });
        });
    });
    return { totalSec: 1.58, tones };
}

function getWavDataUrl(kind, level = 'loud') {
    const cacheKey = `${kind}:${level}`;
    if (wavCache.has(cacheKey)) return wavCache.get(cacheKey);
    const { totalSec, tones } = getToneSpecs(kind, level);
    const samples = new Float32Array(Math.ceil(totalSec * WAV_SAMPLE_RATE));
    tones.forEach(tone => mixToneInto(samples, tone));
    const profile = WAV_PROFILE[level] ?? WAV_PROFILE.loud;
    const url = encodeSamplesToWavDataUrl(samples, { drive: profile.drive, peak: profile.peak, normalize: true });
    wavCache.set(cacheKey, url);
    return url;
}

function getScanAudioElement() {
    if (typeof Audio === 'undefined') return null;
    if (!scanAudio) {
        scanAudio = new Audio();
        scanAudio.preload = 'auto';
        scanAudio.setAttribute('playsinline', '');
        scanAudio.setAttribute('webkit-playsinline', '');
    }
    return scanAudio;
}

function getOnlineAlertAudioElement() {
    if (typeof Audio === 'undefined') return null;
    if (!onlineAlertAudio) {
        onlineAlertAudio = new Audio();
        onlineAlertAudio.preload = 'auto';
        onlineAlertAudio.setAttribute('playsinline', '');
        onlineAlertAudio.setAttribute('webkit-playsinline', '');
    }
    return onlineAlertAudio;
}

function primeAudioElement(element, isOnline = false) {
    if (!element) return;
    if (isOnline ? onlineAlertPrimed : scanAudioPrimed) return;
    const currentToken = isOnline ? ++onlineAlertToken : ++scanAudioToken;
    try {
        const silentUrl = getSilentWavUrl();
        element.src = silentUrl;
        element.volume = 0.001;
        element.currentTime = 0;
        const promise = element.play();
        if (promise && typeof promise.then === 'function') {
            promise.then(() => {
                if (isOnline) {
                    onlineAlertPrimed = true;
                    if (onlineAlertToken === currentToken && element.src === silentUrl) {
                        element.pause();
                        element.currentTime = 0;
                    }
                } else {
                    scanAudioPrimed = true;
                    if (scanAudioToken === currentToken && element.src === silentUrl) {
                        element.pause();
                        element.currentTime = 0;
                    }
                }
            }).catch(() => {});
        } else if (isOnline) {
            onlineAlertPrimed = true;
        } else {
            scanAudioPrimed = true;
        }
    } catch {
        // Ignore primer failures; playback will retry or fall back to Web Audio
    }
}

function getAudioContext() {
    const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextConstructor) return null;

    if (!sharedContext || sharedContext.state === 'closed') {
        sharedContext = new AudioContextConstructor();

        // Brickwall peak limiter prevents clipping while keeping full loudness.
        const limiter = sharedContext.createDynamicsCompressor();
        limiter.threshold.setValueAtTime(-2, sharedContext.currentTime);
        limiter.knee.setValueAtTime(3, sharedContext.currentTime);
        limiter.ratio.setValueAtTime(20, sharedContext.currentTime);
        limiter.attack.setValueAtTime(0.002, sharedContext.currentTime);
        limiter.release.setValueAtTime(0.08, sharedContext.currentTime);

        const masterGain = sharedContext.createGain();
        masterGain.gain.setValueAtTime(1.0, sharedContext.currentTime);

        limiter.connect(masterGain);
        masterGain.connect(sharedContext.destination);
        sharedOutput = limiter;
    }

    return sharedContext;
}

export function isAudioSupported() {
    return Boolean(typeof Audio !== 'undefined' || window.AudioContext || window.webkitAudioContext);
}

export function unlockAudio() {
    ensurePlaybackAudioSession();
    let unlocked = false;

    try {
        const ctx = getAudioContext();
        if (ctx) {
            if (ctx.state !== 'running') {
                ctx.resume().catch(() => {});
            }
            if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
                // Play a 1-sample silent buffer to satisfy strict mobile/autoplay policies.
                const buffer = ctx.createBuffer(1, 1, WAV_SAMPLE_RATE);
                const source = ctx.createBufferSource();
                source.buffer = buffer;
                source.connect(ctx.destination);
                source.start(0);
            }
            unlocked = true;
        }
    } catch {
        // Ignore Web Audio unlock errors
    }

    try {
        const scanEl = getScanAudioElement();
        if (scanEl && !scanAudioPrimed) {
            primeAudioElement(scanEl, false);
            unlocked = true;
        }
        const alertEl = getOnlineAlertAudioElement();
        if (alertEl && !onlineAlertPrimed) {
            primeAudioElement(alertEl, true);
            unlocked = true;
        }
    } catch {
        // Ignore HTMLAudioElement unlock errors
    }

    return unlocked;
}

function withAudio(callback) {
    ensurePlaybackAudioSession();
    try {
        const ctx = getAudioContext();
        if (!ctx || !sharedOutput) return;
        const run = () => {
            try {
                callback(ctx, sharedOutput);
            } catch {
                // Ignore transient Web Audio scheduling errors
            }
        };
        if (ctx.state !== 'running') {
            ctx.resume().then(run).catch(() => {});
        } else {
            run();
        }
    } catch {
        // Audio unsupported or blocked
    }
}

function scheduleTone(ctx, output, { type = 'triangle', frequency, startOffset = 0, duration = 0.16, gain = 0.85, endFrequency = null, trackOnlineAlert = false }) {
    const startAt = ctx.currentTime + startOffset;
    const oscillator = ctx.createOscillator();
    const volume = ctx.createGain();
    const peak = Math.max(0.001, Math.min(2.2, gain));

    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, startAt);
    if (endFrequency !== null) {
        oscillator.frequency.exponentialRampToValueAtTime(Math.max(40, endFrequency), startAt + duration);
    }

    volume.gain.setValueAtTime(0.0001, startAt);
    volume.gain.exponentialRampToValueAtTime(peak, startAt + 0.008);
    volume.gain.setValueAtTime(peak, Math.max(startAt + 0.01, startAt + duration * 0.72));
    volume.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

    oscillator.connect(volume);
    volume.connect(output);
    if (trackOnlineAlert) {
        const entry = { oscillator, volume };
        activeOnlineAlertNodes.push(entry);
        oscillator.onended = () => {
            activeOnlineAlertNodes = activeOnlineAlertNodes.filter(item => item !== entry);
        };
    }
    oscillator.start(startAt);
    oscillator.stop(startAt + duration + 0.02);
}

function playWebAudioFallback(kind, settings, trackOnlineAlert = false) {
    const mult = kind === 'onlineAlert' || kind === 'alertTest' ? 1.05 : getScanGainMultiplier(settings);
    const { tones } = getToneSpecs(kind, settings.level);
    withAudio((ctx, output) => {
        tones.forEach(tone => {
            scheduleTone(ctx, output, { ...tone, gain: tone.gain * mult, trackOnlineAlert });
        });
    });
}

function playLoudSound(kind, settings = getScanSoundSettings(), { isOnlineAlert = false } = {}) {
    ensurePlaybackAudioSession();
    const level = isOnlineAlert ? 'max' : (settings.level || 'loud');
    const profile = WAV_PROFILE[level] ?? WAV_PROFILE.loud;

    // Also wake up the shared AudioContext if the camera stream interrupted it.
    try {
        const ctx = getAudioContext();
        if (ctx && ctx.state !== 'running') {
            ctx.resume().catch(() => {});
        }
    } catch {
        // Ignore
    }

    const element = isOnlineAlert ? getOnlineAlertAudioElement() : getScanAudioElement();
    if (!element) {
        playWebAudioFallback(kind, settings, isOnlineAlert);
        return;
    }

    const token = isOnlineAlert ? ++onlineAlertToken : ++scanAudioToken;
    try {
        const wavUrl = getWavDataUrl(kind, level);
        element.pause();
        element.src = wavUrl;
        element.volume = isOnlineAlert ? 1.0 : profile.volume;
        element.currentTime = 0;

        const playPromise = element.play();
        if (playPromise && typeof playPromise.then === 'function') {
            playPromise.then(() => {
                if (isOnlineAlert) onlineAlertPrimed = true;
                else scanAudioPrimed = true;
            }).catch(() => {
                // Only fall back if this call wasn't superseded by a newer sound or stop.
                const latestToken = isOnlineAlert ? onlineAlertToken : scanAudioToken;
                if (latestToken === token) {
                    playWebAudioFallback(kind, settings, isOnlineAlert);
                }
            });
        } else if (isOnlineAlert) {
            onlineAlertPrimed = true;
        } else {
            scanAudioPrimed = true;
        }
    } catch {
        playWebAudioFallback(kind, settings, isOnlineAlert);
    }
}

/** Loud double-beep for scanning a new product's barcode when adding/editing a product. */
export function playBarcodeScanSound(force = false) {
    const settings = getScanSoundSettings();
    if (!force && (!settings.enabled || !settings.productBarcode)) return;
    const isMax = settings.level === 'max';

    window.navigator.vibrate?.(isMax ? [140, 40, 160] : [110, 40, 120]);
    playLoudSound('barcode', settings);
}

/** Loud crisp retail-scanner beep for scanning a product barcode into a POS order. */
export function playProductScanSound(force = false) {
    const settings = getScanSoundSettings();
    if (!force && (!settings.enabled || !settings.orderScan)) return;
    const isMax = settings.level === 'max';

    window.navigator.vibrate?.(isMax ? [110, 30, 70] : [85]);
    playLoudSound('product', settings);
}

/** Loud ascending 3-note chime verifying a customer's Save Points QR card scan. */
export function playLoyaltyVerifySound(force = false) {
    const settings = getScanSoundSettings();
    if (!force && (!settings.enabled || !settings.loyaltyScan)) return;
    const isMax = settings.level === 'max';

    window.navigator.vibrate?.(isMax ? [90, 35, 90, 35, 180] : [70, 40, 70, 40, 140]);
    playLoudSound('loyalty', settings);
}

/** Play the test beep matching the active scanner context. */
export function playScanTestSound(context = 'order') {
    ensurePlaybackAudioSession();
    if (context === 'product') playBarcodeScanSound(true);
    else if (context === 'loyalty') playLoyaltyVerifySound(true);
    else playProductScanSound(true);
}

/** Loud low double-buzz warning for invalid barcode, missing product, or expired card/promotion. */
export function playScanErrorSound(force = false) {
    const settings = getScanSoundSettings();
    if (!force && !settings.enabled) return;

    window.navigator.vibrate?.([180, 60, 220]);
    playLoudSound('error', settings);
}

/** Loud repeating shop-bell ringtone for incoming online menu orders. */
export function playOnlineOrderAlertSound() {
    stopOnlineOrderAlertSound();
    window.navigator.vibrate?.([220, 80, 220, 80, 320]);
    playLoudSound('onlineAlert', getScanSoundSettings(), { isOnlineAlert: true });
}

/** Immediately stop any currently ringing online order alert sound and vibration. */
export function stopOnlineOrderAlertSound() {
    try {
        window.navigator.vibrate?.(0);
    } catch {
        // Ignore vibrate cancellation errors
    }
    onlineAlertToken++;
    if (onlineAlertAudio) {
        try {
            onlineAlertAudio.pause();
            onlineAlertAudio.currentTime = 0;
        } catch {
            // Ignore pause errors
        }
    }
    const nodes = activeOnlineAlertNodes;
    activeOnlineAlertNodes = [];
    if (!sharedContext || !nodes.length) return;
    const now = sharedContext.currentTime;
    nodes.forEach(({ oscillator, volume }) => {
        try {
            volume.gain.cancelScheduledValues(now);
            volume.gain.setValueAtTime(Math.max(0.0001, volume.gain.value), now);
            volume.gain.exponentialRampToValueAtTime(0.0001, now + 0.025);
            oscillator.stop(now + 0.03);
        } catch {
            // Oscillator may have already stopped
        }
    });
}

/** Short friendly confirmation chime when enabling online order sound alerts. */
export function playAlertTestSound() {
    playLoudSound('alertTest', getScanSoundSettings());
}
