import {
  DAYS, PARTS, SHORT, TYPES, addDays, bookingState, bookingUrl, classesCount, cleanFilters, dateNumber, dublin,
  emptyFilters, filterCount, longDate, mondayOf, note, partOf, placesOf, spots, staleStudios, time, updatedLabel,
  visible, weekdayOf, weekTitle, whereAndWho,
} from './logic.js';

const SOURCE = 'data/schedule.json';
const STORE = 'filters';
const REFRESH = 5 * 60_000;
const $ = (id) => document.getElementById(id);

let schedule = null;
let loadedAt = 0;
let day = '';
let filters = emptyFilters();

/** Создаёт элемент. Текст всегда попадает на страницу как текст, не как разметка. */
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === false) continue;
    if (key === 'style') for (const [name, v] of Object.entries(value)) node.style.setProperty(name, v);
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.filter((child) => child !== undefined && child !== ''));
  return node;
}

const readStore = () => { try { return JSON.parse(localStorage.getItem(STORE)); } catch { return null; } };
const writeStore = () => { try { localStorage.setItem(STORE, JSON.stringify(filters)); } catch { /* приватный режим */ } };

async function load() {
  try {
    const response = await fetch(SOURCE, { cache: 'no-cache' });
    if (!response.ok) throw new Error(response.status);
    const first = !schedule;
    schedule = await response.json();
    loadedAt = Date.now();
    filters = cleanFilters(readStore() ?? filters, schedule);
    const now = dublin();
    // Первый показ или наступил новый день: открываем ближайший день, где ещё есть занятия.
    if (!day || day < now.day) day = visible(schedule, filters, now)[0]?.day ?? now.day;
    if (day > schedule.to) day = schedule.to;
    render();
    if (first) revealQuick();
  } catch {
    if (schedule) return; // остаётся то, что уже на экране
    $('day-title').textContent = 'Couldn’t load the schedule';
    $('list').replaceChildren(el('div', { class: 'empty' }, 'Check your connection and try again. ', el('button', { type: 'button', onclick: load }, 'Try again')));
  }
}

/** Прокручивает ряд быстрых фильтров к первому выбранному, если его не видно. */
function revealQuick() {
  const row = $('quick');
  const chosen = row.querySelector('[aria-pressed="true"]');
  if (!chosen) return;
  const left = chosen.offsetLeft - row.offsetLeft;
  if (left < row.scrollLeft || left + chosen.offsetWidth > row.scrollLeft + row.clientWidth) row.scrollLeft = left - 16;
}

function toggle(key, value) {
  const list = filters[key];
  filters = cleanFilters({ ...filters, [key]: list.includes(value) ? list.filter((x) => x !== value) : [...list, value] }, schedule);
  writeStore();
  render();
}

function chip(key, value, label, type) {
  return el('button', { type: 'button', style: type && { '--tint': type.tint, '--text': type.text }, 'data-key': `${key}:${value}`, 'aria-pressed': String(filters[key].includes(value)), onclick: () => toggle(key, value) },
    type ? el('span', { class: 'dot', style: { '--dot': type.dot } }) : '', label);
}

/** Меняет содержимое, сохраняя фокус на той же кнопке и прокрутку. */
function fill(container, nodes) {
  const focused = container.contains(document.activeElement) ? document.activeElement.dataset.key : null;
  const left = container.scrollLeft;
  container.replaceChildren(...nodes);
  container.scrollLeft = left;
  if (focused) [...container.querySelectorAll('[data-key]')].find((node) => node.dataset.key === focused)?.focus({ preventScroll: true });
}

function row(item) {
  const type = TYPES[item.type];
  const state = bookingState(item);
  const mark = note(item, state);
  return el('button', { type: 'button', class: state === 'cancelled' ? 'class off' : 'class', 'data-key': `class:${item.studio}${item.id}`, onclick: () => openCard(item) },
    el('span', { class: 'when' }, el('b', {}, time(item.at)), `${item.len} min`),
    el('span', { class: 'what' },
      el('b', { class: 'pill', style: { '--tint': type.tint, '--text': type.text } }, item.name),
      el('span', {}, whereAndWho(item, schedule.studios[item.studio])),
      mark ? el('span', { class: 'few' }, mark) : ''));
}

