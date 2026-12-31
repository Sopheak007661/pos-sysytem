import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    Check,
    Clock,
    Copy,
    Crown,
    ExternalLink,
    LogIn,
    LogOut,
    MapPin,
    Pencil,
    Plus,
    QrCode,
    RefreshCw,
    Search,
    Trash2,
    UserCheck,
    Users,
    X
} from 'lucide-react';
import { QRCodeCanvas } from 'qrcode.react';
import { api } from '../services/api';
import { cafeDate } from '../utils/cafeDate';
import DateRangeFilter from './DateRangeFilter';
import Pagination from './Pagination';
import StaffLocationCard from './StaffLocationCard';
import StaffMemberModal from './StaffMemberModal';
import StaffQrModal from './StaffQrModal';
import {
    DEFAULT_STAFF_PAGE_SIZE,
    STAFF_PAGE_SIZES,
    attendanceStatusMeta,
    buildAttendanceKioskUrl,
    formatDistanceMeters,
    sanitizeStaffPerPage
} from '../utils/staffAttendanceUtils';

function monthStartDate(todayStr) {
    return `${todayStr.slice(0, 7)}-01`;
}

export default function StaffManagementPage({ app }) {
    const { activeShop, currentUser, onUpgradeClick, notify, tUI } = app;
    const isSuperAdmin = currentUser?.role === 'super_admin';
    const isProShop = String(activeShop?.plan || '').toLowerCase() === 'pro';
    const hasAccessFlag = isSuperAdmin || (isProShop && Boolean(activeShop?.allowStaffManagement));
    const shopSlug = activeShop?.slug || '';
    const shopName = activeShop?.name || 'Goodday Cafe';

    const kioskUrl = useMemo(
        () => (shopSlug ? buildAttendanceKioskUrl(window.location.origin, shopSlug) : ''),
        [shopSlug]
    );

    const [tab, setTab] = useState('directory');
    const [members, setMembers] = useState([]);
    const [summary, setSummary] = useState({
        date: cafeDate(),
        totalActiveStaff: 0,
        presentToday: 0,
        lateToday: 0,
        checkedOutToday: 0
    });
    const [memberSearch, setMemberSearch] = useState('');
    const [memberStatus, setMemberStatus] = useState('');
    const [membersLoading, setMembersLoading] = useState(false);

    const today = useMemo(() => cafeDate(), []);
    const [fromDate, setFromDate] = useState(() => monthStartDate(today));
    const [toDate, setToDate] = useState(() => today);
    const [logSearch, setLogSearch] = useState('');
    const [logStaffId, setLogStaffId] = useState('');
    const [logStatus, setLogStatus] = useState('');
    const [logAction, setLogAction] = useState('');
    const [perPage, setPerPage] = useState(DEFAULT_STAFF_PAGE_SIZE);
    const [page, setPage] = useState(1);
    const [logs, setLogs] = useState([]);
    const [logsMeta, setLogsMeta] = useState({ currentPage: 1, lastPage: 1, perPage: DEFAULT_STAFF_PAGE_SIZE, total: 0, from: 0, to: 0 });
    const [logsLoading, setLogsLoading] = useState(false);

    const [forbidden, setForbidden] = useState(false);
    const [modalOpen, setModalOpen] = useState(false);
    const [editingMember, setEditingMember] = useState(null);
    const [saving, setSaving] = useState(false);
    const [qrMember, setQrMember] = useState(null);
    const [kioskQrOpen, setKioskQrOpen] = useState(false);
    const [copied, setCopied] = useState(false);
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [deleting, setDeleting] = useState(false);
    const [locationSettings, setLocationSettings] = useState(null);
    const kioskCanvasRef = useRef(null);

    const loadMembers = useCallback(async () => {
        if (!hasAccessFlag) return;
        setMembersLoading(true);
        try {
            const params = new URLSearchParams();
            if (memberSearch.trim()) params.set('search', memberSearch.trim());
            if (memberStatus) params.set('status', memberStatus);
            const res = await api.get(`/staff/members${params.toString() ? `?${params.toString()}` : ''}`);
            setForbidden(false);
            setMembers(Array.isArray(res?.data) ? res.data : []);
            if (res?.summary) setSummary(res.summary);
            if (res?.locationSettings) setLocationSettings(res.locationSettings);
        } catch (err) {
            if (err?.status === 403 && (err?.code === 'STAFF_PRO_REQUIRED' || !isSuperAdmin)) {
                setForbidden(true);
            } else {
                notify?.(err?.message || tUI('Could not load staff members.'));
            }
        } finally {
            setMembersLoading(false);
        }
    }, [hasAccessFlag, memberSearch, memberStatus, isSuperAdmin, notify, tUI]);

    const loadAttendance = useCallback(async () => {
        if (!hasAccessFlag) return;
        setLogsLoading(true);
        try {
            const params = new URLSearchParams({
                page: String(page),
                per_page: String(sanitizeStaffPerPage(perPage))
            });
            if (fromDate) params.set('from_date', fromDate);
            if (toDate) params.set('to_date', toDate);
            if (logStaffId) params.set('staff_id', logStaffId);
            if (logStatus) params.set('status', logStatus);
            if (logAction) params.set('action', logAction);
            if (logSearch.trim()) params.set('search', logSearch.trim());

            const res = await api.get(`/staff/attendance?${params.toString()}`);
            setForbidden(false);
            setLogs(Array.isArray(res?.data) ? res.data : []);
            if (res?.meta) setLogsMeta(res.meta);
        } catch (err) {
            if (err?.status === 403 && (err?.code === 'STAFF_PRO_REQUIRED' || !isSuperAdmin)) {
                setForbidden(true);
            } else {
                notify?.(err?.message || tUI('Could not load attendance logs.'));
            }
        } finally {
            setLogsLoading(false);
        }
    }, [hasAccessFlag, page, perPage, fromDate, toDate, logStaffId, logStatus, logAction, logSearch, isSuperAdmin, notify, tUI]);

    useEffect(() => {
        const timer = window.setTimeout(() => loadMembers(), 200);
        return () => window.clearTimeout(timer);
    }, [loadMembers]);

    useEffect(() => {
        if (tab === 'logs') {
            const timer = window.setTimeout(() => loadAttendance(), 200);
            return () => window.clearTimeout(timer);
        }
        return undefined;
    }, [tab, loadAttendance]);

    const loadLocationSettings = useCallback(async () => {
        if (!hasAccessFlag) return;
        try {
            const res = await api.get('/staff/location');
            if (res?.location) setLocationSettings(res.location);
        } catch {
            // Location settings are also loaded via /staff/members
        }
    }, [hasAccessFlag]);

    useEffect(() => {
        if (tab === 'location') {
            loadLocationSettings();
        }
    }, [tab, loadLocationSettings]);

    async function handleSaveMember(payload) {
        setSaving(true);
        try {
            if (editingMember?.id) {
                await api.put(`/staff/members/${editingMember.id}`, payload);
                notify?.(tUI('Staff member updated.'));
            } else {
                const res = await api.post('/staff/members', payload);
                notify?.(tUI('Staff member created.'));
                if (res?.member) setQrMember(res.member);
            }
            setModalOpen(false);
            setEditingMember(null);
            await loadMembers();
        } catch (err) {
            notify?.(err?.message || tUI('Could not save staff member.'));
        } finally {
            setSaving(false);
        }
    }

    async function handleToggleActive(member) {
        try {
            await api.put(`/staff/members/${member.id}`, { active: !member.active });
            notify?.(tUI(!member.active ? 'Staff member activated.' : 'Staff member deactivated.'));
            await loadMembers();
        } catch (err) {
            notify?.(err?.message || tUI('Could not update staff status.'));
        }
    }

    async function handleDeleteConfirmed() {
        if (!deleteTarget) return;
        setDeleting(true);
        try {
            await api.delete(`/staff/members/${deleteTarget.id}`);
            notify?.(tUI('Staff member removed.'));
            setDeleteTarget(null);
            await loadMembers();
        } catch (err) {
            notify?.(err?.message || tUI('Could not delete staff member.'));
        } finally {
            setDeleting(false);
        }
    }

    async function handleRotateQr(member) {
        try {
            const res = await api.post(`/staff/members/${member.id}/rotate-qr`, {});
            if (res?.member) {
                setQrMember(res.member);
            }
            notify?.(tUI('New personal QR code generated.'));
            await loadMembers();
        } catch (err) {
            notify?.(err?.message || tUI('Could not rotate QR code.'));
        }
    }

    async function handleManualLog(member, action) {
        try {
            await api.post('/staff/attendance/manual', {
                staffMemberId: member.id,
                action
            });
            notify?.(tUI(action === 'check_in' ? 'Check-in recorded.' : 'Check-out recorded.'));
            await loadMembers();
            if (tab === 'logs') await loadAttendance();
        } catch (err) {
            notify?.(err?.message || tUI('Could not record attendance.'));
        }
    }

    async function copyKioskUrl() {
        if (!kioskUrl) return;
        try {
            await navigator.clipboard.writeText(kioskUrl);
            setCopied(true);
            notify?.(tUI('Attendance link copied.'));
            window.setTimeout(() => setCopied(false), 1800);
        } catch {
            notify?.(tUI('Could not copy the link.'));
        }
    }

    function downloadKioskQr() {
        const canvas = kioskCanvasRef.current;
        if (!canvas) return;
        const link = document.createElement('a');
        link.download = `attendance-kiosk-${shopSlug || 'shop'}.png`;
        link.href = canvas.toDataURL('image/png');
        link.click();
    }

    if (!hasAccessFlag || forbidden) {
        return (
            <section className="saas-upgrade-gate finance-gate-card">
                <span className="upgrade-crown-badge" aria-hidden="true">
                    <Crown size={28} strokeWidth={1.9} />
                </span>
                <h1>{tUI('Pro Feature – Contact Super Admin to Enable')}</h1>
                <p>
                    {tUI('Staff management and QR attendance kiosk are restricted to approved Pro shops. Ask your Super Admin to enable Staff Management for this shop.')}
                </p>
                {onUpgradeClick && (
                    <button
                        type="button"
                        className="button button-primary"
                        onClick={() => onUpgradeClick({
                            feature: tUI('Staff & Attendance QR'),
                            message: tUI('Pro Feature – Contact Super Admin to Enable.')
                        })}
                    >
                        <Crown size={16} strokeWidth={2} aria-hidden="true" />
                        <span>{tUI('View Pro Features')}</span>
                    </button>
                )}
            </section>
        );
    }

    return (
        <section className="staff-page">
            <div className="page-heading page-heading-row staff-page-head">
                <div>
                    <span className="eyebrow">{tUI('TEAM & ATTENDANCE')}</span>
                    <h1>{tUI('Staff & Attendance')}</h1>
                    <p>{tUI('Manage staff shifts, personal QR cards, and live check-in/out records.')}</p>
                </div>
                <div className="staff-head-actions">
                    <button type="button" className="button button-outline" onClick={() => { loadMembers(); if (tab === 'logs') loadAttendance(); }}>
                        <RefreshCw size={16} strokeWidth={1.9} />
                        {tUI('Refresh')}
                    </button>
                    <button type="button" className="button button-primary" onClick={() => { setEditingMember(null); setModalOpen(true); }}>
                        <Plus size={17} strokeWidth={2.1} />
                        {tUI('Add Staff')}
                    </button>
                </div>
            </div>

            <div className="metric-grid staff-kpi-grid">
                <article className="metric-card">
                    <span className="metric-icon metric-blue"><Users size={19} strokeWidth={1.85} /></span>
                    <span className="metric-label">{tUI('ACTIVE STAFF')}</span>
                    <strong>{summary.totalActiveStaff}</strong>
                </article>
                <article className="metric-card">
                    <span className="metric-icon metric-green"><UserCheck size={19} strokeWidth={1.85} /></span>
                    <span className="metric-label">{tUI('CHECKED IN TODAY')}</span>
                    <strong>{summary.presentToday}</strong>
                </article>
                <article className="metric-card">
                    <span className="metric-icon metric-peach"><Clock size={19} strokeWidth={1.85} /></span>
                    <span className="metric-label">{tUI('LATE TODAY')}</span>
                    <strong>{summary.lateToday}</strong>
                </article>
                <article className="metric-card">
                    <span className="metric-icon metric-lilac"><LogOut size={19} strokeWidth={1.85} /></span>
                    <span className="metric-label">{tUI('CHECKED OUT TODAY')}</span>
                    <strong>{summary.checkedOutToday}</strong>
                </article>
            </div>

            {kioskUrl && (
                <article className="staff-kiosk-banner">
                    <div className="staff-kiosk-banner-copy">
                        <span className="staff-kiosk-icon" aria-hidden="true"><QrCode size={22} strokeWidth={1.9} /></span>
                        <div>
                            <div className="staff-kiosk-banner-title-row">
                                <strong>{tUI('Public Attendance Scan Page (No Login)')}</strong>
                                {locationSettings?.required && (
                                    <span className={`staff-status-badge ${locationSettings.configured ? 'is-success' : 'is-warning'}`}>
                                        <MapPin size={12} strokeWidth={2.2} aria-hidden="true" />
                                        {locationSettings.configured
                                            ? `${tUI('GPS Required')} · ${formatDistanceMeters(locationSettings.radiusMeters)}`
                                            : tUI('GPS Not Set')}
                                    </span>
                                )}
                            </div>
                            <small>{kioskUrl}</small>
                        </div>
                    </div>
                    <div className="staff-kiosk-banner-actions">
                        <button type="button" className="button button-outline button-small" onClick={copyKioskUrl}>
                            {copied ? <Check size={15} strokeWidth={2} /> : <Copy size={15} strokeWidth={1.9} />}
                            {tUI(copied ? 'Copied' : 'Copy Link')}
                        </button>
                        <button type="button" className="button button-outline button-small" onClick={() => setKioskQrOpen(true)}>
                            <QrCode size={15} strokeWidth={1.9} />
                            {tUI('Kiosk QR')}
                        </button>
                        <a className="button button-primary button-small" href={kioskUrl} target="_blank" rel="noreferrer">
                            <ExternalLink size={15} strokeWidth={1.9} />
                            {tUI('Open Scan Page')}
                        </a>
                    </div>
                </article>
            )}

            <div className="saas-tabs staff-tabs" role="tablist" aria-label={tUI('Staff views')}>
                <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'directory'}
                    className={`saas-tab${tab === 'directory' ? ' active' : ''}`}
                    onClick={() => setTab('directory')}
                >
                    <Users size={15} /> {tUI('Staff Directory')} ({members.length})
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'logs'}
                    className={`saas-tab${tab === 'logs' ? ' active' : ''}`}
                    onClick={() => setTab('logs')}
                >
                    <Clock size={15} /> {tUI('Attendance Logs')}
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'location'}
                    className={`saas-tab${tab === 'location' ? ' active' : ''}`}
                    onClick={() => setTab('location')}
                >
                    <MapPin size={15} /> {tUI('Location Settings')}
                </button>
            </div>

            {tab === 'directory' && (
                <>
                    <div className="admin-toolbar saas-toolbar">
                        <div className="search-wrap admin-search">
                            <Search className="search-icon" size={17} strokeWidth={1.9} />
                            <input
                                type="search"
                                value={memberSearch}
                                onChange={e => setMemberSearch(e.target.value)}
                                placeholder={tUI('Search staff name, code, role, or phone...')}
                            />
                        </div>
                        <select className="text-field saas-filter-select" value={memberStatus} onChange={e => setMemberStatus(e.target.value)}>
                            <option value="">{tUI('All Status')}</option>
                            <option value="active">{tUI('Active')}</option>
                            <option value="inactive">{tUI('Inactive')}</option>
                        </select>
                    </div>

                    <div className="table-card">
                        <div className="table-scroll">
                            <table className="data-table">
                                <thead>
                                    <tr>
                                        <th>{tUI('STAFF')}</th>
                                        <th>{tUI('CODE')}</th>
                                        <th>{tUI('SHIFT')}</th>
                                        <th>{tUI('TODAY')}</th>
                                        <th>{tUI('STATUS')}</th>
                                        <th>{tUI('ACTIONS')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {members.map(member => {
                                        const meta = attendanceStatusMeta(member.todayStatus);
                                        return (
                                            <tr key={member.id}>
                                                <td>
                                                    <div className="saas-shop-cell">
                                                        <strong>{member.fullName}</strong>
                                                        <small>{member.roleTitle}{member.phone ? ` · ${member.phone}` : ''}</small>
                                                    </div>
                                                </td>
                                                <td><span className="staff-code-tag">{member.employeeCode}</span></td>
                                                <td>
                                                    <div className="saas-shop-cell">
                                                        <span>{member.scheduleStart} – {member.scheduleEnd}</span>
                                                        <small>{tUI('Grace')}: {member.lateGraceMinutes ?? 10}m</small>
                                                    </div>
                                                </td>
                                                <td>
                                                    <div className="saas-shop-cell">
                                                        <span className={`staff-status-badge ${meta.tone}`}>{tUI(meta.label)}</span>
                                                        {(member.todayCheckIn || member.todayCheckOut) && (
                                                            <small>
                                                                {member.todayCheckIn ? `${tUI('In')}: ${member.todayCheckIn.scannedAtLocal}` : ''}
                                                                {member.todayCheckIn && member.todayCheckOut ? ' · ' : ''}
                                                                {member.todayCheckOut ? `${tUI('Out')}: ${member.todayCheckOut.scannedAtLocal}` : ''}
                                                            </small>
                                                        )}
                                                    </div>
                                                </td>
                                                <td>
                                                    <button
                                                        type="button"
                                                        className={`availability-toggle${member.active ? ' is-available' : ''}`}
                                                        onClick={() => handleToggleActive(member)}
                                                    >
                                                        {tUI(member.active ? 'Active' : 'Inactive')}
                                                    </button>
                                                </td>
                                                <td>
                                                    <div className="row-actions staff-row-actions">
                                                        <button
                                                            type="button"
                                                            className="button button-outline button-small"
                                                            onClick={() => setQrMember(member)}
                                                            title={tUI('View personal QR code')}
                                                        >
                                                            <QrCode size={14} strokeWidth={2} />
                                                            {tUI('QR')}
                                                        </button>
                                                        <button
                                                            type="button"
                                                            className="icon-button"
                                                            title={tUI('Manual Check In')}
                                                            aria-label={`${tUI('Manual Check In')} ${member.fullName}`}
                                                            onClick={() => handleManualLog(member, 'check_in')}
                                                        >
                                                            <LogIn size={15} strokeWidth={1.9} />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            className="icon-button"
                                                            title={tUI('Manual Check Out')}
                                                            aria-label={`${tUI('Manual Check Out')} ${member.fullName}`}
                                                            onClick={() => handleManualLog(member, 'check_out')}
                                                        >
                                                            <LogOut size={15} strokeWidth={1.9} />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            className="icon-button"
                                                            title={tUI('Edit')}
                                                            aria-label={`${tUI('Edit')} ${member.fullName}`}
                                                            onClick={() => { setEditingMember(member); setModalOpen(true); }}
                                                        >
                                                            <Pencil size={15} strokeWidth={1.9} />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            className="icon-button danger-icon"
                                                            title={tUI('Delete')}
                                                            aria-label={`${tUI('Delete')} ${member.fullName}`}
                                                            onClick={() => setDeleteTarget(member)}
                                                        >
                                                            <Trash2 size={15} strokeWidth={1.9} />
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                    {membersLoading && (
                                        <tr><td colSpan="6">{tUI('Loading')}...</td></tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                        {!membersLoading && !members.length && (
                            <div className="empty-table">
                                {tUI('No staff members yet. Add your first staff member to generate a personal attendance QR code.')}
                            </div>
                        )}
                    </div>
                </>
            )}

            {tab === 'logs' && (
                <>
                    <div className="finance-filter-card staff-filter-card">
                        <DateRangeFilter
                            fromDate={fromDate}
                            toDate={toDate}
                            onFromChange={val => { setFromDate(val); setPage(1); }}
                            onToChange={val => { setToDate(val); setPage(1); }}
                            onClear={() => { setFromDate(''); setToDate(''); setPage(1); }}
                            tUI={tUI}
                        />
                        <div className="staff-filter-row">
                            <div className="search-wrap admin-search">
                                <Search className="search-icon" size={17} strokeWidth={1.9} />
                                <input
                                    type="search"
                                    value={logSearch}
                                    onChange={e => { setLogSearch(e.target.value); setPage(1); }}
                                    placeholder={tUI('Search staff name or code...')}
                                />
                            </div>
                            <select className="text-field saas-filter-select" value={logStaffId} onChange={e => { setLogStaffId(e.target.value); setPage(1); }}>
                                <option value="">{tUI('All Staff')}</option>
                                {members.map(m => (
                                    <option key={m.id} value={m.id}>{m.fullName} ({m.employeeCode})</option>
                                ))}
                            </select>
                            <select className="text-field saas-filter-select" value={logAction} onChange={e => { setLogAction(e.target.value); setPage(1); }}>
                                <option value="">{tUI('All Actions')}</option>
                                <option value="check_in">{tUI('Check In')}</option>
                                <option value="check_out">{tUI('Check Out')}</option>
                            </select>
                            <select className="text-field saas-filter-select" value={logStatus} onChange={e => { setLogStatus(e.target.value); setPage(1); }}>
                                <option value="">{tUI('All Status')}</option>
                                <option value="on_time">{tUI('On Time')}</option>
                                <option value="late">{tUI('Late')}</option>
                                <option value="early_leave">{tUI('Early Leave')}</option>
                                <option value="completed">{tUI('Completed')}</option>
                            </select>
                            <select className="text-field saas-filter-select" value={perPage} onChange={e => { setPerPage(Number(e.target.value)); setPage(1); }}>
                                {STAFF_PAGE_SIZES.map(size => (
                                    <option key={size} value={size}>{size} / {tUI('page')}</option>
                                ))}
                            </select>
                        </div>
                    </div>

                    <div className="table-card">
                        <div className="table-scroll">
                            <table className="data-table">
                                <thead>
                                    <tr>
                                        <th>{tUI('DATE')}</th>
                                        <th>{tUI('TIME')}</th>
                                        <th>{tUI('STAFF')}</th>
                                        <th>{tUI('ACTION')}</th>
                                        <th>{tUI('STATUS')}</th>
                                        <th>{tUI('DISTANCE')}</th>
                                        <th>{tUI('METHOD')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {logs.map(log => {
                                        const meta = attendanceStatusMeta(log.status);
                                        return (
                                            <tr key={log.id}>
                                                <td>{log.attendanceDate}</td>
                                                <td><strong>{log.scannedAtLocal || '—'}</strong></td>
                                                <td>
                                                    <div className="saas-shop-cell">
                                                        <strong>{log.staffName || '—'}</strong>
                                                        <small>{log.employeeCode}{log.roleTitle ? ` · ${log.roleTitle}` : ''}</small>
                                                    </div>
                                                </td>
                                                <td>
                                                    <span className={`staff-action-badge ${log.action === 'check_in' ? 'is-in' : 'is-out'}`}>
                                                        {tUI(log.action === 'check_in' ? 'Check In' : 'Check Out')}
                                                    </span>
                                                </td>
                                                <td>
                                                    <span className={`staff-status-badge ${meta.tone}`}>
                                                        {tUI(meta.label)}
                                                        {log.lateMinutes > 0 ? ` (+${log.lateMinutes}m)` : ''}
                                                    </span>
                                                </td>
                                                <td>
                                                    {log.distanceMeters !== null && log.distanceMeters !== undefined ? (
                                                        <div className="saas-shop-cell">
                                                            <strong>{formatDistanceMeters(log.distanceMeters)}</strong>
                                                            {log.accuracyMeters > 0 && <small>±{Math.round(log.accuracyMeters)} m</small>}
                                                        </div>
                                                    ) : (
                                                        <span className="muted-copy">—</span>
                                                    )}
                                                </td>
                                                <td>{tUI(log.method === 'upload' ? 'QR Upload' : log.method === 'manual' ? 'Manual' : 'Camera Scan')}</td>
                                            </tr>
                                        );
                                    })}
                                    {logsLoading && (
                                        <tr><td colSpan="7">{tUI('Loading')}...</td></tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                        {!logsLoading && !logs.length && (
                            <div className="empty-table">{tUI('No attendance records found for the selected filters.')}</div>
                        )}
                    </div>

                    <Pagination
                        page={logsMeta.currentPage}
                        lastPage={logsMeta.lastPage}
                        total={logsMeta.total}
                        from={logsMeta.from}
                        to={logsMeta.to}
                        onPageChange={setPage}
                        tUI={tUI}
                    />
                </>
            )}

            {tab === 'location' && (
                <StaffLocationCard
                    locationSettings={locationSettings}
                    onSaved={next => setLocationSettings(next)}
                    tUI={tUI}
                    notify={notify}
                />
            )}

            {modalOpen && (
                <StaffMemberModal
                    member={editingMember}
                    saving={saving}
                    tUI={tUI}
                    onSave={handleSaveMember}
                    onClose={() => { setModalOpen(false); setEditingMember(null); }}
                />
            )}

            {qrMember && (
                <StaffQrModal
                    member={qrMember}
                    shopName={shopName}
                    tUI={tUI}
                    onRotateQr={handleRotateQr}
                    onClose={() => setQrMember(null)}
                />
            )}

            {kioskQrOpen && kioskUrl && (
                <div className="modal-backdrop qr-modal-backdrop qr-print-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setKioskQrOpen(false); }}>
                    <section className="modal-card qr-modal-card staff-qr-modal" role="dialog" aria-modal="true" aria-labelledby="kiosk-qr-title">
                        <div className="modal-heading no-print">
                            <div>
                                <span className="eyebrow">{tUI('PUBLIC ATTENDANCE PAGE')}</span>
                                <h2 id="kiosk-qr-title">{shopName}</h2>
                            </div>
                            <button type="button" className="icon-button" onClick={() => setKioskQrOpen(false)} aria-label={tUI('Close')}>
                                <X size={18} strokeWidth={1.85} />
                            </button>
                        </div>
                        <div className="staff-qr-badge-card">
                            <p className="staff-qr-shop">{tUI('Scan to open staff attendance page')}</p>
                            <div className="product-qr-image staff-qr-canvas-wrap">
                                <QRCodeCanvas ref={kioskCanvasRef} value={kioskUrl} size={240} level="M" marginSize={4} title="Shop attendance kiosk QR" />
                            </div>
                            <small className="staff-qr-tip">{kioskUrl}</small>
                        </div>
                        <div className="modal-actions staff-qr-actions no-print">
                            <button type="button" className="button button-outline" onClick={() => setKioskQrOpen(false)}>{tUI('Close')}</button>
                            <button type="button" className="button button-primary" onClick={downloadKioskQr}>{tUI('Download PNG')}</button>
                        </div>
                    </section>
                </div>
            )}

            {deleteTarget && (
                <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setDeleteTarget(null); }}>
                    <section className="modal-card staff-confirm-modal" role="alertdialog" aria-modal="true">
                        <div className="modal-heading">
                            <h2>{tUI('Remove Staff Member')}</h2>
                            <button type="button" className="icon-button" onClick={() => setDeleteTarget(null)} aria-label={tUI('Close')}>
                                <X size={18} strokeWidth={1.85} />
                            </button>
                        </div>
                        <p>{tUI('Remove')} <strong>{deleteTarget.fullName}</strong> ({deleteTarget.employeeCode})? {tUI('Their personal QR code will stop working immediately.')}</p>
                        <div className="modal-actions">
                            <button type="button" className="button button-outline" onClick={() => setDeleteTarget(null)}>{tUI('Cancel')}</button>
                            <button type="button" className="button button-danger" onClick={handleDeleteConfirmed} disabled={deleting}>
                                {tUI(deleting ? 'Deleting...' : 'Remove')}
                            </button>
                        </div>
                    </section>
                </div>
            )}
        </section>
    );
}
