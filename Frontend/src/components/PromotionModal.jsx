import React, { useEffect, useState } from 'react';
import { api, setBilingualSearchParams } from '../services/api';
import Pagination from './Pagination';

export default function PromotionModal({ promotion, tUI, money, notify, bilingualSearchTerms, onSaved, onClose }) {
    const [name, setName] = useState(promotion?.name || '');
    const [discountPercent, setDiscountPercent] = useState(String(promotion?.discountPercent ?? ''));
    const [active, setActive] = useState(promotion?.active !== false);
    const [selectedProducts, setSelectedProducts] = useState(promotion?.products || []);
    const [search, setSearch] = useState('');
    const [productSearch, setProductSearch] = useState('');
    const [productPage, setProductPage] = useState(1);
    const [productData, setProductData] = useState({ data: [], current_page: 1, last_page: 1, total: 0, from: 0, to: 0 });
    const [loadingProducts, setLoadingProducts] = useState(true);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        const timer = window.setTimeout(() => {
            setProductSearch(search.trim());
            setProductPage(1);
        }, 250);
        return () => window.clearTimeout(timer);
    }, [search]);

    useEffect(() => {
        let current = true;
        const params = new URLSearchParams({ page: String(productPage) });
        setBilingualSearchParams(params, productSearch, bilingualSearchTerms);
        setLoadingProducts(true);
        api.get(`/products?${params}`).then(result => {
            if (current) setProductData(result);
        }).catch(error => {
            if (current) notify(error.message);
        }).finally(() => {
            if (current) setLoadingProducts(false);
        });
        return () => { current = false; };
    }, [productPage, productSearch, bilingualSearchTerms]);

    function selectProduct(product, selected) {
        setSelectedProducts(previous => selected
            ? [...previous.filter(item => item.id !== product.id), product]
            : previous.filter(item => item.id !== product.id));
    }

    async function savePromotion(event) {
        event.preventDefault();
        if (!selectedProducts.length) {
            notify(tUI('Select at least one product.'));
            return;
        }

        const data = {
            name: name.trim(),
            discountPercent: Number(discountPercent),
            active,
            productIds: selectedProducts.map(product => product.id)
        };
        setSaving(true);
        try {
            if (promotion) await api.put(`/promotions/${promotion.id}`, data);
            else await api.post('/promotions', data);
            notify(tUI('Promotion saved.'));
            onSaved();
        } catch (error) {
            notify(error.message);
        } finally {
            setSaving(false);
        }
    }

    return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !saving) onClose(); }}>
        <section className="modal-card promotion-modal" role="dialog" aria-modal="true" aria-labelledby="promotion-modal-title">
            <div className="modal-heading">
                <div><span className="eyebrow">{tUI('SPECIAL OFFERS')}</span><h2 id="promotion-modal-title">{tUI(promotion ? 'Edit promotion' : 'Create promotion')}</h2></div>
                <button type="button" className="icon-button" onClick={onClose} disabled={saving} aria-label={tUI('Close')}>×</button>
            </div>
            <form onSubmit={savePromotion}>
                <div className="form-grid">
                    <label className="field-label field-full">{tUI('Promotion name')}<input className="text-field" value={name} onChange={event => setName(event.target.value)} required maxLength="80" placeholder={tUI('For example: Khmer New Year')} /></label>
                    <label className="field-label">{tUI('Discount percentage')}<input className="text-field" type="number" value={discountPercent} onChange={event => setDiscountPercent(event.target.value)} min="0.01" max="100" step="0.01" required /></label>
                    <label className="checkbox-label promotion-active-field"><input type="checkbox" checked={active} onChange={event => setActive(event.target.checked)} /> {tUI('Promotion is active')}</label>
                </div>
                <p className="promotion-hint">{tUI('Active promotions apply immediately and continue until disabled. Each product can have only one active promotion.')}</p>
                <div className="promotion-product-heading">
                    <strong>{tUI('Choose products')}</strong>
                    <span>{selectedProducts.length} {tUI('selected')}</span>
                </div>
                <div className="search-wrap promotion-search"><span className="search-icon">⌕</span><input value={search} onChange={event => setSearch(event.target.value)} placeholder={tUI('Search products...')} /></div>
                <div className="promotion-product-list">
                    {productData.data.map(product => <label className="promotion-product-option" key={product.id}>
                        <input type="checkbox" checked={selectedProducts.some(item => item.id === product.id)} onChange={event => selectProduct(product, event.target.checked)} />
                        <span><strong>{product.name}</strong><small>{product.category} · {money(product.price)}{product.available ? '' : ` · ${tUI('Unavailable')}`}</small></span>
                    </label>)}
                    {loadingProducts && <p className="promotion-product-empty">{tUI('Loading')}</p>}
                    {!loadingProducts && !productData.data.length && <p className="promotion-product-empty">{tUI('No products match this search.')}</p>}
                </div>
                <Pagination page={productData.current_page} lastPage={productData.last_page} total={productData.total} from={productData.from} to={productData.to} onPageChange={setProductPage} tUI={tUI} />
                {selectedProducts.length > 0 && <div className="promotion-selected-products">
                    {selectedProducts.map(product => <span className="promotion-selected-product" key={product.id}>
                        {product.name}<button type="button" onClick={() => selectProduct(product, false)} disabled={saving} aria-label={`${tUI('Remove')} ${product.name}`}>×</button>
                    </span>)}
                </div>}
                <div className="modal-actions">
                    <button type="button" className="button button-outline" onClick={onClose} disabled={saving}>{tUI('Cancel')}</button>
                    <button className="button button-primary" disabled={saving || loadingProducts}>{tUI(saving ? 'Saving...' : 'Save promotion')}</button>
                </div>
            </form>
        </section>
    </div>;
}
