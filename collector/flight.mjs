// Чтение потока React Server Components, в котором Mindbody отдаёт расписание.

const NL = 10, COLON = 58, COMMA = 44, TEXT = 84;

/** Собирает поток из HTML страницы виджета. */
export function flightFromHtml(html) {
  const chunks = html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g);
  return [...chunks].map((m) => JSON.parse(m[1])).join('');
}

/** Разбирает поток на строки: id → { text } или { json }. Длины текстов заданы в байтах. */
export function parseRows(flight) {
  const buf = Buffer.from(flight);
  const rows = new Map();
  let pos = 0;
  while (pos < buf.length) {
    const colon = buf.indexOf(COLON, pos);
    if (colon < 0) break;
    const id = buf.toString('utf8', pos, colon).trim();
    if (buf[colon + 1] === TEXT) {
      const comma = buf.indexOf(COMMA, colon);
      const length = parseInt(buf.toString('utf8', colon + 2, comma), 16);
      rows.set(id, { text: buf.toString('utf8', comma + 1, comma + 1 + length) });
      pos = comma + 1 + length;
    } else {
      let end = buf.indexOf(NL, colon);
      if (end < 0) end = buf.length;
      rows.set(id, { json: buf.toString('utf8', colon + 1, end) });
      pos = end + 1;
    }
  }
  return rows;
}

/** Раскрывает ссылки вида "$a1", "$@a1" и "$1:classes:0:location". */
export function resolve(value, rows, depth = 0) {
  if (typeof value !== 'string' || value[0] !== '$' || depth > 12) return value;
  if (value === '$undefined') return undefined;
  if (value.startsWith('$$')) return value.slice(1);
  const match = /^\$@?([0-9a-f]+)((?::[^:]+)*)$/.exec(value);
  if (!match || !rows.has(match[1])) return value;
  const row = rows.get(match[1]);
  let current = row.text ?? (row.parsed ??= JSON.parse(row.json));
  for (const key of match[2].split(':').slice(1)) {
    current = resolve(current, rows, depth + 1)?.[key];
  }
  return resolve(current, rows, depth + 1);
}
