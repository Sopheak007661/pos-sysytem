import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Copy, ExternalLink, MapPin, Phone, Plus, Printer, QrCode, Save, Send, X } from 'lucide-react';
import { Logo } from './common';
import { createPortal } from 'react-dom';
import OrderEditModal from './OrderEditModal';
import ProfileModal from './ProfileModal';
import RecordPrintModal from './RecordPrintModal';
import { api, assetUrl } from '../services/api';
import { buildDeliveryShareText, getFulfillmentLabel, getOrderCoordinates, getOrderMapsUrl, hasDeliveryDetails } from '../utils/orderLocation';

import { playBarcodeScanSound, unlockAudio } from '../utils/sound';

const BarcodeCaptureModal = React.lazy(() => import('./BarcodeCaptureModal'));

function ProductBarcodeField({ productDraft, tUI }) {
    const [scannerOpen, setScannerOpen] = useState(false);
    const [capturedCode, setCapturedCode] = useState('');
    const inputRef = useRef(null);
    const closeTimerRef = useRef(null);

    useEffect(() => {
        if (!capturedCode) return undefined;
        const timer = window.setTimeout(() => setCapturedCode(''), 2800);
        return () => window.clearTimeout(timer);
    }, [capturedCode]);

    useEffect(() => () => {
        if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    }, []);

    function openScanner() {
        unlockAudio();
        setScannerOpen(true);
    }

    function captureBarcode(barcode) {
        if (inputRef.current) inputRef.current.value = barcode;
        playBarcodeScanSound();
        setCapturedCode(barcode);
        if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = window.setTimeout(() => {
            closeTimerRef.current = null;
            setScannerOpen(false);
        }, 150);
    }

    return <>
        <div className="field-label field-full">
            <label htmlFor="product-barcode-input">{tUI('Barcode')}</label>
            <div className="barcode-entry-row">
                <input
                    ref={inputRef}
                    className="text-field"
                    id="product-barcode-input"
                    name="barcode"
                    defaultValue={productDraft.barcode || ''}
                    inputMode="numeric"
                    pattern="[0-9]{13}"
                    maxLength="13"
                    placeholder={tUI('Generated automatically if left blank')}
                    onKeyDown={event => {
                        if (event.key !== 'Enter') return;
                        event.preventDefault();
                        const digits = String(event.currentTarget.value || '').replace(/\D/g, '');
                        if (digits.length === 12 || digits.length === 13) {
                            const normalized = digits.length === 12 ? `0${digits}` : digits;
                            event.currentTarget.value = normalized;
                            unlockAudio();
                            playBarcodeScanSound();
                            setCapturedCode(normalized);
                        }
                    }}
                />
                <button type="button" className="button button-utility barcode-scan-button" onClick={openScanner}><QrCode size={18} strokeWidth={1.85} />{tUI('Scan')}</button>
            </div>
        </div>
        {scannerOpen && createPortal(<React.Suspense fallback={null}><BarcodeCaptureModal tUI={tUI} onCapture={captureBarcode} onClose={() => setScannerOpen(false)} /></React.Suspense>, document.body)}
        {capturedCode && createPortal(<div className="barcode-scan-success" role="status" aria-live="polite"><span className="barcode-scan-success-icon" aria-hidden="true"><CheckCircle2 size={20} strokeWidth={2} /></span><span><strong>{tUI('Barcode captured')}</strong><small>{capturedCode}</small></span><button type="button" onClick={() => setCapturedCode('')} aria-label={tUI('Close')}><X size={16} strokeWidth={1.85} /></button></div>, document.body)}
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
    if (receipt) return <div className="modal-backdrop receipt-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setReceipt(null); }}><section className="receipt-card" role="dialog" aria-modal="true"><div className="receipt-top"><Logo /><button className="icon-button no-print" onClick={() => setReceipt(null)} aria-label={tUI('Close')}><X size={18} strokeWidth={1.85} /></button></div><div className="receipt-title"><span className="eyebrow">{tUI('MADE WITH A LITTLE LOVE')}</span><h2>{tUI('Thank you!')}</h2><p>{new Date(receipt.createdAt).toLocaleString(language === 'km' ? 'km-KH' : 'en-US')}</p></div><ReceiptOrderMeta receipt={receipt} tUI={tUI} notify={notify} /><div className="receipt-lines">{receipt.items.map((item, index) => <div className="receipt-line" key={item.orderItemId ?? `${item.id}-${index}`}><span>{item.quantity} × {tUI(item.name)}{item.promotionName && <small className="receipt-promotion-note">{item.promotionName}{item.discountPercent ? ` · ${item.discountPercent}% ${tUI('OFF')}` : ''}</small>}</span><strong>{money(item.price * item.quantity)}</strong></div>)}</div><div className="receipt-totals"><div><span>{tUI('Subtotal')}</span><span>{money(receipt.subtotal)}</span></div>{Number(receipt.loyaltyDiscount || 0) > 0 && <div><span>{tUI('Save points discount')}{receipt.loyaltyRewardLabel ? ` (${receipt.loyaltyRewardLabel})` : ''}</span><span>-{money(receipt.loyaltyDiscount)}</span></div>}<div><span>{tUI('Tax')} ({taxRate}%)</span><span>{money(receipt.tax)}</span></div><div className="receipt-total"><strong>{tUI('Total')}</strong><strong>{money(receipt.total)}</strong></div></div><div className="receipt-footer">{tUI('Paid by')} {tUI(receipt.paymentMethod)}<br />{tUI('Have a lovely day. Come back soon!')}</div><SendInvoiceToBot receipt={receipt} tUI={tUI} notify={notify} language={language} /><button className="button button-primary button-wide no-print" onClick={() => window.print()}><Printer size={18} strokeWidth={1.85} />{tUI('Print')}</button></section></div>;
    return null;
}

