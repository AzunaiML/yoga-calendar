import test from 'node:test';
import assert from 'node:assert/strict';
import { flightFromHtml, parseRows, resolve } from '../collector/flight.mjs';
import { addDays, decodeId, readAction, readClasses } from '../collector/mindbody.mjs';
import { classify, dublin, normalize, plainText } from '../collector/normalize.mjs';
import { build, period } from '../collector/collect.mjs';
import { STUDIOS } from '../collector/studios.mjs';

const camden = { id: 'loc_11DfuRNuH75yKhTpx', name: 'yogahub, Camden Court' };
const sample = (over = {}) => ({
  id: 'cinst_11DfuRNuH75yLCDD5', classGroupId: 'csch_11DfuRNuH75yKjqna', name: 'Hot Pilates ', type: 'Class',
  startDateTime: '2027-01-05T18:15:00.0000000Z', endDateTime: '2027-01-05T19:05:00.0000000Z', duration: 50,
  capacity: 14, numberRegistered: 4, availableOnlineBookings: 10, staff: [{ displayLabel: 'Sam' }],
  location: camden, cancelled: false, waitlistable: false, bookingWindowStart: '2026-12-22T00:00:00Z', ...over,
});

test('поток: длина текста считается в байтах, а не в символах', () => {
  const text = 'Йога – €2';
  const rows = parseRows(`2:T${Buffer.byteLength(text).toString(16)},${text}1:{"a":"$2"}\n`);
  assert.equal(rows.get('2').text, text);
  assert.equal(resolve('$1', rows).a, '$2');
  assert.equal(resolve('$1:a', rows), text);
});

test('поток собирается из кусков страницы', () => {
  assert.equal(flightFromHtml('<script>self.__next_f.push([1,"1:\\"a"])</script><script>self.__next_f.push([1,"b\\"\\n"])</script>'), '1:"ab"\n');
});

test('функция виджета читается через вложенные ссылки', () => {
  const flight = 'a:{"getNextClasses":"$hb"}\nb:{"id":"42f","bound":"$@c"}\nc:["$@d"]\nd:T6,secretX:0\n';
  assert.deepEqual(readAction(flight, parseRows(flight), 'getNextClasses'), { id: '42f', bound: 'secret' });
  assert.throws(() => readAction('a:{}\n', parseRows('a:{}\n'), 'getNextClasses'), /нет функции/);
});

test('занятия: общая локация и преподаватель раскрываются из ссылок', () => {
  const body = `0:["$@1",["x",null]]\n1:${JSON.stringify({ classes: [sample(), sample({ staff: '$1:classes:0:staff', location: '$1:classes:0:location' })] })}\n`;
  const [, second] = readClasses(body);
  assert.equal(second.location.name, camden.name);
  assert.equal(second.staff[0].displayLabel, 'Sam');
});

test('ошибка виджета не выдаётся за пустое расписание', () => {
  assert.throws(() => readClasses('0:["$@1",["x",null]]\n1:E{"digest":"349506407"}\n'), /нет списка занятий/);
});

test('номера Mindbody', () => {
  assert.equal(decodeId('loc_11DfuRNuH75yKhTpx'), 3);
  assert.equal(decodeId('cinst_11DfuRNuH75yLCDD5'), 96712);
  assert.equal(decodeId('csch_11DfuRNuH75yKjqna'), 8005);
});

test('время дублинское зимой и летом', () => {
  assert.deepEqual(dublin('2027-03-25T07:00:00Z'), { day: '2027-03-25', minutes: 420 });
  assert.deepEqual(dublin('2027-03-30T06:00:00Z'), { day: '2027-03-30', minutes: 420 });
  assert.deepEqual(dublin('2027-07-01T23:30:00Z'), { day: '2027-07-02', minutes: 30 });
});

