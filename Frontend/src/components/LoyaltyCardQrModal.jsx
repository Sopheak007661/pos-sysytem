import React, { useRef, useState } from 'react';
import { Download, ExternalLink, Link2, Lock, Printer, RefreshCw, Send, X } from 'lucide-react';
import { QRCodeCanvas } from 'qrcode.react';
import { api } from '../services/api';
import { createLoyaltyQrValue } from '../utils/loyaltyQr';

export default function LoyaltyCardQrModal({ card: initialCard, botUsername = '', tUI, notify, onSynced, onClose }) {
    const canvasRef = useRef(null);
    const [card, setCard] = useState(initialCard);
    const [syncing, setSyncing] = useState(false);
    const [generatingLink, setGeneratingLink] = useState(false);
    const [bindLink, setBindLink] = useState('');
    const [dispatching, setDispatching] = useState('');

    const rewards = card.availableRewards || [];
    const memberCode = card.memberCode || card.code;
    const qrPayload = card.cardQrToken || memberCode;
    const isRepeat = Boolean(card.isRepeatCustomer);
    const alreadySent = Boolean(card.cardSentAt);
    const alreadyPrinted = Boolean(card.cardPrintedAt);
    const telegramLinked = Boolean(card.telegramLinked ?? card.telegramChatId);
    const canSendCard = !isRepeat && !alreadySent && telegramLinked;
    const canPrintCard = !isRepeat && !alreadyPrinted;
    const cleanBot = String(botUsername || '').trim().replace(/^@/, '');

    function downloadQr() {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const link = document.createElement('a');
        link.download = `save-points-${memberCode}-qr.png`;
        link.href = canvas.toDataURL('image/png');
        link.click();
    }

    async function generateBindLink() {
        setGeneratingLink(true);
        try {
            const result = await api.post(`/loyalty/cards/${card.id}/bind-link`);
            if (result.deepLink) {
                setBindLink(result.deepLink);
                notify?.(tUI('Verified Telegram bind link created (expires in 30 min).'));
            } else {
                notify?.(tUI('No Telegram bot username is assigned to this shop yet.'));
            }
        } catch (error) {
            notify?.(error.message);
        } finally {
            setGeneratingLink(false);
        }
    }

    async function syncTelegram() {
        setSyncing(true);
        try {
            const result = await api.post('/loyalty/telegram/sync');
            notify?.(result.linked > 0
                ? `${tUI('Telegram linked for customers')}: ${result.linked}`
                : tUI('No new verified bind messages matched yet. Ask the customer to open the bind link and tap Start.'));
            if (result.linked > 0) {
                const fresh = await api.get(`/loyalty/cards/${card.id}`).catch(() => null);
                if (fresh) setCard(fresh);
                onSynced?.();
            }
        } catch (error) {
            notify?.(error.message);
        } finally {
            setSyncing(false);
        }
    }

    async function dispatchCard(channel) {
        setDispatching(channel);
        try {
            const result = await api.post(`/loyalty/cards/${card.id}/dispatch-card`, {
                channel,
                isRepeatOrder: isRepeat
            });
            if (result.card) setCard(result.card);
            notify?.(tUI(result.message));
            if (channel === 'print' && result.allowed) {
                window.print();
            }
            onSynced?.();
        } catch (error) {
            notify?.(error.message);
        } finally {
            setDispatching('');
        }
    }

    return <div className="modal-backdrop qr-modal-backdrop qr-print-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
        <section className="modal-card qr-modal-card loyalty-qr-card" role="dialog" aria-modal="true" aria-labelledby="loyalty-qr-title">
            <div className="modal-heading no-print">
                <div><span className="eyebrow">{tUI('SAVE POINTS CARD')}</span><h2 id="loyalty-qr-title">{card.name}</h2></div>
                <button type="button" className="icon-button" onClick={onClose} aria-label={tUI('Close')}><X size={18} strokeWidth={1.85} /></button>
            </div>
            <div className="product-qr-print-heading loyalty-qr-heading">
                <h2>{tUI('Goodday Cafe save points')}</h2>
                <p>{card.name} · {card.phone}</p>
            </div>
            <div className="product-qr-image"><QRCodeCanvas ref={canvasRef} value={createLoyaltyQrValue(qrPayload)} size={256} level="M" marginSize={4} title={`${memberCode} save points QR code`} /></div>
            <p className="loyalty-qr-code">{memberCode}</p>
            {(isRepeat || alreadySent || alreadyPrinted) && <p className="promotion-hint no-print">
                <Lock size={14} strokeWidth={2} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 4 }} />
                {tUI(isRepeat
                    ? 'Repeat customer: card re-issuance is blocked. Send or print receipts only.'
                    : 'Card QR dispatch is one-time per new card.')}
            </p>}
            {rewards.length > 0 && <p className="loyalty-qr-rewards"><strong>{tUI('Rewards ready')}:</strong> {rewards.map(reward => reward.title).join(', ')}</p>}

            {!telegramLinked && <div className="loyalty-qr-telegram no-print">
                {cleanBot && !bindLink && <button type="button" className="text-button" onClick={generateBindLink} disabled={generatingLink}>
                    <Link2 size={16} strokeWidth={1.85} />{tUI(generatingLink ? 'Generating...' : 'Create Telegram bind link')}
                </button>}
                {bindLink && <a className="text-button" href={bindLink} target="_blank" rel="noreferrer">
                    <ExternalLink size={16} strokeWidth={1.85} />{tUI('Open bind link')}
                </a>}
                <button type="button" className="text-button" onClick={syncTelegram} disabled={syncing}>
                    <RefreshCw size={16} strokeWidth={1.85} />{tUI(syncing ? 'Checking...' : 'Sync')}
                </button>
            </div>}

            <div className="modal-actions qr-modal-actions no-print">
                <button type="button" className="button button-outline" onClick={onClose}>{tUI('Close')}</button>
                <button
                    type="button"
                    className="button button-utility"
                    onClick={() => dispatchCard('print')}
                    disabled={!canPrintCard || dispatching !== ''}
                    title={alreadyPrinted ? tUI('Card already printed') : isRepeat ? tUI('Blocked for repeat customers') : ''}
                >
                    <Printer size={18} strokeWidth={1.85} />{tUI(alreadyPrinted ? 'Printed' : dispatching === 'print' ? 'Printing...' : 'Print Card')}
                </button>
                <button
                    type="button"
                    className="button button-utility"
                    onClick={() => dispatchCard('telegram')}
                    disabled={!canSendCard || dispatching !== ''}
                    title={!telegramLinked ? tUI('Link Telegram first') : alreadySent ? tUI('Card already sent') : isRepeat ? tUI('Blocked for repeat customers') : ''}
                >
                    <Send size={18} strokeWidth={1.85} />{tUI(alreadySent ? 'Sent' : dispatching === 'telegram' ? 'Sending...' : 'Send Card')}
                </button>
                <button type="button" className="button button-primary" onClick={downloadQr}><Download size={18} strokeWidth={1.85} />{tUI('Download')}</button>
            </div>
        </section>
    </div>;
}
