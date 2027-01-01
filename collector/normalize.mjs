// Приводит занятия обеих студий к одному виду.
import { decodeId } from './mindbody.mjs';

const ZONE = 'Europe/Dublin';
const clock = new Intl.DateTimeFormat('en-CA', {
  timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

/** Дата и минуты от полуночи по дублинскому времени. */
export function dublin(instant) {
  const part = Object.fromEntries(clock.formatToParts(new Date(instant)).map((p) => [p.type, p.value]));
  return { day: `${part.year}-${part.month}-${part.day}`, minutes: part.hour * 60 + Number(part.minute) };
}

// Порядок важен: первое совпадение побеждает.
const TYPES = [
  ['sauna', /^sauna/i],
  ['mums', /prenatal|postnatal|pregnan|\bmum|\bbaby/i],
  ['other', /workshop|course|training|masterclass|retreat/i],
  ['reformer', /reformer/i],
  ['barre', /barre/i],
  ['pilates', /pilates/i],
  ['yin', /\byin\b|restor|nidra|breathwork|meditation|sound\s?bath/i],
  ['hot', /\bhot\b|heated|\bwarm\b/i],
];

export function classify(name, kind = 'Class') {
  const match = TYPES.find(([, pattern]) => pattern.test(name));
  if (match) return match[0];
  return kind === 'Enrollment' ? 'other' : 'yoga';
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', ndash: '–', mdash: '—', hellip: '…' };

/** HTML из Mindbody → обычный текст с абзацами, обрезанный по концу предложения. */
export function plainText(html, limit = 420) {
  const text = String(html ?? '')
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/\s+/g, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(x?)([0-9a-f]+);/gi, (_, hex, code) => String.fromCodePoint(parseInt(code, hex ? 16 : 10)))
    .replace(/&([a-z]+);/gi, (whole, name) => ENTITIES[name.toLowerCase()] ?? whole)
    .split('\n').map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
  if (text.length <= limit) return text;
  const cut = text.slice(0, limit);
  const end = Math.max(...[...cut.matchAll(/[.!?](?=\s)/g)].map((match) => match.index + 1), 0);
  return end > limit / 3 ? cut.slice(0, end) : `${cut.slice(0, cut.search(/\s\S*$/))}…`;
}

export const tidy = (text) => plainText(text, Infinity).replace(/\n/g, ' ').replace(/\s*\((camden|ranelagh|rathmines|charlemont|harold['’]s cross)\)$/i, '');

/** Сырое занятие Mindbody → запись календаря. */
export function normalize(raw, studio) {
  const { day, minutes } = dublin(raw.startDateTime);
  const name = tidy(raw.name);
  const free = Math.min(raw.availableOnlineBookings ?? 0, (raw.capacity ?? 0) - (raw.numberRegistered ?? 0));
  return {
    id: decodeId(raw.id),
    group: raw.classGroupId ? decodeId(raw.classGroupId) : undefined,
    kind: raw.type === 'Enrollment' ? 'Enrollment' : undefined,
    studio: studio.key,
    place: studio.place(raw.location),
    placeId: decodeId(raw.location.id),
    day,
    at: minutes,
    len: raw.duration || Math.round((Date.parse(raw.endDateTime) - Date.parse(raw.startDateTime)) / 60000),
    name,
    type: classify(name, raw.type),
    who: raw.staff.map((person) => tidy(person.displayLabel)).filter(Boolean).join(', ') || undefined,
    free: Math.max(0, free),
    of: raw.capacity || undefined,
    cancelled: raw.cancelled || undefined,
    waitlist: raw.waitlistable || undefined,
    opens: raw.bookingWindowStart || undefined,
  };
}
