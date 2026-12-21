import React from 'react';
import { CheckCircle2, Package, XCircle } from 'lucide-react';

export default function ProductAvailabilityDashboard({ summary, availability, onAvailabilityChange, onCategorySelect, tUI, children }) {
    const availablePercent = summary.total ? Math.round(summary.available / summary.total * 100) : 0;
    const soldOutPercent = summary.total ? Math.round(summary.soldOut / summary.total * 100) : 0;
    const metrics = [
        { filter: 'all', label: 'TOTAL PRODUCTS', value: summary.total, Icon: Package, color: 'metric-blue' },
        { filter: 'available', label: 'AVAILABLE', value: summary.available, Icon: CheckCircle2, color: 'metric-green' },
        { filter: 'sold-out', label: 'SOLD OUT', value: summary.soldOut, Icon: XCircle, color: 'metric-amber' }
    ];

    return <section className="product-availability-dashboard" aria-label={tUI('Product availability dashboard')}>
        <div className="metric-grid product-metric-grid">
            {metrics.map(metric => {
                const Icon = metric.Icon;
                return <button
                    type="button"
                    key={metric.filter}
                    className={`metric-card product-metric-card${availability === metric.filter ? ' is-selected' : ''}`}
                    onClick={() => onAvailabilityChange(metric.filter)}
                    aria-pressed={availability === metric.filter}
                >
                    <span className={`metric-icon ${metric.color}`}><Icon size={19} strokeWidth={1.85} /></span>
                    <span className="metric-label">{tUI(metric.label)}</span>
                    <strong>{metric.value}</strong>
                </button>;
            })}
        </div>
        {children}
        <article className="chart-card inventory-chart">
            <div className="card-heading"><div><h2>{tUI('Availability breakdown')}</h2></div></div>
            <div className="inventory-chart-rows">
                <div className="inventory-chart-row">
                    <div className="inventory-chart-label"><strong>{tUI('Available')}</strong><span>{summary.available} · {availablePercent}%</span></div>
                    <div className="inventory-bar-track"><div className="inventory-bar inventory-bar-available" style={{ width: `${availablePercent}%` }} /></div>
                </div>
                <div className="inventory-chart-row">
                    <div className="inventory-chart-label"><strong>{tUI('Sold out')}</strong><span>{summary.soldOut} · {soldOutPercent}%</span></div>
                    <div className="inventory-bar-track"><div className="inventory-bar inventory-bar-sold-out" style={{ width: `${soldOutPercent}%` }} /></div>
                </div>
            </div>
            {summary.categories?.length > 0 && <div className="inventory-category-list"><h3>{tUI('Products by category')}</h3>{summary.categories.map(category => {
                const categoryAvailablePercent = category.total ? Math.round(category.available / category.total * 100) : 0;
                return <button type="button" className="inventory-category-row" key={category.category} onClick={() => onCategorySelect(category.category)} aria-label={`${tUI('Filter category')}: ${tUI(category.category)}`}>
                    <div className="inventory-chart-label"><strong>{tUI(category.category)}</strong><span>{category.total} · {category.available} {tUI('Available')} · {category.soldOut} {tUI('Sold out')}</span></div>
                    <div className="inventory-bar-track"><div className="inventory-bar inventory-bar-available" style={{ width: `${categoryAvailablePercent}%` }} /></div>
                </button>;
            })}</div>}
        </article>
    </section>;
}
