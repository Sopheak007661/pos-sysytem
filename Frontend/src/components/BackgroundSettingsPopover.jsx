import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Palette, RotateCcw, Sparkles, X } from 'lucide-react';
import { BACKGROUND_CATEGORIES, BACKGROUND_TEMPLATES, findBackgroundTemplate } from '../utils/backgroundTemplates';

export default function BackgroundSettingsPopover({
    settings,
    onChange,
    onApplyDefault,
    onReset,
    canSetDefault = false,
    tUI,
    variant = 'topbar'
}) {
    const [open, setOpen] = useState(false);
    const [category, setCategory] = useState('all');

    useEffect(() => {
        if (!open) return undefined;
        function handleKeyDown(event) {
            if (event.key === 'Escape') setOpen(false);
        }
        document.addEventListener('keydown', handleKeyDown);
        return () => document.removeEventListener('keydown', handleKeyDown);
    }, [open]);

    const currentId = settings?.id || 'default';
    const isCustom = currentId !== 'default';
    const filteredTemplates = category === 'all'
        ? BACKGROUND_TEMPLATES
        : BACKGROUND_TEMPLATES.filter(item => item.category === category);

    function selectTemplate(template) {
        if (template.id === 'default') {
            onChange({
                ...settings,
                id: 'default',
                dim: 28,
                blur: 0
            });
            return;
        }
        onChange({
            ...settings,
            id: template.id,
            dim: template.recommendedDim ?? 20,
            glass: settings?.glass !== false
        });
    }

    function handleSetDefault() {
        const active = findBackgroundTemplate(currentId);
        onApplyDefault({
            ...settings,
            id: active.id
        });
    }

    return <>
        <button
            type="button"
            className={variant === 'auth'
                ? `bg-picker-auth-trigger${isCustom ? ' is-active' : ''}`
                : `topbar-sound-button bg-picker-trigger${isCustom ? ' is-active' : ''}${open ? ' is-open' : ''}`}
            onClick={() => setOpen(true)}
            title={tUI('Background templates')}
            aria-label={tUI('Background templates')}
            aria-haspopup="dialog"
            aria-expanded={open}
        >
            <Palette size={variant === 'auth' ? 15 : 16} strokeWidth={2} aria-hidden="true" />
            {variant === 'auth' && <span>{tUI('Background')}</span>}
        </button>

        {open && typeof document !== 'undefined' && createPortal(<div
            className="bg-picker-backdrop no-print"
            role="presentation"
            onMouseDown={event => { if (event.target === event.currentTarget) setOpen(false); }}
        >
            <section className="bg-picker-modal" role="dialog" aria-modal="true" aria-label={tUI('Background templates')}>
                <header className="bg-picker-head">
                    <div className="bg-picker-title">
                        <span className="bg-picker-title-icon" aria-hidden="true"><Sparkles size={18} strokeWidth={2} /></span>
                        <div>
                            <h3>{tUI('Background templates')}</h3>
                            <p>{tUI('Choose a live or image background for your workspace.')}</p>
                        </div>
                    </div>
                    <button type="button" className="icon-button bg-picker-close" onClick={() => setOpen(false)} aria-label={tUI('Close')}>
                        <X size={18} strokeWidth={2} aria-hidden="true" />
                    </button>
                </header>

                <div className="bg-picker-tabs" role="tablist" aria-label={tUI('Template categories')}>
                    {BACKGROUND_CATEGORIES.map(tab => (
                        <button
                            key={tab.id}
                            type="button"
                            role="tab"
                            aria-selected={category === tab.id}
                            className={`bg-picker-tab${category === tab.id ? ' is-active' : ''}`}
                            onClick={() => setCategory(tab.id)}
                        >
                            {tUI(tab.label)}
                        </button>
                    ))}
                </div>

                <div className="bg-picker-grid">
                    {filteredTemplates.map(template => {
                        const selected = currentId === template.id;
                        return <button
                            key={template.id}
                            type="button"
                            className={`bg-picker-card${selected ? ' is-selected' : ''}`}
                            onClick={() => selectTemplate(template)}
                            aria-pressed={selected}
                        >
                            <span
                                className="bg-picker-swatch"
                                style={{
                                    backgroundImage: template.preview,
                                    backgroundSize: 'cover',
                                    backgroundPosition: template.position || 'center'
                                }}
                            >
                                {template.type === 'canvas' || template.type === 'css'
                                    ? <span className="bg-picker-badge">{tUI('Live')}</span>
                                    : null}
                                {selected && <span className="bg-picker-check" aria-hidden="true"><Check size={13} strokeWidth={3} /></span>}
                            </span>
                            <span className="bg-picker-card-label">{tUI(template.label)}</span>
                        </button>;
                    })}
                </div>

                {isCustom && <div className="bg-picker-controls">
                    <label className="bg-picker-slider">
                        <div>
                            <span>{tUI('Overlay dim')}</span>
                            <strong>{settings.dim}%</strong>
                        </div>
                        <input
                            type="range"
                            min="0"
                            max="85"
                            step="1"
                            value={settings.dim}
                            onChange={event => onChange({ ...settings, dim: Number(event.target.value) })}
                        />
                    </label>

                    <label className="bg-picker-slider">
                        <div>
                            <span>{tUI('Blur')}</span>
                            <strong>{settings.blur}px</strong>
                        </div>
                        <input
                            type="range"
                            min="0"
                            max="16"
                            step="1"
                            value={settings.blur}
                            onChange={event => onChange({ ...settings, blur: Number(event.target.value) })}
                        />
                    </label>

                    <div className="bg-picker-style-group" role="group" aria-label={tUI('Card style')}>
                        <span>{tUI('Card style')}</span>
                        <div className="bg-picker-style-buttons">
                            <button
                                type="button"
                                className={`bg-picker-style-btn${settings.glass !== false ? ' is-active' : ''}`}
                                onClick={() => onChange({ ...settings, glass: true })}
                                aria-pressed={settings.glass !== false}
                            >
                                {tUI('Glass')}
                            </button>
                            <button
                                type="button"
                                className={`bg-picker-style-btn${settings.glass === false ? ' is-active' : ''}`}
                                onClick={() => onChange({ ...settings, glass: false })}
                                aria-pressed={settings.glass === false}
                            >
                                {tUI('Solid')}
                            </button>
                        </div>
                    </div>
                </div>}

                <footer className="bg-picker-footer">
                    <button type="button" className="button button-outline" onClick={onReset}>
                        <RotateCcw size={15} strokeWidth={2} aria-hidden="true" />
                        <span>{tUI('Reset')}</span>
                    </button>
                    <div className="bg-picker-footer-right">
                        {canSetDefault && onApplyDefault && (
                            <button type="button" className="button button-utility" onClick={handleSetDefault}>
                                <span>{tUI('Set as default')}</span>
                            </button>
                        )}
                        <button type="button" className="button button-primary" onClick={() => setOpen(false)}>
                            <span>{tUI('Done')}</span>
                        </button>
                    </div>
                </footer>
            </section>
        </div>, document.body)}
    </>;
}
