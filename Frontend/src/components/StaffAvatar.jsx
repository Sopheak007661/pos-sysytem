import React, { useEffect, useState } from 'react';
import { assetUrl } from '../services/api';
import { staffInitials } from '../utils/staffAttendanceUtils';

const AVATAR_TONES = ['is-emerald', 'is-blue', 'is-amber', 'is-violet', 'is-rose', 'is-teal'];

function pickTone(name) {
    const text = String(name || '');
    let hash = 0;
    for (let i = 0; i < text.length; i += 1) {
        hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
    }
    return AVATAR_TONES[hash % AVATAR_TONES.length];
}

export default function StaffAvatar({ name = '', photoUrl = '', size = 38, className = '' }) {
    const [failed, setFailed] = useState(false);
    const resolvedSrc = photoUrl && !failed
        ? (/^(data:|blob:|https?:\/\/)/i.test(photoUrl) ? photoUrl : assetUrl(photoUrl))
        : '';

    useEffect(() => {
        setFailed(false);
    }, [photoUrl]);

    const sizeClass = size >= 72 ? 'is-xl' : size >= 52 ? 'is-lg' : size <= 30 ? 'is-sm' : 'is-md';

    if (resolvedSrc) {
        return (
            <img
                src={resolvedSrc}
                alt={name || 'Staff profile'}
                className={`staff-avatar ${sizeClass} ${className}`.trim()}
                onError={() => setFailed(true)}
            />
        );
    }

    return (
        <span
            className={`staff-avatar staff-avatar-fallback ${sizeClass} ${pickTone(name)} ${className}`.trim()}
            aria-hidden="true"
        >
            {staffInitials(name)}
        </span>
    );
}
