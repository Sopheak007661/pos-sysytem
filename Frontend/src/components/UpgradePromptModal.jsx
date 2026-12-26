import React from 'react';
import { Check, Crown, Lock, X } from 'lucide-react';

export default function UpgradePromptModal({ open, info, onClose, tUI }) {
    if (!open) return null;

    const proFeatures = [
        'Table QR Ordering (/m/{slug}?table=T01)',
        'KHQR Auto-Verification Webhook',
        'Telegram Daily Sales Report (22:00 ICT)',
        'Inventory & Low-Stock Alerts',
    ];

    return (
        <div
            className="modal-backdrop saas-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="upgrade-modal-title"
            onMouseDown={event => { if (event.target === event.currentTarget) onClose?.(); }}
        >
            <section className="modal-card upgrade-modal-card">
                <div className="modal-heading">
                    <div className="upgrade-modal-title-row">
                        <span className="upgrade-crown-badge" aria-hidden="true">
                            <Crown size={20} strokeWidth={2} />
                        </span>
                        <div>
                            <span className="eyebrow">{tUI('PLAN UPGRADE REQUIRED')}</span>
                            <h2 id="upgrade-modal-title">{tUI('Upgrade to Pro Plan')}</h2>
                        </div>
                    </div>
                    <button type="button" className="icon-button" onClick={onClose} aria-label={tUI('Close')}>
                        <X size={18} strokeWidth={2} />
                    </button>
                </div>

                <p className="upgrade-modal-desc">
                    {info?.message || tUI('This feature is available exclusively on the Pro plan. Contact your platform administrator to upgrade your shop subscription.')}
                </p>

                <div className="upgrade-plan-compare">
                    <div className="upgrade-plan-box">
                        <div className="upgrade-plan-head">
                            <Lock size={15} strokeWidth={2} aria-hidden="true" />
                            <strong>{tUI('Starter (Current)')}</strong>
                        </div>
                        <ul>
                            <li><Check size={14} strokeWidth={2.2} /> {tUI('POS & Receipt Printing')}</li>
                            <li><Check size={14} strokeWidth={2.2} /> {tUI('Public QR Menu + Review')}</li>
                            <li><Check size={14} strokeWidth={2.2} /> {tUI('Products, Categories & Slides')}</li>
                            <li><Check size={14} strokeWidth={2.2} /> {tUI('Admin & Cashier Roles')}</li>
                        </ul>
                    </div>
                    <div className="upgrade-plan-box is-pro">
                        <div className="upgrade-plan-head">
                            <Crown size={15} strokeWidth={2} aria-hidden="true" />
                            <strong>{tUI('Pro Plan')}</strong>
                        </div>
                        <ul>
                            <li><Check size={14} strokeWidth={2.2} /> {tUI('Everything in Starter')}</li>
                            {proFeatures.map(feature => (
                                <li key={feature}><Check size={14} strokeWidth={2.2} /> {tUI(feature)}</li>
                            ))}
                        </ul>
                    </div>
                </div>

                <div className="modal-actions">
                    <button type="button" className="button button-primary" onClick={onClose}>
                        {tUI('Got it')}
                    </button>
                </div>
            </section>
        </div>
    );
}
