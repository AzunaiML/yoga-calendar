// Чистая логика календаря: даты, фильтры, подписи, ссылка на бронирование.

// text и tint красят пилюлю с названием, dot — точку в фильтре.
export const TYPES = {
  yoga: { short: 'Yoga', full: 'Yoga', text: '#2B4C9B', tint: '#DFE8FF', dot: '#7FA2F5' },
  hot: { short: 'Hot yoga', full: 'Hot yoga', text: '#96371F', tint: '#FFE1D7', dot: '#F58B6C' },
  pilates: { short: 'Pilates', full: 'Pilates', text: '#5E3A97', tint: '#ECE2FD', dot: '#AF86EC' },
  reformer: { short: 'Reformer', full: 'Reformer', text: '#8A2A5C', tint: '#FCDFEC', dot: '#EC7FB3' },
  barre: { short: 'Barre', full: 'Barre', text: '#725000', tint: '#FFECC4', dot: '#F2B63C' },
  yin: { short: 'Yin', full: 'Yin & restorative', text: '#1E5F53', tint: '#D7F1EA', dot: '#5DC2A8' },
  mums: { short: 'Mums', full: 'Pregnancy & mums', text: '#4A5F18', tint: '#E8F1CF', dot: '#A5C254' },
  other: { short: 'Other', full: 'Workshops & other', text: '#4C5365', tint: '#E9EBF1', dot: '#A3A9BA' },
  sauna: { short: 'Sauna', full: 'Sauna', text: '#6B4A38', tint: '#F2E7DF', dot: '#BF9780' },
};
/** Цвет пилюли «студия, локация». Новая локация до добавления сюда будет серой. */
export const PLACES = {
  Camden: { text: '#96371F', tint: '#FFE1D7' },
  Ranelagh: { text: '#2B4C9B', tint: '#DFE8FF' },
  Rathmines: { text: '#5E3A97', tint: '#ECE2FD' },
  Charlemont: { text: '#8A2A5C', tint: '#FCDFEC' },
  "Harold's Cross": { text: '#1E5F53', tint: '#D7F1EA' },
};
const OTHER_PLACE = { text: '#565069', tint: '#EFEDF5' };
export const placeColor = (place) => (Object.hasOwn(PLACES, place) ? PLACES[place] : OTHER_PLACE);
export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const SHORT = DAYS.map((day) => day.slice(0, 3));
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const PARTS = ['Morning', 'Afternoon', 'Evening'];

const utc = (day) => new Date(`${day}T00:00:00Z`);
export const addDays = (day, count) => new Date(utc(day).getTime() + count * 864e5).toISOString().slice(0, 10);
export const weekdayOf = (day) => (utc(day).getUTCDay() + 6) % 7;
export const mondayOf = (day) => addDays(day, -weekdayOf(day));
export const dateNumber = (day) => utc(day).getUTCDate();
export const longDate = (day) => `${dateNumber(day)} ${MONTHS[utc(day).getUTCMonth()]}`;

export function weekTitle(monday) {
  const sunday = addDays(monday, 6);
  if (monday.slice(0, 7) === sunday.slice(0, 7)) return `${dateNumber(monday)}–${longDate(sunday)}`;
  const short = (day) => `${dateNumber(day)} ${MONTHS[utc(day).getUTCMonth()].slice(0, 3)}`;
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
/** Подпись в пилюле: «Студия, локация». */
export const where = (item, studio) => [studio.name, item.place].filter(Boolean).join(', ');

export const classesCount = (count) => `${count} ${count === 1 ? 'class' : 'classes'}`;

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
  if (state === 'cancelled') return 'Class cancelled';
  if (state === 'later') return `Booking opens ${longDate(dublin(item.opens).day)}`;
  if (state === 'book') return item.of ? `${item.free} of ${item.of} spots left` : spotsLeft(item.free);
  return state === 'waitlist' ? 'Class full, waitlist open' : 'Class full';
}
const spotsLeft = (count) => `${count} ${count === 1 ? 'spot' : 'spots'} left`;

/** Короткая пометка в списке: только когда она что-то меняет. */
export function note(item, state) {
  if (state === 'cancelled') return 'Cancelled';
  if (state === 'waitlist') return 'Waitlist';
  if (state === 'full') return 'Full';
  return state === 'book' && item.free <= 5 ? spotsLeft(item.free) : '';
}

export function updatedLabel(iso, now = Date.now()) {
  if (!iso) return 'a while ago';
  const then = dublin(iso), today = dublin(now);
  return `${then.day === today.day ? 'today' : longDate(then.day)} at ${time(then.minutes)}`;
}

const STALE = 2 * 36e5;
export const staleStudios = (schedule, now = Date.now()) =>
  Object.values(schedule.studios).filter((studio) => !studio.updated || now - Date.parse(studio.updated) > STALE);
