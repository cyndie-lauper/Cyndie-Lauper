import { readFile } from 'node:fs/promises';
import { seeded } from './svg.mjs';

const DAY = 86_400_000;
const iso = (t) => new Date(t).toISOString().slice(0, 10);
const parse = (d) => Date.parse(`${d}T00:00:00Z`);

/** Fetched GitHub data, or clearly marked sample data when profile/data/github.json is missing. */
export async function loadData(root) {
  try {
    const data = JSON.parse(await readFile(new URL('data/github.json', root), 'utf8'));
    return { ...data, sample: false };
  } catch {
    return sampleData();
  }
}

function sampleData() {
  const rand = seeded('sample-data');
  const today = Date.parse(new Date().toISOString().slice(0, 10) + 'T00:00:00Z');
  const start = today - 370 * DAY - new Date(today - 370 * DAY).getUTCDay() * DAY;
  const days = [];
  for (let t = start; t <= today; t += DAY) {
    const r = rand();
    const count = r < 0.45 ? 0 : Math.floor(Math.pow(rand(), 2) * 12) + 1;
    days.push({ date: iso(t), count });
  }
  const max = Math.max(...days.map((d) => d.count));
  const weeks = [];
  for (const d of days.slice(-364 - new Date(today).getUTCDay() - 1)) {
    const level = d.count === 0 ? 0 : Math.min(4, Math.ceil((d.count / max) * 4));
    if (!weeks.length || new Date(parse(d.date)).getUTCDay() === 0) weeks.push([]);
    weeks.at(-1).push({ ...d, level });
  }
  return {
    sample: true,
    followers: 24,
    totals: { commits: 640, pullRequests: 80, issues: 15, stars: 30, repos: 20, contributions: days.reduce((s, d) => s + d.count, 0) },
    languages: [
      { name: 'TypeScript', size: 50 },
      { name: 'Python', size: 25 },
      { name: 'JavaScript', size: 12 },
      { name: 'CSS', size: 8 },
      { name: 'Shell', size: 5 },
    ],
    languageRepoCount: 0,
    calendar: { total: weeks.flat().reduce((s, d) => s + d.count, 0), weeks },
    days,
    repos: [],
  };
}

/** Current and longest streak over a sorted list of {date, count}. */
export function streaks(days) {
  let longest = { length: 0, start: null, end: null };
  let run = { length: 0, start: null };
  let prev = null;
  for (const d of days) {
    const t = parse(d.date);
    if (d.count > 0) {
      if (run.length && prev != null && t - prev === DAY) run.length++;
      else run = { length: 1, start: d.date };
      if (run.length >= longest.length) longest = { length: run.length, start: run.start, end: d.date };
    } else run = { length: 0, start: null };
    prev = t;
  }

  let i = days.length - 1;
  if (i >= 0 && days[i].count === 0) i--;
  let current = { length: 0, start: null, end: null };
  if (i >= 0 && days[i].count > 0) {
    let j = i;
    while (j > 0 && days[j - 1].count > 0 && parse(days[j].date) - parse(days[j - 1].date) === DAY) j--;
    current = { length: i - j + 1, start: days[j].date, end: days[i].date };
  }
  return { current, longest };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function fmtDate(d, withYear = true) {
  const dt = new Date(parse(d));
  return `${MONTHS[dt.getUTCMonth()]} ${dt.getUTCDate()}${withYear ? `, ${dt.getUTCFullYear()}` : ''}`;
}
export function fmtRange(a, b) {
  if (!a) return 'no active streak';
  if (a === b) return fmtDate(a);
  const sameYear = a.slice(0, 4) === b.slice(0, 4);
  return `${fmtDate(a, !sameYear)} - ${fmtDate(b)}`;
}
export const monthName = (d) => MONTHS[new Date(parse(d)).getUTCMonth()];
