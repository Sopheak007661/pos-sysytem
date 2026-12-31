import React, { useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Clock, DollarSign, Globe, ReceiptText, TrendingDown, TrendingUp } from 'lucide-react';
import { mergeSevenDaySalesAndSpending } from '../utils/financeUtils';

export function SalesMetrics({ dashboard, tUI, money, allTime = false, showAllTimeCount = true }) {
    const sales = allTime ? dashboard.totalSales : dashboard.todaySales;
    const orderCount = allTime ? dashboard.totalOrderCount : dashboard.todayOrderCount;
    const compactGrid = allTime || !showAllTimeCount;
    return <div className={`metric-grid${compactGrid ? ' metric-grid-compact' : ''}`}>
        <article className="metric-card"><span className="metric-icon metric-peach"><DollarSign size={19} strokeWidth={1.85} /></span><span className="metric-label">{tUI(allTime ? 'TOTAL SALES' : "TODAY'S SALES")}</span><strong>{money(sales)}</strong><small>{orderCount} {tUI('orders')}</small></article>
        <article className="metric-card"><span className="metric-icon metric-green"><ReceiptText size={19} strokeWidth={1.85} /></span><span className="metric-label">{tUI(allTime ? 'TOTAL ORDERS' : 'ORDERS TODAY')}</span><strong>{orderCount}</strong></article>
        {!allTime && showAllTimeCount && <article className="metric-card"><span className="metric-icon metric-blue"><ReceiptText size={19} strokeWidth={1.85} /></span><span className="metric-label">{tUI('TOTAL ORDERS')}</span><strong>{dashboard.totalOrderCount}</strong></article>}
        <article className="metric-card"><span className="metric-icon metric-blue"><Clock size={19} strokeWidth={1.85} /></span><span className="metric-label">{tUI('AVERAGE ORDER')}</span><strong>{money(orderCount ? sales / orderCount : 0)}</strong></article>
        <article className="metric-card"><span className="metric-icon metric-lilac"><Globe size={19} strokeWidth={1.85} /></span><span className="metric-label">{tUI('NEW ONLINE ORDERS')}</span><strong>{dashboard.newOnlineCount}</strong></article>
    </div>;
}

export function DashboardFinanceMetrics({ merged, todaySpendingOverride = null, tUI, money, onOpenFinance }) {
    if (!merged) return null;
    const todaySpending = todaySpendingOverride !== null ? Number(todaySpendingOverride || 0) : merged.todaySpending;
    const isProfit = merged.sevenDayProfit >= 0;

    return <div className="metric-grid dashboard-finance-metrics">
        <button type="button" className="metric-card dashboard-finance-kpi" onClick={onOpenFinance}>
            <span className="metric-icon dashboard-icon-spend"><ArrowUpRight size={19} strokeWidth={2} /></span>
            <span className="metric-label">{tUI("TODAY'S SPENDING")}</span>
            <strong className="dashboard-spend-value">{money(todaySpending)}</strong>
            <small>{tUI('Click to view details')}</small>
        </button>
        <button type="button" className="metric-card dashboard-finance-kpi" onClick={onOpenFinance}>
            <span className="metric-icon dashboard-icon-spend-soft"><ArrowDownRight size={19} strokeWidth={2} /></span>
            <span className="metric-label">{tUI('7-DAY SPENDING')}</span>
            <strong className="dashboard-spend-value">{money(merged.sevenDaySpending)}</strong>
            <small>{tUI('Sales')}: {money(merged.sevenDayIncome)}</small>
        </button>
        <button type="button" className="metric-card dashboard-finance-kpi" onClick={onOpenFinance}>
            <span className={`metric-icon ${isProfit ? 'metric-green' : 'dashboard-icon-spend'}`}>
                {isProfit ? <TrendingUp size={19} strokeWidth={2} /> : <TrendingDown size={19} strokeWidth={2} />}
            </span>
            <span className="metric-label">{tUI('7-DAY NET PROFIT')}</span>
            <strong className={isProfit ? 'dashboard-profit-value' : 'dashboard-spend-value'}>{money(merged.sevenDayProfit)}</strong>
            <small>{tUI('Margin')}: {merged.profitMarginPct}%</small>
        </button>
    </div>;
}

