import React, { Suspense, lazy, useRef, useState } from 'react';
import { AlertTriangle, Check, FileText, QrCode, Search } from 'lucide-react';
import { api } from '../services/api';
import { parseLoyaltyQrValue } from '../utils/loyaltyQr';
import { playLoyaltyVerifySound, playScanErrorSound, unlockAudio } from '../utils/sound';

const ProductQrScanner = lazy(() => import('./ProductQrScanner'));

export default function LoyaltyVisitRecorder({ tUI, money, notify, onRecorded, onOpenCard, onShowQr }) {
    const [code, setCode] = useState('');
    const [card, setCard] = useState(null);
    const [amount, setAmount] = useState('');
    const [note, setNote] = useState('');
    const [looking, setLooking] = useState(false);
    const [saving, setSaving] = useState(false);
    const [scannerOpen, setScannerOpen] = useState(false);
    const submitLockRef = useRef(false);
    const visitRequestRef = useRef({ fingerprint: null, id: null });

    function makeClientRequestId() {
        if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
            return `lv_${crypto.randomUUID().replace(/-/g, '')}`;
        }
        return `lv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
    }

    async function lookup(rawCode = code) {
        unlockAudio();
        const value = parseLoyaltyQrValue(rawCode);
        if (!value) {
            playScanErrorSound();
            notify(tUI('Scan a save points QR code or enter the card code / phone number.'));
            return;
        }
        setLooking(true);
        try {
            const response = await api.post('/loyalty/cards/verify', { code: value });
            const found = response?.card || response;
            if (!found?.hasActiveRules || found?.isExpiredCard || !found?.nextReward) {
                setCard(null);
                playScanErrorSound();
                notify(tUI('This save points card is expired.'));
                return;
            }
            setCard(found);
            setCode(found.memberCode || found.code);
            if (found?.hasExpiredPromotion || found?.expiredRewards?.length > 0) {
                playScanErrorSound();
                notify(tUI('This promotion is expired.'));
            } else {
                playLoyaltyVerifySound();
                notify(`${tUI('Save points card verified')}: ${found.name}`);
            }
        } catch (error) {
            setCard(null);
            playScanErrorSound();
            notify(tUI(error.message));
        } finally {
            setLooking(false);
        }
    }

    async function recordVisit(event) {
        event.preventDefault();
        if (submitLockRef.current) return;
        if (!card) {
            notify(tUI('Find the customer save points card first.'));
            return;
        }
        const numericAmount = Number(amount);
        if (!Number.isFinite(numericAmount) || numericAmount < 0) {
            notify(tUI('Enter how much the customer spent.'));
            return;
        }
        const trimmedNote = note.trim() || null;
        const fingerprint = JSON.stringify({ cardId: card.id, amount: numericAmount, note: trimmedNote });
        if (visitRequestRef.current.fingerprint !== fingerprint || !visitRequestRef.current.id) {
            visitRequestRef.current = { fingerprint, id: makeClientRequestId() };
        }
        submitLockRef.current = true;
        setSaving(true);
        try {
            const result = await api.post(`/loyalty/cards/${card.id}/visits`, {
                amount: numericAmount,
                note: trimmedNote,
                clientRequestId: visitRequestRef.current.id
            });
            visitRequestRef.current = { fingerprint: null, id: null };
            setCard(result.card);
            setAmount('');
            setNote('');
            const earned = (result.rewards || []).map(reward => reward.title).join(', ');
            notify(earned ? `${tUI('Visit recorded. New reward')}: ${earned}` : tUI('Visit recorded.'));
            onRecorded(result.card, result.rewards || []);
        } catch (error) {
            notify(error.message);
        } finally {
            submitLockRef.current = false;
            setSaving(false);
        }
    }

    function handleScan(decodedText) {
        unlockAudio();
        const value = parseLoyaltyQrValue(decodedText);
        if (!value) {
            playScanErrorSound();
            return { message: 'This is not a save points QR code.', tone: 'error' };
        }
        setCode(value);
        setScannerOpen(false);
        lookup(value);
        return { message: 'Verifying save points card...', tone: 'success' };
    }

    return <section className="loyalty-recorder">
        <div className="card-heading">
            <div>
                <h2>{tUI('Record a visit')}</h2>
            </div>
        </div>
        <form onSubmit={recordVisit} className="loyalty-recorder-form">
            <div className="loyalty-code-row">
                <label className="field-label loyalty-code-field">{tUI('Code / phone')}
                    <input
                        className="text-field"
                        value={code}
                        onChange={event => { setCode(event.target.value); setCard(null); }}
                        onKeyDown={event => {
                            if (event.key === 'Enter') {
                                event.preventDefault();
                                void lookup(event.currentTarget.value);
                            }
                        }}
                        placeholder="GD-XXXXXX"
                        autoComplete="off"
                    />
                </label>
                <button type="button" className="button button-utility loyalty-scan-button" onClick={() => { unlockAudio(); setScannerOpen(true); }}><QrCode size={18} strokeWidth={1.85} />{tUI('Scan')}</button>
                <button type="button" className="button button-outline" onClick={() => lookup()} disabled={looking}><Search size={18} strokeWidth={1.85} />{tUI(looking ? 'Looking...' : 'Find')}</button>
            </div>
            {card && <>
                <div className="loyalty-found-card">
                    <div className="loyalty-found-copy">
                        <strong>{card.name}</strong>
                        <span>{card.memberCode || card.code} · {card.phone}</span>
                        <span>{card.pointsBalance ?? 0} {tUI('pts')} · {card.totalVisits} {tUI('visits')} · {money(card.totalSpent)} {tUI('total spending')}</span>
                        {(card.isRepeatCustomer || card.cardSentAt) && <span className="loyalty-subtext">{tUI('Existing card · Receipt dispatch only')}</span>}
                        {card.availableRewards.length > 0 && <span className="loyalty-found-rewards">{tUI('Rewards ready')}: {card.availableRewards.map(reward => reward.title).join(', ')}</span>}
                        {(card.hasExpiredPromotion || card.expiredRewards?.length > 0) && <span className="cart-loyalty-expired" role="alert"><AlertTriangle size={15} strokeWidth={2} />{tUI('This promotion is expired.')}{card.expiredRewards?.length > 0 ? ` (${card.expiredRewards.map(reward => reward.title).join(', ')})` : ''}</span>}
                    </div>
                    <div className="row-actions">
                        <button type="button" className="text-button" onClick={() => onOpenCard(card.id)}><FileText size={16} strokeWidth={1.85} />{tUI('Details')}</button>
                        <button type="button" className="text-button" onClick={() => onShowQr(card)}><QrCode size={16} strokeWidth={1.85} />{tUI('QR')}</button>
                    </div>
                </div>
                <div className="loyalty-amount-row">
                    <label className="field-label">{tUI('Spending amount')}
                        <input className="text-field" type="number" min="0" step="0.01" value={amount} onChange={event => setAmount(event.target.value)} placeholder="0.00" required />
                    </label>
                    <label className="field-label">{tUI('Note')}
                        <input className="text-field" value={note} onChange={event => setNote(event.target.value)} maxLength="255" placeholder={tUI('Optional note')} />
                    </label>
                    <button className="button button-pay" disabled={saving}><Check size={18} strokeWidth={2} />{tUI(saving ? 'Saving...' : 'Save')}</button>
                </div>
            </>}
        </form>
        {scannerOpen && <Suspense fallback={<div className="modal-backdrop qr-modal-backdrop"><section className="modal-card qr-scanner-modal">{tUI('Loading')}</section></div>}>
            <ProductQrScanner
                tUI={tUI}
                soundContext="loyalty"
                scanModes={['qr']}
                defaultMode="qr"
                eyebrow="SAVE POINTS"
                title="Scan save points card QR"
                help="Place the customer save points QR card in the camera view. It will fill the card code automatically."
                successFeedback="Save points card scanned."
                onScan={handleScan}
                onClose={() => setScannerOpen(false)}
                onError={message => notify(message || tUI('Unable to stop the QR scanner.'))}
            />
        </Suspense>}
    </section>;
}
