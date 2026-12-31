import React, { useEffect, useMemo, useState } from 'react';
import { ExternalLink, Store, Wallet } from 'lucide-react';
import { api, assetUrl } from '../services/api';
import { cafeDate } from '../utils/cafeDate';
import { mergeSevenDaySalesAndSpending } from '../utils/financeUtils';
import {
    CategorySalesChart,
    DashboardFinanceMetrics,
    SalesChart,
    SalesMetrics,
    SpendingByCategoryChart
} from './SalesAnalytics';

function shiftDateDays(dateStr, deltaDays) {
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + deltaDays)).toISOString().slice(0, 10);
}

export default function DashboardPage({ app }) {
    const {
        tUI,
        language,
        khmerShortWeekdays,
        setActiveView,
        windowLocationPath,
        dashboard,
        money,
        activeShop,
        currentUser,
        orderRevision
    } = app;

    const bestSellers = dashboard.bestSellers || [];
    const canViewFinance = (currentUser?.role === 'super_admin')
        || (currentUser?.role === 'admin' && Boolean(activeShop?.allowFinanceModule));

    const [financeData, setFinanceData] = useState(null);

    const today = useMemo(() => cafeDate(), []);
    const fromDate = useMemo(() => {
        const firstDay = dashboard?.lastSevenDays?.[0]?.date;
        return firstDay || shiftDateDays(today, -6);
    }, [dashboard?.lastSevenDays, today]);
    const toDate = useMemo(() => {
        const lastDay = dashboard?.lastSevenDays?.[dashboard.lastSevenDays.length - 1]?.date;
        return lastDay || today;
    }, [dashboard?.lastSevenDays, today]);

    useEffect(() => {
        if (!canViewFinance) {
            setFinanceData(null);
            return;
        }
        let cancelled = false;
        const params = new URLSearchParams({
            from_date: fromDate,
            to_date: toDate,
            per_page: '20',
            include_pos_sales: '1'
        });
        api.get(`/finance/transactions?${params.toString()}`)
            .then(res => {
                if (cancelled) return;
                setFinanceData({
                    chartSeries: Array.isArray(res?.chartSeries) ? res.chartSeries : [],
                    spendingByCategory: Array.isArray(res?.spendingByCategory) ? res.spendingByCategory : [],
                    summary: res?.summary || null
                });
            })
            .catch(() => {
                if (!cancelled) setFinanceData(null);
            });
        return () => {
            cancelled = true;
        };
    }, [canViewFinance, activeShop?.id, fromDate, toDate, orderRevision]);

    const merged = useMemo(() => {
        if (!financeData) return null;
        return mergeSevenDaySalesAndSpending(dashboard?.lastSevenDays || [], financeData.chartSeries, toDate);
    }, [dashboard?.lastSevenDays, financeData, toDate]);

    const todaySpendingOverride = financeData?.summary?.todaySpendingUsd ?? null;

    return <section>
        <div className="page-heading page-heading-row"><div /><div className="dashboard-actions">
            {canViewFinance && <button className="button button-utility" onClick={() => setActiveView('finance')}><Wallet size={18} strokeWidth={1.85} />{tUI('Income & Spending')}</button>}
            <button className="button button-utility" onClick={() => setActiveView('pos')}><Store size={18} strokeWidth={1.85} />{tUI('POS')}</button>
            <a className="button button-primary" href={`${windowLocationPath}?order=online`} target="_blank" rel="noreferrer"><ExternalLink size={18} strokeWidth={1.85} />{tUI('Open Menu')}</a>
        </div></div>
        <SalesMetrics dashboard={dashboard} tUI={tUI} money={money} />
        {merged && <DashboardFinanceMetrics
            merged={merged}
            todaySpendingOverride={todaySpendingOverride}
            tUI={tUI}
            money={money}
            onOpenFinance={() => setActiveView('finance')}
        />}
        <div className="dashboard-chart-grid">
            <SalesChart
                dashboard={dashboard}
                language={language}
                khmerShortWeekdays={khmerShortWeekdays}
                tUI={tUI}
                money={money}
                spendingSeries={financeData ? financeData.chartSeries : null}
            />
            <article className="chart-card"><div className="card-heading"><div><h2>{tUI('Best sellers')}</h2></div></div><div className="ranking-list">{bestSellers.map((item, index) => <div className="ranking-row" key={item.id}><span className="ranking-number">{index + 1}</span><img src={assetUrl(item.image)} alt="" /><span className="ranking-copy"><strong>{item.name}</strong><small>{item.quantity} {tUI('sold')}</small></span><strong className="ranking-value">{money(item.revenue)}</strong></div>)}{!bestSellers.length && <p className="empty-popular">{tUI('Product sales appear after the first order.')}</p>}</div></article>
        </div>
        <CategorySalesChart dashboard={dashboard} tUI={tUI} money={money} />
        {financeData && <SpendingByCategoryChart
            categories={financeData.spendingByCategory}
            tUI={tUI}
            money={money}
            onOpenFinance={() => setActiveView('finance')}
        />}
    </section>;
}

