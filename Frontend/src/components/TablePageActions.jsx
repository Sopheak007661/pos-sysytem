import React, { useState } from 'react';
import { Download, FileText, Printer } from 'lucide-react';
import { api } from '../services/api';

export default function TablePageActions({ tUI, total, loading, exportPath, filename, notify, onPrint, onPrintSummary, printLabel = 'Print', extraActions = null }) {
    const [exporting, setExporting] = useState(false);

    async function exportAll() {
        setExporting(true);
        try {
            await api.download(exportPath, filename);
        } catch (error) {
            notify(error.message);
        } finally {
            setExporting(false);
        }
    }

    return <div className="table-page-actions no-print">
        {extraActions}
        <button type="button" className="button button-utility" disabled={loading || total === 0} onClick={onPrint}><Printer size={18} strokeWidth={1.85} />{tUI(printLabel)}</button>
        <button type="button" className="button button-utility" disabled={loading || total === 0} onClick={onPrintSummary}><FileText size={18} strokeWidth={1.85} />{tUI('Summary')}</button>
        <button type="button" className="button button-primary" disabled={exporting || total === 0} onClick={exportAll}><Download size={18} strokeWidth={1.85} />{tUI(exporting ? 'Exporting...' : 'Export')}</button>
    </div>;
}
