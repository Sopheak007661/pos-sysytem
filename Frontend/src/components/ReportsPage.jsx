import React, { useEffect, useState } from 'react';
import { ArrowRight, Banknote, CreditCard, DollarSign, FileDown, Printer, ReceiptText, Send } from 'lucide-react';
import { api } from '../services/api';
import Pagination from './Pagination';
import TablePageActions from './TablePageActions';
import DateRangeFilter, { formatDateRangeFilename, formatDateRangeLabel } from './DateRangeFilter';
import { cafeDate } from '../utils/cafeDate';

export default function ReportsPage({ app }) {
    const { tUI, language, reportDate, setReportDate, money, setActiveView, reportRevision, notify, printRecord, printRecords } = app;
    const initialDate = reportDate || cafeDate();
    const [startDate, setStartDate] = useState(initialDate);
    const [endDate, setEndDate] = useState(initialDate);
    const [page, setPage] = useState(1);
    const [report, setReport] = useState({
        orderCount: 0,
        productsSold: 0,
        sales: 0,
        cashSales: 0,
        cardQrSales: 0,
        orders: { data: [], current_page: 1, last_page: 1, total: 0, from: 0, to: 0 }
    });
    const [loading, setLoading] = useState(true);
    const [downloadingPdf, setDownloadingPdf] = useState(false);
    const [sendingTelegram, setSendingTelegram] = useState(false);
    const isRange = startDate !== endDate;
    const rangeLabel = formatDateRangeLabel(startDate, endDate);
    const rangeFilename = formatDateRangeFilename(startDate, endDate);

    useEffect(() => {
        let active = true;
        setLoading(true);
        const params = new URLSearchParams({ startDate, endDate, page: String(page) });
        api.get(`/reports?${params}`).then(data => {
            if (!active) return;
            if (page > data.orders.last_page && data.orders.last_page > 0) {
                setPage(data.orders.last_page);
                return;
            }
            setReport(data);
        }).catch(error => {
            if (active) notify(error.message);
        }).finally(() => {
            if (active) setLoading(false);
        });
        return () => { active = false; };
    }, [startDate, endDate, page, reportRevision]);

    const handleRangeChange = (nextStart, nextEnd) => {
        setStartDate(nextStart);
        setEndDate(nextEnd);
        if (setReportDate) setReportDate(nextEnd);
        setPage(1);
    };

    const formatOrderTime = value => {
        const dt = new Date(value);
        return isRange ? dt.toLocaleString() : dt.toLocaleTimeString();
    };

    const handleDownloadPdf = async () => {
        setDownloadingPdf(true);
        try {
            const params = new URLSearchParams({ startDate, endDate, language: language === 'en' ? 'en' : 'km' });
            await api.download(`/admin/reports/pdf?${params}`, `sales-report-${rangeFilename}.pdf`);
            notify(tUI('PDF report downloaded.'));
        } catch (error) {
            notify(error.message || tUI('Could not download PDF report.'));
        } finally {
            setDownloadingPdf(false);
        }
    };

    const handleSendTelegramPdf = async () => {
        setSendingTelegram(true);
        try {
            const res = await api.post('/admin/reports/send-telegram', { startDate, endDate, language: language === 'en' ? 'en' : 'km' });
            notify(tUI(res.message || 'PDF sales report sent to Telegram.'));
        } catch (error) {
            notify(error.message || tUI('Could not send PDF report to Telegram.'));
        } finally {
            setSendingTelegram(false);
        }
    };

    return <section>
        <div className="page-heading page-heading-row report-heading-row">
            <DateRangeFilter
                startDate={startDate}
                endDate={endDate}
                onChange={handleRangeChange}
                tUI={tUI}
                idPrefix="report-range"
            />
        </div>
        <div className="metric-grid">
            <article className="metric-card"><span className="metric-icon metric-peach"><DollarSign size={19} strokeWidth={1.85} /></span><span className="metric-label">{tUI('GROSS SALES')}</span><strong>{money(report.sales)}</strong></article>
            <article className="metric-card"><span className="metric-icon metric-green"><ReceiptText size={19} strokeWidth={1.85} /></span><span className="metric-label">{tUI('ORDERS')}</span><strong>{report.orderCount}</strong></article>
            <article className="metric-card"><span className="metric-icon metric-blue"><Banknote size={19} strokeWidth={1.85} /></span><span className="metric-label">{tUI('CASH SALES')}</span><strong>{money(report.cashSales)}</strong></article>
            <article className="metric-card"><span className="metric-icon metric-lilac"><CreditCard size={19} strokeWidth={1.85} /></span><span className="metric-label">{tUI('CARD & QR')}</span><strong>{money(report.cardQrSales)}</strong></article>
        </div>
        <TablePageActions
            tUI={tUI}
            total={report.orders.total}
            loading={loading}
            exportPath={`/exports/reports?startDate=${encodeURIComponent(startDate)}&endDate=${encodeURIComponent(endDate)}`}
            filename={`orders-${rangeFilename}.csv`}
            notify={notify}
            onPrint={() => printRecords('order', report.orders.data, report.orders.current_page, report.orders.total, rangeLabel)}
            onPrintSummary={() => printRecords('order', report.orders.data, report.orders.current_page, report.orders.total, rangeLabel, true, { date: rangeLabel, startDate, endDate, productsSold: report.productsSold, productSubtotal: report.productSubtotal, tax: report.tax, totalSales: report.sales, cashSales: report.cashSales, qrSales: report.qrSales, cardSales: report.cardSales, discounts: report.discounts })}
            extraActions={<>
                <button type="button" className="button button-utility" disabled={loading || downloadingPdf} onClick={handleDownloadPdf}>
                    <FileDown size={18} strokeWidth={1.85} />{tUI(downloadingPdf ? 'Preparing PDF...' : 'PDF Report')}
                </button>
                <button type="button" className="button button-utility" disabled={loading || sendingTelegram} onClick={handleSendTelegramPdf}>
                    <Send size={17} strokeWidth={1.85} />{tUI(sendingTelegram ? 'Sending PDF...' : 'Send PDF to Telegram')}
                </button>
            </>}
        />
        <div className="report-columns"><div className="table-card report-table-card"><div className="card-heading"><div><h2>{tUI('Recent orders')}</h2><p>{rangeLabel} · {tUI('Page')} {report.orders.current_page}</p></div><button className="text-button no-print" onClick={() => setActiveView('orders')}>{tUI('All orders')}<ArrowRight size={16} strokeWidth={1.85} /></button></div><div className="table-scroll"><table className="data-table"><thead><tr><th>{tUI('INVOICE')}</th><th>{tUI('TIME')}</th><th>{tUI('CUSTOMER')}</th><th>{tUI('TOTAL')}</th><th className="no-print">{tUI('ACTIONS')}</th></tr></thead><tbody>{report.orders.data.map(order => <tr key={order.id}><td className="invoice-number">{order.invoice}</td><td>{formatOrderTime(order.createdAt)}</td><td>{order.customerName || tUI('Walk-in')}</td><td className="table-price">{money(order.total)}</td><td className="no-print"><button className="text-button record-print-action" onClick={() => printRecord('order', order)} aria-label={`${tUI('Print')} ${order.invoice}`}><Printer size={16} strokeWidth={1.85} />{tUI('Print')}</button></td></tr>)}{loading && <tr className="no-print"><td colSpan="5">{tUI('Loading')}</td></tr>}</tbody></table></div>{!loading && !report.orders.data.length && <div className="empty-table">{tUI('Your first order will appear here. A good day starts with one.')}</div>}<div className="no-print"><Pagination page={report.orders.current_page} lastPage={report.orders.last_page} total={report.orders.total} from={report.orders.from} to={report.orders.to} onPageChange={setPage} tUI={tUI} /></div></div></div>
    </section>;
}
