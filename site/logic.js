// Чистая логика календаря: даты, фильтры, подписи, ссылка на бронирование.

export const TYPES = {
  yoga: { short: 'Йога', full: 'Йога', color: '#2456C8', tint: '#DCE7FF' },
  hot: { short: 'Hot yoga', full: 'Hot yoga', color: '#C22F17', tint: '#FFE0D8' },
  pilates: { short: 'Пилатес', full: 'Пилатес', color: '#7A3FB5', tint: '#EEDFFC' },
  reformer: { short: 'Реформер', full: 'Реформер', color: '#A3246B', tint: '#FBDCEC' },
  barre: { short: 'Барр', full: 'Барр', color: '#8A5A00', tint: '#FFEDC2' },
  yin: { short: 'Инь', full: 'Инь, восстановление', color: '#176B60', tint: '#D3F1EA' },
  mums: { short: 'Для мам', full: 'Для беременных и мам', color: '#4F6B1C', tint: '#E6F0C9' },
  other: { short: 'Другое', full: 'Мастер-классы и другое', color: '#555B6E', tint: '#E8E9EE' },
  sauna: { short: 'Сауна', full: 'Сауна', color: '#6B4F3F', tint: '#EEE4DD' },
};
export const DAYS = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'];
export const SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
export const PARTS = ['Утро', 'День', 'Вечер'];

const utc = (day) => new Date(`${day}T00:00:00Z`);
export const addDays = (day, count) => new Date(utc(day).getTime() + count * 864e5).toISOString().slice(0, 10);
export const weekdayOf = (day) => (utc(day).getUTCDay() + 6) % 7;
export const mondayOf = (day) => addDays(day, -weekdayOf(day));
export const dateNumber = (day) => utc(day).getUTCDate();
export const longDate = (day) => `${dateNumber(day)} ${MONTHS[utc(day).getUTCMonth()]}`;

export function weekTitle(monday) {
  const sunday = addDays(monday, 6);
  if (monday.slice(0, 7) === sunday.slice(0, 7)) return `${dateNumber(monday)}–${longDate(sunday)}`;
  const short = (day) => `${dateNumber(day)} ${MONTHS_SHORT[utc(day).getUTCMonth()]}`;
  return `${short(monday)} – ${short(sunday)}`;
}

const clock = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Dublin', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
/** День и минуты в Дублине, даже если телефон в другом часовом поясе. */
export function dublin(instant = Date.now()) {
  const part = Object.fromEntries(clock.formatToParts(new Date(instant)).map((p) => [p.type, p.value]));
  return { day: `${part.year}-${part.month}-${part.day}`, minutes: part.hour * 60 + Number(part.minute) };
}

export const time = (minutes) => `${Math.floor(minutes / 60) % 24}:${String(minutes % 60).padStart(2, '0')}`;
export const partOf = (minutes) => (minutes < 720 ? 0 : minutes < 1020 ? 1 : 2);
export function plural(count, one, few, many) {
  const tens = count % 100, units = count % 10;
  return `${count} ${units === 1 && tens !== 11 ? one : units > 1 && units < 5 && (tens < 12 || tens > 14) ? few : many}`;
}
export const classesCount = (count) => plural(count, 'занятие', 'занятия', 'занятий');

export const emptyFilters = () => ({ studios: [], places: [], types: [] });
export const filterCount = (f) => f.studios.length + f.places.length + f.types.length;

/** Убирает из фильтров то, чего нет в расписании, и локации невыбранных студий. */
export function cleanFilters(filters, schedule) {
  const list = (value) => (Array.isArray(value) ? value : []);
  const studios = list(filters?.studios).filter((key) => schedule.studios[key]);
  const available = placesOf(schedule, studios);
  return {
    studios,
    places: list(filters?.places).filter((place) => available.includes(place)),
    types: list(filters?.types).filter((type) => TYPES[type]),
  };
}

export function placesOf(schedule, studios = []) {
  const seen = new Map();
  for (const item of schedule.classes) if (!studios.length || studios.includes(item.studio)) seen.set(item.place, item.studio);
  return [...seen].sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0])).map(([place]) => place);
}

/** Сауна видна, только если её выбрали. Начавшиеся занятия не показываются. */
export function visible(schedule, filters, now = dublin()) {
  return schedule.classes.filter((item) =>
    (filters.types.length ? filters.types.includes(item.type) : item.type !== 'sauna') &&
    (!filters.studios.length || filters.studios.includes(item.studio)) &&
    (!filters.places.length || filters.places.includes(item.place)) &&
    (item.day > now.day || (item.day === now.day && item.at > now.minutes)));
}

export function bookingUrl(item, studio) {
  const params = new URLSearchParams({
    'item[mbo_id]': item.id,
    'item[mbo_location_id]': item.placeId,
    'item[name]': item.name,
    'item[type]': item.kind ?? 'Class',
  });
  if (item.group) params.set('item[class_schedule_id]', item.group);
  return `https://cart.mindbodyonline.com/sites/${studio.site}/cart/add_booking?${params}`;
}

/** Что можно сделать с занятием: book, waitlist, later, full или cancelled. */
export function bookingState(item, now = Date.now()) {
  if (item.cancelled) return 'cancelled';
  if (item.opens && Date.parse(item.opens) > now) return 'later';
  if (item.free > 0) return 'book';
  return item.waitlist ? 'waitlist' : 'full';
}

export function spots(item, state) {
  if (state === 'cancelled') return 'Занятие отменено';
  if (state === 'later') return `Запись откроется ${longDate(dublin(item.opens).day)}`;
  if (state === 'book') return item.of ? `Свободно ${item.free} из ${item.of}` : `Свободно ${item.free}`;
  return state === 'waitlist' ? 'Мест нет, открыт лист ожидания' : 'Мест нет';
}

/** Короткая пометка в списке: только когда она что-то меняет. */
export function note(item, state) {
  if (state === 'cancelled') return 'Отменено';
  if (state === 'waitlist') return 'Лист ожидания';
  if (state === 'full') return 'Мест нет';
  return state === 'book' && item.free <= 5 ? `Осталось ${item.free}` : '';
}

export function updatedLabel(iso, now = Date.now()) {
  if (!iso) return 'давно';
  const then = dublin(iso), today = dublin(now);
  return then.day === today.day ? `сегодня в ${time(then.minutes)}` : `${longDate(then.day)} в ${time(then.minutes)}`;
}

const STALE = 2 * 36e5;
export const staleStudios = (schedule, now = Date.now()) =>
  Object.values(schedule.studios).filter((studio) => !studio.updated || now - Date.parse(studio.updated) > STALE);
