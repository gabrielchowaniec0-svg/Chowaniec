// The Dominican Republic trip: which day of the trip it is, each day's plan (read from the "Plan" box Gabriel
// writes on /admin/), and the 8 am "today's plan" notification sent by the scheduler.
import { getStore } from '@netlify/blobs';
import { getTripInfo, getRemote } from './accounts.mjs';
import { roomMembers, VACATION_ROOM } from './rooms.mjs';
import { sendPush } from './push.mjs';

export const TRIP_TZ = 'America/Santo_Domingo';
const MORNING_HOUR = 8;

// 'YYYY-MM-DD' and the hour right now, in trip time.
export function tripNow(now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TRIP_TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
    .formatToParts(now).map((p) => [p.type, p.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

const MONTHS = {
  jan: 1, january: 1, styczen: 1, 'styczeń': 1, stycznia: 1, sty: 1,
  feb: 2, february: 2, luty: 2, lutego: 2, lut: 2,
  mar: 3, march: 3, marzec: 3, marca: 3,
  apr: 4, april: 4, kwiecien: 4, 'kwiecień': 4, kwietnia: 4, kwi: 4,
  may: 5, maj: 5, maja: 5,
  jun: 6, june: 6, czerwiec: 6, czerwca: 6, cze: 6,
  jul: 7, july: 7, lipiec: 7, lipca: 7, lip: 7,
  aug: 8, august: 8, sierpien: 8, 'sierpień': 8, sierpnia: 8, sie: 8,
  sep: 9, sept: 9, september: 9, wrzesien: 9, 'wrzesień': 9, 'września': 9, wrzesnia: 9, wrz: 9,
  oct: 10, october: 10, pazdziernik: 10, 'październik': 10, 'października': 10, pazdziernika: 10, 'paź': 10, paz: 10,
  nov: 11, november: 11, listopad: 11, listopada: 11, lis: 11,
  dec: 12, december: 12, grudzien: 12, 'grudzień': 12, grudnia: 12, gru: 12
};
const WEEKDAY = /^(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(?:day|nesday|rsday|urday)?\.?,?\s+|^(?:pon|wt|śr|sr|czw|pt|pią|sob|nd|niedz)[a-ząćęłńóśźż]*\.?,?\s+/i;

const pad = (n) => String(n).padStart(2, '0');
const addDays = (day, n) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const daysBetween = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);

// A month and day near the trip's start: the year that puts it closest to the start.
function nearStart(month, day, start) {
  const y = Number((start || new Date().toISOString()).slice(0, 4));
  const options = [y - 1, y, y + 1].map((yr) => `${yr}-${pad(month)}-${pad(day)}`).filter((d) => !Number.isNaN(Date.parse(d)));
  if (!start) return options[1] || options[0];
  return options.sort((a, b) => Math.abs(daysBetween(start, a)) - Math.abs(daysBetween(start, b)))[0];
}

// If a line starts with a day ("Day 2", "Dec 27", "27 December", "12/27", "27.12", "2026-12-27", with or without the
// weekday in front), returns { date, rest }.
export function dayHeading(line, start) {
  let s = line.trim().replace(/^[-*•#]+\s*/, '').replace(WEEKDAY, '');
  let m;
  let date = null;
  if ((m = /^(?:day|dzień|dzien)\s*(\d{1,2})\b/i.exec(s))) {
    if (start) date = addDays(start, Number(m[1]) - 1);
  } else if ((m = /^(\d{4})-(\d{2})-(\d{2})\b/.exec(s))) {
    date = `${m[1]}-${m[2]}-${m[3]}`;
  } else if ((m = /^([a-ząćęłńóśźż]{3,12})\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b/i.exec(s)) && MONTHS[m[1].toLowerCase()]) {
    date = nearStart(MONTHS[m[1].toLowerCase()], Number(m[2]), start);
  } else if ((m = /^(\d{1,2})(?:st|nd|rd|th)?\.?\s+([a-ząćęłńóśźż]{3,12})\b/i.exec(s)) && MONTHS[m[2].toLowerCase()]) {
    date = nearStart(MONTHS[m[2].toLowerCase()], Number(m[1]), start);
  } else if ((m = /^(\d{1,2})\/(\d{1,2})\b/.exec(s))) {
    date = nearStart(Number(m[1]), Number(m[2]), start);       // US style: month/day
  } else if ((m = /^(\d{1,2})\.(\d{1,2})\b\.?/.exec(s))) {
    date = nearStart(Number(m[2]), Number(m[1]), start);       // Polish style: day.month
  }
  if (!date || Number.isNaN(Date.parse(date))) return null;
  const rest = s.slice(m[0].length).replace(/^[\s:,.–—-]+/, '').trim();
  return { date, rest };
}

// The plan box split into days: [{ date, text }], in date order. Lines before the first day are left out.
export function planDays(plan, start) {
  const out = [];
  let cur = null;
  for (const line of String(plan || '').split('\n')) {
    const h = dayHeading(line, start);
    if (h) {
      cur = out.find((d) => d.date === h.date);
      if (!cur) { cur = { date: h.date, lines: [] }; out.push(cur); }
      if (h.rest) cur.lines.push(h.rest);
    } else if (cur && line.trim()) cur.lines.push(line.trim());
  }
  return out.map((d) => ({ date: d.date, text: d.lines.join('\n') })).sort((a, b) => (a.date < b.date ? -1 : 1));
}

// What the trip card shows: the parsed days alongside the info itself.
export async function tripCard() {
  const info = await getTripInfo();
  return { info, days: planDays(info.sections && info.sections.plan, info.start), tz: TRIP_TZ };
}

const state = () => getStore({ name: 'accounts-admin', consistency: 'strong' });

const MORNING = {
  en: {
    eve: { title: 'The trip starts tomorrow', body: 'Tap to see the flights, the hotel and the plan.' },
    day: (n, of) => `Good morning! Day ${n} of ${of}`,
    none: 'Tap to see the trip info.'
  },
  pl: {
    eve: { title: 'Wyjazd już jutro', body: 'Dotknij, aby zobaczyć loty, hotel i plan.' },
    day: (n, of) => `Dzień dobry! Dzień ${n} z ${of}`,
    none: 'Dotknij, aby zobaczyć informacje o wyjeździe.'
  }
};

// Called every minute by the scheduler. At 8 am trip time, once a day: the evening-before nudge (on the day before
// the trip) or the day's plan (during the trip). Returns how many phones were reached.
export async function sendTripMorning(now = new Date()) {
  const { date, hour } = tripNow(now);
  if (hour !== MORNING_HOUR) return 0;
  const info = await getTripInfo();
  if (!info.start || info.morning === false) return 0;
  const end = info.end || info.start;
  const eve = date === addDays(info.start, -1);
  if (!eve && (date < info.start || date > end)) return 0;
  const sent = (await state().get('trip-morning', { type: 'json' })) || {};
  if (sent.date === date) return 0;
  await state().setJSON('trip-morning', { date, at: Date.now() });
  const today = planDays(info.sections && info.sections.plan, info.start).find((d) => d.date === date);
  const n = daysBetween(info.start, date) + 1;
  const of = daysBetween(info.start, end) + 1;
  const names = roomMembers(VACATION_ROOM);
  const langs = await Promise.all(names.map(async (nm) => { const r = await getRemote(nm); return r.language && r.language.value === 'pl' ? 'pl' : 'en'; }));
  let reached = 0;
  for (const lang of ['en', 'pl']) {
    const group = names.filter((nm, i) => langs[i] === lang);
    if (!group.length) continue;
    const t = MORNING[lang];
    const payload = eve ? { ...t.eve } : { title: t.day(n, of), body: today && today.text ? today.text.slice(0, 180) : t.none };
    reached += await sendPush(group, { ...payload, url: `/group/?room=${VACATION_ROOM}&trip=1`, tag: `trip-morning-${date}` }, { kind: 'important' });
  }
  return reached;
}
