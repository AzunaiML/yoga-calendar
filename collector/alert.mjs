// Заводит одну задачу в GitHub, если студия не обновлялась больше трёх часов,
// и закрывает её, когда данные снова пошли. О задаче GitHub пришлёт письмо.
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';

const LIMIT_HOURS = 3;
const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8' });

export function staleStudios(schedule, now = Date.now()) {
  return Object.values(schedule.studios)
    .filter(({ updated }) => !updated || now - Date.parse(updated) > LIMIT_HOURS * 36e5)
    .map(({ name }) => name);
}

if (import.meta.main) {
  const schedule = JSON.parse(await readFile(new URL('../site/data/schedule.json', import.meta.url)));
  const stale = staleStudios(schedule);
  const title = 'Расписание не обновляется';
  const open = JSON.parse(gh('issue', 'list', '--state', 'open', '--limit', '100', '--json', 'number,title')).find((issue) => issue.title === title);
  if (stale.length && !open) {
    gh('issue', 'create', '--title', title, '--body', `Больше ${LIMIT_HOURS} часов нет свежих данных: ${stale.join(', ')}. На сайте осталось последнее удачное расписание. Вероятно, изменился виджет Mindbody, подробности в журнале Actions.`);
  } else if (!stale.length && open) {
    gh('issue', 'close', String(open.number), '--comment', 'Данные снова обновляются.');
  }
}
