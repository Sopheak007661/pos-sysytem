import React from 'react';

export function SalesMetrics({ dashboard, tUI, money, allTime = false, showAllTimeCount = true }) {
    const sales = allTime ? dashboard.totalSales : dashboard.todaySales;
    const orderCount = allTime ? dashboard.totalOrderCount : dashboard.todayOrderCount;
    const compactGrid = allTime || !showAllTimeCount;
    return <div className={`metric-grid${compactGrid ? ' metric-grid-compact' : ''}`}>
        <article className="metric-card"><span className="metric-icon metric-peach">＄</span><span className="metric-label">{tUI(allTime ? 'TOTAL SALES' : "TODAY'S SALES")}</span><strong>{money(sales)}</strong><small>{orderCount} {tUI('orders')}</small></article>
        <article className="metric-card"><span className="metric-icon metric-green">▤</span><span className="metric-label">{tUI(allTime ? 'TOTAL ORDERS' : 'ORDERS TODAY')}</span><strong>{orderCount}</strong><small>{tUI(allTime ? 'All recorded orders' : 'Online and counter orders')}</small></article>
        {!allTime && showAllTimeCount && <article className="metric-card"><span className="metric-icon metric-blue">▤</span><span className="metric-label">{tUI('TOTAL ORDERS')}</span><strong>{dashboard.totalOrderCount}</strong><small>{tUI('All recorded orders')}</small></article>}
        <article className="metric-card"><span className="metric-icon metric-blue">◷</span><span className="metric-label">{tUI('AVERAGE ORDER')}</span><strong>{money(orderCount ? sales / orderCount : 0)}</strong><small>{tUI(allTime ? 'Average across all orders' : 'Average ticket today')}</small></article>
        <article className="metric-card"><span className="metric-icon metric-lilac">↗</span><span className="metric-label">{tUI('NEW ONLINE ORDERS')}</span><strong>{dashboard.newOnlineCount}</strong><small>{tUI('Enable sound in the sidebar for alerts')}</small></article>
    </div>;
}

export function SalesChart({ dashboard, language, khmerShortWeekdays, tUI, money }) {
    const lastSeven = dashboard.lastSevenDays.map(day => {
        const date = new Date(`${day.date}T12:00:00`);
        return {
            key: day.date,
            label: language === 'km' ? khmerShortWeekdays[date.getDay()] : date.toLocaleDateString('en-US', { weekday: 'short' }),
            sales: day.sales
        };
    });
    const peak = Math.max(...lastSeven.map(day => day.sales), 1);

    return <article className="chart-card sales-chart-card">
        <div className="card-heading"><div><h2>{tUI('Sales over the last 7 days')}</h2><p>{tUI('Daily totals including tax')}</p></div><span className="chart-period">{tUI('LAST 7 DAYS')}</span></div>
        <div className="sales-bar-chart">{lastSeven.map(day => <div className="sales-chart-column" key={day.key}><span className="sales-chart-value">{money(day.sales)}</span><div className="sales-bar-track"><div className="sales-bar" style={{ height: `${Math.max(4, day.sales / peak * 100)}%` }} /></div><span className="sales-chart-label">{day.label}</span></div>)}</div>
    </article>;
}

export function CategorySalesChart({ dashboard, tUI, money }) {
    const categories = dashboard.salesByCategory;
    const peakRevenue = Math.max(...categories.map(category => category.revenue), 1);

    return <article className="chart-card category-sales-card">
        <div className="card-heading"><div><h2>{tUI('Sales by category')}</h2><p>{tUI('All-time revenue and units sold by category')}</p></div></div>
        {categories.length
            ? <div className="category-sales-list">{categories.map(category => <div className="category-sales-row" key={category.category}>
                <div className="inventory-chart-label"><strong>{tUI(category.category)}</strong><span>{money(category.revenue)} · {category.quantity} {tUI('units sold')}</span></div>
                <div className="inventory-bar-track"><div className="inventory-bar inventory-bar-available" style={{ width: `${category.revenue / peakRevenue * 100}%` }} /></div>
            </div>)}</div>
            : <p className="empty-popular">{tUI('Product sales appear after the first order.')}</p>}
    </article>;
}
