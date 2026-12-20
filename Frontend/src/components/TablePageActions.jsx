import React, { useState } from 'react';
import { api } from '../services/api';

export default function TablePageActions({ tUI, total, loading, exportPath, filename, notify, onPrint, onPrintSummary, printLabel = 'Print details' }) {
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
        <button type="button" className="button button-outline" disabled={loading || total === 0} onClick={onPrint}>{tUI(printLabel)}</button>
        <button type="button" className="button button-outline" disabled={loading || total === 0} onClick={onPrintSummary}>{tUI('Print summary')}</button>
        <button type="button" className="button button-primary" disabled={exporting || total === 0} onClick={exportAll}>{tUI(exporting ? 'Exporting...' : 'Export all records')}</button>
    </div>;
}
