import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { Html5QrcodeScanner, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { playScanErrorSound, unlockAudio } from '../utils/sound';
import ScanSoundControl from './ScanSoundControl';

const SCANNER_ID = 'goodday-product-barcode-capture';

export default function BarcodeCaptureModal({ tUI, onCapture, onClose }) {
    const [error, setError] = useState('');
    const callbacksRef = useRef({ onCapture, onClose });

    useEffect(() => {
        callbacksRef.current = { onCapture, onClose };
    }, [onCapture, onClose]);

    useEffect(() => {
        unlockAudio();
        let active = true;
        let scanner;

        try {
            scanner = new Html5QrcodeScanner(SCANNER_ID, {
                fps: 12,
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
                const digits = String(decodedText || '').replace(/\D/g, '');
                if (digits.length !== 12 && digits.length !== 13) {
                    playScanErrorSound();
                    setError('This barcode format is not supported. Use EAN-13 or UPC-A.');
                    return;
                }

                active = false;
                callbacksRef.current.onCapture(digits.length === 12 ? `0${digits}` : digits);
                callbacksRef.current.onClose();
            }, () => {});
        } catch (scannerError) {
            setError(scannerError.message || 'Unable to start the barcode scanner.');
        }

        return () => {
            active = false;
            if (scanner) scanner.clear().catch(() => {});
        };
    }, []);

    return <div className="modal-backdrop qr-modal-backdrop qr-scan-backdrop barcode-capture-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
        <section className="modal-card qr-scanner-modal" role="dialog" aria-modal="true" aria-labelledby="product-barcode-scanner-title">
            <div className="modal-heading">
                <div><span className="eyebrow">{tUI('PRODUCT CODES')}</span><h2 id="product-barcode-scanner-title">{tUI('Scan product barcode')}</h2></div>
                <button type="button" className="icon-button" onClick={onClose} aria-label={tUI('Close')}><X size={18} strokeWidth={1.85} /></button>
            </div>
            <p className="qr-scanner-help">{tUI('Point the camera at the product barcode. It will fill the barcode field automatically.')}</p>
            <p className="qr-scanner-help">{tUI('Keep the barcode flat, in focus, and inside the scan box.')}</p>
            <p className="qr-scanner-camera-note">{tUI('Camera access requires HTTPS or localhost.')}</p>
            <ScanSoundControl context="product" tUI={tUI} />
            {error && <p className="qr-scanner-error" role="alert">{tUI(error)}</p>}
            <div id={SCANNER_ID} className="qr-scanner-view" />
            <div className="modal-actions no-print"><button type="button" className="button button-outline" onClick={onClose}>{tUI('Cancel')}</button></div>
        </section>
    </div>;
}
