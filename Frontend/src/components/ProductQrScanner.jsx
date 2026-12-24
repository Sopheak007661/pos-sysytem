import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { Html5QrcodeScanner, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { unlockAudio } from '../utils/sound';
import ScanSoundControl from './ScanSoundControl';

const SCANNER_ID = 'goodday-product-qr-scanner';

export default function ProductQrScanner({ tUI, onScan, onClose, onError, soundContext = 'order', eyebrow = 'POINT OF SALE', title = 'Scan product QR or barcode', help = 'Place a product QR code or barcode in the camera view. The scanner stays open for the next scan.', successFeedback = 'Product added to cart.' }) {
    const [error, setError] = useState('');
    const [scanFeedback, setScanFeedback] = useState(null);
    const callbacksRef = useRef({ onScan, onError });

    useEffect(() => {
        callbacksRef.current = { onScan, onError };
    }, [onScan, onError]);

    useEffect(() => {
        unlockAudio();
        let active = true;
        let clearPromise = null;
        let lastValue = '';
        let resetTimer = null;
        let scanner;

        const clearScanner = () => {
            if (!clearPromise && scanner) clearPromise = scanner.clear();
            return clearPromise || Promise.resolve();
        };
        const clearResetTimer = () => {
            if (resetTimer !== null) window.clearTimeout(resetTimer);
            resetTimer = null;
        };

        try {
            scanner = new Html5QrcodeScanner(SCANNER_ID, {
                fps: 15,
                formatsToSupport: [
                    Html5QrcodeSupportedFormats.QR_CODE,
                    Html5QrcodeSupportedFormats.EAN_13,
                    Html5QrcodeSupportedFormats.EAN_8,
                    Html5QrcodeSupportedFormats.UPC_A,
                    Html5QrcodeSupportedFormats.UPC_E,
                    Html5QrcodeSupportedFormats.CODE_128,
                    Html5QrcodeSupportedFormats.CODE_39,
                    Html5QrcodeSupportedFormats.CODE_93,
                    Html5QrcodeSupportedFormats.ITF,
                    Html5QrcodeSupportedFormats.CODABAR
                ],
                rememberLastUsedCamera: true,
                showTorchButtonIfSupported: true
            }, false);
            scanner.render(decodedText => {
                if (!active) return;
                if (decodedText === lastValue) {
                    clearResetTimer();
                    return;
                }
                clearResetTimer();
                lastValue = decodedText;
                const result = callbacksRef.current.onScan(decodedText);
                if (!result) {
                    setScanFeedback(null);
                } else if (typeof result === 'string') {
                    setScanFeedback({ message: result, tone: result === successFeedback ? 'success' : 'error' });
                } else {
                    setScanFeedback({ message: result.message || '', tone: result.tone || 'success' });
                }
            }, () => {
                if (resetTimer === null) {
                    resetTimer = window.setTimeout(() => {
                        lastValue = '';
                        resetTimer = null;
                    }, 900);
                }
            });
        } catch (scannerError) {
            setError(scannerError.message || 'Unable to start the QR scanner.');
        }

        return () => {
            active = false;
            clearResetTimer();
            clearScanner().catch(scannerError => callbacksRef.current.onError(scannerError.message));
        };
    }, []);

    return <div className="modal-backdrop qr-modal-backdrop qr-scan-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
        <section className="modal-card qr-scanner-modal" role="dialog" aria-modal="true" aria-labelledby="product-qr-scanner-title">
            <div className="modal-heading">
                <div><span className="eyebrow">{tUI(eyebrow)}</span><h2 id="product-qr-scanner-title">{tUI(title)}</h2></div>
                <button type="button" className="icon-button" onClick={onClose} aria-label={tUI('Close')}><X size={18} strokeWidth={1.85} /></button>
            </div>
            <p className="qr-scanner-help">{tUI(help)}</p>
            <p className="qr-scanner-camera-note">{tUI('Camera access requires HTTPS or localhost.')}</p>
            <ScanSoundControl context={soundContext} tUI={tUI} />
            {error && <p className="qr-scanner-error" role="alert">{error}</p>}
            {scanFeedback?.message && <p className={`qr-scan-feedback${scanFeedback.tone === 'success' ? ' is-success' : ' is-error'}`} role="status">{tUI(scanFeedback.message)}</p>}
            <div id={SCANNER_ID} className="qr-scanner-view" />
            <div className="modal-actions no-print"><button type="button" className="button button-outline" onClick={onClose}>{tUI('Cancel')}</button></div>
        </section>
    </div>;
}
