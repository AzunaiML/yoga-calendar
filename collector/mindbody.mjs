// Запросы к публичному виджету расписания Mindbody.
import { flightFromHtml, parseRows, resolve } from './flight.mjs';

const ORIGIN = 'https://go.mindbodyonline.com';
const HEADERS = { 'user-agent': 'Mozilla/5.0 (compatible; schedule-reader/1.0)' };
const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

const pause = (ms) => new Promise((done) => setTimeout(done, ms));

/** Номер Mindbody из строки вроде "cinst_11Dfu…": base58, последний символ контрольный. */
export function decodeId(encoded) {
  const body = String(encoded).split('_').slice(1).join('_').slice(0, -1);
  let value = 0n;
  for (const char of body) {
    const digit = ALPHABET.indexOf(char);
    if (digit < 0) throw new Error(`Неизвестный символ в id: ${encoded}`);
    value = value * 58n + BigInt(digit);
  }
  return Number(value & 0xffffffffn);
}

export function addDays(day, count) {
  return new Date(Date.parse(day) + count * 864e5).toISOString().slice(0, 10);
}

async function request(url, options = {}, attempts = 3) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, {
        ...options,
        headers: { ...HEADERS, ...options.headers },
        signal: AbortSignal.timeout(30_000),
      });
      const body = await response.text();
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return body;
    } catch (error) {
      if (attempt >= attempts) throw error;
      await pause(2000 * attempt);
    }
  }
}

/** Достаёт со страницы виджета серверную функцию: её id и зашифрованный аргумент. */
export function readAction(flight, rows, name) {
  const match = new RegExp(`"${name}":"\\$h([0-9a-f]+)"`).exec(flight);
  if (!match) throw new Error(`В виджете нет функции ${name}`);
  const { id, bound } = resolve(`$${match[1]}`, rows);
  const args = resolve(bound, rows);
  return { id, bound: resolve(Array.isArray(args) ? args[0] : args, rows) };
}

export function readClasses(flight) {
  const rows = parseRows(flight);
  const payload = rows.has('1') && !rows.get('1').json?.startsWith('E') ? resolve('$1', rows) : null;
  if (!Array.isArray(payload?.classes)) throw new Error('В ответе нет списка занятий');
  return payload.classes.map((raw) => {
    const item = Object.fromEntries(Object.entries(raw).map(([key, value]) => [key, resolve(value, rows)]));
    item.staff = (item.staff ?? []).map((person) => resolve(person, rows)).filter(Boolean);
    return item;
  });
}

/** Все занятия виджета с дня from по день to включительно. Окно одного запроса: 7 дней. */
export async function fetchSchedule(widgetId, from, to) {
  const url = `${ORIGIN}/book/widgets/schedules/view/${widgetId}/schedule`;
  const flight = flightFromHtml(await request(url));
  const rows = parseRows(flight);
  const next = readAction(flight, rows, 'getNextClasses');
  const load = readAction(flight, rows, 'fetchClasses');

  const found = new Map();
  for (let day = from; day <= to; day = addDays(day, 7)) {
    await pause(400);
    const form = new FormData();
    form.append('1', JSON.stringify(next.bound));
    form.append('3', JSON.stringify(load.bound));
    form.append('2', '["$@3"]');
    form.append('4', JSON.stringify({ id: load.id, bound: '$@2' }));
    form.append('0', JSON.stringify(['$@1', {
      fromDayKey: day,
      count: 10,
      onlyFirstRange: false,
      throughDayKey: to,
      filters: { locationIds: [], staffIds: [], sessionTypeIds: [], levelNames: [] },
      filterInstanceId: '$undefined',
      fetchClasses: '$h4',
    }]));
    const body = await request(url, {
      method: 'POST',
      headers: { accept: 'text/x-component', 'next-action': next.id },
      body: form,
    });
    for (const item of readClasses(body)) found.set(item.id, item);
  }
  return [...found.values()];
}
