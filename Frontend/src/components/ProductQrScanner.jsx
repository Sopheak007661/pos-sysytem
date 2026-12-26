import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Keyboard, X } from 'lucide-react';
import { unlockAudio } from '../utils/sound';
import ScanSoundControl from './ScanSoundControl';
import FocusedCameraScanner from './FocusedCameraScanner';

const SCANNER_ID = 'goodday-product-qr-scanner';
const DEFAULT_SCAN_MODES = ['auto', 'horizontal', 'vertical', 'qr'];

export default function ProductQrScanner({
    tUI,
    onScan,
    onClose,
    onError,
    soundContext = 'order',
    eyebrow = 'POINT OF SALE',
    title = 'Scan product QR or barcode',
    help = 'Place a product QR code or barcode in the camera view. The scanner stays open for the next scan.',
    successFeedback = 'Product added to cart.',
    scanModes = DEFAULT_SCAN_MODES,
    defaultMode = 'auto'
}) {
    const [error, setError] = useState('');
    const [scanFeedback, setScanFeedback] = useState(null);
    const [manualValue, setManualValue] = useState('');
    const callbacksRef = useRef({ onScan, onError, successFeedback });
    const lastScanRef = useRef({ value: '', at: 0 });
    const isLoyalty = soundContext === 'loyalty';

    useEffect(() => {
        callbacksRef.current = { onScan, onError, successFeedback };
    }, [onScan, onError, successFeedback]);

    useEffect(() => {
        unlockAudio();
    }, []);

    const submitScanValue = useCallback((rawValue, force = false) => {
        const value = String(rawValue || '').trim();
        if (!value) return false;

        const now = Date.now();
        // Prevent duplicate accidental rapid re-reads while keeping continuous scanning smooth
        if (!force && lastScanRef.current.value === value && now - lastScanRef.current.at < 1400) {
            return false;
        }
        lastScanRef.current = { value, at: now };

        const result = callbacksRef.current.onScan(value);
        if (!result) {
            setScanFeedback(null);
        } else if (typeof result === 'string') {
            setScanFeedback({ message: result, tone: result === callbacksRef.current.successFeedback ? 'success' : 'error' });
        } else {
            setScanFeedback({ message: result.message || '', tone: result.tone || 'success' });
        }
        return true;
    }, []);

    const handleDecode = useCallback(decodedText => {
        submitScanValue(decodedText, false);
    }, [submitScanValue]);

    const handleManualSubmit = event => {
        event.preventDefault();
        unlockAudio();
        const trimmed = manualValue.trim();
        if (!trimmed) return;
        setError('');
        submitScanValue(trimmed, true);
        setManualValue('');
    };

    const handleCameraError = useCallback(message => {
        const msg = message || 'Unable to start the QR scanner.';
        setError(msg);
        if (callbacksRef.current.onError) callbacksRef.current.onError(msg);
    }, []);

    return (
        <div className="modal-backdrop qr-modal-backdrop qr-scan-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
            <section className="modal-card qr-scanner-modal" role="dialog" aria-modal="true" aria-labelledby="product-qr-scanner-title">
                <div className="modal-heading">
                    <div><span className="eyebrow">{tUI(eyebrow)}</span><h2 id="product-qr-scanner-title">{tUI(title)}</h2></div>
                    <button type="button" className="icon-button" onClick={onClose} aria-label={tUI('Close')}><X size={18} strokeWidth={1.85} /></button>
                </div>
                <p className="qr-scanner-help">{tUI(help)}</p>
                <p className="qr-scanner-camera-note">{tUI('Camera access requires HTTPS or localhost.')}</p>
                <ScanSoundControl context={soundContext} tUI={tUI} />
                {error && <p className="qr-scanner-error" role="alert">{tUI(error)}</p>}
                {scanFeedback?.message && <p className={`qr-scan-feedback${scanFeedback.tone === 'success' ? ' is-success' : ' is-error'}`} role="status">{tUI(scanFeedback.message)}</p>}
                <FocusedCameraScanner
                    scannerId={SCANNER_ID}
                    tUI={tUI}
                    modes={scanModes}
                    defaultMode={defaultMode}
                    onDecode={handleDecode}
                    onCameraError={handleCameraError}
                />
                <form className="scanner-manual-form" onSubmit={handleManualSubmit}>
                    <label className="scanner-manual-label" htmlFor="manual-pos-barcode-input">
                        <Keyboard size={14} strokeWidth={2} aria-hidden="true" />
                        <span>{tUI(isLoyalty ? 'Or type card code' : 'Or type barcode number')}</span>
                    </label>
                    <div className="scanner-manual-row">
                        <input
                            id="manual-pos-barcode-input"
                            type="text"
                            inputMode={isLoyalty ? 'text' : 'numeric'}
                            className="text-field"
                            value={manualValue}
                            onChange={event => setManualValue(event.target.value)}
                            placeholder={tUI(isLoyalty ? 'Type card code (e.g. GD-1001)' : 'Type barcode number')}
                            autoComplete="off"
                        />
                        <button type="submit" className="button button-primary scanner-manual-submit" disabled={!manualValue.trim()}>
                            <Check size={16} strokeWidth={2.2} aria-hidden="true" />
                            <span>{tUI(isLoyalty ? 'Find' : 'Add')}</span>
                        </button>
                    </div>
                </form>
                <div className="modal-actions no-print"><button type="button" className="button button-outline" onClick={onClose}>{tUI('Cancel')}</button></div>
            </section>
        </div>
    );
}
