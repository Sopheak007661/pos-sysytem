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

export function ProductCard({ product, onAdd, unavailableLabel, language, translate, money }) {
    const t = (text) => translate(text, language);
    const promotion = product.promotion;
    return <article className={`product-card${product.available ? '' : ' product-unavailable'}`} onClick={() => onAdd(product)}>
        <div className="product-photo-wrap">
            <img className="product-photo" src={assetUrl(product.image)} alt={t(product.name)} loading="lazy" onError={event => { event.currentTarget.src = 'https://placehold.co/600x420/f2eee6/7d7568?text=Goodday+Cafe'; }} />
            <span className="product-category-tag">{t(product.category)}</span>
            {product.available ? <span className="product-add">+</span> : <span className="sold-out-tag">{unavailableLabel}</span>}
        </div>
        <div className="product-info">
            <div><h3>{t(product.name)}</h3><p>{t(product.description)}</p>{promotion && <span className="product-promotion-label">{promotion.name} · {promotion.discountPercent}% {t('OFF')}</span>}</div>
            <span className="product-price-wrap">{promotion && <del className="product-original-price">{money(product.price)}</del>}<strong className={`product-price${promotion ? ' product-sale-price' : ''}`}>{money(product.salePrice ?? product.price)}</strong></span>
        </div>
    </article>;
}
