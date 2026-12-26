import React, { useEffect, useState } from 'react';
import { Image, Pencil, Plus, Trash2, X } from 'lucide-react';
import { api } from '../services/api';

export default function SlidesPage({ app }) {
    const { notify, tUI } = app;
    const [slides, setSlides] = useState([]);
    const [loading, setLoading] = useState(true);
    const [draft, setDraft] = useState(null);

    async function loadSlides() {
        setLoading(true);
        try {
            const res = await api.get('/slides');
            setSlides(res?.data || []);
        } catch (error) {
            notify(error.message || 'Unable to load slides.');
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        loadSlides();
    }, []);

    async function saveSlide(event) {
        event.preventDefault();
        try {
            const payload = {
                title: draft.title.trim(),
                imageUrl: draft.imageUrl.trim(),
                linkUrl: draft.linkUrl.trim() || null,
                sortOrder: Number(draft.sortOrder || 0),
                active: Boolean(draft.active)
            };
            if (draft.id) {
                await api.put(`/slides/${draft.id}`, payload);
                notify(tUI('Slide updated.'));
            } else {
                await api.post('/slides', payload);
                notify(tUI('Slide created.'));
            }
            setDraft(null);
            await loadSlides();
        } catch (error) {
            notify(error.message || 'Could not save slide.');
        }
    }

    async function deleteSlide(slide) {
        if (!window.confirm(`Delete slide "${slide.title}"?`)) return;
        try {
            await api.delete(`/slides/${slide.id}`);
            notify(tUI('Slide removed.'));
            await loadSlides();
        } catch (error) {
            notify(error.message || 'Could not remove slide.');
        }
    }

    return (
        <section>
            <div className="page-heading page-heading-row">
                <div>
                    <span className="eyebrow">{tUI('PUBLIC MENU BANNERS')}</span>
                    <h1>{tUI('Promo Slides')}</h1>
                    <p>{tUI('Featured promotional banners shown on your public QR menu.')}</p>
                </div>
                <button
                    type="button"
                    className="button button-primary"
                    onClick={() => setDraft({ title: '', imageUrl: '', linkUrl: '', sortOrder: 0, active: true })}
                >
                    <Plus size={16} /> {tUI('Add Slide')}
                </button>
            </div>

            <div className="table-card">
                <div className="table-scroll">
                    <table className="data-table">
                        <thead>
                            <tr>
                                <th>{tUI('BANNER')}</th>
                                <th>{tUI('ORDER')}</th>
                                <th>{tUI('STATUS')}</th>
                                <th>{tUI('ACTIONS')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {slides.map(slide => (
                                <tr key={slide.id}>
                                    <td>
                                        <div className="table-product">
                                            <img src={slide.imageUrl} alt={slide.title} />
                                            <span>
                                                <strong>{slide.title}</strong>
                                                <small>{slide.linkUrl || tUI('No link')}</small>
                                            </span>
                                        </div>
                                    </td>
                                    <td>{slide.sortOrder}</td>
                                    <td>
                                        <span className={`saas-status-badge is-${slide.active ? 'active' : 'suspended'}`}>
                                            {slide.active ? tUI('Active') : tUI('Hidden')}
                                        </span>
                                    </td>
                                    <td>
                                        <div className="row-actions">
                                            <button type="button" className="icon-button" onClick={() => setDraft({ ...slide, linkUrl: slide.linkUrl || '' })}>
                                                <Pencil size={15} />
                                            </button>
                                            <button type="button" className="icon-button danger-icon" onClick={() => deleteSlide(slide)}>
                                                <Trash2 size={15} />
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                {!loading && slides.length === 0 && (
                    <div className="empty-table">
                        <Image size={22} /> {tUI('No promotional slides yet. Add your first banner.')}
                    </div>
                )}
            </div>

            {draft && (
                <div className="modal-backdrop saas-modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setDraft(null); }}>
                    <section className="modal-card">
                        <div className="modal-heading">
                            <h2>{draft.id ? tUI('Edit Slide') : tUI('Add Slide')}</h2>
                            <button type="button" className="icon-button" onClick={() => setDraft(null)}><X size={18} /></button>
                        </div>
                        <form onSubmit={saveSlide}>
                            <label className="field-label">
                                {tUI('Title')}
                                <input className="text-field" value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} required />
                            </label>
                            <label className="field-label">
                                {tUI('Image URL')}
                                <input className="text-field" type="url" value={draft.imageUrl} onChange={e => setDraft({ ...draft, imageUrl: e.target.value })} required placeholder="https://..." />
                            </label>
                            <label className="field-label">
                                {tUI('Optional Link URL')}
                                <input className="text-field" type="url" value={draft.linkUrl} onChange={e => setDraft({ ...draft, linkUrl: e.target.value })} placeholder="https://..." />
                            </label>
                            <label className="field-label">
                                {tUI('Display Order')}
                                <input className="text-field" type="number" min={0} value={draft.sortOrder} onChange={e => setDraft({ ...draft, sortOrder: e.target.value })} />
                            </label>
                            <label className="checkbox-label">
                                <input type="checkbox" checked={draft.active} onChange={e => setDraft({ ...draft, active: e.target.checked })} />
                                {tUI('Show on public QR menu')}
                            </label>
                            <div className="modal-actions">
                                <button type="button" className="button button-outline" onClick={() => setDraft(null)}>{tUI('Cancel')}</button>
                                <button type="submit" className="button button-primary">{tUI('Save')}</button>
                            </div>
                        </form>
                    </section>
                </div>
            )}
        </section>
    );
}
