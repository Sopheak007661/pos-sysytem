import React, { Suspense, lazy, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Bot, CheckCircle2, Gift, Minus, Plus, QrCode, Search, ShoppingBag, Trash2, X } from 'lucide-react';
import { api, assetUrl } from '../services/api';
import LoyaltyCardModal from './LoyaltyCardModal';
import LoyaltyCardQrModal from './LoyaltyCardQrModal';
import { parseLoyaltyQrValue } from '../utils/loyaltyQr';
import { playLoyaltyVerifySound, playScanErrorSound, unlockAudio } from '../utils/sound';

const ProductQrScanner = lazy(() => import('./ProductQrScanner'));

export default function Cart({ app, customer = false }) {
    const { tUI, cartCount, cart, customerName, setCustomerName, customerPhone, setCustomerPhone,
        sendCustomerBotInvoice, setSendCustomerBotInvoice,
        changeQuantity, clearCart, removeCartItem, total, subtotal, tax, taxRate, paymentMethod, setPaymentMethod, submitOrder,
        orderPending, money, shiftIsOpen, notify, settings,
        loyaltyCard, attachLoyaltyCard, lookupLoyaltyCard, clearLoyaltyCard,
        loyaltyRewardId, setLoyaltyRewardId, selectedLoyaltyReward, loyaltyDiscount } = app;
    const [removalItemId, setRemovalItemId] = useState(null);
    const [loyaltyCode, setLoyaltyCode] = useState('');
    const [findingCard, setFindingCard] = useState(false);
    const [scannerOpen, setScannerOpen] = useState(false);
    const [cardModalOpen, setCardModalOpen] = useState(false);
    const [qrCard, setQrCard] = useState(null);
    const [botLookup, setBotLookup] = useState({ status: 'idle', name: '', botReady: false });

    useEffect(() => {
        if (!removalItemId) return undefined;
        const timer = window.setTimeout(() => setRemovalItemId(null), 2000);
        return () => window.clearTimeout(timer);
    }, [removalItemId]);

    useEffect(() => {
        if (customer) return undefined;
        const digits = String(customerPhone || '').replace(/\D+/g, '');
        if (digits.length < 7) {
            setBotLookup({ status: 'idle', name: '', botReady: false });
            return undefined;
        }
        let cancelled = false;
        setBotLookup(prev => ({ ...prev, status: 'checking' }));
        const timer = window.setTimeout(() => {
            api.get(`/customer-bot/subscribers/lookup?phone=${encodeURIComponent(customerPhone.trim())}`)
                .then(res => {
                    if (cancelled) return;
                    if (res?.found) {
                        setBotLookup({
                            status: 'found',
                            name: res.subscriber?.name || '',
                            botReady: Boolean(res.botReady)
                        });
                    } else {
                        setBotLookup({
                            status: 'not_found',
                            name: '',
                            botReady: Boolean(res?.botReady)
                        });
                    }
                })
                .catch(() => {
                    if (!cancelled) setBotLookup({ status: 'idle', name: '', botReady: false });
                });
        }, 380);
        return () => {
            cancelled = true;
            window.clearTimeout(timer);
        };
    }, [customer, customerPhone]);

    async function findLoyaltyCard(rawValue = loyaltyCode) {
        unlockAudio();
        const cleaned = parseLoyaltyQrValue(rawValue);
        if (!cleaned) {
            playScanErrorSound();
            notify(tUI('Scan a save points QR code or enter the card code / phone number.'));
            return;
        }
        setFindingCard(true);
        try {
            const card = await lookupLoyaltyCard(cleaned);
            setLoyaltyCode('');
            if (card?.hasExpiredPromotion || card?.expiredRewards?.length > 0) {
                playScanErrorSound();
            } else {
                playLoyaltyVerifySound();
                notify(`${tUI('Save points card verified')}: ${card.name}`);
            }
        } catch (error) {
            playScanErrorSound();
            notify(tUI(error.message));
        } finally {
            setFindingCard(false);
        }
    }

    function handleLoyaltyScan(decodedText) {
        unlockAudio();
        const cleaned = parseLoyaltyQrValue(decodedText);
        if (!cleaned) {
            playScanErrorSound();
            return { message: 'This is not a save points QR code.', tone: 'error' };
        }
        setScannerOpen(false);
        void findLoyaltyCard(cleaned);
        return { message: 'Verifying save points card...', tone: 'success' };
    }

    return <>
        <div className="order-panel-head"><h2>{tUI('YOUR ORDER')}</h2><div className="order-panel-head-actions">{cart.length > 0 && <button type="button" className="cart-clear-button button-danger-soft" onClick={clearCart} disabled={orderPending} aria-label={tUI('Clear')} title={tUI('Clear')}><Trash2 size={16} strokeWidth={1.85} aria-hidden="true" /></button>}<span className="item-count">{cartCount}</span></div></div>
        {!customer && <div className="cart-loyalty-box">
            <div className="cart-loyalty-head">
                <span>{tUI('Save points card')}</span>
                {!loyaltyCard && <button type="button" className="text-button icon-text-inline" onClick={() => setCardModalOpen(true)} disabled={orderPending}><Plus size={14} strokeWidth={2} aria-hidden="true" /><span>{tUI('New card')}</span></button>}
            </div>
            {loyaltyCard ? (() => {
                const next = loyaltyCard.nextReward;
                const isExpiredCard = Boolean(loyaltyCard.isExpiredCard || !next);
                const nextComplete = Boolean(next && (next.isComplete ?? (loyaltyCard.cycleVisits >= next.requiredVisits && loyaltyCard.cycleSpend >= next.requiredSpend)));
                const expiredRewards = loyaltyCard.expiredRewards || [];
                const hasExpiredPromo = Boolean(loyaltyCard.hasExpiredPromotion || expiredRewards.length > 0);
                const eligibleRewards = isExpiredCard
                    ? []
                    : (loyaltyCard.availableRewards || []).filter(reward => !reward.isExpired && (nextComplete || reward.source === 'rule'));
                return <div className="cart-loyalty-attached">
                    <div className="cart-loyalty-info">
                        <div>
                            <strong className="cart-loyalty-name-row">
                                <span>{loyaltyCard.name}</span>
                                {!isExpiredCard && <span className="loyalty-verified-badge"><CheckCircle2 size={12} strokeWidth={2.4} aria-hidden="true" />{tUI('Verified')}</span>}
                            </strong>
                            <span>{loyaltyCard.code} · {loyaltyCard.phone}</span>
                            <small>{loyaltyCard.totalVisits} {tUI('visits')} · {money(loyaltyCard.totalSpent)}</small>
                            {next && <small>{tUI('Cycle')}: {loyaltyCard.cycleVisits}/{next.requiredVisits} · {money(loyaltyCard.cycleSpend)}/{money(next.requiredSpend)}{nextComplete ? ` / ${next.rewardTitle}` : ''}</small>}
                        </div>
                        <div className="cart-loyalty-card-actions">
                            <button type="button" className="icon-button" onClick={() => setQrCard(loyaltyCard)} disabled={orderPending} title={tUI('QR')} aria-label={tUI('QR')}><QrCode size={16} strokeWidth={1.85} aria-hidden="true" /></button>
                            <button type="button" className="icon-button danger-icon" onClick={clearLoyaltyCard} disabled={orderPending} aria-label={tUI('Remove save points card')} title={tUI('Remove save points card')}><X size={16} strokeWidth={2} aria-hidden="true" /></button>
                        </div>
                    </div>
                    {isExpiredCard && <div className="cart-loyalty-expired" role="alert">
                        <AlertTriangle size={15} strokeWidth={2} aria-hidden="true" /><span>{tUI('This save points card is expired.')}</span>
                    </div>}
                    {!isExpiredCard && hasExpiredPromo && <div className="cart-loyalty-expired" role="alert">
                        <AlertTriangle size={15} strokeWidth={2} aria-hidden="true" /><span>{tUI('This promotion is expired.')}{expiredRewards.length > 0 ? ` (${expiredRewards.map(reward => reward.title).join(', ')})` : ''}</span>
                    </div>}
                    {eligibleRewards.length > 0 && <label className="payment-select cart-loyalty-reward-select">
                        <span>{tUI('Use available reward')}</span>
                        <select value={loyaltyRewardId || ''} disabled={orderPending} onChange={event => setLoyaltyRewardId(event.target.value ? Number(event.target.value) : null)}>
                            <option value="">{tUI('Collect points only (no reward)')}</option>
                            {eligibleRewards.map(reward => <option key={reward.id} value={reward.id}>{reward.title}</option>)}
                        </select>
                    </label>}
                    {selectedLoyaltyReward?.type === 'free_product' && <div className="cart-loyalty-free-note"><Gift size={14} strokeWidth={1.85} aria-hidden="true" /><span>{tUI('Free item included')}: <strong>{tUI(selectedLoyaltyReward.rewardProduct?.name || selectedLoyaltyReward.title)}</strong></span></div>}
                </div>;
            })() : <div className="cart-loyalty-lookup">
                <input
                    className="text-field"
                    value={loyaltyCode}
                    onChange={event => setLoyaltyCode(event.target.value)}
                    onKeyDown={event => {
                        if (event.key === 'Enter') {
                            event.preventDefault();
                            void findLoyaltyCard();
                        }
                    }}
                    placeholder={tUI('Code / phone')}
                    aria-label={tUI('Save points card code or phone')}
                    disabled={orderPending}
                />
                <button type="button" className="button button-utility" onClick={() => void findLoyaltyCard()} disabled={orderPending || findingCard} title={tUI('Find')} aria-label={tUI('Find')}><Search size={15} strokeWidth={2} aria-hidden="true" /></button>
                <button type="button" className="button button-utility cart-loyalty-scan-btn" onClick={() => { unlockAudio(); setScannerOpen(true); }} disabled={orderPending} title={tUI('Scan save points QR')} aria-label={tUI('Scan save points QR')}><QrCode size={16} strokeWidth={1.85} aria-hidden="true" /></button>
            </div>}
        </div>}
        {customer
            ? <><label className="field-label">{tUI('Your name')}<input className="text-field" value={customerName} onChange={event => setCustomerName(event.target.value)} placeholder={tUI('Name for the order')} required disabled={orderPending} /></label><label className="field-label">{tUI('Phone or contact')}<input className="text-field" value={customerPhone} onChange={event => setCustomerPhone(event.target.value)} placeholder={tUI('How can we reach you?')} disabled={orderPending} /></label></>
            : <>
                <label className="customer-field"><input className="text-field" value={customerName} onChange={event => setCustomerName(event.target.value)} placeholder={tUI('Customer name')} aria-label={tUI('Customer name')} disabled={orderPending} /></label>
                <div className="cart-bot-phone-wrap">
                    <input
                        className="text-field"
                        type="tel"
                        value={customerPhone}
                        onChange={event => setCustomerPhone(event.target.value)}
                        placeholder={tUI('Customer phone (Telegram invoice)')}
                        aria-label={tUI('Customer phone (Telegram invoice)')}
                        disabled={orderPending}
                    />
                    {botLookup.status !== 'idle' && (
                        <div className={`cart-bot-status is-${botLookup.status}`}>
                            <Bot size={13} strokeWidth={2} aria-hidden="true" />
                            <span>
                                {botLookup.status === 'checking' && tUI('Checking bot...')}
                                {botLookup.status === 'found' && `${tUI('Joined bot')}${botLookup.name ? `: ${botLookup.name}` : ''}`}
                                {botLookup.status === 'not_found' && tUI('Not in bot yet')}
                            </span>
                        </div>
                    )}
                    {botLookup.status === 'found' && setSendCustomerBotInvoice && (
                        <label className="checkbox-label cart-bot-send-toggle">
                            <input
                                type="checkbox"
                                checked={Boolean(sendCustomerBotInvoice)}
                                disabled={orderPending}
                                onChange={event => setSendCustomerBotInvoice(event.target.checked)}
                            />
                            {tUI('Send invoice to Telegram bot')}
                        </label>
                    )}
                </div>
            </>}
        {cart.length ? <div className="cart-items">{cart.map(item => <div className="cart-item" key={item.id} onClick={() => setRemovalItemId(item.id)}>
            <img src={assetUrl(item.image)} alt="" />
            <div className="cart-item-copy"><strong>{tUI(item.name)}</strong>{item.promotionName
                ? <><del className="cart-original-price">{money(item.originalPrice)}</del><span className="cart-sale-price">{money(item.price)}</span><small className="cart-promotion-label">{item.promotionName} · -{item.discountPercent}%</small></>
                : <span>{money(item.price)}</span>}</div>
            <div className="quantity-control" onClick={event => event.stopPropagation()}><button type="button" aria-label={tUI('Remove one')} disabled={orderPending} onClick={() => changeQuantity(item, -1)}><Minus size={14} strokeWidth={2.2} aria-hidden="true" /></button><span>{item.quantity}</span><button type="button" aria-label={tUI('Add one')} disabled={orderPending} onClick={() => changeQuantity(item, 1)}><Plus size={14} strokeWidth={2.2} aria-hidden="true" /></button></div>
            {removalItemId === item.id && <button type="button" className="cart-item-remove-button" disabled={orderPending} aria-label={tUI('Remove item')} title={tUI('Remove item')} onClick={event => { event.stopPropagation(); removeCartItem(item); setRemovalItemId(null); }}><Trash2 size={15} strokeWidth={1.85} aria-hidden="true" /></button>}
        </div>)}</div> : <div className="cart-empty"><span className="empty-cup" aria-hidden="true"><ShoppingBag size={26} strokeWidth={1.75} /></span><strong>{tUI('Empty cart')}</strong></div>}
        {customer ? <div className="summary-total"><strong>{tUI('Total')} ({taxRate}%)</strong><strong>{money(total)}</strong></div> : <>
            <div className="order-summary">
                <div className="summary-row"><span>{tUI('Subtotal')}</span><span>{money(subtotal)}</span></div>
                {loyaltyDiscount > 0 && <div className="summary-row cart-loyalty-discount"><span>{tUI('Save points discount')} <small>({selectedLoyaltyReward?.title})</small></span><span>-{money(loyaltyDiscount)}</span></div>}
                <div className="summary-row"><span>{tUI('Tax')} <small>({taxRate}%)</small></span><span>{money(tax)}</span></div>
                <div className="summary-total"><strong>{tUI('Total')}</strong><strong>{money(total)}</strong></div>
            </div>
            <label className="payment-select"><span>{tUI('Payment method')}</span><select value={paymentMethod} disabled={orderPending} onChange={event => setPaymentMethod(event.target.value)}><option value="Cash">{tUI('Cash')}</option><option value="Card">{tUI('Card')}</option><option value="QR payment">{tUI('QR payment')}</option></select></label>
        </>}
        <button className="button button-pay button-wide checkout-button" onClick={() => submitOrder(customer)} disabled={!cart.length || orderPending}><CheckCircle2 size={19} strokeWidth={2} aria-hidden="true" /><span>{tUI(orderPending ? 'Processing...' : customer ? 'Order' : 'Pay')}</span><strong>{money(total)}</strong></button>
        {!customer && !shiftIsOpen && <p className="checkout-hint">{tUI('Open a shift before completing orders.')}</p>}
        {scannerOpen && createPortal(<Suspense fallback={<div className="modal-backdrop qr-modal-backdrop"><section className="modal-card qr-scanner-modal">{tUI('Loading')}</section></div>}>
            <ProductQrScanner
                tUI={tUI}
                soundContext="loyalty"
                scanModes={['qr']}
                defaultMode="qr"
                eyebrow="SAVE POINTS"
                title="Scan save points card QR"
                help="Place the customer save points QR card in the camera view to attach it to this order."
                successFeedback="Save points card scanned."
                onScan={handleLoyaltyScan}
                onClose={() => setScannerOpen(false)}
                onError={message => notify(message || 'Unable to stop the QR scanner.')}
            />
        </Suspense>, document.body)}
        {cardModalOpen && createPortal(<LoyaltyCardModal
            card={null}
            tUI={tUI}
            notify={notify}
            onSaved={saved => {
                setCardModalOpen(false);
                attachLoyaltyCard(saved);
                setQrCard(saved);
            }}
            onClose={() => setCardModalOpen(false)}
        />, document.body)}
        {qrCard && createPortal(<LoyaltyCardQrModal
            card={qrCard}
            botUsername={settings?.telegramBotUsername}
            tUI={tUI}
            notify={notify}
            onClose={() => setQrCard(null)}
        />, document.body)}
    </>;
}
