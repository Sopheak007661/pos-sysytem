import React, { useRef, useState } from 'react';
import { Download, Printer, RefreshCw, X } from 'lucide-react';
import { QRCodeCanvas } from 'qrcode.react';
import StaffAvatar from './StaffAvatar';
import { createStaffQrValue } from '../utils/staffAttendanceUtils';

export default function StaffQrModal({ member, shopName = '', tUI, onRotateQr, onClose }) {
    const canvasRef = useRef(null);
    const [rotating, setRotating] = useState(false);
    if (!member) return null;

    const qrValue = createStaffQrValue(member.qrToken);

    function handleDownload() {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const link = document.createElement('a');
        link.download = `staff-${member.employeeCode || member.id}-qr.png`;
        link.href = canvas.toDataURL('image/png');
        link.click();
    }

    async function handleRotate() {
        if (!onRotateQr) return;
        setRotating(true);
        try {
            await onRotateQr(member);
        } finally {
            setRotating(false);
        }
    }

    return (
        <div className="modal-backdrop qr-modal-backdrop qr-print-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
            <section className="modal-card qr-modal-card staff-qr-modal" role="dialog" aria-modal="true" aria-labelledby="staff-qr-modal-title">
                <div className="modal-heading no-print">
                    <div>
                        <span className="eyebrow">{tUI('STAFF ATTENDANCE QR')}</span>
                        <h2 id="staff-qr-modal-title">{member.fullName}</h2>
                    </div>
                    <button type="button" className="icon-button" onClick={onClose} aria-label={tUI('Close')}>
                        <X size={18} strokeWidth={1.85} />
                    </button>
                </div>

                <div className="staff-qr-badge-card">
                    <p className="staff-qr-shop">{shopName}</p>
                    <StaffAvatar name={member.fullName} photoUrl={member.photoUrl} size={64} className="staff-qr-avatar" />
                    <h3 className="staff-qr-name">{member.fullName}</h3>
                    <p className="staff-qr-role">{member.roleTitle || tUI('Staff')} · {member.employeeCode}</p>
                    <div className="product-qr-image staff-qr-canvas-wrap">
                        <QRCodeCanvas
                            ref={canvasRef}
                            value={qrValue}
                            size={240}
                            level="M"
                            marginSize={4}
                            title={`${member.fullName} attendance QR code`}
                        />
                    </div>
                    <p className="staff-qr-shift">
                        {tUI('Shift')}: {member.scheduleStart || '08:00'} – {member.scheduleEnd || '17:00'}
                    </p>
                    <small className="staff-qr-tip">
                        {tUI('Save or print this personal QR code to scan or upload at the shop attendance page.')}
                    </small>
                </div>

                <div className="modal-actions staff-qr-actions no-print">
                    {onRotateQr && (
                        <button type="button" className="button button-outline" onClick={handleRotate} disabled={rotating}>
                            <RefreshCw size={16} strokeWidth={1.9} />
                            {tUI(rotating ? 'Updating...' : 'Reset QR')}
                        </button>
                    )}
                    <button type="button" className="button button-utility" onClick={() => window.print()}>
                        <Printer size={16} strokeWidth={1.9} />
                        {tUI('Print')}
                    </button>
                    <button type="button" className="button button-primary" onClick={handleDownload}>
                        <Download size={16} strokeWidth={1.9} />
                        {tUI('Download PNG')}
                    </button>
                </div>
            </section>
        </div>
    );
}
