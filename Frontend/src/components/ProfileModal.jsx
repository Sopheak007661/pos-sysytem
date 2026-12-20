import React, { useEffect, useRef, useState } from 'react';
import { api } from '../services/api';
import UserAvatar from './UserAvatar';

export default function ProfileModal({ currentUser, tUI, notify, onSaved, onClose }) {
    const [newPassword, setNewPassword] = useState('');
    const [saving, setSaving] = useState(false);
    const [selectedPhoto, setSelectedPhoto] = useState(null);
    const [photoPreview, setPhotoPreview] = useState('');
    const photoForm = useRef(null);
    const photoPreviewUrl = useRef('');

    useEffect(() => () => {
        if (photoPreviewUrl.current) URL.revokeObjectURL(photoPreviewUrl.current);
    }, []);

    function choosePhoto(event) {
        if (photoPreviewUrl.current) URL.revokeObjectURL(photoPreviewUrl.current);
        const file = event.target.files?.[0] || null;
        photoPreviewUrl.current = file ? URL.createObjectURL(file) : '';
        setSelectedPhoto(file);
        setPhotoPreview(photoPreviewUrl.current);
    }

    function clearSelectedPhoto() {
        if (photoPreviewUrl.current) URL.revokeObjectURL(photoPreviewUrl.current);
        photoPreviewUrl.current = '';
        setSelectedPhoto(null);
        setPhotoPreview('');
        photoForm.current?.reset();
    }

    async function uploadPhoto(event) {
        event.preventDefault();
        if (!selectedPhoto) return;

        const formData = new FormData();
        formData.append('profileImage', selectedPhoto);
        setSaving(true);
        try {
            const updatedUser = await api.postForm('/profile/photo', formData);
            onSaved(updatedUser);
            clearSelectedPhoto();
            notify(tUI('Profile picture updated.'));
        } catch (error) {
            notify(error.message);
        } finally {
            setSaving(false);
        }
    }

    async function removePhoto() {
        setSaving(true);
        try {
            const updatedUser = await api.delete('/profile/photo');
            onSaved(updatedUser);
            clearSelectedPhoto();
            notify(tUI('Profile picture removed.'));
        } catch (error) {
            notify(error.message);
        } finally {
            setSaving(false);
        }
    }

    async function saveProfile(event) {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const password = String(form.get('password') || '');
        const data = {
            name: String(form.get('name') || '').trim(),
            email: String(form.get('email') || '').trim().toLowerCase()
        };
        if (password) {
            data.currentPassword = String(form.get('currentPassword') || '');
            data.password = password;
            data.password_confirmation = String(form.get('password_confirmation') || '');
        }

        setSaving(true);
        try {
            const updatedUser = await api.put('/profile', data);
            onSaved(updatedUser);
            notify(tUI('Profile updated.'));
            onClose();
        } catch (error) {
            notify(error.message);
        } finally {
            setSaving(false);
        }
    }

    return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !saving) onClose(); }}>
        <section className="modal-card profile-modal" role="dialog" aria-modal="true" aria-labelledby="profile-modal-title">
            <div className="modal-heading">
                <div><span className="eyebrow">{tUI('YOUR ACCOUNT')}</span><h2 id="profile-modal-title">{tUI('Manage profile')}</h2></div>
                <button type="button" className="icon-button" onClick={onClose} disabled={saving} aria-label={tUI('Close')}>×</button>
            </div>
            <form className="profile-photo-form" ref={photoForm} onSubmit={uploadPhoto}>
                <div className="profile-photo-row">
                    <UserAvatar user={{ ...currentUser, profileImage: photoPreview || currentUser.profileImage }} className="profile-photo-avatar" />
                    <div>
                        <strong>{tUI('Profile picture')}</strong>
                        <p className="profile-photo-hint">{tUI('JPG, PNG, or WebP. Maximum size: 2 MB.')}</p>
                    </div>
                </div>
                <div className="profile-photo-controls">
                    <label className="button button-outline">
                        {tUI(selectedPhoto ? 'Choose another photo' : 'Choose photo')}
                        <input type="file" accept="image/jpeg,image/png,image/webp" onChange={choosePhoto} disabled={saving} hidden />
                    </label>
                    <button className="button button-primary" disabled={saving || !selectedPhoto}>{tUI(saving ? 'Saving...' : 'Upload photo')}</button>
                    {currentUser.profileImage && <button type="button" className="button button-outline" onClick={removePhoto} disabled={saving}>{tUI('Remove photo')}</button>}
                </div>
            </form>
            {currentUser.role === 'admin' && <form onSubmit={saveProfile}>
                <label className="field-label">{tUI('Full name')}<input className="text-field" name="name" defaultValue={currentUser.name} required maxLength="80" autoComplete="name" /></label>
                <label className="field-label">{tUI('Login email')}<input className="text-field" type="email" name="email" defaultValue={currentUser.email} required maxLength="255" autoComplete="email" /></label>
                <p className="profile-password-hint">{tUI('Leave password blank to keep it unchanged.')}</p>
                <label className="field-label">{tUI('Current password')}<input className="text-field" type="password" name="currentPassword" autoComplete="current-password" required={Boolean(newPassword)} /></label>
                <label className="field-label">{tUI('New password')}<input className="text-field" type="password" name="password" minLength="6" autoComplete="new-password" value={newPassword} onChange={event => setNewPassword(event.target.value)} /></label>
                <label className="field-label">{tUI('Confirm new password')}<input className="text-field" type="password" name="password_confirmation" minLength="6" autoComplete="new-password" required={Boolean(newPassword)} /></label>
                <div className="modal-actions">
                    <button type="button" className="button button-outline" onClick={onClose} disabled={saving}>{tUI('Cancel')}</button>
                    <button className="button button-primary" disabled={saving}>{tUI(saving ? 'Saving...' : 'Save profile')}</button>
                </div>
            </form>}
        </section>
    </div>;
}
