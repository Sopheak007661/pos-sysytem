import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Plus, Printer, QrCode, Save, X } from 'lucide-react';
import { Logo } from './common';
import { createPortal } from 'react-dom';
import OrderEditModal from './OrderEditModal';
import ProfileModal from './ProfileModal';
import RecordPrintModal from './RecordPrintModal';
import { assetUrl } from '../services/api';

const BarcodeCaptureModal = React.lazy(() => import('./BarcodeCaptureModal'));

function ProductBarcodeField({ productDraft, tUI }) {
    const [scannerOpen, setScannerOpen] = useState(false);
    const [scanSucceeded, setScanSucceeded] = useState(false);
    const inputRef = useRef(null);
    const audioContextRef = useRef(null);

    useEffect(() => () => {
        audioContextRef.current?.close().catch(() => {});
    }, []);

    useEffect(() => {
        if (!scanSucceeded) return undefined;
        const timer = window.setTimeout(() => setScanSucceeded(false), 2000);
        return () => window.clearTimeout(timer);
    }, [scanSucceeded]);

    function openScanner() {
        const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
        if (!audioContextRef.current && AudioContextConstructor) {
            audioContextRef.current = new AudioContextConstructor();
        }
        audioContextRef.current?.resume().catch(() => {});
        setScannerOpen(true);
    }

    function captureBarcode(barcode) {
        if (inputRef.current) inputRef.current.value = barcode;
        setScanSucceeded(true);
        const audioContext = audioContextRef.current;
        if (audioContext?.state === 'running') {
            const startAt = audioContext.currentTime;
            [1200, 1650].forEach((frequency, index) => {
                const start = startAt + index * 0.18;
                const oscillator = audioContext.createOscillator();
                const volume = audioContext.createGain();
                oscillator.type = 'sine';
                oscillator.frequency.value = frequency;
                volume.gain.setValueAtTime(0.0001, start);
                volume.gain.exponentialRampToValueAtTime(0.9, start + 0.015);
                volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
                oscillator.connect(volume);
                volume.connect(audioContext.destination);
                oscillator.start(start);
                oscillator.stop(start + 0.17);
            });
        } else {
            window.navigator.vibrate?.([130, 60, 130]);
        }
        setScannerOpen(false);
    }

    return <>
        <div className="field-label field-full">
            <label htmlFor="product-barcode-input">{tUI('Barcode')}</label>
            <div className="barcode-entry-row">
                <input ref={inputRef} className="text-field" id="product-barcode-input" name="barcode" defaultValue={productDraft.barcode || ''} inputMode="numeric" pattern="[0-9]{13}" maxLength="13" placeholder={tUI('Generated automatically if left blank')} />
                <button type="button" className="button button-utility barcode-scan-button" onClick={openScanner}><QrCode size={18} strokeWidth={1.85} />{tUI('Scan')}</button>
            </div>
        </div>
        {scannerOpen && createPortal(<React.Suspense fallback={null}><BarcodeCaptureModal tUI={tUI} onCapture={captureBarcode} onClose={() => setScannerOpen(false)} /></React.Suspense>, document.body)}
        {scanSucceeded && createPortal(<div className="barcode-scan-success" role="status" aria-live="polite"><span className="barcode-scan-success-icon" aria-hidden="true"><CheckCircle2 size={20} strokeWidth={2} /></span><span><strong>{tUI('Barcode captured')}</strong></span><button type="button" onClick={() => setScanSucceeded(false)} aria-label={tUI('Close')}><X size={16} strokeWidth={1.85} /></button></div>, document.body)}
    </>;
}

