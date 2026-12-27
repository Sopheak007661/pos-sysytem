import { useCallback, useEffect, useState } from 'react';
import { api } from '../services/api';

const today = () => new Date().toISOString().slice(0, 10);

export default function SystemHealthPage({ app }) {
    const { tUI, isSuperAdmin, notify } = app;
    const [data, setData] = useState({ services: [], events: [], bot: {}, report_interval_minutes: 120 });
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [report, setReport] = useState(null);
    const [range, setRange] = useState({ from: today(), to: today() });
    const refresh = useCallback(async () => {
        try { setData(await api.get('/admin/system-health')); setError(''); }
        catch (e) { setError(e.message); }
    }, []);
    useEffect(() => { refresh(); const timer = window.setInterval(refresh, 15000); return () => window.clearInterval(timer); }, [refresh]);
    async function saveBot(event) {
        event.preventDefault(); setBusy(true); setError('');
        const formElement = event.currentTarget;
        const form = new FormData(formElement);
        try { const result = await api.put('/admin/system-health/bot', { token: form.get('token'), chat_id: form.get('chat_id'), report_interval_minutes: Number(form.get('report_interval_minutes')) }); setData(current => ({ ...current, bot: result.bot, report_interval_minutes: result.report_interval_minutes })); formElement.elements.token.value = ''; notify?.(tUI('Bot settings saved.')); }
        catch (e) { setError(e.message); } finally { setBusy(false); }
    }
    async function testBot() { setBusy(true); setError(''); try { await api.post('/admin/system-health/bot/test', {}); notify?.(tUI('Test message sent to Telegram.')); } catch (e) { setError(e.message); } finally { setBusy(false); } }
    async function runSimulatedAlert() { setBusy(true); setError(''); try { await api.post('/admin/system-health/test-alert', {}); await refresh(); notify?.(tUI('Simulated outage and recovery sent to Telegram and added to the report. Real services were not changed.')); } catch (e) { setError(e.message); } finally { setBusy(false); } }
    async function loadReport(event) { event.preventDefault(); try { setReport(await api.get(`/admin/system-health/report?from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}`)); } catch (e) { setError(e.message); } }
    return <main className="page-stack system-health-page">
        <section className="page-heading page-heading-row"><div><p>{tUI('Live service status, incident history, and Telegram alerts.')}</p></div><div className="dashboard-actions"><button className="button button-outline" onClick={refresh}>{tUI('Refresh now')}</button><button className="button button-primary" onClick={runSimulatedAlert} disabled={busy || !data.bot?.configured}>{tUI('Run simulated alert')}</button></div></section>
        {error && <div className="notice notice-error" role="alert">{error}</div>}
        <section className="health-service-grid">{data.services.map(service => <article className="online-card" key={service.service}><span className="eyebrow">{service.service}</span><h2><span className={`status-dot${service.status === 'up' ? ' status-dot-open' : service.status === 'down' ? ' status-dot-down' : ''}`} /> {tUI(service.status)}</h2><p>{service.detail || '—'}</p><small>HTTP {service.http_status || '—'} · {service.latency_ms ?? '—'} ms · {tUI('Checked')} {new Date(service.checked_at).toLocaleString()}</small></article>)}</section>
        {!data.services.length && <section className="online-card"><h2>{tUI('Waiting for monitor')}</h2><p>{tUI('The Node monitor will populate live service status after it sends its first health check.')}</p></section>}
        <section className="online-card">
            <div className="section-heading">
                <div>
                    <h2>{tUI('Telegram bot')}</h2>
                    <p>{data.bot?.configured ? `${tUI('Configured')}${data.bot.chat_id ? ` (${data.bot.chat_id})` : ''}` : tUI('Not configured')}</p>
                </div>
                <button className="button button-outline" onClick={testBot} disabled={busy || !data.bot?.configured}>{tUI('Send test message')}</button>
            </div>
            {isSuperAdmin ? (
                <form className="form-grid" onSubmit={saveBot}>
                    <label className="field-label">{tUI('Bot token')}<input className="text-field" name="token" type="password" autoComplete="new-password" placeholder={tUI('Leave blank to keep the saved token')} /></label>
                    <label className="field-label">{tUI('Telegram chat ID')}<input className="text-field" name="chat_id" required defaultValue={data.bot?.chat_id || ''} placeholder="Your Telegram user or group ID" /></label>
                    <label className="field-label">{tUI('Status check interval (minutes)')}<input className="text-field" key={data.report_interval_minutes} name="report_interval_minutes" type="number" min="1" max="1440" required defaultValue={data.report_interval_minutes ?? 120} /><small>{tUI('Automatically send a status summary to Telegram at this interval.')}</small></label>
                    <button className="button button-dark" disabled={busy}>{tUI('Save bot settings')}</button>
                </form>
            ) : (
                <p className="muted-copy">{tUI('Managed by Super Admin. Shop admins cannot change bot settings.')}</p>
            )}
        </section>
        <section className="online-card system-health-report"><h2>{tUI('Incident report')}</h2><form className="form-grid no-print" onSubmit={loadReport}><label className="field-label">{tUI('From')}<input className="text-field" type="date" required value={range.from} onChange={e => setRange({ ...range, from: e.target.value })} /></label><label className="field-label">{tUI('To')}<input className="text-field" type="date" required value={range.to} onChange={e => setRange({ ...range, to: e.target.value })} /></label><button className="button button-dark">{tUI('Generate report')}</button></form>{report && <><p>{report.from} – {report.to} · {report.events.length} {tUI('recorded changes')}</p><div className="table-scroll"><table><thead><tr><th>{tUI('Service')}</th><th>{tUI('Status')}</th><th>{tUI('Details')}</th><th>{tUI('Time')}</th></tr></thead><tbody>{report.events.map(event => <tr key={event.id}><td>{event.service}</td><td>{tUI(event.status)}</td><td>{event.detail || '—'}</td><td>{new Date(event.occurred_at).toLocaleString()}</td></tr>)}</tbody></table></div><button className="button button-outline no-print" onClick={() => window.print()}>{tUI('Print report')}</button></>}</section>
        <section className="online-card"><h2>{tUI('Recent status changes')}</h2><div className="table-scroll"><table><thead><tr><th>{tUI('Service')}</th><th>{tUI('Status')}</th><th>{tUI('Details')}</th><th>{tUI('Time')}</th></tr></thead><tbody>{data.events.map(event => <tr key={event.id}><td>{event.service}</td><td>{tUI(event.status)}</td><td>{event.detail || '—'}</td><td>{new Date(event.occurred_at).toLocaleString()}</td></tr>)}</tbody></table></div></section>
    </main>;
}
