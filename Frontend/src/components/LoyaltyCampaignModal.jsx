import React, { useState } from 'react';
import { api } from '../services/api';

export default function LoyaltyCampaignModal({ tUI, money, products, notify, selectedCards, onSent, onClose }) {
    const [allWithPoints, setAllWithPoints] = useState(selectedCards.length === 0);
    const [message, setMessage] = useState('Goodday Cafe loves having you back! Show this special offer at the counter on your next visit.');
    const [rewardType, setRewardType] = useState('none');
    const [rewardPercent, setRewardPercent] = useState('10');
    const [rewardProductId, setRewardProductId] = useState('');
    const [sending, setSending] = useState(false);
    const [result, setResult] = useState(null);
    const availableProducts = (products || []).filter(product => product.available);

    async function sendOffer(event) {
        event.preventDefault();
        if (!message.trim()) {
            notify(tUI('Write the special offer message for your customers.'));
            return;
        }
        if (rewardType === 'free_product' && !rewardProductId) {
            notify(tUI('Choose the free product for this offer.'));
            return;
        }
        const payload = { message: message.trim() };
        if (allWithPoints) payload.allWithPoints = true;
        else payload.cardIds = selectedCards.map(card => card.id);
        if (rewardType === 'percent_discount') {
            payload.rewardType = rewardType;
            payload.rewardPercent = Number(rewardPercent);
        }
        if (rewardType === 'free_product') {
            payload.rewardType = rewardType;
            payload.rewardProductId = rewardProductId;
        }
        setSending(true);
        try {
            const response = await api.post('/loyalty/campaigns/send', payload);
            setResult(response);
            notify(tUI('Special offer sent.'));
            onSent();
        } catch (error) {
            notify(error.message);
        } finally {
            setSending(false);
        }
    }

    return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !sending) onClose(); }}>
        <section className="modal-card promotion-modal" role="dialog" aria-modal="true" aria-labelledby="loyalty-campaign-title">
            <div className="modal-heading">
                <div><span className="eyebrow">{tUI('SPECIAL OFFER')}</span><h2 id="loyalty-campaign-title">{tUI('Send a special offer')}</h2></div>
                <button type="button" className="icon-button" onClick={onClose} disabled={sending} aria-label={tUI('Close')}>×</button>
            </div>
            {result ? <>
                <div className="loyalty-campaign-result">
                    <strong>{tUI('Special offer results')}</strong>
                    <p>{tUI('Selected customers')}: {result.selected} · {tUI('Sent')}: {result.sent} · {tUI('Failed')}: {result.failed} · {tUI('Rewards issued')}: {result.rewardsIssued}</p>
                    {result.truncated && <p>{tUI('Only the first 200 customers were processed. Send again for the rest.')}</p>}
                    {result.firstError && <p>{tUI('First problem')}: {result.firstError}</p>}
                </div>
                <div className="modal-actions">
                    <button type="button" className="button button-primary" onClick={onClose}>{tUI('Close')}</button>
                </div>
            </> : <form onSubmit={sendOffer}>
                <label className="checkbox-label loyalty-campaign-all">
                    <input type="checkbox" checked={allWithPoints} onChange={event => setAllWithPoints(event.target.checked)} />
                    {tUI('Send to every customer who has save points')}
                </label>
                {!allWithPoints && <p className="promotion-hint">{tUI('Selected customers')}: {selectedCards.length ? selectedCards.map(card => card.name).join(', ') : tUI('Select customers from the table first.')}</p>}
                <label className="field-label">{tUI('Message')}
                    <textarea className="text-field loyalty-campaign-message" value={message} onChange={event => setMessage(event.target.value)} maxLength="600" rows="3" required />
                </label>
                <div className="form-grid">
                    <label className="field-label">{tUI('Reward for this offer')}
                        <select className="text-field" value={rewardType} onChange={event => setRewardType(event.target.value)}>
                            <option value="none">{tUI('Message only (no reward)')}</option>
                            <option value="percent_discount">{tUI('Percent discount')}</option>
                            <option value="free_product">{tUI('Free product')}</option>
                        </select>
                    </label>
                    {rewardType === 'percent_discount' && <label className="field-label">{tUI('Discount percentage')}
                        <input className="text-field" type="number" min="1" max="100" step="0.01" value={rewardPercent} onChange={event => setRewardPercent(event.target.value)} required />
                    </label>}
                    {rewardType === 'free_product' && <label className="field-label">{tUI('Free product')}
                        <select className="text-field" value={rewardProductId} onChange={event => setRewardProductId(event.target.value)} required>
                            <option value="" disabled>{tUI('Select a product')}</option>
                            {availableProducts.map(product => <option key={product.id} value={product.id}>{tUI(product.name)} · {money(product.salePrice ?? product.price)}</option>)}
                        </select>
                    </label>}
                </div>
                <p className="promotion-hint">{tUI('Customers receive the message on Telegram. Add a reward to make the offer stronger.')}</p>
                <div className="modal-actions">
                    <button type="button" className="button button-outline" onClick={onClose} disabled={sending}>{tUI('Cancel')}</button>
                    <button className="button button-primary" disabled={sending || (!allWithPoints && !selectedCards.length)}>{tUI(sending ? 'Sending...' : 'Send special offer')}</button>
                </div>
            </form>}
        </section>
    </div>;
}
