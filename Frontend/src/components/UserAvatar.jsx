import React, { useEffect, useState } from 'react';
import { assetUrl } from '../services/api';

export default function UserAvatar({ user, className = '' }) {
    const imageUrl = assetUrl(user?.profileImage);
    const [imageFailed, setImageFailed] = useState(false);
    const initials = (user?.name || '')
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map(part => part[0])
        .join('')
        .toUpperCase();

    useEffect(() => setImageFailed(false), [imageUrl]);

    return <span className={`avatar ${className}`.trim()} role="img" aria-label={user?.name || initials}>
        {initials}
        {imageUrl && !imageFailed && <img className="avatar-photo" src={imageUrl} alt="" onError={() => setImageFailed(true)} />}
    </span>;
}
