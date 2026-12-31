import React, { useEffect, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Save, X } from 'lucide-react';
import {
    INCOME_CATEGORIES,
    SPENDING_CATEGORIES,
    convertToKhr,
    convertToUsd,
    formatKhr,
    formatUsd,
    normalizeExchangeRate,
    validateTransactionDraft
} from '../utils/financeUtils';
import { cafeDate } from '../utils/cafeDate';

export default function FinanceTransactionModal({
    open,
    transaction,
    exchangeRate,
    saving,
    onClose,
    onSave,
    tUI
}) {
    const rate = normalizeExchangeRate(exchangeRate);
    const isEdit = Boolean(transaction?.id);

    const [form, setForm] = useState({
        type: 'spending',
        category: '',
        title: '',
        amount: '',
        currency: 'USD',
        transaction_date: cafeDate(),
        notes: ''
    });
    const [errors, setErrors] = useState({});

    useEffect(() => {
        if (!open) return;
        setErrors({});
        if (transaction?.id) {
            setForm({
                type: transaction.type === 'income' ? 'income' : 'spending',
                category: transaction.category || '',
                title: transaction.title || '',
                amount: String(transaction.amount ?? ''),
                currency: transaction.currency === 'KHR' ? 'KHR' : 'USD',
                transaction_date: transaction.transactionDate || cafeDate(),
                notes: transaction.notes || ''
            });
        } else {
            setForm({
                type: transaction?.defaultType === 'income' ? 'income' : 'spending',
                category: '',
                title: '',
                amount: '',
                currency: transaction?.defaultCurrency === 'KHR' ? 'KHR' : 'USD',
                transaction_date: cafeDate(),
                notes: ''
            });
        }
    }, [open, transaction]);

    useEffect(() => {
        if (!open) return;
        function handleKeyDown(event) {
            if (event.key === 'Escape' && !saving) onClose?.();
        }
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [open, saving, onClose]);

    if (!open) return null;

    const categorySuggestions = form.type === 'income' ? INCOME_CATEGORIES : SPENDING_CATEGORIES;
    const numericAmount = Number(form.amount);
    const hasValidAmount = Number.isFinite(numericAmount) && numericAmount > 0;
    const previewConverted = hasValidAmount
        ? (form.currency === 'KHR'
            ? formatUsd(convertToUsd(numericAmount, 'KHR', rate))
            : formatKhr(convertToKhr(numericAmount, 'USD', rate)))
        : null;

    function updateField(key, value) {
        setForm(prev => ({ ...prev, [key]: value }));
        if (errors[key]) {
            setErrors(prev => ({ ...prev, [key]: undefined }));
        }
    }

    function handleSubmit(event) {
        event.preventDefault();
        if (saving) return;
        const result = validateTransactionDraft(form);
        if (!result.valid) {
            setErrors(result.errors);
            return;
        }
        onSave?.({
            type: form.type,
            category: form.category.trim(),
            title: form.title.trim(),
            amount: Number(form.amount),
            currency: form.currency,
            transaction_date: form.transaction_date,
            notes: form.notes.trim() || null
        });
    }

    return (
        <div
            className="modal-backdrop finance-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="finance-modal-title"
            onMouseDown={event => {
                if (event.target === event.currentTarget && !saving) onClose?.();
            }}
        >
            <section className="modal-card finance-modal-card">
                <div className="modal-heading">
                    <div>
                        <span className="eyebrow">{tUI('FINANCIAL ENTRY')}</span>
                        <h2 id="finance-modal-title">
                            {tUI(isEdit ? 'Edit Transaction' : 'Add Transaction')}
                        </h2>
                    </div>
                    <button
                        type="button"
                        className="icon-button"
                        onClick={onClose}
                        disabled={saving}
                        aria-label={tUI('Close')}
                    >
                        <X size={18} strokeWidth={2} />
                    </button>
                </div>

                <form onSubmit={handleSubmit} noValidate>
                    <div className="finance-type-toggle" role="radiogroup" aria-label={tUI('Transaction type')}>
                        <button
                            type="button"
                            role="radio"
                            aria-checked={form.type === 'income'}
                            className={`finance-type-option is-income${form.type === 'income' ? ' is-active' : ''}`}
                            onClick={() => updateField('type', 'income')}
                        >
                            <ArrowDownLeft size={16} strokeWidth={2.2} aria-hidden="true" />
                            <span>{tUI('Income')}</span>
                        </button>
                        <button
                            type="button"
                            role="radio"
                            aria-checked={form.type === 'spending'}
                            className={`finance-type-option is-spending${form.type === 'spending' ? ' is-active' : ''}`}
                            onClick={() => updateField('type', 'spending')}
                        >
                            <ArrowUpRight size={16} strokeWidth={2.2} aria-hidden="true" />
                            <span>{tUI('Spending')}</span>
                        </button>
                    </div>

                    <div className="form-grid finance-form-grid">
                        <label className="field-label field-full">
                            {tUI('Title / Description')}
                            <input
                                className="text-field"
                                type="text"
                                maxLength={160}
                                value={form.title}
                                onChange={event => updateField('title', event.target.value)}
                                placeholder={form.type === 'income' ? tUI('e.g. Weekend catering payment') : tUI('e.g. Shop rent or coffee beans')}
                                required
                                autoFocus
                            />
                            {errors.title && <small className="finance-field-error">{tUI(errors.title)}</small>}
                        </label>

                        <label className="field-label">
                            {tUI('Category')}
                            <input
                                className="text-field"
                                type="text"
                                list="finance-category-suggestions"
                                maxLength={80}
                                value={form.category}
                                onChange={event => updateField('category', event.target.value)}
                                placeholder={tUI('Select or type category')}
                                required
                            />
                            <datalist id="finance-category-suggestions">
                                {categorySuggestions.map(cat => (
                                    <option key={cat} value={cat}>{tUI(cat)}</option>
                                ))}
                            </datalist>
                            {errors.category && <small className="finance-field-error">{tUI(errors.category)}</small>}
                        </label>

                        <label className="field-label">
                            {tUI('Transaction Date')}
                            <input
                                className="text-field"
                                type="date"
                                value={form.transaction_date}
                                onChange={event => updateField('transaction_date', event.target.value)}
                                required
                            />
                            {errors.transaction_date && <small className="finance-field-error">{tUI(errors.transaction_date)}</small>}
                        </label>

                        <div className="field-full finance-chip-row" aria-label={tUI('Suggested categories')}>
                            {categorySuggestions.map(cat => (
                                <button
                                    key={cat}
                                    type="button"
                                    className={`finance-cat-chip${form.category === cat ? ' is-selected' : ''}`}
                                    onClick={() => updateField('category', cat)}
                                >
                                    {tUI(cat)}
                                </button>
                            ))}
                        </div>

                        <label className="field-label">
                            {tUI('Amount')}
                            <input
                                className="text-field"
                                type="number"
                                min="0.01"
                                step={form.currency === 'KHR' ? '1' : '0.01'}
                                inputMode="decimal"
                                value={form.amount}
                                onChange={event => updateField('amount', event.target.value)}
                                placeholder={form.currency === 'KHR' ? '40000' : '25.00'}
                                required
                            />
                            {errors.amount && <small className="finance-field-error">{tUI(errors.amount)}</small>}
                        </label>

                        <label className="field-label">
                            {tUI('Currency')}
                            <select
                                className="text-field"
                                value={form.currency}
                                onChange={event => updateField('currency', event.target.value)}
                            >
                                <option value="USD">USD ($)</option>
                                <option value="KHR">KHR (៛)</option>
                            </select>
                            {errors.currency && <small className="finance-field-error">{tUI(errors.currency)}</small>}
                        </label>

                        <div className="field-full finance-rate-hint">
                            <span>{tUI('Exchange Rate')}: 1 USD = {rate.toLocaleString('en-US')} KHR</span>
                            {previewConverted && (
                                <strong>{tUI('Equivalent')}: {previewConverted}</strong>
                            )}
                        </div>

                        <label className="field-label field-full">
                            {tUI('Notes')} ({tUI('Optional')})
                            <textarea
                                className="text-field finance-textarea"
                                rows={3}
                                maxLength={1000}
                                value={form.notes}
                                onChange={event => updateField('notes', event.target.value)}
                                placeholder={tUI('Supplier, invoice number, payment method, or details')}
                            />
                        </label>
                    </div>

                    <div className="modal-actions">
                        <button
                            type="button"
                            className="button button-outline"
                            onClick={onClose}
                            disabled={saving}
                        >
                            {tUI('Cancel')}
                        </button>
                        <button
                            type="submit"
                            className="button button-primary"
                            disabled={saving}
                        >
                            <Save size={15} strokeWidth={2} aria-hidden="true" />
                            <span>{saving ? tUI('Saving...') : tUI(isEdit ? 'Save changes' : 'Add Transaction')}</span>
                        </button>
                    </div>
                </form>
            </section>
        </div>
    );
}
