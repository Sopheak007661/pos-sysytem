import React from 'react';
import { assetUrl } from '../services/api';

export function EditIcon() {
    return <svg className="record-action-icon" viewBox="0 0 24 24" focusable="false" aria-hidden="true"><path d="m16 5 3 3M4 20l4.2-.8L19 8.4 15.6 5 4.8 15.8 4 20Z" /></svg>;
}

export function DeleteIcon() {
    return <svg className="record-action-icon" viewBox="0 0 24 24" focusable="false" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2m-9 0 1 14h8l1-14m-7 4v6m4-6v6" /></svg>;
}

export function Logo({ light = false }) {
    return <div className={`brand${light ? ' brand-light' : ''}`}><span className="brand-mark">g</span><span>goodday<span className="brand-muted"> cafe</span></span></div>;
}

export function LanguageSwitch({ language, onChange, label }) {
    return <div className="language-switch" role="group" aria-label={label}>
        <button type="button" className={language === 'km' ? 'active' : ''} onClick={() => onChange('km')}>ខ្មែរ</button>
        <button type="button" className={language === 'en' ? 'active' : ''} onClick={() => onChange('en')}>English</button>
    </div>;
}

export function CurrencySwitch({ currency, onChange, label }) {
    return <div className="language-switch currency-switch" role="group" aria-label={label}>
        <button type="button" className={currency === 'USD' ? 'active' : ''} onClick={() => onChange('USD')} aria-pressed={currency === 'USD'}>$</button>
        <button type="button" className={currency === 'KHR' ? 'active' : ''} onClick={() => onChange('KHR')} aria-pressed={currency === 'KHR'}>៛</button>
    </div>;
}

export function ThemeSwitch({ theme, onChange, label }) {
    return <button type="button" className="theme-switch" onClick={() => onChange(theme === 'dark' ? 'light' : 'dark')} aria-label={label} title={label}>
        <span aria-hidden="true">{theme === 'dark' ? '☀' : '◐'}</span>
        <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
    </button>;
}

function CategoryThumb({ src, fallback }) {
    if (!src) {
        return <span className="category-chip-thumb category-chip-thumb-empty" aria-hidden="true">{fallback}</span>;
    }
    return <img
        className="category-chip-thumb"
        src={assetUrl(src)}
        alt=""
        loading="lazy"
        onError={event => {
            event.currentTarget.style.display = 'none';
            const fallbackNode = event.currentTarget.nextElementSibling;
            if (fallbackNode) fallbackNode.style.display = 'inline-flex';
        }}
    />;
}

export function CategoryFilterBar({ categories, categoryRecords = [], products = [], category, onSelect, allLabel, getLabel, ariaLabel }) {
    const getCategoryImage = name => {
        if (name === 'All') {
            return products.find(product => product.available && product.image)?.image
                || products.find(product => product.image)?.image
                || categoryRecords.find(record => record.image)?.image
                || '';
        }
        const record = categoryRecords.find(item => item.name === name);
        if (record?.image) return record.image;
        return products.find(product => product.category === name && product.image)?.image || '';
    };

    const allImg = getCategoryImage('All');

    return <div className="category-list" aria-label={ariaLabel}>
        <button type="button" className={`category-chip${category === 'All' ? ' selected' : ''}`} onClick={() => onSelect('All')}>
            <span className="category-chip-media">
                <CategoryThumb src={allImg} fallback="▦" />
                {allImg && <span className="category-chip-thumb category-chip-thumb-empty category-chip-thumb-fallback" aria-hidden="true">▦</span>}
            </span>
            <span className="category-chip-label">{allLabel}</span>
        </button>
        {categories.map(item => {
            const img = getCategoryImage(item);
            return <button type="button" key={item} className={`category-chip${category === item ? ' selected' : ''}`} onClick={() => onSelect(item)}>
                <span className="category-chip-media">
                    <CategoryThumb src={img} fallback="◇" />
                    {img && <span className="category-chip-thumb category-chip-thumb-empty category-chip-thumb-fallback" aria-hidden="true">◇</span>}
                </span>
                <span className="category-chip-label">{getLabel(item)}</span>
            </button>;
        })}
    </div>;
}

export function ProductCard({ product, onAdd, unavailableLabel, language, translate, money, compact = false }) {
    const t = (text) => translate(text, language);
    const promotion = product.promotion;
    const orderLabel = language === 'km' ? 'កម្ម៉ង់' : 'Order';
    return <article className={`product-card${compact ? ' product-card-compact' : ''}${product.available ? '' : ' product-unavailable'}`} onClick={() => onAdd(product)}>
        <div className="product-photo-wrap">
            <img className="product-photo" src={assetUrl(product.image)} alt={t(product.name)} loading="lazy" onError={event => { event.currentTarget.src = 'https://placehold.co/600x420/f2eee6/7d7568?text=Goodday+Cafe'; }} />
            {promotion && <span className="product-promo-badge">-{promotion.discountPercent}%</span>}
            {!product.available && <span className="sold-out-tag">{unavailableLabel}</span>}
        </div>
        <div className="product-info">
            <h3 className="product-title">{t(product.name)}</h3>
            <div className="product-card-footer">
                <div className="product-price-wrap">
                    <strong className={`product-price${promotion ? ' product-sale-price' : ''}`}>{money(product.salePrice ?? product.price)}</strong>
                    {promotion && <del className="product-original-price">{money(product.price)}</del>}
                </div>
                {product.available && (compact
                    ? <button type="button" className="product-add-btn" onClick={event => { event.stopPropagation(); onAdd(product); }} aria-label={`${orderLabel} ${t(product.name)}`}>+</button>
                    : <button type="button" className="product-order-btn" onClick={event => { event.stopPropagation(); onAdd(product); }}>{orderLabel}</button>)}
            </div>
        </div>
    </article>;
}