function ReceiptOrderMeta({ receipt, tUI, notify }) {
    const fulfillmentLabel = getFulfillmentLabel(receipt, tUI);
    const mapsUrl = getOrderMapsUrl(receipt);
    const coords = getOrderCoordinates(receipt);
    const showDeliveryBox = hasDeliveryDetails(receipt) || Boolean(receipt.customerNotes);

    function handleCopyDelivery() {
        const text = buildDeliveryShareText(receipt, tUI);
        if (!text) return;
        navigator.clipboard?.writeText(text)
            .then(() => notify(tUI('Delivery info copied.')))
            .catch(() => notify(tUI('Could not copy delivery info.')));
    }

    return (
        <>
            <div className="receipt-meta">
                <span>{tUI('Invoice')}</span><strong>{receipt.invoice}</strong>
                <span>{tUI('Customer')}</span><strong>{receipt.customerName || tUI('Walk-in')}</strong>
                {receipt.customerPhone && (
                    <>
                        <span>{tUI('Phone')}</span>
                        <strong>
                            <a className="receipt-phone-link" href={`tel:${String(receipt.customerPhone).replace(/\s+/g, '')}`}>
                                <Phone size={12} strokeWidth={2} aria-hidden="true" /> {receipt.customerPhone}
                            </a>
                        </strong>
                    </>
                )}
                {fulfillmentLabel && (
                    <>
                        <span>{tUI('Order type')}</span>
                        <strong>{fulfillmentLabel}</strong>
                    </>
                )}
                {receipt.loyaltyCard && (
                    <>
                        <span>{tUI('Save points card')}</span>
                        <strong>{receipt.loyaltyCard.name} ({receipt.loyaltyCard.code})</strong>
                    </>
                )}
            </div>
            {showDeliveryBox && (
                <div className="receipt-delivery-box">
                    {receipt.deliveryAddress && (
                        <div className="receipt-delivery-row">
                            <span className="receipt-delivery-label"><MapPin size={13} strokeWidth={2} aria-hidden="true" /> {tUI('Delivery Address')}</span>
                            <strong className="receipt-delivery-value">{receipt.deliveryAddress}</strong>
                        </div>
                    )}
                    {coords && (
                        <div className="receipt-delivery-row">
                            <span className="receipt-delivery-label">{tUI('GPS Coordinates')}</span>
                            <span className="receipt-delivery-value">{coords.lat}, {coords.lng}</span>
                        </div>
                    )}
                    {receipt.customerNotes && (
                        <div className="receipt-delivery-row">
                            <span className="receipt-delivery-label">{tUI('Notes')}</span>
                            <strong className="receipt-delivery-value">{receipt.customerNotes}</strong>
                        </div>
                    )}
                    {mapsUrl && (
                        <div className="receipt-delivery-actions no-print">
                            <a className="button button-utility button-small receipt-map-button" href={mapsUrl} target="_blank" rel="noreferrer">
                                <MapPin size={14} strokeWidth={2} aria-hidden="true" />
                                <span>{tUI('Open Map Location')}</span>
                                <ExternalLink size={12} strokeWidth={2} aria-hidden="true" />
                            </a>
                            <button type="button" className="button button-outline button-small" onClick={handleCopyDelivery}>
                                <Copy size={13} strokeWidth={2} aria-hidden="true" />
                                <span>{tUI('Copy')}</span>
                            </button>
                        </div>
                    )}
                    {mapsUrl && (
                        <div className="receipt-delivery-print-url">{tUI('Map link')}: {mapsUrl}</div>
                    )}
                </div>
            )}
        </>
    );
}

function SendInvoiceToBot({ receipt, tUI, notify, language }) {
    const [phone, setPhone] = useState(receipt?.customerPhone || '');
    const [sending, setSending] = useState(false);
    const [status, setStatus] = useState(receipt?.customerBotInvoice?.sent ? 'sent' : '');

    useEffect(() => {
        setPhone(receipt?.customerPhone || '');
        setStatus(receipt?.customerBotInvoice?.sent ? 'sent' : '');
    }, [receipt?.id, receipt?.customerPhone, receipt?.customerBotInvoice?.sent]);

    async function handleSend(event) {
        event.preventDefault();
        const cleaned = phone.trim();
        if (!cleaned) {
            notify(tUI('Enter customer phone number first.'));
            return;
        }
        setSending(true);
        setStatus('');
        try {
            const res = await api.post(`/customer-bot/orders/${encodeURIComponent(receipt.id)}/send-invoice`, {
                phone: cleaned,
                language
            });
            setStatus('sent');
            notify(res?.subscriberName
                ? `${tUI('Invoice sent to Telegram bot')}: ${res.subscriberName}`
                : tUI('Invoice sent to Telegram bot.'));
        } catch (error) {
            setStatus('error');
            notify(tUI(error.message));
        } finally {
            setSending(false);
        }
    }

    return (
        <form className="receipt-bot-send no-print" onSubmit={handleSend}>
            <label className="field-label">
                <span>{tUI('Send invoice to customer Telegram bot')}</span>
                <div className="receipt-bot-send-row">
                    <input
                        className="text-field"
                        type="tel"
                        value={phone}
                        onChange={event => setPhone(event.target.value)}
                        placeholder={tUI('Customer phone')}
                        disabled={sending}
                    />
                    <button type="submit" className="button button-utility" disabled={sending}>
                        <Send size={15} strokeWidth={1.85} aria-hidden="true" />
                        {tUI(sending ? 'Sending...' : 'Send')}
                    </button>
                </div>
            </label>
            {status === 'sent' && <small className="receipt-bot-feedback is-sent">{tUI('Invoice sent to Telegram bot.')}</small>}
        </form>
    );
}
