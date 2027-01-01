import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, CircleHelp, Code2, Monitor } from 'lucide-react';
import { api } from '../services/api';
import { makeTestErrorCode } from '../utils/errorMonitor';

const emptyPage = { data: [], current_page: 1, last_page: 1, per_page: 20, total: 0, from: null, to: null };
const sourceLabels = { backend: 'Backend', frontend: 'Frontend' };

function getRequestErrorMessage(error, tUI, fallback) {
    if (error?.status === 404) {
        return tUI('Monitor API returned 404. Deploy its backend routes, run the monitor migration, and set ERROR_MONITOR_ENABLED=true.');
    }
    return error?.message || tUI(fallback);
}

function MetricChart({ rows, field, color, tUI, percent = false, secondaryField }) {
    const points = rows.map((row, index) => ({ index, date: row.date, value: row[field], secondaryValue: secondaryField ? row[secondaryField] : null }))
        .filter(point => Number.isFinite(point.value) || Number.isFinite(point.secondaryValue));
    const [active, setActive] = useState(null);
    if (!points.length) return <div className="error-monitor-no-data">{tUI('No data')}</div>;

    const width = 300;
    const height = 88;
    const maxValue = Math.max(1, ...points.flatMap(point => [point.value, point.secondaryValue]).filter(Number.isFinite).map(value => Math.max(0, value)));
    const plotY = value => height - 12 - (Math.max(0, value) / maxValue) * (height - 24);
    const plotX = index => rows.length === 1 ? width / 2 : 8 + (index / (rows.length - 1)) * (width - 16);
    const primary = points.filter(point => Number.isFinite(point.value)).map((point, index) => ({ ...point, x: plotX(point.index), y: plotY(point.value) }));
    const secondary = points.filter(point => Number.isFinite(point.secondaryValue)).map(point => ({ ...point, x: plotX(point.index), y: plotY(point.secondaryValue) }));
    const makePath = coords => coords.reduce((path, point, index) => {
        if (index === 0) return `M ${point.x} ${point.y}`;
        const previous = coords[index - 1];
        const midpoint = (previous.x + point.x) / 2;
        return `${path} C ${midpoint} ${previous.y}, ${midpoint} ${point.y}, ${point.x} ${point.y}`;
    }, '');
    const line = makePath(primary);
    const fill = `${line} L ${primary.at(-1).x} ${height - 8} L ${primary[0].x} ${height - 8} Z`;
    const selected = active === null ? null : points.find(point => point.index === active);
    return <div className="error-monitor-chart-wrap">
        <svg className="error-monitor-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={tUI('Daily trend')}>
            <path d={fill} fill={color} opacity=".12" />
            <path d={line} fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
            {secondary.length > 0 && <path d={makePath(secondary)} fill="none" stroke="#38bdf8" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" />}
            {[...primary.map(point => ({ ...point, chartLine: field })), ...secondary.map(point => ({ ...point, chartLine: secondaryField }))].map((point, index) => <circle
                key={`${point.chartLine}-${point.date}`}
                cx={point.x}
                cy={point.y}
                r="3.5"
                fill={point.chartLine === secondaryField ? '#38bdf8' : color}
                tabIndex="0"
                aria-label={`${point.date}: ${point.chartLine === field ? point.value : point.secondaryValue}${percent ? '%' : ''}`}
                onMouseEnter={() => setActive(point.index)}
                onMouseLeave={() => setActive(null)}
                onFocus={() => setActive(point.index)}
                onBlur={() => setActive(null)}
                onClick={() => setActive(active === point.index ? null : point.index)}
            />)}
        </svg>
        <span className="error-monitor-chart-tooltip" aria-live="polite">
            {selected ? `${selected.date} · ${selected.value}${percent ? '%' : ''}${Number.isFinite(selected.secondaryValue) ? ` / ${selected.secondaryValue}${percent ? '%' : ''}` : ''}` : '\u00a0'}
        </span>
    </div>;
}

function MetricCard({ title, explanation, value, rows, field, color, tUI, percent = false, secondaryField }) {
    return <article className="error-monitor-metric">
        <div className="error-monitor-metric-heading">
            <span className="metric-label">{tUI(title)}</span>
            <button type="button" className="error-monitor-info" title={tUI(explanation)} aria-label={tUI(explanation)}><CircleHelp size={15} /></button>
        </div>
        <strong className="error-monitor-metric-value">{value === null || value === undefined ? tUI('No data') : `${value}${percent ? '%' : ''}`}</strong>
        <MetricChart rows={rows} field={field} color={color} tUI={tUI} percent={percent} secondaryField={secondaryField} />
    </article>;
}

function PageNumbers({ page, lastPage, onChange, tUI }) {
    const start = Math.max(1, Math.min(page - 2, lastPage - 4));
    const pages = Array.from({ length: Math.min(5, lastPage) }, (_, index) => start + index);
    return <nav className="error-monitor-pages" aria-label={tUI('Pagination')}>
        <button type="button" className="button button-outline button-small" disabled={page <= 1} onClick={() => onChange(page - 1)}>{tUI('Previous')}</button>
        {pages.map(number => <button key={number} type="button" className={`button button-small${number === page ? ' button-primary' : ' button-outline'}`} aria-current={number === page ? 'page' : undefined} onClick={() => onChange(number)}>{number}</button>)}
        <button type="button" className="button button-outline button-small" disabled={page >= lastPage} onClick={() => onChange(page + 1)}>{tUI('Next')}</button>
    </nav>;
}

export default function ErrorMonitorPage({ app }) {
    const { tUI, language } = app;
    const [period, setPeriod] = useState(7);
    const [dashboard, setDashboard] = useState(null);
    const [errors, setErrors] = useState(emptyPage);
    const [filters, setFilters] = useState({ status: '', source: '', shop: '', date: '', search: '', per_page: 20 });
    const [page, setPage] = useState(1);
    const [expandedId, setExpandedId] = useState(null);
    const [busy, setBusy] = useState(false);
    const [errorMessage, setErrorMessage] = useState('');

    const queryString = useMemo(() => {
        const params = new URLSearchParams({ page: String(page), per_page: String(filters.per_page) });
        for (const [key, value] of Object.entries(filters)) if (value) params.set(key, String(value));
        return params.toString();
    }, [filters, page]);

    const refresh = useCallback(async () => {
        const [summary, list] = await Promise.allSettled([
            api.get(`/super-admin/error-monitor/dashboard?period=${period}`),
            api.get(`/super-admin/error-monitor/errors?${queryString}`)
        ]);
        setDashboard(summary.status === 'fulfilled' ? summary.value : null);
        if (list.status === 'fulfilled') setErrors(list.value);

        const failure = summary.status === 'rejected' ? summary.reason : list.status === 'rejected' ? list.reason : null;
        setErrorMessage(failure ? getRequestErrorMessage(failure, tUI, 'Unable to load error monitor.') : '');
    }, [period, queryString, tUI]);

    useEffect(() => {
        void refresh();
        const timer = window.setInterval(() => void refresh(), 30000);
        return () => window.clearInterval(timer);
    }, [refresh]);

    function updateFilter(key, value) {
        setFilters(current => ({ ...current, [key]: value }));
        setPage(1);
    }

    async function testBackend() {
        setBusy(true);
        try {
            await api.post('/super-admin/error-monitor/test/backend', {});
        } catch (error) {
            await refresh();
            if (error.status !== 500) {
                setErrorMessage(getRequestErrorMessage(error, tUI, 'Unable to record a test error.'));
            }
        } finally {
            setBusy(false);
        }
    }

    async function testFrontend() {
        setBusy(true);
        const code = makeTestErrorCode();
        const testError = new Error(`TEST frontend error ${code}`);
        try {
            const result = await api.post('/error-monitor/browser', {
                message: testError.message,
                file: window.location.pathname,
                line: null,
                stack: testError.stack,
                page: window.location.pathname,
                test: true,
                test_code: code
            });
            if (!result?.recorded) setErrorMessage(tUI('Error monitor temporarily unavailable.'));
            await refresh();
        } catch (error) {
            setErrorMessage(getRequestErrorMessage(error, tUI, 'Unable to record a test error.'));
        } finally {
            setBusy(false);
        }
    }

    async function markFixed(id) {
        setBusy(true);
        try {
            await api.patch(`/super-admin/error-monitor/errors/${id}/fixed`, {});
            if (errors.data.length === 1 && page > 1) setPage(current => current - 1);
            else await refresh();
        } catch (error) {
            setErrorMessage(error.message || tUI('Unable to update error status.'));
        } finally {
            setBusy(false);
        }
    }

    const metrics = dashboard?.metrics || {};
    const series = dashboard?.series || [];
    const total = Number(errors.total || 0);
    const from = errors.from ?? 0;
    const to = errors.to ?? 0;
    const numberFormat = new Intl.NumberFormat(language === 'km' ? 'km-KH' : 'en-US');
    const cards = [
        { title: 'Open errors', explanation: 'Grouped errors that still need attention.', value: metrics.open_errors, field: 'open', color: '#ef4444' },
        { title: 'Errors per day', explanation: 'Recorded backend and frontend occurrences in this period.', value: metrics.errors_per_day, field: 'total', color: '#f59e0b' },
        { title: 'Affected shops', explanation: 'Distinct shops with errors in this period.', value: metrics.affected_shops, field: 'shops', color: '#8b5cf6' },
        { title: 'Fixed errors', explanation: 'Groups marked fixed during this period.', value: metrics.fixed_errors, field: 'fixed', color: '#22c55e' },
        { title: 'Backend vs frontend', explanation: 'Recorded occurrences by application layer.', value: Number.isFinite(metrics.backend_errors) && Number.isFinite(metrics.frontend_errors) ? numberFormat.format(metrics.backend_errors + metrics.frontend_errors) : null, field: 'backend', color: '#3b82f6', secondaryField: 'frontend' },
        { title: 'System health', explanation: 'Healthy system checks divided by recorded checks.', value: metrics.system_health, field: 'system_health', color: '#14b8a6', percent: true },
        { title: 'API health', explanation: 'Healthy API checks divided by recorded API checks.', value: metrics.api_health, field: 'api_health', color: '#06b6d4', percent: true }
    ];

    return <main className="page-stack error-monitor-page">
        <section className="page-heading page-heading-row">
            <div><p>{tUI('Grouped application errors, health trends, and operational status.')}</p></div>
            <div className="dashboard-actions">
                <div className="error-monitor-period" role="group" aria-label={tUI('Period')}>
                    {[7, 30].map(days => <button key={days} type="button" className={`button button-small${period === days ? ' button-primary' : ' button-outline'}`} onClick={() => setPeriod(days)}>{tUI(`${days} days`)}</button>)}
                </div>
                <button type="button" className="button button-outline" disabled={busy || !dashboard} onClick={() => void testBackend()}>{tUI('Test backend error')}</button>
                <button type="button" className="button button-outline" disabled={busy || !dashboard} onClick={() => void testFrontend()}>{tUI('Test frontend error')}</button>
                <button type="button" className="button button-outline" onClick={() => void refresh()}>{tUI('Refresh now')}</button>
            </div>
        </section>
        {errorMessage && <div className="notice notice-error" role="alert">{errorMessage}</div>}
        <section className="error-monitor-metric-grid">
            {cards.map(card => <MetricCard key={card.title} {...card} rows={series} tUI={tUI} />)}
        </section>
        <section className="online-card error-monitor-list-card">
            <div className="section-heading">
                <div><h2>{tUI('Error groups')}</h2><p>{tUI('Newest activity first. Refresh keeps the selected filters and open details.')}</p></div>
                <label className="error-monitor-page-size">{tUI('Rows')}<select className="text-field" value={filters.per_page} onChange={event => updateFilter('per_page', Number(event.target.value))}><option value="20">20</option><option value="50">50</option><option value="100">100</option></select></label>
            </div>
            <div className="error-monitor-filters">
                <select className="text-field" aria-label={tUI('Status')} value={filters.status} onChange={event => updateFilter('status', event.target.value)}><option value="">{tUI('All status')}</option><option value="open">{tUI('Open')}</option><option value="fixed">{tUI('Fixed')}</option></select>
                <select className="text-field" aria-label={tUI('Source')} value={filters.source} onChange={event => updateFilter('source', event.target.value)}><option value="">{tUI('All sources')}</option><option value="backend">{tUI('Backend')}</option><option value="frontend">{tUI('Frontend')}</option></select>
                <select className="text-field" aria-label={tUI('Shop')} value={filters.shop} onChange={event => updateFilter('shop', event.target.value)}><option value="">{tUI('All shops')}</option>{(dashboard?.shops || []).map(shop => <option key={shop.id} value={shop.id}>{shop.name}</option>)}</select>
                <input className="text-field" type="date" aria-label={tUI('Date')} value={filters.date} onChange={event => updateFilter('date', event.target.value)} />
                <input className="text-field" type="search" aria-label={tUI('Search')} placeholder={tUI('Search errors...')} value={filters.search} onChange={event => updateFilter('search', event.target.value)} />
            </div>
            <p className="error-monitor-showing">{tUI('Showing')} {from}–{to} {tUI('of')} {numberFormat.format(total)}</p>
            <div className="table-scroll">
                <table className="data-table error-monitor-table">
                    <thead><tr><th>{tUI('Type')}</th><th>{tUI('Error')}</th><th>{tUI('Shop')}</th><th>{tUI('Count')}</th><th>{tUI('Status')}</th><th>{tUI('Last seen')}</th><th>{tUI('Action')}</th></tr></thead>
                    <tbody>
                        {errors.data.map(item => <tr key={item.id}>
                            <td><span className={`error-monitor-source is-${item.source}`}>{item.source === 'backend' ? <Code2 size={14} /> : <Monitor size={14} />}{tUI(sourceLabels[item.source] || item.source)}{item.is_test && <small>TEST</small>}</span></td>
                            <td><button type="button" className="error-monitor-expand" onClick={() => setExpandedId(expandedId === item.id ? null : item.id)} aria-expanded={expandedId === item.id}>{item.message}<small>{item.exception_class || item.file || tUI('Unknown location')} {item.line ? `:${item.line}` : ''}</small></button>{expandedId === item.id && <div className="error-monitor-details"><p><strong>{tUI('Page')}:</strong> {item.page || '—'}</p><p><strong>{tUI('First seen')}:</strong> {new Date(item.first_seen_at).toLocaleString(language === 'km' ? 'km-KH' : 'en-US')}</p><p><strong>{tUI('Role')}:</strong> {item.role || '—'} · <strong>{tUI('Shop ID')}:</strong> {item.shop_id || '—'} · <strong>{tUI('User ID')}:</strong> {item.user_id || '—'}</p><pre>{item.stack_trace || tUI('No stack trace available.')}</pre></div>}</td>
                            <td>{item.shop_name || (item.shop_id ? `#${item.shop_id}` : '—')}</td><td>{numberFormat.format(item.occurrence_count)}</td><td><span className={`error-monitor-status is-${item.status}`}>{tUI(item.status)}</span></td><td>{new Date(item.last_seen_at).toLocaleString(language === 'km' ? 'km-KH' : 'en-US')}</td>
                            <td>{item.status === 'open' ? <button type="button" className="button button-outline button-small" disabled={busy} onClick={() => void markFixed(item.id)}><CheckCircle2 size={14} />{tUI('Mark fixed')}</button> : <span className="muted-copy">{item.fixed_at ? new Date(item.fixed_at).toLocaleDateString() : '—'}</span>}</td>
                        </tr>)}
                        {!errors.data.length && <tr><td colSpan="7" className="empty-table">{tUI('No errors match these filters.')}</td></tr>}
                    </tbody>
                </table>
            </div>
            <footer className="error-monitor-pagination">
                <label>{tUI('Page')} {errors.current_page || 1} {tUI('of')} {errors.last_page || 1}</label>
                <PageNumbers page={errors.current_page || 1} lastPage={errors.last_page || 1} onChange={setPage} tUI={tUI} />
            </footer>
        </section>
    </main>;
}
