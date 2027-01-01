// Собирает расписание в site/data/schedule.json.
// Если студия не ответила, берёт её прошлое расписание с опубликованного сайта.
import { mkdir, writeFile } from 'node:fs/promises';
import { STUDIOS } from './studios.mjs';
import { addDays, fetchSchedule } from './mindbody.mjs';
import { dublin, normalize, plainText, tidy } from './normalize.mjs';

const WEEKS = 5;
const OUT = new URL('../site/data/schedule.json', import.meta.url);

export function period(now = new Date()) {
  const from = dublin(now).day;
  const weekday = (new Date(from).getUTCDay() + 6) % 7;
  return { from, to: addDays(from, WEEKS * 7 - 1 - weekday) };
}

async function readPrevious(url) {
  if (!url) return null;
  try {
    const response = await fetch(`${url}?t=${Date.now()}`, { signal: AbortSignal.timeout(15_000) });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

export async function build({ now = new Date(), previous = null, load = fetchSchedule } = {}) {
  const { from, to } = period(now);
  const result = { version: 1, generated: now.toISOString(), from, to, studios: {}, about: {}, classes: [] };
  const errors = [];

  for (const studio of STUDIOS) {
    const info = { name: studio.name, site: studio.site };
    try {
      const raw = (await load(studio.widget, from, to)).filter((item) => studio.accepts?.(item) ?? true);
      const classes = raw.map((item) => normalize(item, studio)).filter((item) => item.day >= from && item.day <= to);
      if (!classes.length) throw new Error('пустое расписание');
      for (const item of raw) {
        const text = plainText(item.description);
        if (text) result.about[`${studio.key}|${tidy(item.name)}`] ??= text;
      }
      result.classes.push(...classes);
      result.studios[studio.key] = { ...info, updated: now.toISOString() };
    } catch (error) {
      errors.push(`${studio.name}: ${error.message}`);
      const old = (previous?.classes ?? []).filter((item) => item.studio === studio.key && item.day >= from);
      result.classes.push(...old);
      for (const [key, text] of Object.entries(previous?.about ?? {})) {
        if (key.startsWith(`${studio.key}|`)) result.about[key] = text;
      }
      result.studios[studio.key] = { ...info, updated: previous?.studios?.[studio.key]?.updated ?? null };
    }
  }
  result.classes.sort((a, b) => a.day.localeCompare(b.day) || a.at - b.at || a.place.localeCompare(b.place) || a.name.localeCompare(b.name));
  return { result, errors };
}

if (import.meta.main) {
  const { result, errors } = await build({ previous: await readPrevious(process.env.PREVIOUS_URL) });
  for (const error of errors) console.log(`::warning::${error}`);
  if (!result.classes.length) {
    console.error('Нет ни одного занятия, публиковать нечего');
    process.exit(1);
  }
  await mkdir(new URL('.', OUT), { recursive: true });
  await writeFile(OUT, JSON.stringify(result));
  const count = (key) => result.classes.filter((item) => item.studio === key).length;
  console.log(`${result.from} … ${result.to}: ` + STUDIOS.map((s) => `${s.name} ${count(s.key)}`).join(', '));
}
