import React, { useRef, useState } from 'react';
import { Download, ExternalLink, Printer, RefreshCw, X } from 'lucide-react';
import { QRCodeCanvas } from 'qrcode.react';
import { api } from '../services/api';
import { createLoyaltyQrValue } from '../utils/loyaltyQr';

export default function LoyaltyCardQrModal({ card, botUsername = '', tUI, notify, onSynced, onClose }) {
    const canvasRef = useRef(null);
    const [syncing, setSyncing] = useState(false);
    const rewards = card.availableRewards || [];
    const cleanBot = String(botUsername || '').trim().replace(/^@/, '');
    const telegramConnectUrl = cleanBot ? `https://t.me/${cleanBot}?start=${encodeURIComponent(card.code)}` : '';

    function downloadQr() {
        const canvas = canvasRef.current;
        if (!canvas) return;

        const link = document.createElement('a');
        link.download = `save-points-${card.code}-qr.png`;
        link.href = canvas.toDataURL('image/png');
        link.click();
    }

    async function syncTelegram() {
        setSyncing(true);
        try {
            const result = await api.post('/loyalty/telegram/sync');
            notify?.(result.linked > 0
                ? `${tUI('Telegram linked for customers')}: ${result.linked}`
                : tUI('No new Telegram messages matched yet. Ask the customer to tap Start in the bot.'));
            if (result.linked > 0) onSynced?.();
        } catch (error) {
            notify?.(error.message);
        } finally {
            setSyncing(false);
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
            <div className="product-qr-image"><QRCodeCanvas ref={canvasRef} value={createLoyaltyQrValue(card.code)} size={256} level="M" marginSize={4} title={`${card.code} save points QR code`} /></div>
            <p className="loyalty-qr-code">{card.code}</p>
            {rewards.length > 0 && <p className="loyalty-qr-rewards"><strong>{tUI('Rewards ready')}:</strong> {rewards.map(reward => reward.title).join(', ')}</p>}
            {telegramConnectUrl && !card.telegramChatId && <div className="loyalty-qr-telegram no-print">
                <a className="text-button" href={telegramConnectUrl} target="_blank" rel="noreferrer"><ExternalLink size={16} strokeWidth={1.85} />{tUI('Telegram')}</a>
                <button type="button" className="text-button" onClick={syncTelegram} disabled={syncing}><RefreshCw size={16} strokeWidth={1.85} />{tUI(syncing ? 'Checking...' : 'Sync')}</button>
            </div>}
            <div className="modal-actions qr-modal-actions no-print">
                <button type="button" className="button button-outline" onClick={onClose}>{tUI('Close')}</button>
                <button type="button" className="button button-utility" onClick={() => window.print()}><Printer size={18} strokeWidth={1.85} />{tUI('Print')}</button>
                <button type="button" className="button button-primary" onClick={downloadQr}><Download size={18} strokeWidth={1.85} />{tUI('Download')}</button>
            </div>
        </section>
    </div>;
}