export default function Modals({ app }) {
    const { productDraft, setProductDraft, tUI, saveProduct, userDraft, setUserDraft, saveUser,
        receipt, setReceipt, language, money, orderDraft, products, orderSaved, setOrderDraft, notify,
        recordToPrint, setRecordToPrint, profileOpen, setProfileOpen, currentUser, profileSaved, taxRate,
        categories = [] } = app;
    const [productImageFile, setProductImageFile] = useState(null);
    const [productImageUrl, setProductImageUrl] = useState('');
    const [filePreview, setFilePreview] = useState('');

    useEffect(() => {
        setProductImageFile(null);
        setProductImageUrl(productDraft?.image?.startsWith('http') ? productDraft.image : '');
    }, [productDraft]);

    useEffect(() => {
        if (!productImageFile) {
            setFilePreview('');
            return undefined;
        }

        const previewUrl = URL.createObjectURL(productImageFile);
        setFilePreview(previewUrl);
        return () => URL.revokeObjectURL(previewUrl);
    }, [productImageFile]);

    if (profileOpen) return <ProfileModal currentUser={currentUser} tUI={tUI} notify={notify} onSaved={profileSaved} onClose={() => setProfileOpen(false)} />;
    if (recordToPrint) return <RecordPrintModal recordToPrint={recordToPrint} tUI={tUI} money={money} language={language} onClose={() => setRecordToPrint(null)} />;
    if (orderDraft) return <OrderEditModal order={orderDraft} products={products} tUI={tUI} money={money} notify={notify} onSaved={orderSaved} onClose={() => setOrderDraft(null)} taxRate={taxRate} />;
    if (productDraft) {
        const previewImage = filePreview || productImageUrl || (productDraft.image ? assetUrl(productDraft.image) : '');
        return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setProductDraft(null); }}><section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="product-modal-title"><div className="modal-heading"><div><span className="eyebrow">{tUI('A NEW FAVORITE')}</span><h2 id="product-modal-title">{tUI(productDraft.id ? 'Edit product' : 'Add to the menu')}</h2></div><button type="button" className="icon-button" onClick={() => setProductDraft(null)} aria-label={tUI('Close')}><X size={18} strokeWidth={1.85} /></button></div><form onSubmit={saveProduct}><div className="form-grid"><label className="field-label field-full">{tUI('Product name')}<input className="text-field" name="name" defaultValue={productDraft.name} required maxLength="80" /></label><label className="field-label">{tUI('Category')}<select className="text-field" name="category" defaultValue={productDraft.category || ''} required><option value="" disabled>{tUI('Select a category')}</option>{categories.map(category => <option key={category} value={category}>{tUI(category)}</option>)}</select></label><label className="field-label">{tUI('Price')}<input className="text-field" type="number" name="price" defaultValue={productDraft.price} min="0.01" step="0.01" required /></label><ProductBarcodeField productDraft={productDraft} tUI={tUI} /><label className="field-label field-full">{tUI('Short description')}<input className="text-field" name="description" defaultValue={productDraft.description} maxLength="120" /></label>{previewImage && <div className="category-image-preview field-full"><img src={previewImage} alt={tUI('Product image')} /></div>}<label className="field-label field-full">{tUI('Upload product image')}<input className="text-field" type="file" name="image" accept="image/jpeg,image/png,image/webp" onChange={event => { const file = event.target.files?.[0] || null; setProductImageFile(file); if (file) setProductImageUrl(''); }} /><small>{tUI('JPG, PNG, or WebP. Maximum size: 2 MB.')}</small></label><label className="field-label field-full">{tUI('Or image URL')}<input className="text-field" type="url" name="imageUrl" value={productImageUrl} onChange={event => { setProductImageUrl(event.target.value); if (event.target.value) { setProductImageFile(null); const fileInput = event.currentTarget.form.elements.namedItem('image'); if (fileInput) fileInput.value = ''; } }} placeholder="https://example.com/product.jpg" /></label><label className="checkbox-label field-full"><input type="checkbox" name="available" defaultChecked={productDraft.available} /> {tUI('Available to order')}</label></div><div className="modal-actions"><button type="button" className="button button-outline" onClick={() => setProductDraft(null)}>{tUI('Cancel')}</button><button className="button button-primary" disabled={!categories.length}>{productDraft.id ? <Save size={18} strokeWidth={1.85} /> : <Plus size={18} strokeWidth={2} />}{tUI(productDraft.id ? 'Save' : 'Add')}</button></div></form></section></div>;
    }
    if (userDraft) return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setUserDraft(null); }}><section className="modal-card" role="dialog" aria-modal="true"><div className="modal-heading"><div><span className="eyebrow">{tUI('YOUR GOOD PEOPLE')}</span><h2>{tUI(userDraft.id ? 'Update cashier' : 'Add a cashier')}</h2></div><button type="button" className="icon-button" onClick={() => setUserDraft(null)} aria-label={tUI('Close')}><X size={18} strokeWidth={1.85} /></button></div><form onSubmit={saveUser}><label className="field-label">{tUI('Full name')}<input className="text-field" name="name" defaultValue={userDraft.name} required maxLength="80" /></label><label className="field-label">{tUI('Login email')}<input className="text-field" type="email" name="email" defaultValue={userDraft.email} required /></label><label className="field-label">{tUI('Password')}<input className="text-field" type="password" name="password" placeholder={tUI(userDraft.id ? 'Leave blank to keep current password' : 'At least 6 characters')} /></label>{userDraft.id && <label className="checkbox-label"><input type="checkbox" name="active" defaultChecked={userDraft.active !== false} /> {tUI('Account can sign in')}</label>}<div className="modal-actions"><button type="button" className="button button-outline" onClick={() => setUserDraft(null)}>{tUI('Cancel')}</button><button className="button button-primary">{userDraft.id ? <Save size={18} strokeWidth={1.85} /> : <Plus size={18} strokeWidth={2} />}{tUI(userDraft.id ? 'Save' : 'Add')}</button></div></form></section></div>;
    if (receipt) return <div className="modal-backdrop receipt-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setReceipt(null); }}><section className="receipt-card" role="dialog" aria-modal="true"><div className="receipt-top"><Logo /><button className="icon-button no-print" onClick={() => setReceipt(null)} aria-label={tUI('Close')}><X size={18} strokeWidth={1.85} /></button></div><div className="receipt-title"><span className="eyebrow">{tUI('MADE WITH A LITTLE LOVE')}</span><h2>{tUI('Thank you!')}</h2><p>{new Date(receipt.createdAt).toLocaleString(language === 'km' ? 'km-KH' : 'en-US')}</p></div><div className="receipt-meta"><span>{tUI('Invoice')}</span><strong>{receipt.invoice}</strong><span>{tUI('Customer')}</span><strong>{receipt.customerName || tUI('Walk-in')}</strong>{receipt.loyaltyCard && <><span>{tUI('Save points card')}</span><strong>{receipt.loyaltyCard.name} ({receipt.loyaltyCard.code})</strong></>}</div><div className="receipt-lines">{receipt.items.map((item, index) => <div className="receipt-line" key={item.orderItemId ?? `${item.id}-${index}`}><span>{item.quantity} × {tUI(item.name)}{item.promotionName && <small className="receipt-promotion-note">{item.promotionName}{item.discountPercent ? ` · ${item.discountPercent}% ${tUI('OFF')}` : ''}</small>}</span><strong>{money(item.price * item.quantity)}</strong></div>)}</div><div className="receipt-totals"><div><span>{tUI('Subtotal')}</span><span>{money(receipt.subtotal)}</span></div>{Number(receipt.loyaltyDiscount || 0) > 0 && <div><span>{tUI('Save points discount')}{receipt.loyaltyRewardLabel ? ` (${receipt.loyaltyRewardLabel})` : ''}</span><span>-{money(receipt.loyaltyDiscount)}</span></div>}<div><span>{tUI('Tax')} ({taxRate}%)</span><span>{money(receipt.tax)}</span></div><div className="receipt-total"><strong>{tUI('Total')}</strong><strong>{money(receipt.total)}</strong></div></div><div className="receipt-footer">{tUI('Paid by')} {tUI(receipt.paymentMethod)}<br />{tUI('Have a lovely day. Come back soon!')}</div><button className="button button-primary button-wide no-print" onClick={() => window.print()}><Printer size={18} strokeWidth={1.85} />{tUI('Print')}</button></section></div>;
    return null;
}
