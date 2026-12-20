import React, { useEffect, useState } from 'react';
import { api, setBilingualSearchParams } from '../services/api';
import { DeleteIcon, EditIcon } from './common';
import Pagination from './Pagination';
import PromotionModal from './PromotionModal';
import TablePageActions from './TablePageActions';

const emptyPage = { data: [], current_page: 1, last_page: 1, total: 0, from: 0, to: 0 };

export default function PromotionsPage({ app }) {
    const { tUI, money, notify, printRecord, printRecords, refreshMenuPricing, bilingualSearchTerms } = app;
    const [page, setPage] = useState(1);
    const [search, setSearch] = useState('');
    const [query, setQuery] = useState('');
    const [pageData, setPageData] = useState(emptyPage);
    const [loading, setLoading] = useState(true);
    const [revision, setRevision] = useState(0);
    const [modalOpen, setModalOpen] = useState(false);
    const [editingPromotion, setEditingPromotion] = useState(null);
    const [savingId, setSavingId] = useState(null);

    useEffect(() => {
        const timer = window.setTimeout(() => {
            setQuery(search.trim());
            setPage(1);
        }, 250);
        return () => window.clearTimeout(timer);
    }, [search]);

    useEffect(() => {
        let current = true;
        const params = new URLSearchParams({ page: String(page) });
        setBilingualSearchParams(params, query, bilingualSearchTerms);
        setLoading(true);
        api.get(`/promotions?${params}`).then(result => {
            if (!current) return;
            if (page > result.last_page && result.last_page > 0) {
                setPage(result.last_page);
                return;
            }
            setPageData(result);
        }).catch(error => {
            if (current) notify(error.message);
        }).finally(() => {
            if (current) setLoading(false);
        });
        return () => { current = false; };
    }, [page, query, revision]);

    function openCreate() {
        setEditingPromotion(null);
        setModalOpen(true);
    }

    function openEdit(promotion) {
        setEditingPromotion(promotion);
        setModalOpen(true);
    }

    function saved() {
        setModalOpen(false);
        setRevision(previous => previous + 1);
        void refreshMenuPricing();
    }

    async function toggleActive(promotion) {
        setSavingId(promotion.id);
        try {
            await api.put(`/promotions/${promotion.id}`, {
                name: promotion.name,
                discountPercent: promotion.discountPercent,
                active: !promotion.active,
                productIds: promotion.products.map(product => product.id)
            });
            setRevision(previous => previous + 1);
            notify(tUI(promotion.active ? 'Promotion disabled.' : 'Promotion activated.'));
            void refreshMenuPricing();
        } catch (error) {
            notify(error.message);
        } finally {
            setSavingId(null);
        }
    }

    async function removePromotion(promotion) {
        if (!window.confirm(tUI('Delete this promotion?'))) return;
        try {
            await api.delete(`/promotions/${promotion.id}`);
            setRevision(previous => previous + 1);
            notify(tUI('Promotion deleted.'));
            void refreshMenuPricing();
        } catch (error) {
            notify(error.message);
        }
    }

    return <section>
        <div className="page-heading page-heading-row">
            <div><span className="eyebrow">{tUI('SPECIAL OFFERS')}</span><h1>{tUI('Promotions.')}</h1><p>{tUI('Create product discounts for a special day, season, or event.')}</p></div>
            <button type="button" className="button button-primary" onClick={openCreate}>＋ {tUI('Create promotion')}</button>
        </div>
        <div className="admin-toolbar">
            <div className="search-wrap admin-search"><span className="search-icon">⌕</span><input value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} placeholder={tUI('Search promotions...')} /></div>
            <span className="result-count">{pageData.total} {tUI('promotions')}</span>
        </div>
        <TablePageActions tUI={tUI} total={pageData.total} loading={loading} exportPath="/exports/promotions" filename="promotions.csv" notify={notify} onPrint={() => printRecords('promotion', pageData.data, pageData.current_page, pageData.total)} onPrintSummary={() => printRecords('promotion', pageData.data, pageData.current_page, pageData.total, '', true)} />
        <div className="table-card"><div className="table-scroll"><table className="data-table"><thead><tr><th>{tUI('PROMOTION')}</th><th>{tUI('DISCOUNT')}</th><th>{tUI('PRODUCTS')}</th><th>{tUI('STATUS')}</th><th className="no-print">{tUI('ACTIONS')}</th></tr></thead><tbody>
            {pageData.data.map(promotion => <tr key={promotion.id}>
                <td><strong>{promotion.name}</strong></td>
                <td className="table-price">{promotion.discountPercent}%</td>
                <td><div className="promotion-product-names">{promotion.products.map(product => product.name).join(', ')}</div></td>
                <td><button className={`availability-toggle${promotion.active ? ' is-available' : ''}`} onClick={() => toggleActive(promotion)} disabled={savingId === promotion.id}>{tUI(promotion.active ? 'Active' : 'Disabled')}</button></td>
                <td className="no-print"><div className="row-actions"><button className="text-button record-print-action" onClick={() => printRecord('promotion', promotion)} aria-label={`${tUI('Print details')} ${promotion.name}`}>{tUI('Print details')}</button><button type="button" className="icon-button" title={tUI('Edit promotion')} onClick={() => openEdit(promotion)} aria-label={`${tUI('Edit promotion')} ${promotion.name}`}><EditIcon /></button><button type="button" className="icon-button danger-icon" title={tUI('Delete promotion')} onClick={() => removePromotion(promotion)} aria-label={`${tUI('Delete promotion')} ${promotion.name}`}><DeleteIcon /></button></div></td>
            </tr>)}
            {loading && <tr className="no-print"><td colSpan="5">{tUI('Loading')}</td></tr>}
        </tbody></table></div>{!loading && !pageData.data.length && <div className="empty-table">{tUI(query ? 'No promotions match this search.' : 'No promotions yet. Create one for your next special event.')}</div>}</div>
        <Pagination page={pageData.current_page} lastPage={pageData.last_page} total={pageData.total} from={pageData.from} to={pageData.to} onPageChange={setPage} tUI={tUI} />
        {modalOpen && <PromotionModal promotion={editingPromotion} tUI={tUI} money={money} notify={notify} bilingualSearchTerms={bilingualSearchTerms} onSaved={saved} onClose={() => setModalOpen(false)} />}
    </section>;
}
