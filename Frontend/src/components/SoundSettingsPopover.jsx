import React, { useEffect, useRef, useState } from 'react';
import { BellRing, Play, QrCode, ScanBarcode, Star, Volume2, VolumeX } from 'lucide-react';
import {
    SCAN_SOUND_LEVELS,
    getScanSoundSettings,
    playOnlineOrderAlertSound,
    playScanTestSound,
    saveScanSoundSettings,
    subscribeScanSoundSettings,
    unlockAudio
} from '../utils/sound';

const LEVEL_LABELS = {
    normal: 'Normal',
    loud: 'Loud',
    max: 'Max'
};

const SCAN_OPTIONS = [
    { key: 'orderScan', context: 'order', label: 'Order barcode scan', Icon: QrCode },
    { key: 'productBarcode', context: 'product', label: 'Product barcode scan', Icon: ScanBarcode },
    { key: 'loyaltyScan', context: 'loyalty', label: 'Save points scan', Icon: Star }
];

export default function SoundSettingsPopover({ onlineSoundEnabled, onToggleOnlineSound, tUI }) {
    const [open, setOpen] = useState(false);
    const [scanSettings, setScanSettings] = useState(() => getScanSoundSettings());
    const rootRef = useRef(null);

    useEffect(() => subscribeScanSoundSettings(setScanSettings), []);

    useEffect(() => {
        if (!open) return undefined;
        function handlePointerDown(event) {
            if (!rootRef.current?.contains(event.target)) setOpen(false);
        }
        function handleKeyDown(event) {
            if (event.key === 'Escape') setOpen(false);
        }
        document.addEventListener('pointerdown', handlePointerDown);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('pointerdown', handlePointerDown);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [open]);

    const anyEnabled = Boolean(onlineSoundEnabled || scanSettings.enabled);

    function toggleMasterScan() {
        unlockAudio();
        const next = !scanSettings.enabled;
        saveScanSoundSettings({ enabled: next });
        if (next) playScanTestSound('order');
    }

    function setLevel(level) {
        unlockAudio();
        saveScanSoundSettings({ enabled: true, level });
        playScanTestSound('order');
    }

    function toggleScanOption(option) {
        unlockAudio();
        const currentActive = Boolean(scanSettings.enabled && scanSettings[option.key]);
        const nextActive = !currentActive;
        saveScanSoundSettings(nextActive
            ? { enabled: true, [option.key]: true }
            : { [option.key]: false });
        if (nextActive) playScanTestSound(option.context);
    }

    return <div className="sound-menu-wrap" ref={rootRef}>
        <button
            type="button"
            className={`topbar-sound-button${anyEnabled ? ' is-on' : ' is-off'}${open ? ' is-open' : ''}`}
            onClick={() => { unlockAudio(); setOpen(prev => !prev); }}
            title={tUI('Sound settings')}
            aria-label={tUI('Sound settings')}
            aria-expanded={open}
            aria-haspopup="dialog"
        >
            {anyEnabled ? <Volume2 size={16} strokeWidth={2} aria-hidden="true" /> : <VolumeX size={16} strokeWidth={2} aria-hidden="true" />}
        </button>
        {open && <section className="sound-popover" role="dialog" aria-label={tUI('Sound settings')}>
            <div className="sound-popover-head">
                <strong>{tUI('Sound settings')}</strong>
            </div>

            <div className="sound-popover-row">
                <button
                    type="button"
                    className={`sound-popover-toggle${onlineSoundEnabled ? ' is-on' : ''}`}
                    onClick={onToggleOnlineSound}
                    aria-pressed={onlineSoundEnabled}
                >
                    <BellRing size={15} strokeWidth={2} aria-hidden="true" />
                    <span>{tUI('Online order alert')}</span>
                    <span className={`sound-mini-switch${onlineSoundEnabled ? ' is-on' : ''}`} aria-hidden="true"><span /></span>
                </button>
                <button
                    type="button"
                    className="sound-popover-test"
                    onClick={() => { unlockAudio(); playOnlineOrderAlertSound(); }}
                    title={tUI('Test sound')}
                    aria-label={tUI('Test sound')}
                >
                    <Play size={12} strokeWidth={2.3} aria-hidden="true" />
                </button>
            </div>

            <div className="sound-popover-divider" />

            <div className="sound-popover-section-head">
                <button
                    type="button"
                    className={`sound-popover-toggle${scanSettings.enabled ? ' is-on' : ''}`}
                    onClick={toggleMasterScan}
                    aria-pressed={scanSettings.enabled}
                >
                    {scanSettings.enabled ? <Volume2 size={15} strokeWidth={2} aria-hidden="true" /> : <VolumeX size={15} strokeWidth={2} aria-hidden="true" />}
                    <span>{tUI('Scan sound')}</span>
                    <span className={`sound-mini-switch${scanSettings.enabled ? ' is-on' : ''}`} aria-hidden="true"><span /></span>
                </button>
            </div>

            <div className="sound-popover-levels" role="group" aria-label={tUI('Volume')}>
                <span className="sound-popover-label">{tUI('Volume')}</span>
                <div className="scan-sound-levels">
                    {SCAN_SOUND_LEVELS.map(level => {
                        const selected = scanSettings.enabled && scanSettings.level === level;
                        return <button
                            key={level}
                            type="button"
                            className={`scan-sound-level${selected ? ' is-active' : ''}`}
                            onClick={() => setLevel(level)}
                            aria-pressed={selected}
                        >
                            {tUI(LEVEL_LABELS[level])}
                        </button>;
                    })}
                </div>
            </div>

            <div className="sound-popover-options">
                {SCAN_OPTIONS.map(option => {
                    const OptionIcon = option.Icon;
                    const active = Boolean(scanSettings.enabled && scanSettings[option.key]);
                    return <div className="sound-popover-row" key={option.key}>
                        <button
                            type="button"
                            className={`sound-popover-toggle is-compact${active ? ' is-on' : ''}`}
                            onClick={() => toggleScanOption(option)}
                            aria-pressed={active}
                        >
                            <OptionIcon size={14} strokeWidth={1.9} aria-hidden="true" />
                            <span>{tUI(option.label)}</span>
                            <span className={`sound-mini-switch${active ? ' is-on' : ''}`} aria-hidden="true"><span /></span>
                        </button>
                        <button
                            type="button"
                            className="sound-popover-test"
                            onClick={() => playScanTestSound(option.context)}
                            title={tUI('Test sound')}
                            aria-label={tUI('Test sound')}
                        >
                            <Play size={12} strokeWidth={2.3} aria-hidden="true" />
                        </button>
                    </div>;
                })}
            </div>
        </section>}
    </div>;
}
