import React, { useCallback, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { playScanErrorSound, unlockAudio } from '../utils/sound';
import ScanSoundControl from './ScanSoundControl';
import FocusedCameraScanner from './FocusedCameraScanner';

const SCANNER_ID = 'goodday-product-barcode-capture';

export default function BarcodeCaptureModal({ tUI, onCapture, onClose }) {
    const [error, setError] = useState('');
    const callbacksRef = useRef({ onCapture, onClose });
    const capturedRef = useRef(false);
    const lastErrorAtRef = useRef(0);

    useEffect(() => {
        callbacksRef.current = { onCapture, onClose };
    }, [onCapture, onClose]);

    useEffect(() => {
        unlockAudio();
    }, []);

    const handleDecode = useCallback(decodedText => {
        if (capturedRef.current) return;
        const digits = String(decodedText || '').replace(/\D/g, '');
        if (digits.length !== 12 && digits.length !== 13) {
            const now = Date.now();
            if (now - lastErrorAtRef.current > 1200) {
                lastErrorAtRef.current = now;
                playScanErrorSound();
            }
            setError('This barcode format is not supported. Use EAN-13 or UPC-A.');
            return;
        }

        capturedRef.current = true;
        setError('');
        callbacksRef.current.onCapture(digits.length === 12 ? `0${digits}` : digits);
    }, []);

    const handleCameraError = useCallback(message => {
        setError(message || 'Unable to start the barcode scanner.');
    }, []);

    return (
        <div className="modal-backdrop qr-modal-backdrop qr-scan-backdrop barcode-capture-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
            <section className="modal-card qr-scanner-modal" role="dialog" aria-modal="true" aria-labelledby="product-barcode-scanner-title">
                <div className="modal-heading">
                    <div><span className="eyebrow">{tUI('PRODUCT CODES')}</span><h2 id="product-barcode-scanner-title">{tUI('Scan product barcode')}</h2></div>
                    <button type="button" className="icon-button" onClick={onClose} aria-label={tUI('Close')}><X size={18} strokeWidth={1.85} /></button>
                </div>
                <p className="qr-scanner-help">{tUI('Keep the barcode flat, in focus, and inside the scan box.')}</p>
                <p className="qr-scanner-camera-note">{tUI('Camera access requires HTTPS or localhost.')}</p>
                <ScanSoundControl context="product" tUI={tUI} />
                {error && <p className="qr-scanner-error" role="alert">{tUI(error)}</p>}
                <FocusedCameraScanner
                    scannerId={SCANNER_ID}
                    tUI={tUI}
                    modes={['horizontal', 'vertical']}
                    defaultMode="horizontal"
                    barcodeFormatsOnly
                    onDecode={handleDecode}
                    onCameraError={handleCameraError}
                />
                <div className="modal-actions no-print"><button type="button" className="button button-outline" onClick={onClose}>{tUI('Cancel')}</button></div>
            </section>
        </div>
    );
}
