import React, { useEffect, useState } from 'react';
import { Play, Volume2, VolumeX } from 'lucide-react';
import {
    SCAN_SOUND_LEVELS,
    getScanSoundSettings,
    playScanTestSound,
    saveScanSoundSettings,
    subscribeScanSoundSettings,
    unlockAudio
} from '../utils/sound';

const CONTEXT_KEYS = {
    order: 'orderScan',
    product: 'productBarcode',
    loyalty: 'loyaltyScan'
};

const LEVEL_LABELS = {
    normal: 'Normal',
    loud: 'Loud',
    max: 'Max'
};

export default function ScanSoundControl({ context = 'order', tUI }) {
    const [settings, setSettings] = useState(() => getScanSoundSettings());
    const contextKey = CONTEXT_KEYS[context] || 'orderScan';
    const isActive = Boolean(settings.enabled && settings[contextKey]);

    useEffect(() => subscribeScanSoundSettings(setSettings), []);

    function toggleContextSound() {
        unlockAudio();
        const nextEnabled = !isActive;
        const patch = nextEnabled
            ? { enabled: true, [contextKey]: true }
            : { [contextKey]: false };
        saveScanSoundSettings(patch);
        if (nextEnabled) playScanTestSound(context);
    }

    function selectLevel(level) {
        unlockAudio();
        saveScanSoundSettings({ enabled: true, [contextKey]: true, level });
        playScanTestSound(context);
    }

    return <div className="scan-sound-bar" role="group" aria-label={tUI('Scan sound')}>
        <button
            type="button"
            className={`scan-sound-toggle${isActive ? ' is-on' : ' is-off'}`}
            onClick={toggleContextSound}
            aria-pressed={isActive}
        >
            {isActive ? <Volume2 size={15} strokeWidth={2} aria-hidden="true" /> : <VolumeX size={15} strokeWidth={2} aria-hidden="true" />}
            <span>{tUI(isActive ? 'Sound on' : 'Sound off')}</span>
        </button>
        <div className="scan-sound-levels" role="group" aria-label={tUI('Volume')}>
            {SCAN_SOUND_LEVELS.map(level => {
                const selected = isActive && settings.level === level;
                return <button
                    key={level}
                    type="button"
                    className={`scan-sound-level${selected ? ' is-active' : ''}`}
                    onClick={() => selectLevel(level)}
                    aria-pressed={selected}
                >
                    {tUI(LEVEL_LABELS[level])}
                </button>;
            })}
        </div>
        <button
            type="button"
            className="scan-sound-test"
            onClick={() => playScanTestSound(context)}
            title={tUI('Test sound')}
            aria-label={tUI('Test sound')}
        >
            <Play size={13} strokeWidth={2.2} aria-hidden="true" />
            <span>{tUI('Test')}</span>
        </button>
    </div>;
}
