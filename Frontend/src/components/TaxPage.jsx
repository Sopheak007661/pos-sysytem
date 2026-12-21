import React from 'react';
import { Coins, Percent, Save } from 'lucide-react';

export default function TaxPage({ app }) {
    const { tUI, settings, updateTaxRate, updateExchangeRate } = app;

    return <section>
        <div className="online-grid">
            <div className="online-card tax-settings-card">
                <span className="online-icon"><Percent size={20} strokeWidth={1.85} /></span>
                <span className="eyebrow">{tUI('TAX RATE')}</span>
                <h2>{tUI('Sales tax')}</h2>
                <form onSubmit={updateTaxRate}>
                    <label className="field-label">
                        {tUI('Tax rate')}
                        <div className="tax-rate-input">
                            <input className="text-field" type="number" name="taxRate" defaultValue={settings.taxRate ?? 10} min="0" max="100" step="0.01" required />
                            <span>%</span>
                        </div>
                    </label>
                    <button className="button button-primary"><Save size={18} strokeWidth={1.85} />{tUI('Save')}</button>
                </form>
            </div>
            <div className="online-card tax-settings-card">
                <span className="online-icon"><Coins size={20} strokeWidth={1.85} /></span>
                <span className="eyebrow">{tUI('CURRENCY')}</span>
                <h2>{tUI('USD / KHR')}</h2>
                <form onSubmit={updateExchangeRate}>
                    <label className="field-label">
                        {tUI('KHR per 1 USD')}
                        <div className="tax-rate-input">
                            <input className="text-field" type="number" name="exchangeRate" defaultValue={settings.exchangeRate ?? 4000} min="0.01" max="1000000" step="0.01" required />
                            <span>៛</span>
                        </div>
                    </label>
                    <button className="button button-primary"><Save size={18} strokeWidth={1.85} />{tUI('Save')}</button>
                </form>
            </div>
        </div>
    </section>;
}
