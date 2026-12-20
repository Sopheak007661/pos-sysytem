import React from 'react';

export default function TaxPage({ app }) {
    const { tUI, settings, updateTaxRate, updateExchangeRate } = app;

    return <section>
        <div className="page-heading">
            <span className="eyebrow">{tUI('MANAGER SETUP')}</span>
            <h1>{tUI('Tax and currency settings')}</h1>
            <p>{tUI('Manage sales tax and the USD to KHR display rate.')}</p>
        </div>
        <div className="online-grid">
            <div className="online-card tax-settings-card">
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
                    <button className="button button-dark">{tUI('Save tax rate')}</button>
                </form>
            </div>
            <div className="online-card tax-settings-card">
                <span className="eyebrow">{tUI('CURRENCY')}</span>
                <h2>{tUI('USD to KHR exchange rate')}</h2>
                <p>{tUI('Set how many Khmer riel equal one US dollar. This rate controls KHR price displays.')}</p>
                <form onSubmit={updateExchangeRate}>
                    <label className="field-label">
                        {tUI('KHR per 1 USD')}
                        <div className="tax-rate-input">
                            <input className="text-field" type="number" name="exchangeRate" defaultValue={settings.exchangeRate ?? 4000} min="0.01" max="1000000" step="0.01" required />
                            <span>៛</span>
                        </div>
                    </label>
                    <button className="button button-dark">{tUI('Save exchange rate')}</button>
                </form>
            </div>
        </div>
    </section>;
}
