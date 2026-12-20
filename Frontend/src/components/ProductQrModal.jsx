import React, { useRef } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import { createProductQrValue } from '../utils/productQr';

const EAN_L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const EAN_G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
const EAN_R = ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100'];
const EAN_PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];

function ean13Modules(value) {
    const digits = String(value || '').replace(/\D/g, '');
    if (digits.length !== 13) return '';
    const parity = EAN_PARITY[Number(digits[0])];
    return `101${digits.slice(1, 7).split('').map((digit, index) => (parity[index] === 'L' ? EAN_L : EAN_G)[Number(digit)]).join('')}01010${digits.slice(7).split('').map(digit => EAN_R[Number(digit)]).join('')}101`;
}

export default function ProductQrModal({ product, tUI, money, onClose }) {
    const canvasRef = useRef(null);
    const modalRef = useRef(null);
    const barcodeModules = ean13Modules(product.barcode);

    function printCode(codeType) {
        const modal = modalRef.current;
        if (!modal) return;

        modal.dataset.printMode = codeType;
        const clearPrintMode = () => {
            delete modal.dataset.printMode;
        };
        window.addEventListener('afterprint', clearPrintMode, { once: true });
        window.print();
    }

    function downloadQr() {
        const canvas = canvasRef.current;
        if (!canvas) return;

        const link = document.createElement('a');
        link.download = `product-${product.id}-qr.png`;
        link.href = canvas.toDataURL('image/png');
        link.click();
    }

    return <div className="modal-backdrop qr-modal-backdrop qr-print-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
        <section ref={modalRef} className="modal-card qr-modal-card" role="dialog" aria-modal="true" aria-labelledby="product-qr-title">
            <div className="modal-heading no-print">
                <div><span className="eyebrow">{tUI('PRODUCT CODES')}</span><h2 id="product-qr-title">{tUI(product.name)}</h2></div>
                <button type="button" className="icon-button" onClick={onClose} aria-label={tUI('Close')}>×</button>
            </div>
            <div className="product-qr-print-heading"><h2>{tUI(product.name)}</h2><p>{tUI(product.category)} · {money(product.salePrice ?? product.price)}</p></div>
            <div className="product-qr-image"><QRCodeCanvas ref={canvasRef} value={createProductQrValue(product.id)} size={256} level="M" marginSize={4} title={`${product.name} QR code`} /></div>
            <p className="product-qr-help no-print">{tUI('This QR code identifies the product for quick POS scanning.')}</p>
            <div className="product-barcode-wrap"><svg className="product-barcode" viewBox="0 0 234 116" role="img" aria-label={`${tUI('Barcode')} ${product.barcode}`}>
                {barcodeModules.split('').flatMap((module, index) => module === '1' ? [<rect key={index} x={index * 2 + 22} y="2" width="2" height={index < 3 || (index >= 45 && index < 50) || index >= 92 ? 94 : 80} />] : [])}
                <text x="117" y="111" textAnchor="middle">{product.barcode}</text>
            </svg></div>
            <p className="product-qr-help product-barcode-help">{tUI('Scan this barcode at the POS to add the product to an order.')}</p>
            <div className="modal-actions qr-modal-actions no-print">
                <button type="button" className="button button-outline" onClick={onClose}>{tUI('Cancel')}</button>
                <button type="button" className="button button-outline" onClick={() => printCode('qr')}>{tUI('Print QR')}</button>
                <button type="button" className="button button-outline" onClick={() => printCode('barcode')}>{tUI('Print barcode')}</button>
                <button type="button" className="button button-primary" onClick={downloadQr}>{tUI('Download QR')}</button>
            </div>
        </section>
    </div>;
}
