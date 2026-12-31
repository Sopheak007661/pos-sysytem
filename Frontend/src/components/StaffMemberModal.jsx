import React, { useEffect, useRef, useState } from 'react';
import { Camera, Trash2, X } from 'lucide-react';
import StaffAvatar from './StaffAvatar';
import { validateStaffDraft } from '../utils/staffAttendanceUtils';

export default function StaffMemberModal({ member, saving, tUI, onSave, onClose }) {
    const isEdit = Boolean(member?.id);
    const [draft, setDraft] = useState({
        fullName: '',
        employeeCode: '',
        roleTitle: 'Barista',
        phone: '',
        scheduleStart: '08:00',
        scheduleEnd: '17:00',
        lateGraceMinutes: 10,
        active: true
    });
    const [errors, setErrors] = useState({});
    const [photoFile, setPhotoFile] = useState(null);
    const [photoPreview, setPhotoPreview] = useState('');
    const [removePhoto, setRemovePhoto] = useState(false);
    const photoInputRef = useRef(null);

    useEffect(() => {
        if (member) {
            setDraft({
                fullName: member.fullName || '',
                employeeCode: member.employeeCode || '',
                roleTitle: member.roleTitle || 'Staff',
                phone: member.phone || '',
                scheduleStart: member.scheduleStart || '08:00',
                scheduleEnd: member.scheduleEnd || '17:00',
                lateGraceMinutes: member.lateGraceMinutes ?? 10,
                active: member.active !== false
            });
        } else {
            setDraft({
                fullName: '',
                employeeCode: '',
                roleTitle: 'Barista',
                phone: '',
                scheduleStart: '08:00',
                scheduleEnd: '17:00',
                lateGraceMinutes: 10,
                active: true
            });
        }
        setErrors({});
        setPhotoFile(null);
        setPhotoPreview('');
        setRemovePhoto(false);
    }, [member]);

    useEffect(() => () => {
        if (photoPreview && photoPreview.startsWith('blob:')) {
            URL.revokeObjectURL(photoPreview);
        }
    }, [photoPreview]);

    function handlePhotoSelect(event) {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        const allowed = ['image/jpeg', 'image/png', 'image/webp'];
        if (!allowed.includes(file.type)) {
            setErrors(prev => ({ ...prev, photo: 'Use a JPG, PNG, or WebP image.' }));
            return;
        }
        if (file.size > 2 * 1024 * 1024) {
            setErrors(prev => ({ ...prev, photo: 'Photo must be 2 MB or smaller.' }));
            return;
        }
        if (photoPreview && photoPreview.startsWith('blob:')) {
            URL.revokeObjectURL(photoPreview);
        }
        setErrors(prev => ({ ...prev, photo: undefined }));
        setPhotoFile(file);
        setPhotoPreview(URL.createObjectURL(file));
        setRemovePhoto(false);
    }

    function handleRemovePhoto() {
        if (photoPreview && photoPreview.startsWith('blob:')) {
            URL.revokeObjectURL(photoPreview);
        }
        setPhotoFile(null);
        setPhotoPreview('');
        setRemovePhoto(true);
    }

    function handleSubmit(event) {
        event.preventDefault();
        const check = validateStaffDraft(draft);
        if (!check.valid) {
            setErrors(check.errors);
            return;
        }
        setErrors({});
        onSave({
            fullName: draft.fullName.trim(),
            employeeCode: draft.employeeCode.trim() || undefined,
            roleTitle: draft.roleTitle.trim() || 'Staff',
            phone: draft.phone.trim() || null,
            scheduleStart: draft.scheduleStart || '08:00',
            scheduleEnd: draft.scheduleEnd || '17:00',
            lateGraceMinutes: Number(draft.lateGraceMinutes ?? 10),
            active: Boolean(draft.active)
        }, { photoFile, removePhoto });
    }

    const displayedPhoto = photoPreview || (removePhoto ? '' : (member?.photoUrl || ''));

    return (
        <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
            <section className="modal-card staff-modal-card" role="dialog" aria-modal="true" aria-labelledby="staff-modal-title">
                <div className="modal-heading">
                    <div>
                        <span className="eyebrow">{tUI('STAFF MANAGEMENT')}</span>
                        <h2 id="staff-modal-title">{tUI(isEdit ? 'Edit Staff Member' : 'Add Staff Member')}</h2>
                    </div>
                    <button type="button" className="icon-button" onClick={onClose} aria-label={tUI('Close')}>
                        <X size={18} strokeWidth={1.85} />
                    </button>
                </div>

                <form className="modal-form staff-form-grid" onSubmit={handleSubmit}>
                    <div className="staff-photo-uploader field-full">
                        <StaffAvatar name={draft.fullName || member?.fullName || 'Staff'} photoUrl={displayedPhoto} size={74} />
                        <div className="staff-photo-actions">
                            <strong>{tUI('Profile Photo')}</strong>
                            <small>{tUI('JPG, PNG, or WebP · Max 2 MB')}</small>
                            <div className="staff-photo-buttons">
                                <input
                                    ref={photoInputRef}
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp"
                                    className="attendance-file-input"
                                    onChange={handlePhotoSelect}
                                />
                                <button
                                    type="button"
                                    className="button button-outline button-small"
                                    onClick={() => photoInputRef.current?.click()}
                                >
                                    <Camera size={14} strokeWidth={2} />
                                    {tUI(displayedPhoto ? 'Change Photo' : 'Upload Photo')}
                                </button>
                                {displayedPhoto && (
                                    <button
                                        type="button"
                                        className="button button-outline button-small staff-photo-remove-btn"
                                        onClick={handleRemovePhoto}
                                    >
                                        <Trash2 size={14} strokeWidth={1.9} />
                                        {tUI('Remove')}
                                    </button>
                                )}
                            </div>
                            {errors.photo && <small className="field-error">{tUI(errors.photo)}</small>}
                        </div>
                    </div>

                    <label className="field-label field-full">
                        <span>{tUI('Full Name')} *</span>
                        <input
                            type="text"
                            className="text-field"
                            value={draft.fullName}
                            onChange={e => setDraft(prev => ({ ...prev, fullName: e.target.value }))}
                            placeholder={tUI('e.g. Sokha Chan')}
                            autoFocus
                        />
                        {errors.fullName && <small className="field-error">{tUI(errors.fullName)}</small>}
                    </label>

                    <label className="field-label">
                        <span>{tUI('Staff Code')}</span>
                        <input
                            type="text"
                            className="text-field"
                            value={draft.employeeCode}
                            onChange={e => setDraft(prev => ({ ...prev, employeeCode: e.target.value.toUpperCase() }))}
                            placeholder={tUI('Auto (e.g. STF-001)')}
                        />
                        {errors.employeeCode && <small className="field-error">{tUI(errors.employeeCode)}</small>}
                    </label>

                    <label className="field-label">
                        <span>{tUI('Position / Role')}</span>
                        <input
                            type="text"
                            className="text-field"
                            value={draft.roleTitle}
                            onChange={e => setDraft(prev => ({ ...prev, roleTitle: e.target.value }))}
                            placeholder={tUI('e.g. Barista, Cashier, Kitchen')}
                        />
                    </label>

                    <label className="field-label field-full">
                        <span>{tUI('Phone Number')}</span>
                        <input
                            type="tel"
                            className="text-field"
                            value={draft.phone}
                            onChange={e => setDraft(prev => ({ ...prev, phone: e.target.value }))}
                            placeholder="012 345 678"
                        />
                    </label>

                    <label className="field-label">
                        <span>{tUI('Shift Start')}</span>
                        <input
                            type="time"
                            className="text-field"
                            value={draft.scheduleStart}
                            onChange={e => setDraft(prev => ({ ...prev, scheduleStart: e.target.value }))}
                        />
                        {errors.scheduleStart && <small className="field-error">{tUI(errors.scheduleStart)}</small>}
                    </label>

                    <label className="field-label">
                        <span>{tUI('Shift End')}</span>
                        <input
                            type="time"
                            className="text-field"
                            value={draft.scheduleEnd}
                            onChange={e => setDraft(prev => ({ ...prev, scheduleEnd: e.target.value }))}
                        />
                        {errors.scheduleEnd && <small className="field-error">{tUI(errors.scheduleEnd)}</small>}
                    </label>

                    <label className="field-label">
                        <span>{tUI('Late Grace (minutes)')}</span>
                        <input
                            type="number"
                            min="0"
                            max="180"
                            className="text-field"
                            value={draft.lateGraceMinutes}
                            onChange={e => setDraft(prev => ({ ...prev, lateGraceMinutes: e.target.value }))}
                        />
                        {errors.lateGraceMinutes && <small className="field-error">{tUI(errors.lateGraceMinutes)}</small>}
                    </label>

                    <label className="checkbox-label staff-active-check">
                        <input
                            type="checkbox"
                            checked={Boolean(draft.active)}
                            onChange={e => setDraft(prev => ({ ...prev, active: e.target.checked }))}
                        />
                        <span>{tUI('Active staff member')}</span>
                    </label>

                    <div className="modal-actions field-full">
                        <button type="button" className="button button-outline" onClick={onClose}>{tUI('Cancel')}</button>
                        <button type="submit" className="button button-primary" disabled={saving}>
                            {tUI(saving ? 'Saving...' : (isEdit ? 'Save Changes' : 'Create Staff'))}
                        </button>
                    </div>
                </form>
            </section>
        </div>
    );
}
