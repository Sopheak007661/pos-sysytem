// Shared Web Audio utility for loud, crisp POS scan beeps, loyalty verify chimes,
// warning tones, and unmistakable online-order alert bells.
// Uses a DynamicsCompressorNode so tones sound loud and clear without clipping.

let sharedContext = null;
let sharedOutput = null;
let activeOnlineAlertNodes = [];

function getAudioContext() {
    const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextConstructor) return null;

    if (!sharedContext || sharedContext.state === 'closed') {
        sharedContext = new AudioContextConstructor();
        const compressor = sharedContext.createDynamicsCompressor();
        compressor.threshold.setValueAtTime(-24, sharedContext.currentTime);
        compressor.knee.setValueAtTime(12, sharedContext.currentTime);
        compressor.ratio.setValueAtTime(12, sharedContext.currentTime);
        compressor.attack.setValueAtTime(0.003, sharedContext.currentTime);
        compressor.release.setValueAtTime(0.15, sharedContext.currentTime);

        const masterGain = sharedContext.createGain();
        masterGain.gain.setValueAtTime(1.0, sharedContext.currentTime);

        compressor.connect(masterGain);
        masterGain.connect(sharedContext.destination);
        sharedOutput = compressor;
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

    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, startAt);
    if (endFrequency !== null) {
        oscillator.frequency.exponentialRampToValueAtTime(Math.max(40, endFrequency), startAt + duration);
    }

    volume.gain.setValueAtTime(0.0001, startAt);
    volume.gain.exponentialRampToValueAtTime(Math.min(1, gain), startAt + 0.01);
    volume.gain.setValueAtTime(Math.min(1, gain), Math.max(startAt + 0.012, startAt + duration * 0.65));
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
export function playBarcodeScanSound() {
    window.navigator.vibrate?.([120, 45, 120]);
    withAudio((ctx, output) => {
        scheduleTone(ctx, output, { type: 'square', frequency: 1320, startOffset: 0, duration: 0.11, gain: 0.55 });
        scheduleTone(ctx, output, { type: 'sine', frequency: 1320, startOffset: 0, duration: 0.12, gain: 0.9 });
        scheduleTone(ctx, output, { type: 'square', frequency: 1760, startOffset: 0.14, duration: 0.15, gain: 0.55 });
        scheduleTone(ctx, output, { type: 'sine', frequency: 1760, startOffset: 0.14, duration: 0.17, gain: 0.95 });
    });
}

/** Loud crisp single/high beep for scanning a product into the POS cart. */
export function playProductScanSound() {
    window.navigator.vibrate?.([80]);
    withAudio((ctx, output) => {
        scheduleTone(ctx, output, { type: 'triangle', frequency: 1046.5, startOffset: 0, duration: 0.12, gain: 0.85 });
        scheduleTone(ctx, output, { type: 'sine', frequency: 1567.98, startOffset: 0.08, duration: 0.14, gain: 0.95 });
    });
}

/** Loud ascending 3-note chime verifying a customer's Save Points QR card scan. */
export function playLoyaltyVerifySound() {
    window.navigator.vibrate?.([70, 40, 70, 40, 140]);
    withAudio((ctx, output) => {
        scheduleTone(ctx, output, { type: 'triangle', frequency: 880, startOffset: 0, duration: 0.14, gain: 0.85 });
        scheduleTone(ctx, output, { type: 'sine', frequency: 1174.66, startOffset: 0.12, duration: 0.15, gain: 0.9 });
        scheduleTone(ctx, output, { type: 'triangle', frequency: 1567.98, startOffset: 0.24, duration: 0.26, gain: 0.95 });
        scheduleTone(ctx, output, { type: 'sine', frequency: 2349.32, startOffset: 0.24, duration: 0.24, gain: 0.4 });
    });
}

/** Loud low double-buzz warning for invalid barcode, missing product, or expired card/promotion. */
export function playScanErrorSound() {
    window.navigator.vibrate?.([180, 60, 220]);
    withAudio((ctx, output) => {
        scheduleTone(ctx, output, { type: 'sawtooth', frequency: 280, endFrequency: 210, startOffset: 0, duration: 0.18, gain: 0.7 });
        scheduleTone(ctx, output, { type: 'sawtooth', frequency: 220, endFrequency: 155, startOffset: 0.21, duration: 0.24, gain: 0.75 });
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
                    gain: 0.9,
                    trackOnlineAlert: true
                });
                scheduleTone(ctx, output, {
                    type: 'sine',
                    frequency: note.freq * 2,
                    startOffset: ringOffset + note.offset,
                    duration: note.dur * 0.75,
                    gain: 0.32,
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
        scheduleTone(ctx, output, { type: 'triangle', frequency: 987.77, startOffset: 0, duration: 0.13, gain: 0.85 });
        scheduleTone(ctx, output, { type: 'sine', frequency: 1318.51, startOffset: 0.11, duration: 0.22, gain: 0.9 });
    });
}
