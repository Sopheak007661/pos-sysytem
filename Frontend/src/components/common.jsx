import React from 'react';
import { LayoutGrid, Moon, Pencil, Plus, Sun, Tag, Trash2 } from 'lucide-react';
import { assetUrl } from '../services/api';

export function EditIcon() {
    return <Pencil className="ui-icon record-action-icon" size={16} strokeWidth={1.85} aria-hidden="true" />;
}

export function DeleteIcon() {
    return <Trash2 className="ui-icon record-action-icon" size={16} strokeWidth={1.85} aria-hidden="true" />;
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
        {theme === 'dark' ? <Sun className="ui-icon" size={16} strokeWidth={1.85} aria-hidden="true" /> : <Moon className="ui-icon" size={16} strokeWidth={1.85} aria-hidden="true" />}
        <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
    </button>;
}

function CategoryThumb({ src, FallbackIcon }) {
    if (!src) {
        return <span className="category-chip-thumb category-chip-thumb-empty" aria-hidden="true"><FallbackIcon size={15} strokeWidth={1.85} /></span>;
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
                <CategoryThumb src={allImg} FallbackIcon={LayoutGrid} />
                {allImg && <span className="category-chip-thumb category-chip-thumb-empty category-chip-thumb-fallback" aria-hidden="true"><LayoutGrid size={15} strokeWidth={1.85} /></span>}
            </span>
            <span className="category-chip-label">{allLabel}</span>
        </button>
        {categories.map(item => {
            const img = getCategoryImage(item);
            return <button type="button" key={item} className={`category-chip${category === item ? ' selected' : ''}`} onClick={() => onSelect(item)}>
                <span className="category-chip-media">
                    <CategoryThumb src={img} FallbackIcon={Tag} />
                    {img && <span className="category-chip-thumb category-chip-thumb-empty category-chip-thumb-fallback" aria-hidden="true"><Tag size={15} strokeWidth={1.85} /></span>}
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
                    ? <button type="button" className="product-add-btn" onClick={event => { event.stopPropagation(); onAdd(product); }} aria-label={`${orderLabel} ${t(product.name)}`}><Plus size={16} strokeWidth={2} aria-hidden="true" /></button>
                    : <button type="button" className="product-order-btn" onClick={event => { event.stopPropagation(); onAdd(product); }}><Plus size={14} strokeWidth={2} aria-hidden="true" /><span>{orderLabel}</span></button>)}
            </div>
        </div>
    </article>;
}
