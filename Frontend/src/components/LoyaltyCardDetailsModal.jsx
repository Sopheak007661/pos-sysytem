import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, QrCode, Send, X, XCircle } from 'lucide-react';
import { api } from '../services/api';

const rewardStatusLabels = { available: 'Available', used: 'Used', void: 'Cancelled' };

export default function LoyaltyCardDetailsModal({ cardId, tUI, money, isAdmin, notify, onChanged, onShowQr, onClose }) {
    const [details, setDetails] = useState(null);
    const [loading, setLoading] = useState(true);
    const [busyRewardId, setBusyRewardId] = useState(null);

    const loadDetails = useCallback(async () => {
        try {
            setDetails(await api.get(`/loyalty/cards/${cardId}`));
        } catch (error) {
            notify(error.message);
        } finally {
            setLoading(false);
        }
    }, [cardId]);

    useEffect(() => {
        loadDetails();
    }, [loadDetails]);

    async function sendReward(reward) {
        setBusyRewardId(reward.id);
        try {
            const result = await api.post(`/loyalty/rewards/${reward.id}/send`);
            notify(result.sent ? tUI('Reward message sent to the customer.') : result.error || tUI('The message could not be sent.'));
            await loadDetails();
            onChanged();
        } catch (error) {
            notify(error.message);
        } finally {
            setBusyRewardId(null);
        }
    }

    async function voidReward(reward) {
        if (!window.confirm(tUI('Cancel this reward?'))) return;
        setBusyRewardId(reward.id);
        try {
            await api.post(`/loyalty/rewards/${reward.id}/void`);
            notify(tUI('Reward cancelled.'));
            await loadDetails();
            onChanged();
        } catch (error) {
            notify(error.message);
        } finally {
            setBusyRewardId(null);
        }
    }

    return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
        <section className="modal-card loyalty-details-card" role="dialog" aria-modal="true" aria-labelledby="loyalty-details-title">
            <div className="modal-heading">
                <div><span className="eyebrow">{tUI('SAVE POINTS CARD')}</span><h2 id="loyalty-details-title">{details ? details.name : tUI('Loading')}</h2></div>
                <button type="button" className="icon-button" onClick={onClose} aria-label={tUI('Close')}><X size={18} strokeWidth={1.85} /></button>
            </div>
            {loading && <p className="promotion-product-empty">{tUI('Loading')}</p>}
            {details && <>
                <div className="loyalty-details-meta">
                    <div><span>{tUI('Member code')}</span><strong>{details.memberCode || details.code}</strong></div>
                    <div><span>{tUI('Phone')}</span><strong>{details.phone}</strong></div>
                    <div><span>{tUI('Points balance')}</span><strong>{details.pointsBalance ?? 0}</strong></div>
                    <div><span>{tUI('Telegram')}</span><strong>{details.telegramLinked ? tUI('Verified & Linked') : tUI('Not linked')}</strong></div>
                    <div><span>{tUI('Card issued')}</span><strong>{details.cardIssuedAt ? new Date(details.cardIssuedAt).toLocaleString() : '—'}</strong></div>
                    <div><span>{tUI('Card sent')}</span><strong>{details.cardSentAt ? new Date(details.cardSentAt).toLocaleString() : tUI('Not sent')}</strong></div>
                    <div><span>{tUI('Card printed')}</span><strong>{details.cardPrintedAt ? new Date(details.cardPrintedAt).toLocaleString() : tUI('Not printed')}</strong></div>
                    <div><span>{tUI('Note')}</span><strong>{details.note || '—'}</strong></div>
                    <div><span>{tUI('Total visits')}</span><strong>{details.totalVisits}</strong></div>
                    <div><span>{tUI('Total spending')}</span><strong>{money(details.totalSpent)}</strong></div>
                    <div><span>{tUI('This cycle')}</span><strong>{details.cycleVisits} {tUI('visits')} · {money(details.cycleSpend)}</strong></div>
                    <div><span>{tUI('Last visit')}</span><strong>{details.lastVisitAt ? new Date(details.lastVisitAt).toLocaleString() : '—'}</strong></div>
                </div>
                {(() => {
                    const next = details.nextReward;
                    const nextComplete = Boolean(next && (next.isComplete ?? (details.cycleVisits >= next.requiredVisits && details.cycleSpend >= next.requiredSpend)));
                    if (!next) {
                        return <p className="cart-loyalty-expired" role="alert"><AlertTriangle size={15} strokeWidth={2} />{tUI('This save points card is expired.')}</p>;
                    }
                    return <p className="loyalty-next-reward">{nextComplete
                        ? <>{tUI('Next reward')}: <strong>{next.rewardTitle}</strong> · {tUI('after')} {next.requiredVisits} {tUI('visits')} & {money(next.requiredSpend)}</>
                        : <>{tUI('Cycle')}: <strong>{details.cycleVisits}/{next.requiredVisits}</strong> {tUI('visits')} · <strong>{money(details.cycleSpend)}/{money(next.requiredSpend)}</strong></>}</p>;
                })()}
                <div className="loyalty-details-actions">
                    <button type="button" className="button button-utility" onClick={() => onShowQr(details)}><QrCode size={18} strokeWidth={1.85} />{tUI('QR')}</button>
                </div>
                <h3 className="loyalty-section-title">{tUI('Rewards')}</h3>
                {details.rewards.length > 0 ? <ul className="loyalty-reward-list">
                    {details.rewards.map(reward => {
                        const expired = reward.status === 'available' && Boolean(reward.isExpired);
                        return <li className="loyalty-reward-row" key={reward.id}>
                            <span className={`loyalty-reward-status ${expired ? 'loyalty-status-expired' : `loyalty-status-${reward.status}`}`}>{tUI(expired ? 'Expired' : (rewardStatusLabels[reward.status] || reward.status))}</span>
                            <span className="loyalty-reward-copy">
                                <strong>{reward.title}</strong>
                                <small>{tUI(reward.source === 'special_offer' ? 'Special offer' : 'Save points rule')} · {new Date(reward.issuedAt).toLocaleDateString()}{expired ? ` · ${tUI('This promotion is expired.')}` : ''}{reward.notifiedAt ? ` · ${tUI('Sent')}` : ''}{reward.notifyError ? ` · ${reward.notifyError}` : ''}</small>
                            </span>
                            {isAdmin && reward.status === 'available' && !expired && <span className="loyalty-reward-actions">
                                <button type="button" className="text-button" onClick={() => sendReward(reward)} disabled={busyRewardId === reward.id}><Send size={15} strokeWidth={1.85} />{tUI('Send')}</button>
                                <button type="button" className="text-button danger-text" onClick={() => voidReward(reward)} disabled={busyRewardId === reward.id}><XCircle size={15} strokeWidth={1.85} />{tUI('Cancel')}</button>
                            </span>}
                        </li>;
                    })}
                </ul> : <p className="promotion-product-empty">{tUI('No rewards earned yet.')}</p>}

                <h3 className="loyalty-section-title">{tUI('Points ledger')}</h3>
                {details.transactions && details.transactions.length > 0 ? <div className="table-scroll loyalty-visit-table">
                    <table className="data-table">
                        <thead><tr><th>{tUI('DATE & TIME')}</th><th>{tUI('TYPE')}</th><th>{tUI('POINTS')}</th><th>{tUI('BALANCE')}</th><th>{tUI('NOTE')}</th></tr></thead>
                        <tbody>{details.transactions.map(tx => <tr key={tx.id}>
                            <td>{tx.createdAt ? new Date(tx.createdAt).toLocaleString() : '—'}</td>
                            <td>{tUI(tx.type)}</td>
                            <td className="table-price">{tx.pointsDelta >= 0 ? `+${tx.pointsDelta}` : tx.pointsDelta}</td>
                            <td>{tx.balanceAfter}</td>
                            <td>{tx.note || tx.reference || '—'}</td>
                        </tr>)}</tbody>
                    </table>
                </div> : <p className="promotion-product-empty">{tUI('No points transactions yet.')}</p>}

                <h3 className="loyalty-section-title">{tUI('Dispatch log')}</h3>
                {details.dispatchLogs && details.dispatchLogs.length > 0 ? <div className="table-scroll loyalty-visit-table">
                    <table className="data-table">
                        <thead><tr><th>{tUI('DATE & TIME')}</th><th>{tUI('TYPE')}</th><th>{tUI('CHANNEL')}</th><th>{tUI('STATUS')}</th><th>{tUI('NOTE')}</th></tr></thead>
                        <tbody>{details.dispatchLogs.map(log => <tr key={log.id}>
                            <td>{log.dispatchedAt ? new Date(log.dispatchedAt).toLocaleString() : '—'}</td>
                            <td>{tUI(log.dispatchType)}</td>
                            <td>{tUI(log.channel)}</td>
                            <td>{tUI(log.status)}</td>
                            <td>{log.error || '—'}</td>
                        </tr>)}</tbody>
                    </table>
                </div> : <p className="promotion-product-empty">{tUI('No card or receipt dispatches logged yet.')}</p>}

                <h3 className="loyalty-section-title">{tUI('Visit history')}</h3>
                {details.visits.length > 0 ? <div className="table-scroll loyalty-visit-table">
                    <table className="data-table">
                        <thead><tr><th>{tUI('DATE & TIME')}</th><th>{tUI('SPENDING')}</th><th>{tUI('Note')}</th><th>{tUI('Recorded by')}</th></tr></thead>
                        <tbody>{details.visits.map(visit => <tr key={visit.id}>
                            <td>{new Date(visit.visitedAt).toLocaleString()}</td>
                            <td className="table-price">{money(visit.amount)}</td>
                            <td>{visit.note || '—'}{visit.orderId ? ` · ${tUI('Order')}` : ''}</td>
                            <td>{visit.recordedBy || '—'}</td>
                        </tr>)}</tbody>
                    </table>
                </div> : <p className="promotion-product-empty">{tUI('No visits recorded yet.')}</p>}
            </>}
            <div className="modal-actions"><button type="button" className="button button-outline" onClick={onClose}>{tUI('Close')}</button></div>
        </section>
    </div>;
}
