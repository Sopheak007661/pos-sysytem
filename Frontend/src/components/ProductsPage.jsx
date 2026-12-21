import React, { useEffect, useState } from 'react';
import { Plus, Printer, QrCode, Search } from 'lucide-react';
import { assetUrl, api, setBilingualSearchParams } from '../services/api';
import { DeleteIcon, EditIcon } from './common';
import Pagination from './Pagination';
import ProductAvailabilityDashboard from './ProductAvailabilityDashboard';
import ProductQrModal from './ProductQrModal';
import TablePageActions from './TablePageActions';

export default function ProductsPage({ app }) {
    const { tUI, setProductDraft, search, setSearch, money, categoriesLabel, categories, deleteProduct,
        toggleProductAvailability, productRevision, notify, printRecord, printRecords, bilingualSearchTerms } = app;
    const [page, setPage] = useState(1);
    const [availability, setAvailability] = useState('all');
    const [categoryFilter, setCategoryFilter] = useState('all');
    const [query, setQuery] = useState(search);
    const [pageData, setPageData] = useState({ data: [], current_page: 1, last_page: 1, total: 0, from: 0, to: 0 });
    const [summary, setSummary] = useState({ total: 0, available: 0, soldOut: 0, categories: [] });
    const [qrProduct, setQrProduct] = useState(null);
    const [loading, setLoading] = useState(true);
    const [printing, setPrinting] = useState(false);

    useEffect(() => {
        const timer = window.setTimeout(() => setQuery(search.trim()), 250);
        return () => window.clearTimeout(timer);
    }, [search]);

    useEffect(() => {
        let active = true;
        const params = new URLSearchParams({ page: String(page) });
        setBilingualSearchParams(params, query, bilingualSearchTerms);
        if (availability !== 'all') params.set('availability', availability);
        if (categoryFilter !== 'all') params.set('category', categoryFilter);
        setLoading(true);
        api.get(`/products?${params}`).then(result => {
            if (!active) return;
            if (page > result.last_page && result.last_page > 0) {
                setPage(result.last_page);
                return;
            }
            setPageData(result);
        }).catch(error => {
            if (active) notify(error.message);
        }).finally(() => {
            if (active) setLoading(false);
        });
        return () => { active = false; };
    }, [page, query, availability, categoryFilter, productRevision]);

    useEffect(() => {
        let active = true;
        api.get('/products/summary').then(result => {
            if (active) setSummary(result);
        }).catch(error => {
            if (active) notify(error.message);
        });
        return () => { active = false; };
    }, [productRevision]);

    const exportPath = categoryFilter === 'all' ? '/exports/products' : `/exports/products?category=${encodeURIComponent(categoryFilter)}`;
    async function printFilteredProducts() {
        if (categoryFilter === 'all') {
            printRecords('product', pageData.data, pageData.current_page, pageData.total);
            return;
        }

        setPrinting(true);
        try {
            const records = [];
            let requestedPage = 1;
            let lastPage = 1;
            do {
                const params = new URLSearchParams({ page: String(requestedPage), category: categoryFilter });
                setBilingualSearchParams(params, query, bilingualSearchTerms);
                if (availability !== 'all') params.set('availability', availability);
                const result = await api.get(`/products?${params}`);
                records.push(...result.data);
                lastPage = result.last_page;
                requestedPage += 1;
            } while (requestedPage <= lastPage);

            printRecords('product', records, 'all', pageData.total, categoryFilter);
        } catch (error) {
            notify(error.message);
        } finally {
            setPrinting(false);
        }
    }

    return <section><div className="page-heading page-heading-row"><div /><button className="button button-primary" disabled={!categories.length} onClick={() => setProductDraft({ name: '', category: '', description: '', price: '', image: '', available: true })}><Plus size={18} strokeWidth={2} />{tUI('Add')}</button></div>
        {!categories.length && <div className="notice notice-warm category-required-notice"><strong>{tUI('Create a category before adding products.')}</strong></div>}
        <ProductAvailabilityDashboard summary={summary} availability={availability} onAvailabilityChange={value => { setAvailability(value); setPage(1); }} onCategorySelect={value => { setCategoryFilter(value); setPage(1); }} tUI={tUI}>
            <div className="admin-toolbar product-toolbar"><div className="search-wrap admin-search"><Search className="search-icon" size={18} strokeWidth={1.85} /><input value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} placeholder={tUI('Search...')} /></div><label className="availability-filter">{tUI('Availability')}<select className="text-field" value={availability} onChange={event => { setAvailability(event.target.value); setPage(1); }}><option value="all">{tUI('All')}</option><option value="available">{tUI('Available')}</option><option value="sold-out">{tUI('Sold out')}</option></select></label><label className="availability-filter">{tUI('Category')}<select className="text-field" value={categoryFilter} onChange={event => { setCategoryFilter(event.target.value); setPage(1); }}><option value="all">{tUI('All')}</option>{summary.categories.map(item => <option key={item.category} value={item.category}>{categoriesLabel(item.category)}</option>)}</select></label><span className="result-count">{pageData.total} {tUI('products')}</span></div>
        </ProductAvailabilityDashboard>
        <TablePageActions tUI={tUI} total={pageData.total} loading={loading || printing} printLabel={printing ? 'Preparing...' : 'Print'} exportPath={exportPath} filename="products.csv" notify={notify} onPrint={printFilteredProducts} onPrintSummary={() => printRecords('product', pageData.data, pageData.current_page, pageData.total, categoryFilter === 'all' ? '' : categoryFilter, true)} />
        <div className="table-card"><div className="table-scroll"><table className="data-table"><thead><tr><th>{tUI('PRODUCT')}</th><th>{tUI('CATEGORY')}</th><th>{tUI('PRICE')}</th><th>{tUI('AVAILABILITY')}</th><th className="no-print">{tUI('ACTIONS')}</th></tr></thead><tbody>
            {pageData.data.map(product => <tr key={product.id}><td><div className="table-product"><img src={assetUrl(product.image)} alt="" /><span><strong>{tUI(product.name)}</strong><small>{product.barcode}</small></span></div></td><td><span className="soft-tag">{categoriesLabel(product.category)}</span></td><td className="table-price">{money(product.price)}</td><td><button className={`availability-toggle${product.available ? ' is-available' : ''}`} onClick={() => toggleProductAvailability(product)}>{tUI(product.available ? 'Available' : 'Sold out')}</button></td><td className="no-print"><div className="row-actions"><button type="button" className="text-button record-print-action" onClick={() => setQrProduct(product)} aria-label={`${tUI('QR')} ${product.name}`}><QrCode size={16} strokeWidth={1.85} />{tUI('QR')}</button><button className="text-button record-print-action" onClick={() => printRecord('product', product)} aria-label={`${tUI('Print')} ${product.name}`}><Printer size={16} strokeWidth={1.85} />{tUI('Print')}</button><button className="icon-button" aria-label={`Edit ${product.name}`} onClick={() => setProductDraft(product)}><EditIcon /></button><button className="icon-button danger-icon" aria-label={`Delete ${product.name}`} onClick={() => deleteProduct(product)}><DeleteIcon /></button></div></td></tr>)}
            {loading && <tr className="no-print"><td colSpan="5">{tUI('Loading')}</td></tr>}
        </tbody></table></div>{!loading && !pageData.data.length && <div className="empty-table">{tUI(query || availability !== 'all' ? 'No products match the selected filters.' : 'Your menu is waiting. Add the first product to get started.')}</div>}</div>
        <Pagination page={pageData.current_page} lastPage={pageData.last_page} total={pageData.total} from={pageData.from} to={pageData.to} onPageChange={setPage} tUI={tUI} />
        {qrProduct && <ProductQrModal product={qrProduct} tUI={tUI} money={money} onClose={() => setQrProduct(null)} />}
    </section>;
}