function render() {
  const now = dublin();
  const shown = visible(schedule, filters, now);
  const monday = mondayOf(day);
  const today = shown.filter((item) => item.day === day);
  const withClasses = new Set(shown.map((item) => item.day));

  $('week').textContent = weekTitle(monday);
  $('prev').disabled = monday <= mondayOf(now.day);
  $('next').disabled = addDays(monday, 7) > schedule.to;
  const count = filterCount(filters);
  $('badge').hidden = !count;
  $('badge').textContent = count;
  $('open-filters').setAttribute('aria-label', count ? `Filters, ${count} selected` : 'Filters');

  fill($('days'), SHORT.map((label, index) => {
    const date = addDays(monday, index);
    return el('button', {
      type: 'button', 'data-key': date, disabled: date < now.day, 'aria-pressed': String(date === day),
      'aria-label': `${DAYS[index]} ${longDate(date)}${date === now.day ? ', today' : ''}`,
      class: [withClasses.has(date) ? '' : 'none', date === now.day ? 'today' : ''].join(' ').trim() || undefined,
      onclick: () => go(date),
    }, label, el('b', {}, String(dateNumber(date))));
  }));

  fill($('quick'), Object.entries(TYPES).map(([key, type]) => chip('types', key, type.short, type)));
  fill($('studios'), Object.entries(schedule.studios).map(([key, studio]) => chip('studios', key, studio.name)));
  fill($('places'), placesOf(schedule, filters.studios).map((place) => chip('places', place, place)));
  fill($('types'), Object.entries(TYPES).map(([key, type]) => chip('types', key, type.full, type)));
  const inWeek = shown.filter((item) => mondayOf(item.day) === monday).length;
  $('apply').textContent = inWeek ? `Show ${classesCount(inWeek)}` : 'None this week';

  const name = day === now.day ? 'Today' : day === addDays(now.day, 1) ? 'Tomorrow' : DAYS[weekdayOf(day)];
  $('day-title').textContent = `${name}, ${today.length ? classesCount(today.length) : 'no classes'}`;
  fill($('list'), today.length
    ? PARTS.flatMap((title, index) => {
      const items = today.filter((item) => partOf(item.at) === index);
      return items.length ? [el('section', {}, el('h3', { class: 'part' }, title), ...items.map(row))] : [];
    })
    : [emptyDay(shown, count, now)]);

  const stale = staleStudios(schedule);
  $('notice').hidden = !stale.length;
  $('notice').textContent = stale.map((studio) => `${studio.name} was last updated ${updatedLabel(studio.updated)}.`).join(' ') + ' Check the time on the booking page.';
  $('updated').textContent = `Updated ${updatedLabel(schedule.generated)}`;
}

function emptyDay(shown, count, now) {
  const next = shown.find((item) => item.day > day);
  return el('div', { class: 'empty' },
    el('p', {}, count ? 'No classes match your filters.' : day === now.day ? 'All of today’s classes have already started.' : 'Nothing is scheduled for this day.'),
    next ? el('button', { type: 'button', onclick: () => go(next.day) }, `Next class: ${longDate(next.day)}, ${time(next.at)}`) : '',
    !next && count ? el('button', { type: 'button', onclick: reset }, 'Clear filters') : '');
}

function go(date) {
  const today = dublin().day;
  day = date < today ? today : date > schedule.to ? schedule.to : date;
  render();
  scrollTo({ top: 0 });
}

function reset() {
  filters = emptyFilters();
  writeStore();
  render();
  $('quick').scrollLeft = 0;
}

function openCard(item) {
  const type = TYPES[item.type];
  const studio = schedule.studios[item.studio];
  const state = bookingState(item);
  const about = schedule.about[`${item.studio}|${item.name}`];
  const close = $('filters').querySelector('[data-close]').cloneNode(true);
  close.setAttribute('aria-label', 'Close class details');
  const action = { book: 'Book class', waitlist: 'Join waitlist' }[state];
  const card = $('card');
  card.style.setProperty('--tint', type.tint);
  card.style.setProperty('--text', type.text);
  card.style.setProperty('--dot', type.dot);
  card.replaceChildren(
    el('div', { class: 'card-head' },
      el('div', {}, el('span', { class: 'card-type' }, el('span', { class: 'dot' }), type.full), close),
      el('h2', { id: 'card-name', class: 'pill', tabindex: '-1', autofocus: true }, item.name)),
    el('div', { class: 'facts' },
      el('div', {}, el('b', { class: 'time' }, `${time(item.at)}–${time(item.at + item.len)}`), el('span', {}, `${DAYS[weekdayOf(item.day)]} ${longDate(item.day)}, ${item.len} min`)),
      el('div', {}, el('b', {}, studio.name), el('span', {}, item.place)),
      item.who ? el('div', {}, el('b', {}, item.who), el('span', {}, 'Teacher')) : '',
      about ? el('p', {}, about) : ''),
    el('div', { class: 'book' },
      el('b', {}, spots(item, state)),
      action ? el('a', { class: 'main', href: bookingUrl(item, studio), target: '_blank', rel: 'noopener' }, action) : '',
      action ? el('small', {}, 'Opens Mindbody, where you’ll need to log in') : ''));
  card.showModal();
  card.scrollTop = 0;
}

for (const dialog of document.querySelectorAll('dialog')) {
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog || event.target.closest('[data-close]')) dialog.close();
  });
}
$('open-filters').addEventListener('click', () => { if (schedule) { $('filters').showModal(); $('filters').scrollTop = 0; } });
$('filters').addEventListener('close', revealQuick);
$('reset').addEventListener('click', reset);
$('prev').addEventListener('click', () => go(addDays(day, -7)));
$('next').addEventListener('click', () => go(addDays(mondayOf(day), 7)));

const head = document.querySelector('.top');
new ResizeObserver(() => document.documentElement.style.setProperty('--head', `${head.offsetHeight}px`)).observe(head);

const refresh = () => { if (document.visibilityState === 'visible' && Date.now() - loadedAt > REFRESH) load(); };
document.addEventListener('visibilitychange', refresh);
addEventListener('pageshow', refresh);
setInterval(refresh, 60_000);

load();
