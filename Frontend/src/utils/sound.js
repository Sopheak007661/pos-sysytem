// Shared Web Audio utility for loud, crisp POS scan beeps, loyalty verify chimes,
// warning tones, and unmistakable online-order alert bells.
// Uses a gentle peak limiter (threshold -2 dB) instead of heavy compression so
// scan beeps remain genuinely loud, clear, and distortion-free on small speakers.

const SCAN_SOUND_STORAGE_KEY = 'goodday.scanSoundSettings';
const SCAN_SOUND_EVENT = 'goodday:scan-sound-change';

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

let sharedContext = null;
let sharedOutput = null;
let activeOnlineAlertNodes = [];
let cachedSettings = null;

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
    return Boolean(window.AudioContext || window.webkitAudioContext);
}

export function unlockAudio() {
    try {
        const ctx = getAudioContext();
        if (!ctx) return false;
        if (ctx.state === 'suspended') {
            ctx.resume().catch(() => {});
        }
        // Play a 1-sample silent buffer to satisfy strict mobile/autoplay policies.
        const buffer = ctx.createBuffer(1, 1, 22050);
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(ctx.destination);
        source.start(0);
        return true;
    } catch {
        return false;
    }
}

function withAudio(callback) {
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
        if (ctx.state === 'suspended') {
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

/** Loud double-beep for scanning a new product's barcode when adding/editing a product. */
export function playBarcodeScanSound(force = false) {
    const settings = getScanSoundSettings();
    if (!force && (!settings.enabled || !settings.productBarcode)) return;
    const mult = getScanGainMultiplier(settings);
    const isMax = settings.level === 'max';

    window.navigator.vibrate?.(isMax ? [140, 40, 160] : [110, 40, 120]);
    withAudio((ctx, output) => {
        scheduleTone(ctx, output, { type: 'square', frequency: 1480, startOffset: 0, duration: 0.11, gain: 0.42 * mult });
        scheduleTone(ctx, output, { type: 'sine', frequency: 1480, startOffset: 0, duration: 0.12, gain: 0.85 * mult });
        scheduleTone(ctx, output, { type: 'square', frequency: 1975.53, startOffset: 0.13, duration: 0.16, gain: 0.46 * mult });
        scheduleTone(ctx, output, { type: 'sine', frequency: 1975.53, startOffset: 0.13, duration: 0.19, gain: 0.92 * mult });
        if (isMax) {
            scheduleTone(ctx, output, { type: 'triangle', frequency: 2489.02, startOffset: 0.15, duration: 0.18, gain: 0.55 * mult });
        }
    });
}

/** Loud crisp retail-scanner beep for scanning a product barcode into a POS order. */
export function playProductScanSound(force = false) {
    const settings = getScanSoundSettings();
    if (!force && (!settings.enabled || !settings.orderScan)) return;
    const mult = getScanGainMultiplier(settings);
    const isMax = settings.level === 'max';

    window.navigator.vibrate?.(isMax ? [110, 30, 70] : [85]);
    withAudio((ctx, output) => {
        // High-projection frequencies (~1.76–2.35 kHz) cut through cafe noise like a supermarket scanner.
        scheduleTone(ctx, output, { type: 'square', frequency: 1760, startOffset: 0, duration: 0.085, gain: 0.42 * mult });
        scheduleTone(ctx, output, { type: 'sine', frequency: 1760, startOffset: 0, duration: 0.10, gain: 0.88 * mult });
        scheduleTone(ctx, output, { type: 'triangle', frequency: 2349.32, startOffset: 0.075, duration: 0.15, gain: 0.92 * mult });
        if (isMax) {
            scheduleTone(ctx, output, { type: 'square', frequency: 2349.32, startOffset: 0.075, duration: 0.13, gain: 0.40 * mult });
        }
    });
}

/** Loud ascending 3-note chime verifying a customer's Save Points QR card scan. */
export function playLoyaltyVerifySound(force = false) {
    const settings = getScanSoundSettings();
    if (!force && (!settings.enabled || !settings.loyaltyScan)) return;
    const mult = getScanGainMultiplier(settings);
    const isMax = settings.level === 'max';

    window.navigator.vibrate?.(isMax ? [90, 35, 90, 35, 180] : [70, 40, 70, 40, 140]);
    withAudio((ctx, output) => {
        scheduleTone(ctx, output, { type: 'triangle', frequency: 1046.5, startOffset: 0, duration: 0.13, gain: 0.78 * mult });
        scheduleTone(ctx, output, { type: 'sine', frequency: 1318.51, startOffset: 0.11, duration: 0.15, gain: 0.85 * mult });
        scheduleTone(ctx, output, { type: 'triangle', frequency: 1760, startOffset: 0.22, duration: 0.26, gain: 0.94 * mult });
        scheduleTone(ctx, output, { type: 'sine', frequency: 2637.02, startOffset: 0.22, duration: 0.24, gain: 0.48 * mult });
        if (isMax) {
            scheduleTone(ctx, output, { type: 'square', frequency: 1760, startOffset: 0.22, duration: 0.20, gain: 0.34 * mult });
        }
    });
}

/** Play the test beep matching the active scanner context. */
export function playScanTestSound(context = 'order') {
    unlockAudio();
    if (context === 'product') playBarcodeScanSound(true);
    else if (context === 'loyalty') playLoyaltyVerifySound(true);
    else playProductScanSound(true);
}

/** Loud low double-buzz warning for invalid barcode, missing product, or expired card/promotion. */
export function playScanErrorSound(force = false) {
    const settings = getScanSoundSettings();
    if (!force && !settings.enabled) return;
    const mult = getScanGainMultiplier(settings);

    window.navigator.vibrate?.([180, 60, 220]);
    withAudio((ctx, output) => {
        scheduleTone(ctx, output, { type: 'sawtooth', frequency: 280, endFrequency: 205, startOffset: 0, duration: 0.18, gain: 0.65 * mult });
        scheduleTone(ctx, output, { type: 'sawtooth', frequency: 220, endFrequency: 150, startOffset: 0.21, duration: 0.24, gain: 0.72 * mult });
    });
}

/** Loud repeating shop-bell ringtone for incoming online menu orders. */
export function playOnlineOrderAlertSound() {
    stopOnlineOrderAlertSound();
    window.navigator.vibrate?.([220, 80, 220, 80, 320]);
    withAudio((ctx, output) => {
        // Two bright multi-harmonic bell arpeggios so cashiers & admins hear it across the shop.
        [0, 0.78].forEach(ringOffset => {
            const notes = [
                { freq: 1046.5, offset: 0, dur: 0.22 },
                { freq: 1318.5, offset: 0.12, dur: 0.22 },
                { freq: 1567.98, offset: 0.24, dur: 0.24 },
                { freq: 2093.0, offset: 0.36, dur: 0.38 }
            ];
            notes.forEach(note => {
                scheduleTone(ctx, output, {
                    type: 'triangle',
                    frequency: note.freq,
                    startOffset: ringOffset + note.offset,
                    duration: note.dur,
                    gain: 1.05,
                    trackOnlineAlert: true
                });
                scheduleTone(ctx, output, {
                    type: 'sine',
                    frequency: note.freq * 2,
                    startOffset: ringOffset + note.offset,
                    duration: note.dur * 0.75,
                    gain: 0.42,
                    trackOnlineAlert: true
                });
            });
        });
    });
}

/** Immediately stop any currently ringing online order alert sound and vibration. */
export function stopOnlineOrderAlertSound() {
    try {
        window.navigator.vibrate?.(0);
    } catch {
        // Ignore vibrate cancellation errors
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
    withAudio((ctx, output) => {
        scheduleTone(ctx, output, { type: 'triangle', frequency: 987.77, startOffset: 0, duration: 0.13, gain: 0.95 });
        scheduleTone(ctx, output, { type: 'sine', frequency: 1318.51, startOffset: 0.11, duration: 0.22, gain: 1.05 });
    });
}
