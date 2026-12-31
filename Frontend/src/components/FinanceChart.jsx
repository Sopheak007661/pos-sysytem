import React, { useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { buildFinanceChartModel, formatDisplayMoney } from '../utils/financeUtils';

export default function FinanceChart({ series, currency, exchangeRate, dateRangeLabel, tUI }) {
    const [hoveredDate, setHoveredDate] = useState(null);
    const model = useMemo(() => buildFinanceChartModel(series), [series]);
    const activePoint = hoveredDate
        ? model.points.find(point => point.date === hoveredDate) || null
        : null;

    const money = usd => formatDisplayMoney(usd, currency, exchangeRate);

    return (
        <article className="chart-card finance-chart-card">
            <div className="card-heading finance-chart-head">
                <div>
                    <h2>{tUI('Income vs. Spending Trend')}</h2>
                    <small className="muted-copy">
                        {dateRangeLabel || tUI('Filtered date range')}
                    </small>
                </div>
                <div className="finance-chart-legend" aria-label={tUI('Chart legend')}>
                    <span className="finance-legend-item">
                        <i className="finance-legend-dot is-income" aria-hidden="true" />
                        {tUI('Income')}
                    </span>
                    <span className="finance-legend-item">
                        <i className="finance-legend-dot is-spending" aria-hidden="true" />
                        {tUI('Spending')}
                    </span>
                </div>
            </div>

            {activePoint && (
                <div className="finance-chart-tooltip" role="status">
                    <strong>{activePoint.date}</strong>
                    <span className="is-income">{tUI('Income')}: {money(activePoint.incomeUsd)}</span>
                    <span className="is-spending">{tUI('Spending')}: {money(activePoint.spendingUsd)}</span>
                    <span className={activePoint.netProfitUsd >= 0 ? 'is-profit' : 'is-loss'}>
                        {tUI('Net Profit')}: {money(activePoint.netProfitUsd)}
                    </span>
                </div>
            )}

            {!model.hasData ? (
                <div className="finance-chart-empty">
                    <BarChart3 size={28} strokeWidth={1.6} aria-hidden="true" />
                    <p>{tUI('No financial activity found for the selected filters.')}</p>
                </div>
            ) : (
                <div className="finance-chart-scroll">
                    <div className="finance-bar-grid" style={{ minWidth: model.points.length > 10 ? `${model.points.length * 56}px` : undefined }}>
                        {model.points.map(point => (
                            <button
                                key={point.date}
                                type="button"
                                className={`finance-bar-col${hoveredDate === point.date ? ' is-hovered' : ''}`}
                                onMouseEnter={() => setHoveredDate(point.date)}
                                onFocus={() => setHoveredDate(point.date)}
                                onMouseLeave={() => setHoveredDate(null)}
                                onBlur={() => setHoveredDate(null)}
                                aria-label={`${point.date}: ${tUI('Income')} ${money(point.incomeUsd)}, ${tUI('Spending')} ${money(point.spendingUsd)}, ${tUI('Net Profit')} ${money(point.netProfitUsd)}`}
                            >
                                <div className="finance-bar-pair">
                                    <span
                                        className="finance-bar is-income"
                                        style={{ height: `${point.incomePct}%` }}
                                    />
                                    <span
                                        className="finance-bar is-spending"
                                        style={{ height: `${point.spendingPct}%` }}
                                    />
                                </div>
                                <span className="finance-bar-label">{point.label}</span>
                            </button>
                        ))}
                    </div>
                </div>
            )}
        </article>
    );
}
