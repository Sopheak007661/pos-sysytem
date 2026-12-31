import React from 'react';
import {
    formatEntryAmount,
    formatKhr,
    formatUsd,
    normalizeExchangeRate
} from '../utils/financeUtils';

export default function FinancePrintView({
    shopName,
    fromDate,
    toDate,
    typeFilter,
    summary,
    transactions,
    exchangeRate,
    tUI
}) {
    const rate = normalizeExchangeRate(exchangeRate);
    const totalIncomeUsd = Number(summary?.totalIncomeUsd || 0);
    const totalSpendingUsd = Number(summary?.totalSpendingUsd || 0);
    const netProfitUsd = Number(summary?.netProfitUsd ?? (totalIncomeUsd - totalSpendingUsd));
    const dateRange = fromDate && toDate
        ? (fromDate === toDate ? fromDate : `${fromDate} → ${toDate}`)
        : (fromDate || toDate || tUI('All Dates'));
    const generatedAt = new Date().toLocaleString('en-US', {
        year: 'numeric',
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
    });

    return (
        <section className="finance-print-report" aria-hidden="true">
            <header className="finance-print-header">
                <div>
                    <p className="finance-print-eyebrow">{tUI('INCOME & SPENDING REPORT')}</p>
                    <h1>{shopName || tUI('Shop')}</h1>
                    <p className="finance-print-meta">
                        <span>{tUI('Date Range')}: <strong>{dateRange}</strong></span>
                        <span>{tUI('Filter')}: <strong>{tUI(typeFilter === 'income' ? 'Income' : typeFilter === 'spending' ? 'Spending' : 'All')}</strong></span>
                        <span>{tUI('Generated')}: <strong>{generatedAt}</strong></span>
                    </p>
                </div>
                <div className="finance-print-rate">
                    <small>{tUI('Exchange Rate')}</small>
                    <strong>1 USD = {rate.toLocaleString('en-US')} KHR</strong>
                </div>
            </header>

            <div className="finance-print-kpis">
                <div className="finance-print-kpi">
                    <span>{tUI('Total Income')}</span>
                    <strong>{formatUsd(totalIncomeUsd)}</strong>
                    <small>{formatKhr(totalIncomeUsd * rate)}</small>
                    {summary?.posIncluded && (
                        <small>
                            {tUI('POS Sales')}: {formatUsd(summary?.posSalesUsd || 0)} ({summary?.posOrderCount || 0})
                        </small>
                    )}
                </div>
                <div className="finance-print-kpi">
                    <span>{tUI('Total Spending')}</span>
                    <strong>{formatUsd(totalSpendingUsd)}</strong>
                    <small>{formatKhr(totalSpendingUsd * rate)}</small>
                </div>
                <div className="finance-print-kpi">
                    <span>{tUI('Net Profit')}</span>
                    <strong>{formatUsd(netProfitUsd)}</strong>
                    <small>{formatKhr(netProfitUsd * rate)}</small>
                </div>
            </div>

            <table className="finance-print-table">
                <thead>
                    <tr>
                        <th>{tUI('Date')}</th>
                        <th>{tUI('Type')}</th>
                        <th>{tUI('Category')}</th>
                        <th>{tUI('Title / Description')}</th>
                        <th>{tUI('Amount')}</th>
                        <th>{tUI('USD Equiv.')}</th>
                        <th>{tUI('Notes')}</th>
                    </tr>
                </thead>
                <tbody>
                    {transactions.length === 0 ? (
                        <tr>
                            <td colSpan={7} className="finance-print-empty">
                                {tUI('No transactions found.')}
                            </td>
                        </tr>
                    ) : (
                        transactions.map(tx => (
                            <tr key={tx.id}>
                                <td>{tx.transactionDate}</td>
                                <td>{tUI(tx.type === 'income' ? 'Income' : 'Spending')}</td>
                                <td>{tUI(tx.category)}</td>
                                <td>{tx.title}</td>
                                <td className="num">{formatEntryAmount(tx.amount, tx.currency)}</td>
                                <td className="num">{formatUsd(tx.amountUsd)}</td>
                                <td>{tx.notes || '—'}</td>
                            </tr>
                        ))
                    )}
                </tbody>
            </table>
        </section>
    );
}
