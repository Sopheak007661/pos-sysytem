import React from 'react';
import { assetUrl } from '../services/api';
import { CategorySalesChart, SalesChart, SalesMetrics } from './SalesAnalytics';

export default function DashboardPage({ app }) {
    const { tUI, language, khmerShortWeekdays, currentUser, setActiveView, windowLocationPath, dashboard, money } = app;
    const bestSellers = dashboard.bestSellers;
    return <section>
        <div className="page-heading page-heading-row"><div><span className="eyebrow">{tUI('YOUR CAFE AT A GLANCE')}</span><h1>{language === 'km' ? `អរុណសួស្តី, ${currentUser.name}.` : `Good morning, ${currentUser.name}.`}</h1><p>{tUI('Here is how the cafe is doing today.')}</p></div><div className="dashboard-actions"><button className="button button-outline" onClick={() => setActiveView('pos')}>{tUI('Open point of sale')}</button><a className="button button-primary" href={`${windowLocationPath}?order=online`} target="_blank" rel="noreferrer">{tUI('Preview online menu')} ↗</a></div></div>
        <SalesMetrics dashboard={dashboard} tUI={tUI} money={money} />
        <div className="dashboard-chart-grid">
            <SalesChart dashboard={dashboard} language={language} khmerShortWeekdays={khmerShortWeekdays} tUI={tUI} money={money} />
            <article className="chart-card"><div className="card-heading"><div><h2>{tUI('Best sellers')}</h2><p>{tUI('By units sold this week')}</p></div></div><div className="ranking-list">{bestSellers.map((item, index) => <div className="ranking-row" key={item.id}><span className="ranking-number">{index + 1}</span><img src={assetUrl(item.image)} alt="" /><span className="ranking-copy"><strong>{item.name}</strong><small>{item.quantity} {tUI('sold')}</small></span><strong className="ranking-value">{money(item.revenue)}</strong></div>)}{!bestSellers.length && <p className="empty-popular">{tUI('Product sales appear after the first order.')}</p>}</div></article>
        </div>
        <CategorySalesChart dashboard={dashboard} tUI={tUI} money={money} />
    </section>;
}
