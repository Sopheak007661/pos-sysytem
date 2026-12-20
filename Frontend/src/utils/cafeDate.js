const CAFE_TIME_ZONE = import.meta.env.VITE_CAFE_TIMEZONE || 'Asia/Bangkok';
const dateFormatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: CAFE_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
});

export function cafeDate(value = new Date()) {
    const parts = dateFormatter.formatToParts(value);
    const dateParts = Object.fromEntries(parts.map(part => [part.type, part.value]));

    return `${dateParts.year}-${dateParts.month}-${dateParts.day}`;
}
