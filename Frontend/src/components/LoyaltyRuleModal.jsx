import React, { useState } from 'react';
import { api } from '../services/api';

export default function LoyaltyRuleModal({ rule, products, tUI, money, notify, onSaved, onClose }) {
    const [name, setName] = useState(rule?.name || '');
    const [requiredVisits, setRequiredVisits] = useState(rule ? String(rule.requiredVisits) : '10');
    const [requiredSpend, setRequiredSpend] = useState(rule ? String(rule.requiredSpend) : '20');
    const [rewardType, setRewardType] = useState(rule?.rewardType || 'percent_discount');
    const [rewardPercent, setRewardPercent] = useState(rule?.rewardPercent ? String(rule.rewardPercent) : '10');
    const [rewardProductId, setRewardProductId] = useState(rule?.rewardProductId || '');
    const [active, setActive] = useState(rule ? Boolean(rule.active) : true);
    const [saving, setSaving] = useState(false);

    const selectableProducts = (products || []).filter(product => product.available || product.id === rewardProductId);

    async function saveRule(event) {
        event.preventDefault();
        const visits = Number(requiredVisits);
        const spend = Number(requiredSpend);
        if (!name.trim()) {
            notify(tUI('Enter a name for this save points rule.'));
            return;
        }
        if ((!Number.isInteger(visits) || visits < 0) || (!Number.isFinite(spend) || spend < 0) || (visits === 0 && spend <= 0)) {
            notify(tUI('Set how many visits or how much spending is needed to earn this reward.'));
            return;
        }
        if (rewardType === 'percent_discount') {
            const pct = Number(rewardPercent);
            if (!Number.isFinite(pct) || pct <= 0 || pct > 100) {
                notify(tUI('Enter a discount percentage between 1 and 100.'));
                return;
            }
        }
        if (rewardType === 'free_product' && !rewardProductId) {
            notify(tUI('Select the free coffee or product for this reward.'));
            return;
        }

        setSaving(true);
        try {
            const payload = {
                name: name.trim(),
                requiredVisits: visits,
                requiredSpend: Math.round(spend * 100) / 100,
                rewardType,
                rewardPercent: rewardType === 'percent_discount' ? Number(rewardPercent) : null,
                rewardProductId: rewardType === 'free_product' ? rewardProductId : null,
                active
            };
            const saved = rule
                ? await api.put(`/loyalty/rules/${rule.id}`, payload)
                : await api.post('/loyalty/rules', payload);
            notify(tUI(rule ? 'Save points rule updated.' : 'Save points rule created.'));
            onSaved(saved);
        } catch (error) {
            notify(error.message);
        } finally {
            setSaving(false);
        }
    }

    return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !saving) onClose(); }}>
        <section className="modal-card promotion-modal" role="dialog" aria-modal="true" aria-labelledby="loyalty-rule-modal-title">
            <div className="modal-heading">
                <div><span className="eyebrow">{tUI('SAVE POINTS RULE')}</span><h2 id="loyalty-rule-modal-title">{tUI(rule ? 'Edit save points rule' : 'New save points rule')}</h2></div>
                <button type="button" className="icon-button" onClick={onClose} disabled={saving} aria-label={tUI('Close')}>×</button>
            </div>
            <form onSubmit={saveRule}>
                <div className="form-grid">
                    <label className="field-label field-full">{tUI('Rule name')}
                        <input className="text-field" value={name} onChange={event => setName(event.target.value)} required maxLength="80" placeholder={tUI('For example: Loyal cafe guest')} />
                    </label>
                    <label className="field-label">{tUI('Required visits (times)')}
                        <input className="text-field" type="number" min="0" max="1000" step="1" value={requiredVisits} onChange={event => setRequiredVisits(event.target.value)} required />
                    </label>
                    <label className="field-label">{tUI('Required spending (USD)')}
                        <input className="text-field" type="number" min="0" max="10000000" step="0.01" value={requiredSpend} onChange={event => setRequiredSpend(event.target.value)} required />
                    </label>
                    <label className="field-label">{tUI('Reward type')}
                        <select className="text-field" value={rewardType} onChange={event => setRewardType(event.target.value)}>
                            <option value="percent_discount">{tUI('Percent discount')}</option>
                            <option value="free_product">{tUI('Free product')}</option>
                        </select>
                    </label>
                    {rewardType === 'percent_discount' ? (
                        <label className="field-label">{tUI('Discount percentage')}
                            <input className="text-field" type="number" min="0.01" max="100" step="0.01" value={rewardPercent} onChange={event => setRewardPercent(event.target.value)} required />
                        </label>
                    ) : (
                        <label className="field-label">{tUI('Free product')}
                            <select className="text-field" value={rewardProductId} onChange={event => setRewardProductId(event.target.value)} required>
                                <option value="" disabled>{tUI('Select a product')}</option>
                                {selectableProducts.map(product => <option key={product.id} value={product.id}>{tUI(product.name)} · {money(product.salePrice ?? product.price)}</option>)}
                            </select>
                        </label>
                    )}
                    <label className="checkbox-label field-full promotion-active-field">
                        <input type="checkbox" checked={active} onChange={event => setActive(event.target.checked)} />
                        {tUI('Rule is active')}
                    </label>
                </div>
                <p className="promotion-hint">{tUI('When a customer reaches both the required visits and spending in their current cycle, this reward is issued automatically and sent via Telegram.')}</p>
                <div className="modal-actions">
                    <button type="button" className="button button-outline" onClick={onClose} disabled={saving}>{tUI('Cancel')}</button>
                    <button className="button button-primary" disabled={saving}>{tUI(saving ? 'Saving...' : 'Save rule')}</button>
                </div>
            </form>
        </section>
    </div>;
}
