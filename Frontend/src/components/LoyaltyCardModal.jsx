import React, { useState } from 'react';
import { api } from '../services/api';

export default function LoyaltyCardModal({ card, tUI, notify, onSaved, onClose }) {
    const [name, setName] = useState(card?.name || '');
    const [phone, setPhone] = useState(card?.phone || '');
    const [note, setNote] = useState(card?.note || '');
    const [saving, setSaving] = useState(false);

    async function saveCard(event) {
        event.preventDefault();
        if (!name.trim() || phone.trim().length < 5) {
            notify(tUI('Enter the customer name and their phone number.'));
            return;
        }
        setSaving(true);
        try {
            const payload = {
                name: name.trim(),
                phone: phone.trim(),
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
                    <label className="field-label field-full">{tUI('Phone number')}<input className="text-field" value={phone} onChange={event => setPhone(event.target.value)} required minLength="5" maxLength="40" inputMode="tel" placeholder="098 765 432" /></label>
                    <label className="field-label field-full">{tUI('Note')}<input className="text-field" value={note} onChange={event => setNote(event.target.value)} maxLength="255" placeholder={tUI('Favorite drink, allergies, preferences...')} /></label>
                </div>
                <p className="promotion-hint">{tUI('Telegram cannot be entered manually. After creating the card, use the verified Telegram bind link inside the Card QR modal so the customer links safely.')}</p>
                <div className="modal-actions">
                    <button type="button" className="button button-outline" onClick={onClose} disabled={saving}>{tUI('Cancel')}</button>
                    <button className="button button-primary" disabled={saving}>{tUI(saving ? 'Saving...' : 'Save card')}</button>
                </div>
            </form>
        </section>
    </div>;
}