export function SalesChart({ dashboard, language, khmerShortWeekdays, tUI, money, spendingSeries = null }) {
    const [hoveredKey, setHoveredKey] = useState(null);
    const hasSpendingComparison = Array.isArray(spendingSeries);

    const lastSeven = hasSpendingComparison
        ? mergeSevenDaySalesAndSpending(dashboard.lastSevenDays, spendingSeries).days.map(day => {
            const date = new Date(`${day.date}T12:00:00`);
            return {
                key: day.date,
                label: language === 'km' ? khmerShortWeekdays[date.getDay()] : date.toLocaleDateString('en-US', { weekday: 'short' }),
                sales: day.income,
                spending: day.spending,
                netProfit: day.netProfit
            };
        })
        : dashboard.lastSevenDays.map(day => {
            const date = new Date(`${day.date}T12:00:00`);
            return {
                key: day.date,
                label: language === 'km' ? khmerShortWeekdays[date.getDay()] : date.toLocaleDateString('en-US', { weekday: 'short' }),
                sales: day.sales,
                spending: 0,
                netProfit: day.sales
            };
        });

    const peak = hasSpendingComparison
        ? Math.max(...lastSeven.map(day => Math.max(day.sales, day.spending)), 1)
        : Math.max(...lastSeven.map(day => day.sales), 1);

    const activeDay = hoveredKey ? lastSeven.find(day => day.key === hoveredKey) || null : null;

    return <article className="chart-card sales-chart-card">
        <div className="card-heading">
            <div>
                <h2>{tUI(hasSpendingComparison ? 'Sales vs. Spending (7 days)' : 'Sales over the last 7 days')}</h2>
            </div>
            <div className="dashboard-chart-head-right">
                {hasSpendingComparison && <div className="dashboard-chart-legend" aria-label={tUI('Chart legend')}>
                    <span><i className="legend-dot is-sales" aria-hidden="true" />{tUI('Sales')}</span>
                    <span><i className="legend-dot is-spending" aria-hidden="true" />{tUI('Spending')}</span>
                </div>}
                <span className="chart-period">{tUI('LAST 7 DAYS')}</span>
            </div>
        </div>
        {hasSpendingComparison && activeDay && <div className="dashboard-chart-tooltip" role="status">
            <strong>{activeDay.key}</strong>
            <span className="is-sales">{tUI('Sales')}: {money(activeDay.sales)}</span>
            <span className="is-spending">{tUI('Spending')}: {money(activeDay.spending)}</span>
            <span className={activeDay.netProfit >= 0 ? 'is-sales' : 'is-spending'}>
                {tUI('Net Profit')}: {money(activeDay.netProfit)}
            </span>
        </div>}
        {hasSpendingComparison
            ? <div className="sales-bar-chart dashboard-compare-chart">
                {lastSeven.map(day => <button
                    type="button"
                    className={`sales-chart-column dashboard-compare-col${hoveredKey === day.key ? ' is-hovered' : ''}`}
                    key={day.key}
                    onMouseEnter={() => setHoveredKey(day.key)}
                    onFocus={() => setHoveredKey(day.key)}
                    onMouseLeave={() => setHoveredKey(null)}
                    onBlur={() => setHoveredKey(null)}
                    aria-label={`${day.key}: ${tUI('Sales')} ${money(day.sales)}, ${tUI('Spending')} ${money(day.spending)}`}
                >
                    <span className="dashboard-compare-values">
                        <span className="is-sales">{money(day.sales)}</span>
                        {day.spending > 0 && <span className="is-spending">{money(day.spending)}</span>}
                    </span>
                    <div className="dashboard-compare-tracks">
                        <div className="sales-bar-track dashboard-compare-track">
                            <div className="sales-bar" style={{ height: `${day.sales > 0 ? Math.max(4, day.sales / peak * 100) : 2}%` }} />
                        </div>
                        <div className="sales-bar-track dashboard-compare-track is-spending">
                            <div className="sales-bar dashboard-spending-bar" style={{ height: `${day.spending > 0 ? Math.max(4, day.spending / peak * 100) : 2}%` }} />
                        </div>
                    </div>
                    <span className="sales-chart-label">{day.label}</span>
                </button>)}
            </div>
            : <div className="sales-bar-chart">{lastSeven.map(day => <div className="sales-chart-column" key={day.key}><span className="sales-chart-value">{money(day.sales)}</span><div className="sales-bar-track"><div className="sales-bar" style={{ height: `${Math.max(4, day.sales / peak * 100)}%` }} /></div><span className="sales-chart-label">{day.label}</span></div>)}</div>}
    </article>;
}

export function CategorySalesChart({ dashboard, tUI, money }) {
    const categories = dashboard.salesByCategory;
    const peakRevenue = Math.max(...categories.map(category => category.revenue), 1);

    return <article className="chart-card category-sales-card">
        <div className="card-heading"><div><h2>{tUI('Sales by category')}</h2></div></div>
        {categories.length
            ? <div className="category-sales-list">{categories.map(category => <div className="category-sales-row" key={category.category}>
                <div className="inventory-chart-label"><strong>{tUI(category.category)}</strong><span>{money(category.revenue)} · {category.quantity} {tUI('units sold')}</span></div>
                <div className="inventory-bar-track"><div className="inventory-bar inventory-bar-available" style={{ width: `${category.revenue / peakRevenue * 100}%` }} /></div>
            </div>)}</div>
            : <p className="empty-popular">{tUI('Product sales appear after the first order.')}</p>}
    </article>;
}

export function SpendingByCategoryChart({ categories = [], tUI, money, onOpenFinance }) {
    const peakAmount = Math.max(...categories.map(category => Number(category.amountUsd || 0)), 1);

    return <article className="chart-card category-sales-card dashboard-spending-category-card">
        <div className="card-heading">
            <div><h2>{tUI('Spending by category')}</h2></div>
            <div className="dashboard-chart-head-right">
                <span className="chart-period">{tUI('LAST 7 DAYS')}</span>
                {onOpenFinance && <button type="button" className="button button-outline button-small" onClick={onOpenFinance}>{tUI('Income & Spending')}</button>}
            </div>
        </div>
        {categories.length
            ? <div className="category-sales-list">{categories.map(category => <div className="category-sales-row" key={category.category}>
                <div className="inventory-chart-label"><strong>{tUI(category.category)}</strong><span>{money(category.amountUsd)} · {category.count} {tUI('entries')}</span></div>
                <div className="inventory-bar-track dashboard-spending-track"><div className="inventory-bar dashboard-spending-fill" style={{ width: `${Math.max(4, Number(category.amountUsd || 0) / peakAmount * 100)}%` }} /></div>
            </div>)}</div>
            : <p className="empty-popular">{tUI('No spending recorded in the last 7 days.')}</p>}
    </article>;
}

