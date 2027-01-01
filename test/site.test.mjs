import test from 'node:test';
import assert from 'node:assert/strict';
import * as site from '../site/logic.js';
import { classify } from '../collector/normalize.mjs';

const item = (over = {}) => ({ id: 1, studio: 'yd', place: 'Ranelagh', placeId: 3, day: '2027-01-05', at: 600, len: 60, name: 'Flow', type: 'yoga', free: 9, of: 20, ...over });
const schedule = {
  studios: { yd: { name: 'Yoga Dublin', site: 136128, updated: '2027-01-05T09:00:00Z' }, yh: { name: 'YogaHub', site: 2487, updated: '2027-01-05T06:00:00Z' } },
  classes: [item(), item({ id: 2, studio: 'yh', place: 'Camden', type: 'barre' }), item({ id: 3, studio: 'yh', place: 'Camden', type: 'sauna' })],
};
const ids = (filters, now = { day: '2027-01-05', minutes: 0 }) => site.visible(schedule, { ...site.emptyFilters(), ...filters }, now).map((c) => c.id);

test('недели и даты', () => {
  assert.equal(site.mondayOf('2027-01-10'), '2027-01-04');
  assert.equal(site.weekTitle('2027-01-04'), '4–10 января');
  assert.equal(site.weekTitle('2026-12-28'), '28 дек – 3 янв');
  assert.equal(site.addDays('2027-03-27', 7), '2027-04-03');
  assert.equal(site.time(435), '7:15');
});

test('сегодня считается по Дублину', () => {
  assert.deepEqual(site.dublin(Date.parse('2027-07-01T23:30:00Z')), { day: '2027-07-02', minutes: 30 });
});

test('склонение', () => {
  assert.deepEqual([1, 3, 11, 21, 25, 112].map(site.classesCount), ['1 занятие', '3 занятия', '11 занятий', '21 занятие', '25 занятий', '112 занятий']);
});

test('фильтры складываются, сауна скрыта, пока её не выбрали', () => {
  assert.deepEqual(ids({}), [1, 2]);
  assert.deepEqual(ids({ types: ['sauna'] }), [3]);
  assert.deepEqual(ids({ studios: ['yh'] }), [2]);
  assert.deepEqual(ids({ places: ['Ranelagh'], types: ['barre'] }), []);
});

test('начавшиеся занятия не показываются', () => {
  assert.deepEqual(ids({}, { day: '2027-01-05', minutes: 600 }), []);
  assert.deepEqual(ids({}, { day: '2027-01-05', minutes: 599 }), [1, 2]);
});

test('сохранённые фильтры чистятся', () => {
  assert.deepEqual(site.cleanFilters({ studios: ['yd', 'gone'], places: ['Camden', 'Ranelagh'], types: ['nope', 'barre'] }, schedule), { studios: ['yd'], places: ['Ranelagh'], types: ['barre'] });
  assert.deepEqual(site.cleanFilters(null, schedule), site.emptyFilters());
});

test('ссылка на бронирование', () => {
  const url = new URL(site.bookingUrl(item({ name: 'Mum & Baby', group: 77 }), schedule.studios.yd));
  assert.equal(url.pathname, '/sites/136128/cart/add_booking');
  assert.equal(url.searchParams.get('item[mbo_id]'), '1');
  assert.equal(url.searchParams.get('item[name]'), 'Mum & Baby');
  assert.equal(url.searchParams.get('item[class_schedule_id]'), '77');
});

test('состояние записи и пометки', () => {
  const now = Date.parse('2027-01-01T12:00:00Z');
  const state = (over) => site.bookingState(item(over), now);
  assert.deepEqual([state({}), state({ free: 0 }), state({ free: 0, waitlist: true }), state({ opens: '2027-01-03T00:00:00Z' }), state({ cancelled: true })], ['book', 'full', 'waitlist', 'later', 'cancelled']);
  assert.equal(site.spots(item({ opens: '2027-01-03T00:00:00Z' }), 'later'), 'Запись откроется 3 января');
  assert.equal(site.note(item({ free: 2 }), 'book'), 'Осталось 2');
  assert.equal(site.note(item(), 'book'), '');
});

test('предупреждение, если студия давно не обновлялась', () => {
  assert.deepEqual(site.staleStudios(schedule, Date.parse('2027-01-05T09:30:00Z')).map((s) => s.name), ['YogaHub']);
});

test('у каждого типа из сборщика есть оформление', () => {
  for (const name of ['Flow', 'Hot Yoga', 'Pilates', 'Reformer', 'Barre', 'Yin', 'Prenatal', 'Workshop', 'Sauna']) assert.ok(site.TYPES[classify(name)], name);
});
