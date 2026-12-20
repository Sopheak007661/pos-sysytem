import React, { Suspense, lazy, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { assetUrl } from '../services/api';
import LoyaltyCardModal from './LoyaltyCardModal';
import LoyaltyCardQrModal from './LoyaltyCardQrModal';
import { parseLoyaltyQrValue } from '../utils/loyaltyQr';

const ProductQrScanner = lazy(() => import('./ProductQrScanner'));

export default function Cart({ app, customer = false }) {
    const { tUI, cartCount, cart, customerName, setCustomerName, customerPhone, setCustomerPhone,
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

    useEffect(() => {
        if (!removalItemId) return undefined;
        const timer = window.setTimeout(() => setRemovalItemId(null), 2000);
        return () => window.clearTimeout(timer);
    }, [removalItemId]);

    async function findLoyaltyCard(rawValue = loyaltyCode) {
        const cleaned = parseLoyaltyQrValue(rawValue);
        if (!cleaned) {
            notify(tUI('Scan a save points QR code or enter the card code / phone number.'));
            return;
        }
        setFindingCard(true);
        try {
            await lookupLoyaltyCard(cleaned);
            setLoyaltyCode('');
        } catch (error) {
            notify(tUI(error.message));
        } finally {
            setFindingCard(false);
        }
    }

    function handleLoyaltyScan(decodedText) {
        const cleaned = parseLoyaltyQrValue(decodedText);
        setScannerOpen(false);
        if (!cleaned) return tUI('This is not a save points QR code.');
        void findLoyaltyCard(cleaned);
        return tUI('Save points card scanned.');
    }

    return <>
        <div className="order-panel-head"><div><span className="eyebrow">{tUI('YOUR ORDER')}</span><h2>{customer ? 'A lovely choice' : 'Today, made yours'}</h2></div><div className="order-panel-head-actions">{cart.length > 0 && <button type="button" className="cart-clear-button" onClick={clearCart} disabled={orderPending} aria-label={tUI('Clear all')} title={tUI('Clear all')}><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 7h16M10 11v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg></button>}<span className="item-count">{cartCount} {tUI('items')}</span></div></div>
        {!customer && <div className="cart-loyalty-box">
            <div className="cart-loyalty-head">
                <span>{tUI('Save points card')}</span>
                {!loyaltyCard && <button type="button" className="text-button" onClick={() => setCardModalOpen(true)} disabled={orderPending}>＋ {tUI('New card')}</button>}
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
                            <strong>{loyaltyCard.name}</strong>
                            <span>{loyaltyCard.code} · {loyaltyCard.phone}</span>
                            <small>{loyaltyCard.totalVisits} {tUI('visits')} · {money(loyaltyCard.totalSpent)}</small>
                            {next && <small>{tUI('Cycle')}: {loyaltyCard.cycleVisits}/{next.requiredVisits} · {money(loyaltyCard.cycleSpend)}/{money(next.requiredSpend)}{nextComplete ? ` → ${next.rewardTitle}` : ''}</small>}
                        </div>
                        <div className="cart-loyalty-card-actions">
                            <button type="button" className="text-button" onClick={() => setQrCard(loyaltyCard)} disabled={orderPending}>{tUI('QR')}</button>
                            <button type="button" className="icon-button" onClick={clearLoyaltyCard} disabled={orderPending} aria-label={tUI('Remove save points card')} title={tUI('Remove save points card')}>×</button>
                        </div>
                    </div>
                    {isExpiredCard && <div className="cart-loyalty-expired" role="alert">
                        ⚠ {tUI('This save points card is expired.')}
                    </div>}
                    {!isExpiredCard && hasExpiredPromo && <div className="cart-loyalty-expired" role="alert">
                        ⚠ {tUI('This promotion is expired.')}{expiredRewards.length > 0 ? ` (${expiredRewards.map(reward => reward.title).join(', ')})` : ''}
                    </div>}
                    {eligibleRewards.length > 0 && <label className="payment-select cart-loyalty-reward-select">
                        <span>{tUI('Use available reward')}</span>
                        <select value={loyaltyRewardId || ''} disabled={orderPending} onChange={event => setLoyaltyRewardId(event.target.value ? Number(event.target.value) : null)}>
                            <option value="">{tUI('Collect points only (no reward)')}</option>
                            {eligibleRewards.map(reward => <option key={reward.id} value={reward.id}>{reward.title}</option>)}
                        </select>
                    </label>}
                    {selectedLoyaltyReward?.type === 'free_product' && <div className="cart-loyalty-free-note">✦ {tUI('Free item included')}: <strong>{tUI(selectedLoyaltyReward.rewardProduct?.name || selectedLoyaltyReward.title)}</strong></div>}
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
                    placeholder={tUI('Code, phone or QR')}
                    aria-label={tUI('Save points card code or phone')}
                    disabled={orderPending}
                />
                <button type="button" className="button button-outline" onClick={() => void findLoyaltyCard()} disabled={orderPending || findingCard}>{tUI(findingCard ? '...' : 'Find')}</button>
                <button type="button" className="button button-outline cart-loyalty-scan-btn" onClick={() => setScannerOpen(true)} disabled={orderPending} title={tUI('Scan save points QR')} aria-label={tUI('Scan save points QR')}>▦</button>
            </div>}
        </div>}
        {customer
            ? <><label className="field-label">{tUI('Your name')}<input className="text-field" value={customerName} onChange={event => setCustomerName(event.target.value)} placeholder={tUI('Name for the order')} required disabled={orderPending} /></label><label className="field-label">{tUI('Phone or contact')}<input className="text-field" value={customerPhone} onChange={event => setCustomerPhone(event.target.value)} placeholder={tUI('How can we reach you?')} disabled={orderPending} /></label></>
            : <label className="customer-field"><span>{tUI('Customer name')} <small>{tUI('OPTIONAL')}</small></span><input className="text-field" value={customerName} onChange={event => setCustomerName(event.target.value)} placeholder={tUI('Walk-in customer')} disabled={orderPending} /></label>}
        {cart.length ? <div className="cart-items">{cart.map(item => <div className="cart-item" key={item.id} onClick={() => setRemovalItemId(item.id)}>
            <img src={assetUrl(item.image)} alt="" />
            <div className="cart-item-copy"><strong>{tUI(item.name)}</strong>{item.promotionName
                ? <><del className="cart-original-price">{money(item.originalPrice)}</del><span className="cart-sale-price">{money(item.price)}</span><small className="cart-promotion-label">{item.promotionName} · {item.discountPercent}% {tUI('OFF')}</small></>
                : <span>{money(item.price)}</span>}</div>
            <div className="quantity-control" onClick={event => event.stopPropagation()}><button aria-label={tUI('Remove one')} disabled={orderPending} onClick={() => changeQuantity(item, -1)}>−</button><span>{item.quantity}</span><button aria-label={tUI('Add one')} disabled={orderPending} onClick={() => changeQuantity(item, 1)}>+</button></div>
            {removalItemId === item.id && <button type="button" className="cart-item-remove-button" disabled={orderPending} aria-label={tUI('Remove item')} title={tUI('Remove item')} onClick={event => { event.stopPropagation(); removeCartItem(item); setRemovalItemId(null); }}><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 7h16M10 11v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg></button>}
        </div>)}</div> : <div className="cart-empty"><span className="empty-cup">◡</span><strong>{tUI('Choose something from the menu')}</strong><p>{tUI('Your order will show up here.')}</p></div>}
        {customer ? <div className="summary-total"><strong>{tUI('Total')} ({taxRate}%)</strong><strong>{money(total)}</strong></div> : <>
            <div className="order-summary">
                <div className="summary-row"><span>{tUI('Subtotal')}</span><span>{money(subtotal)}</span></div>
                {loyaltyDiscount > 0 && <div className="summary-row cart-loyalty-discount"><span>{tUI('Save points discount')} <small>({selectedLoyaltyReward?.title})</small></span><span>-{money(loyaltyDiscount)}</span></div>}
                <div className="summary-row"><span>{tUI('Tax')} <small>({taxRate}%)</small></span><span>{money(tax)}</span></div>
                <div className="summary-total"><strong>{tUI('Total')}</strong><strong>{money(total)}</strong></div>
            </div>
            <label className="payment-select"><span>{tUI('Payment method')}</span><select value={paymentMethod} disabled={orderPending} onChange={event => setPaymentMethod(event.target.value)}><option value="Cash">{tUI('Cash')}</option><option value="Card">{tUI('Card')}</option><option value="QR payment">{tUI('QR payment')}</option></select></label>
        </>}
        <button className="button button-primary button-wide checkout-button" onClick={() => submitOrder(customer)} disabled={!cart.length || orderPending}>{tUI(orderPending ? 'Processing order...' : customer ? 'Place online order' : 'Complete order')} <span>{money(total)} →</span></button>
        {customer && <p className="checkout-hint">{tUI('Pay at the cafe when you pick up your order.')}</p>}
        {!customer && !shiftIsOpen && <p className="checkout-hint">{tUI('Open a shift before completing orders.')}</p>}
        {scannerOpen && createPortal(<Suspense fallback={<div className="modal-backdrop qr-modal-backdrop"><section className="modal-card qr-scanner-modal">{tUI('Loading')}</section></div>}>
            <ProductQrScanner
                tUI={tUI}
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
