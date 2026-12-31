import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    ArrowLeft,
    Check,
    Clock,
    Copy,
    Crown,
    Download,
    ExternalLink,
    LogIn,
    LogOut,
    MapPin,
    Pencil,
    Plus,
    QrCode,
    RefreshCw,
    RotateCcw,
    Search,
    SlidersHorizontal,
    Trash2,
    UserCheck,
    Users,
    X
} from 'lucide-react';
import { QRCodeCanvas } from 'qrcode.react';
import { api } from '../services/api';
import { cafeDate } from '../utils/cafeDate';
import Pagination from './Pagination';
import StaffLocationCard from './StaffLocationCard';
import StaffMemberModal from './StaffMemberModal';
import StaffQrModal from './StaffQrModal';
import {
    DEFAULT_STAFF_PAGE_SIZE,
    STAFF_PAGE_SIZES,
    attendanceStatusMeta,
    buildActiveAttendanceFilterChips,
    buildAttendanceCsv,
    buildAttendanceKioskUrl,
    countSecondaryAttendanceFilters,
    detectAttendanceDatePreset,
    formatDistanceMeters,
    getAttendanceDatePresetRange,
    markRapidDuplicateScans,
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
    const [logMethod, setLogMethod] = useState('');
    const [customDateOpen, setCustomDateOpen] = useState(false);
    const [filtersExpanded, setFiltersExpanded] = useState(false);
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
            if (logMethod) params.set('method', logMethod);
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
    }, [hasAccessFlag, page, perPage, fromDate, toDate, logStaffId, logStatus, logAction, logMethod, logSearch, isSuperAdmin, notify, tUI]);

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

    const activeDatePreset = useMemo(
        () => (customDateOpen ? 'custom' : detectAttendanceDatePreset(fromDate, toDate, today)),
        [customDateOpen, fromDate, toDate, today]
    );

    const secondaryFilterCount = useMemo(
        () => countSecondaryAttendanceFilters({
            staffId: logStaffId,
            action: logAction,
            status: logStatus,
            method: logMethod,
            perPage
        }),
        [logStaffId, logAction, logStatus, logMethod, perPage]
    );

    const selectedStaffLabel = useMemo(() => {
        if (!logStaffId) return '';
        const match = members.find(m => String(m.id) === String(logStaffId));
        return match ? match.fullName : String(logStaffId);
    }, [members, logStaffId]);

    const activeFilterChips = useMemo(
        () => buildActiveAttendanceFilterChips({
            fromDate,
            toDate,
            todayStr: today,
            staffId: logStaffId,
            staffLabel: selectedStaffLabel,
            action: logAction,
            status: logStatus,
            method: logMethod,
            perPage
        }),
        [fromDate, toDate, today, logStaffId, selectedStaffLabel, logAction, logStatus, logMethod, perPage]
    );

    const processedLogs = useMemo(() => markRapidDuplicateScans(logs, 120), [logs]);

    const hasAnyAttendanceFilter = Boolean(logSearch.trim()) || activeFilterChips.length > 0 || customDateOpen;

    function applyDatePreset(preset) {
        if (preset === 'custom') {
            setCustomDateOpen(true);
            return;
        }
        const range = getAttendanceDatePresetRange(preset, today);
        setCustomDateOpen(false);
        setFromDate(range.fromDate);
        setToDate(range.toDate);
        setPage(1);
    }

    function resetAllAttendanceFilters() {
        setLogSearch('');
        setFromDate('');
        setToDate('');
        setCustomDateOpen(false);
        setLogStaffId('');
        setLogAction('');
        setLogStatus('');
        setLogMethod('');
        setPerPage(DEFAULT_STAFF_PAGE_SIZE);
        setPage(1);
    }

    function removeFilterChip(key) {
        setPage(1);
        switch (key) {
            case 'date':
                setFromDate('');
                setToDate('');
                setCustomDateOpen(false);
                break;
            case 'staff':
                setLogStaffId('');
                break;
            case 'action':
                setLogAction('');
                break;
            case 'status':
                setLogStatus('');
                break;
            case 'method':
                setLogMethod('');
                break;
            case 'perPage':
                setPerPage(DEFAULT_STAFF_PAGE_SIZE);
                break;
            default:
                break;
        }
    }

    function handleExportAttendanceCsv() {
        if (!processedLogs.length) {
            notify?.(tUI('No attendance records to export.'));
            return;
        }
        const csv = buildAttendanceCsv(processedLogs);
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `attendance-${shopSlug || 'shop'}-${fromDate || today}.csv`;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        notify?.(tUI('Attendance CSV exported.'));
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
                    <button
                        type="button"
                        className="button button-outline"
                        onClick={handleExportAttendanceCsv}
                        disabled={tab !== 'logs' && !logs.length}
                        title={tUI('Export Attendance CSV')}
                    >
                        <Download size={16} strokeWidth={1.9} />
                        <span>{tUI('Export')}</span>
                    </button>
                    {kioskUrl && (
                        <button
                            type="button"
                            className="button button-outline"
                            onClick={() => setKioskQrOpen(true)}
                            title={tUI('Public Attendance Scan Page (No Login)')}
                        >
                            <QrCode size={16} strokeWidth={1.9} />
                            <span>{tUI('Kiosk QR')}</span>
                        </button>
                    )}
                    <button
                        type="button"
                        className={`button ${tab === 'location' ? 'button-primary' : 'button-outline'} staff-head-location-btn`}
                        onClick={() => setTab(prev => (prev === 'location' ? 'logs' : 'location'))}
                        title={tUI('Location Settings')}
                    >
                        <MapPin size={16} strokeWidth={1.9} />
                        <span>{tUI('Settings')}</span>
                        {locationSettings?.required && (
                            <span
                                className={`staff-gps-dot ${locationSettings.configured ? 'is-ok' : 'is-warn'}`}
                                aria-label={tUI(locationSettings.configured ? 'GPS Required' : 'GPS Not Set')}
                            />
                        )}
                    </button>
                    <button
                        type="button"
                        className="button button-outline"
                        onClick={() => { loadMembers(); if (tab === 'logs') loadAttendance(); }}
                        aria-label={tUI('Refresh')}
                        title={tUI('Refresh')}
                    >
                        <RefreshCw size={16} strokeWidth={1.9} />
                    </button>
                    <button type="button" className="button button-primary" onClick={() => { setEditingMember(null); setModalOpen(true); }}>
                        <Plus size={17} strokeWidth={2.1} />
                        <span>{tUI('Add Staff')}</span>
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

            <div className="staff-tabs-row">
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
                </div>
                {tab === 'location' && (
                    <button
                        type="button"
                        className="button button-outline button-small"
                        onClick={() => setTab('logs')}
                    >
                        <ArrowLeft size={14} strokeWidth={2} />
                        {tUI('Back to Attendance')}
                    </button>
                )}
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
                    <div className="att-filter-bar">
                        <div className="att-filter-primary">
                            <div className="search-wrap att-filter-search">
                                <Search className="search-icon" size={16} strokeWidth={1.9} />
                                <input
                                    type="search"
                                    value={logSearch}
                                    onChange={e => { setLogSearch(e.target.value); setPage(1); }}
                                    placeholder={tUI('Search staff name or ID...')}
                                    aria-label={tUI('Search staff name or ID...')}
                                />
                            </div>

                            <div className="att-date-presets" role="group" aria-label={tUI('Date range presets')}>
                                {[
                                    { key: 'today', label: 'Today' },
                                    { key: 'week', label: 'This Week' },
                                    { key: 'month', label: 'This Month' },
                                    { key: 'custom', label: 'Custom' }
                                ].map(item => (
                                    <button
                                        key={item.key}
                                        type="button"
                                        className={`att-preset-btn${activeDatePreset === item.key ? ' is-active' : ''}`}
                                        onClick={() => applyDatePreset(item.key)}
                                    >
                                        {tUI(item.label)}
                                    </button>
                                ))}
                            </div>

                            <button
                                type="button"
                                className={`button button-outline att-filter-toggle${filtersExpanded || secondaryFilterCount > 0 ? ' is-active' : ''}`}
                                onClick={() => setFiltersExpanded(prev => !prev)}
                                aria-expanded={filtersExpanded}
                                aria-controls="attendance-secondary-filters"
                            >
                                <SlidersHorizontal size={15} strokeWidth={1.9} />
                                <span>
                                    {tUI('Filters')}
                                    {secondaryFilterCount > 0 ? ` (${secondaryFilterCount})` : ''}
                                </span>
                            </button>

                            <button
                                type="button"
                                className="button button-outline att-reset-btn"
                                onClick={resetAllAttendanceFilters}
                                disabled={!hasAnyAttendanceFilter}
                            >
                                <RotateCcw size={14} strokeWidth={1.9} />
                                <span>{tUI('Reset')}</span>
                            </button>
                        </div>

                        {activeDatePreset === 'custom' && (
                            <div className="att-custom-dates">
                                <label className="att-inline-field">
                                    <span>{tUI('From')}</span>
                                    <input
                                        type="date"
                                        className="text-field"
                                        value={fromDate}
                                        max={toDate || undefined}
                                        onChange={e => { setFromDate(e.target.value); setPage(1); }}
                                    />
                                </label>
                                <label className="att-inline-field">
                                    <span>{tUI('To')}</span>
                                    <input
                                        type="date"
                                        className="text-field"
                                        value={toDate}
                                        min={fromDate || undefined}
                                        onChange={e => { setToDate(e.target.value); setPage(1); }}
                                    />
                                </label>
                            </div>
                        )}

                        {filtersExpanded && (
                            <div id="attendance-secondary-filters" className="att-filter-secondary">
                                <label className="att-inline-field">
                                    <span>{tUI('Staff')}</span>
                                    <select className="text-field" value={logStaffId} onChange={e => { setLogStaffId(e.target.value); setPage(1); }}>
                                        <option value="">{tUI('All Staff')}</option>
                                        {members.map(m => (
                                            <option key={m.id} value={m.id}>{m.fullName} ({m.employeeCode})</option>
                                        ))}
                                    </select>
                                </label>
                                <label className="att-inline-field">
                                    <span>{tUI('Action')}</span>
                                    <select className="text-field" value={logAction} onChange={e => { setLogAction(e.target.value); setPage(1); }}>
                                        <option value="">{tUI('All')}</option>
                                        <option value="check_in">{tUI('Check In')}</option>
                                        <option value="check_out">{tUI('Check Out')}</option>
                                    </select>
                                </label>
                                <label className="att-inline-field">
                                    <span>{tUI('Status')}</span>
                                    <select className="text-field" value={logStatus} onChange={e => { setLogStatus(e.target.value); setPage(1); }}>
                                        <option value="">{tUI('All')}</option>
                                        <option value="on_time">{tUI('On Time')}</option>
                                        <option value="late">{tUI('Late')}</option>
                                        <option value="early_leave">{tUI('Early Leave')}</option>
                                        <option value="completed">{tUI('Completed')}</option>
                                    </select>
                                </label>
                                <label className="att-inline-field">
                                    <span>{tUI('Method')}</span>
                                    <select className="text-field" value={logMethod} onChange={e => { setLogMethod(e.target.value); setPage(1); }}>
                                        <option value="">{tUI('All')}</option>
                                        <option value="camera">{tUI('Camera Scan')}</option>
                                        <option value="upload">{tUI('QR Upload')}</option>
                                        <option value="manual">{tUI('Manual')}</option>
                                    </select>
                                </label>
                                <label className="att-inline-field att-inline-rows">
                                    <span>{tUI('Rows')}</span>
                                    <select className="text-field" value={perPage} onChange={e => { setPerPage(Number(e.target.value)); setPage(1); }}>
                                        {STAFF_PAGE_SIZES.map(size => (
                                            <option key={size} value={size}>{size}</option>
                                        ))}
                                    </select>
                                </label>
                            </div>
                        )}

                        {activeFilterChips.length > 0 && (
                            <div className="att-active-chips" aria-label={tUI('Active filters')}>
                                {activeFilterChips.map(chip => (
                                    <span key={chip.key} className="att-chip">
                                        <span>
                                            <strong>{tUI(chip.label)}:</strong>{' '}
                                            {chip.translateValue ? tUI(chip.value) : chip.value}
                                        </span>
                                        <button
                                            type="button"
                                            className="att-chip-remove"
                                            onClick={() => removeFilterChip(chip.key)}
                                            aria-label={`${tUI('Remove')} ${tUI(chip.label)}`}
                                        >
                                            <X size={12} strokeWidth={2.4} />
                                        </button>
                                    </span>
                                ))}
                                <button
                                    type="button"
                                    className="att-clear-all-link"
                                    onClick={resetAllAttendanceFilters}
                                >
                                    {tUI('Clear all')}
                                </button>
                            </div>
                        )}
                    </div>

                    <div className="table-card att-table-card">
                        <div className="table-scroll">
                            <table className="data-table att-data-table">
                                <thead>
                                    <tr>
                                        <th>{tUI('DATE')}</th>
                                        <th className="att-col-num">{tUI('TIME')}</th>
                                        <th>{tUI('STAFF')}</th>
                                        <th>{tUI('ACTION')}</th>
                                        <th>{tUI('STATUS')}</th>
                                        <th className="att-col-num">{tUI('DISTANCE')}</th>
                                        <th>{tUI('METHOD')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {processedLogs.map(log => {
                                        const meta = attendanceStatusMeta(log.status);
                                        return (
                                            <tr key={log.id} className={log.isDuplicate ? 'is-duplicate-scan' : undefined}>
                                                <td className="att-cell-date">{log.attendanceDate}</td>
                                                <td className="att-col-num att-cell-time">
                                                    <strong>{log.scannedAtLocal || '—'}</strong>
                                                </td>
                                                <td>
                                                    <div className={`saas-shop-cell${log.isDuplicate ? ' att-dup-staff' : ''}`}>
                                                        <strong>{log.staffName || '—'}</strong>
                                                        <small>
                                                            {log.employeeCode}{log.roleTitle ? ` · ${log.roleTitle}` : ''}
                                                            {log.isDuplicate && (
                                                                <span className="att-dup-note">
                                                                    {' · '}{tUI('Repeat scan')}
                                                                    {log.duplicateGapSeconds !== null ? ` (${log.duplicateGapSeconds}s)` : ''}
                                                                </span>
                                                            )}
                                                        </small>
                                                    </div>
                                                </td>
                                                <td>
                                                    <span className={`att-action-text ${log.action === 'check_in' ? 'is-in' : 'is-out'}`}>
                                                        {log.action === 'check_in'
                                                            ? <LogIn size={14} strokeWidth={2} aria-hidden="true" />
                                                            : <LogOut size={14} strokeWidth={2} aria-hidden="true" />}
                                                        {tUI(log.action === 'check_in' ? 'Check In' : 'Check Out')}
                                                    </span>
                                                </td>
                                                <td>
                                                    <span className={`staff-status-badge ${meta.tone}`}>
                                                        {tUI(meta.label)}
                                                        {log.lateMinutes > 0 ? ` (+${log.lateMinutes}m)` : ''}
                                                    </span>
                                                </td>
                                                <td className="att-col-num">
                                                    {log.distanceMeters !== null && log.distanceMeters !== undefined ? (
                                                        <div className="att-dist-cell">
                                                            <strong>{formatDistanceMeters(log.distanceMeters)}</strong>
                                                            {log.accuracyMeters > 0 && <small>±{Math.round(log.accuracyMeters)} m</small>}
                                                        </div>
                                                    ) : (
                                                        <span className="muted-copy">—</span>
                                                    )}
                                                </td>
                                                <td className="att-cell-method">
                                                    {tUI(log.method === 'upload' ? 'QR Upload' : log.method === 'manual' ? 'Manual' : 'Camera Scan')}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                    {logsLoading && (
                                        <tr><td colSpan="7">{tUI('Loading')}...</td></tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                        {!logsLoading && !processedLogs.length && (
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
                            {locationSettings?.required && (
                                <span className={`staff-status-badge ${locationSettings.configured ? 'is-success' : 'is-warning'}`}>
                                    <MapPin size={12} strokeWidth={2.2} aria-hidden="true" />
                                    {locationSettings.configured
                                        ? `${tUI('GPS Required')} · ${formatDistanceMeters(locationSettings.radiusMeters)}`
                                        : tUI('GPS Not Set')}
                                </span>
                            )}
                            <div className="product-qr-image staff-qr-canvas-wrap">
                                <QRCodeCanvas ref={kioskCanvasRef} value={kioskUrl} size={240} level="M" marginSize={4} title="Shop attendance kiosk QR" />
                            </div>
                            <small className="staff-qr-tip">{kioskUrl}</small>
                        </div>
                        <div className="modal-actions staff-qr-actions no-print">
                            <button type="button" className="button button-outline" onClick={copyKioskUrl}>
                                {copied ? <Check size={15} strokeWidth={2} /> : <Copy size={15} strokeWidth={1.9} />}
                                {tUI(copied ? 'Copied' : 'Copy Link')}
                            </button>
                            <a className="button button-outline" href={kioskUrl} target="_blank" rel="noreferrer">
                                <ExternalLink size={15} strokeWidth={1.9} />
                                {tUI('Open Scan Page')}
                            </a>
                            <button type="button" className="button button-primary" onClick={downloadKioskQr}>
                                <Download size={15} strokeWidth={1.9} />
                                {tUI('Download PNG')}
                            </button>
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
