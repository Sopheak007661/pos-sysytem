import React, { useEffect, useState } from 'react';
import { Plus, Save, Tags, X } from 'lucide-react';
import { api, assetUrl } from '../services/api';
import { DeleteIcon, EditIcon } from './common';

export default function CategoriesPage({ app }) {
    const { tUI, notify, categoryRecords, setCategoryRecords, categoriesChanged } = app;
    const [draft, setDraft] = useState(null);
    const [imageFile, setImageFile] = useState(null);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        let active = true;
        api.get('/categories').then(result => {
            if (active) setCategoryRecords(result);
        }).catch(error => {
            if (active) notify(error.message);
        });
        return () => { active = false; };
    }, [setCategoryRecords]);

    function openDraft(category = null) {
        setImageFile(null);
        setDraft(category
            ? { ...category, imageUrl: category.image?.startsWith('http') ? category.image : '' }
            : { name: '', imageUrl: '' });
    }

    async function saveCategory(event) {
        event.preventDefault();
        const formData = new FormData();
        formData.append('name', String(draft.name || '').trim());
        if (draft.imageUrl.trim()) formData.append('imageUrl', draft.imageUrl.trim());
        if (imageFile) formData.append('image', imageFile);
        if (draft.id) formData.append('_method', 'PUT');

        setSaving(true);
        try {
            const saved = draft.id
                ? await api.postForm(`/categories/${encodeURIComponent(draft.id)}`, formData)
                : await api.postForm('/categories', formData);
            setCategoryRecords(previous => [...previous.filter(category => category.id !== saved.id), saved]
                .sort((left, right) => left.name.localeCompare(right.name)));
            setDraft(null);
            setImageFile(null);
            categoriesChanged();
            notify(tUI(draft.id ? 'Category updated.' : 'Category created.'));
        } catch (error) {
            notify(error.message);
        } finally {
            setSaving(false);
        }
    }

    async function deleteCategory(category) {
        if (category.productCount > 0) {
            notify(tUI('Move or remove products from this category before deleting it.'));
            return;
        }
        if (!window.confirm(`${tUI('Delete category')} "${category.name}"?`)) return;

        try {
            await api.delete(`/categories/${encodeURIComponent(category.id)}`);
            setCategoryRecords(previous => previous.filter(item => item.id !== category.id));
            categoriesChanged();
            notify(tUI('Category deleted.'));
        } catch (error) {
            notify(error.message);
        }
    }

    return <section>
        <div className="page-heading page-heading-row">
            <div />
            <button type="button" className="button button-primary" onClick={() => openDraft()}><Plus size={18} strokeWidth={2} />{tUI('New Category')}</button>
        </div>
        <div className="category-management-list">
            {categoryRecords.map(category => <article className="category-management-card" key={category.id}>
                {category.image
                    ? <img className="category-management-image" src={assetUrl(category.image)} alt="" />
                    : <div className="category-management-image category-image-empty" aria-hidden="true"><Tags size={20} strokeWidth={1.75} /></div>}
                <div className="category-management-copy"><h2>{category.name}</h2><p>{category.productCount} {tUI('products')}</p></div>
                <div className="row-actions">
                    <button type="button" className="icon-button" title={tUI('Edit')} aria-label={`${tUI('Edit')} ${category.name}`} onClick={() => openDraft(category)}><EditIcon /></button>
                    <button type="button" className="icon-button danger-icon" title={tUI('Delete')} aria-label={`${tUI('Delete')} ${category.name}`} onClick={() => deleteCategory(category)}><DeleteIcon /></button>
                </div>
            </article>)}
            {!categoryRecords.length && <div className="empty-table">{tUI('No categories yet. Add a category before creating products.')}</div>}
        </div>
        {draft && <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !saving) setDraft(null); }}>
            <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="category-modal-title">
                <div className="modal-heading"><div><span className="eyebrow">{tUI('MENU ORGANIZATION')}</span><h2 id="category-modal-title">{tUI(draft.id ? 'Edit category' : 'Add category')}</h2></div><button type="button" className="icon-button" disabled={saving} onClick={() => setDraft(null)} aria-label={tUI('Close')}><X size={18} strokeWidth={1.85} /></button></div>
                <form onSubmit={saveCategory}>
                    <label className="field-label">{tUI('Category name')}<input className="text-field" name="name" value={draft.name} onChange={event => setDraft(previous => ({ ...previous, name: event.target.value }))} required maxLength="40" autoFocus /></label>
                    {draft.image && <div className="category-image-preview"><img src={assetUrl(draft.image)} alt="" /></div>}
                    <label className="field-label">{tUI('Category image')}<input className="text-field" type="file" accept="image/jpeg,image/png,image/webp" onChange={event => setImageFile(event.target.files?.[0] || null)} /><small>{tUI('JPG, PNG, or WebP. Maximum size: 2 MB.')}</small></label>
                    <label className="field-label">{tUI('Or image URL')}<input className="text-field" type="url" value={draft.imageUrl} onChange={event => setDraft(previous => ({ ...previous, imageUrl: event.target.value }))} placeholder="https://example.com/category.jpg" /></label>
                    <div className="modal-actions"><button type="button" className="button button-outline" disabled={saving} onClick={() => setDraft(null)}>{tUI('Cancel')}</button><button type="submit" className="button button-primary" disabled={saving}><Save size={18} strokeWidth={1.85} />{tUI(saving ? 'Saving...' : 'Save')}</button></div>
                </form>
            </section>
        </div>}
    </section>;
}
