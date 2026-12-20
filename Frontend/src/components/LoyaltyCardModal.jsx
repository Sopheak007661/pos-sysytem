import React, { useState } from 'react';
import { api } from '../services/api';

export default function LoyaltyCardModal({ card, tUI, notify, onSaved, onClose }) {
    const [name, setName] = useState(card?.name || '');
    const [phone, setPhone] = useState(card?.phone || '');
    const [telegramChatId, setTelegramChatId] = useState(card?.telegramChatId || '');
    const [note, setNote] = useState(card?.note || '');
    const [saving, setSaving] = useState(false);

    async function saveCard(event) {
        event.preventDefault();
        if (!name.trim() || phone.trim().length < 5) {
            notify(tUI('Enter the customer name and their phone or Telegram number.'));
            return;
        }
        setSaving(true);
        try {
            const payload = {
                name: name.trim(),
                phone: phone.trim(),
                telegramChatId: telegramChatId.trim() || null,
                note: note.trim() || null
            };
            const saved = card
                ? await api.put(`/loyalty/cards/${card.id}`, payload)
                : await api.post('/loyalty/cards', payload);
            notify(tUI(card ? 'Save points card updated.' : 'Save points card created.'));
            onSaved(saved);
        } catch (error) {
            notify(error.message);
        } finally {
            setSaving(false);
        }
    }

    return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !saving) onClose(); }}>
        <section className="modal-card promotion-modal" role="dialog" aria-modal="true" aria-labelledby="loyalty-card-modal-title">
            <div className="modal-heading">
                <div><span className="eyebrow">{tUI('SAVE POINTS CARD')}</span><h2 id="loyalty-card-modal-title">{tUI(card ? 'Edit save points card' : 'New save points card')}</h2></div>
                <button type="button" className="icon-button" onClick={onClose} disabled={saving} aria-label={tUI('Close')}>×</button>
            </div>
            <form onSubmit={saveCard}>
                <div className="form-grid">
                    <label className="field-label field-full">{tUI('Customer name')}<input className="text-field" value={name} onChange={event => setName(event.target.value)} required maxLength="80" placeholder={tUI('Full name')} /></label>
                    <label className="field-label">{tUI('Telegram phone number')}<input className="text-field" value={phone} onChange={event => setPhone(event.target.value)} required minLength="5" maxLength="40" inputMode="tel" placeholder="098 765 432" /></label>
                    <label className="field-label">{tUI('Telegram chat ID (numeric)')}<input className="text-field" value={telegramChatId} onChange={event => setTelegramChatId(event.target.value)} maxLength="40" placeholder="5551234" /></label>
                    <label className="field-label field-full">{tUI('Note')}<input className="text-field" value={note} onChange={event => setNote(event.target.value)} maxLength="255" placeholder={tUI('Favorite drink, allergies, preferences...')} /></label>
                </div>
                {telegramChatId.trim().startsWith('@') && <p className="qr-scanner-error">{tUI('Telegram bots cannot send messages to personal @usernames. Enter a numeric chat ID (e.g. 5551234), or leave blank and ask the customer to tap Start on your bot.')}</p>}
                <p className="promotion-hint">{tUI('Every card gets a unique QR code. A Telegram phone number is required. Bots can only message a numeric Telegram chat ID after the customer presses Start on your bot.')}</p>
                <div className="modal-actions">
                    <button type="button" className="button button-outline" onClick={onClose} disabled={saving}>{tUI('Cancel')}</button>
                    <button className="button button-primary" disabled={saving}>{tUI(saving ? 'Saving...' : 'Save card')}</button>
                </div>
            </form>
        </section>
    </div>;
}