test('типы занятий', () => {
  const cases = {
    'Yoga Flow Level 1–2': 'yoga', 'Hot Yoga Sculpt': 'hot', 'Heated Pilates': 'pilates', 'Heated Ballet Barre': 'barre',
    Reformer: 'reformer', 'Warm Yin': 'yin', 'Mum & Baby Pilates': 'mums', 'Sauna & Cold Plunge Session': 'sauna',
    "The Aerialist's Maintenance Workshop: Pilates, Yin Yoga, Sauna & Cold Plunge": 'other', 'Breathwork & Soundbath': 'yin',
    'Baby Massage Course (5 weeks)': 'mums',
  };
  for (const [name, type] of Object.entries(cases)) assert.equal(classify(name), type, name);
  assert.equal(classify('Align & Awaken', 'Enrollment'), 'other');
});

test('описание: без разметки, обрезано по предложению', () => {
  assert.equal(plainText('<div>Bring water &amp; a towel.<br>It&#39;s hot.</div><script>alert(1)</script>'), "Bring water & a towel.\nIt's hot.");
  const long = plainText('First sentence here. Second sentence is much longer than the rest of it.', 40);
  assert.equal(long, 'First sentence here.');
});

test('запись календаря', () => {
  const item = normalize(sample(), STUDIOS[1]);
  assert.equal(item.name, 'Hot Pilates');
  assert.deepEqual([item.place, item.placeId, item.day, item.at, item.len, item.free, item.of, item.who], ['Camden', 3, '2027-01-05', 1095, 50, 10, 14, 'Sam']);
  assert.equal(normalize(sample({ numberRegistered: 20 }), STUDIOS[1]).free, 0);
});

test('период: с сегодняшнего дня до воскресенья пятой недели', () => {
  assert.deepEqual(period(new Date('2027-01-01T12:00:00Z')), { from: '2027-01-01', to: '2027-01-31' });
  assert.deepEqual(period(new Date('2027-01-04T12:00:00Z')), { from: '2027-01-04', to: '2027-02-07' });
  assert.equal(addDays('2027-03-27', 2), '2027-03-29');
});

test('студия не ответила: остаётся прошлое расписание и его время', async () => {
  const now = new Date('2027-01-04T12:00:00Z');
  const previous = {
    studios: { yd: { updated: '2027-01-04T09:00:00Z' } }, about: { 'yd|Old': 'text' },
    classes: [{ studio: 'yd', day: '2027-01-03', at: 1, place: 'A', name: 'Old' }, { studio: 'yd', day: '2027-01-05', at: 1, place: 'A', name: 'Old' }],
  };
  const load = async (widget) => { if (widget === STUDIOS[0].widget) throw new Error('HTTP 503'); return [sample()]; };
  const { result, errors } = await build({ now, previous, load });
  assert.deepEqual(errors, ['Yoga Dublin: HTTP 503']);
  assert.equal(result.studios.yd.updated, '2027-01-04T09:00:00Z');
  assert.equal(result.studios.yh.updated, now.toISOString());
  assert.deepEqual(result.classes.map((c) => [c.studio, c.day]), [['yd', '2027-01-05'], ['yh', '2027-01-05']]);
  assert.equal(result.about['yd|Old'], 'text');
});

test('в расписание YogaHub попадает только Camden', async () => {
  const other = sample({ id: 'cinst_11DfuRNuH75yLW5ex', location: { ...camden, name: 'yogahub, Castleknock' } });
  const { result } = await build({ now: new Date('2027-01-04T12:00:00Z'), load: async () => [sample(), other] });
  assert.equal(result.classes.filter((c) => c.studio === 'yh').length, 1);
});

test('сигнал о студии, которая давно не обновлялась', async () => {
  const { staleStudios } = await import('../collector/alert.mjs');
  const now = Date.parse('2027-01-04T12:00:00Z');
  const studios = { a: { name: 'A', updated: '2027-01-04T11:00:00Z' }, b: { name: 'B', updated: '2027-01-04T08:00:00Z' }, c: { name: 'C', updated: null } };
  assert.deepEqual(staleStudios({ studios }, now), ['B', 'C']);
});
