import React, { useState } from 'react';
import { Lock, Save, User } from 'lucide-react';
import { api } from '../services/api';

export default function CashierProfilePage({ app }) {
    const { currentUser, activeShop, notify, tUI } = app;
    const [form, setForm] = useState({
        currentPassword: '',
        password: '',
        password_confirmation: ''
    });
    const [saving, setSaving] = useState(false);

    async function handleChangePassword(event) {
        event.preventDefault();
        if (form.password !== form.password_confirmation) {
            notify(tUI('New passwords do not match.'));
            return;
        }
        setSaving(true);
        try {
            await api.put('/profile', {
                currentPassword: form.currentPassword,
                password: form.password,
                password_confirmation: form.password_confirmation
            });
            setForm({ currentPassword: '', password: '', password_confirmation: '' });
            notify(tUI('Your password has been updated.'));
        } catch (error) {
            notify(error.message || 'Could not update password.');
        } finally {
            setSaving(false);
        }
    }

    return (
        <section className="saas-profile-page">
            <div className="page-heading">
                <span className="eyebrow">{tUI('CASHIER ACCOUNT')}</span>
                <h1>{tUI('My Profile')}</h1>
                <p>{tUI('View your account details and update your password.')}</p>
            </div>

            <div className="saas-profile-grid">
                <div className="panel-card saas-form-card">
                    <div className="saas-card-head">
                        <User size={20} />
                        <h2>{tUI('Account Information')}</h2>
                    </div>
                    <div className="saas-readonly-list">
                        <div><span>{tUI('Name')}</span><strong>{currentUser?.name}</strong></div>
                        <div><span>{tUI('Email')}</span><strong>{currentUser?.email}</strong></div>
                        <div><span>{tUI('Role')}</span><strong>{tUI('Cashier')}</strong></div>
                        <div><span>{tUI('Shop')}</span><strong>{activeShop?.name || '—'}</strong></div>
                    </div>
                    <p className="muted-copy">{tUI('Contact your shop admin if your name or email needs to be changed.')}</p>
                </div>

                <form className="panel-card saas-form-card" onSubmit={handleChangePassword}>
                    <div className="saas-card-head">
                        <Lock size={20} />
                        <h2>{tUI('Change Password')}</h2>
                    </div>
                    <label className="field-label">
                        {tUI('Current Password')}
                        <input
                            className="text-field"
                            type="password"
                            value={form.currentPassword}
                            onChange={e => setForm({ ...form, currentPassword: e.target.value })}
                            required
                        />
                    </label>
                    <label className="field-label">
                        {tUI('New Password')}
                        <input
                            className="text-field"
                            type="password"
                            minLength={6}
                            value={form.password}
                            onChange={e => setForm({ ...form, password: e.target.value })}
                            required
                        />
                    </label>
                    <label className="field-label">
                        {tUI('Confirm New Password')}
                        <input
                            className="text-field"
                            type="password"
                            minLength={6}
                            value={form.password_confirmation}
                            onChange={e => setForm({ ...form, password_confirmation: e.target.value })}
                            required
                        />
                    </label>
                    <button type="submit" className="button button-primary" disabled={saving}>
                        <Save size={16} /> {saving ? tUI('Updating...') : tUI('Update Password')}
                    </button>
                </form>
            </div>
        </section>
    );
}
