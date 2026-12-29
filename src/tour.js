import { usd, parseUsd } from '../shared/money.js';
// The tournament screens: the card on the main screen, the tournament page, and the owner's form.
// The server decides everything (server/tour.js); nothing shows until it sends a tournament.
import { TIME_CONTROLS } from '../shared/game.js';
import { scene, backdrop } from './scene.js';
import { crownMark } from './social.js';
import { moment } from './moments.js';
import trophyArt from './art/trophy.webp';

let app = null; // { net, esc, face, ICON, starIcon, big, notify, showTab, tab, offset, changed }
let data = null; // the last "tour" message
let cancelSure = false;
let asked = 0;
const form = { inMinutes: '60', minutes: '30', tc: '3+2', prizes: '20 10 5' }; // kept while the page redraws

export const initTour = (ctx) => {
  app = ctx;
  setInterval(refresh, 1000);
};

const now = () => Date.now() + app.offset();
const left = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor(s / 60) % 60;
  return h >= 24 ? `${Math.floor(h / 24)}d ${h % 24}h` : h ? `${h}h ${m}m` : `${m}:${String(s % 60).padStart(2, '0')}`;
};
const count = (at) => `<b data-tour-until="${at}">${left(at - now())}</b>`;
const stars = (n) => `${app.ICON(app.starIcon)}${app.money(n)}`;
const ordinal = (n) => `${n}${[, 'st', 'nd', 'rd'][n % 100 >> 3 ^ 1 && n % 10] || 'th'}`;
const when = (at) => new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const many = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export const toursOn = () => Boolean(data); // the server answers only when they are switched on
export const askTour = () => app.net.send({ type: 'tour' });
export const tourKey = () => `${data?.tour?.id} ${data?.tour?.state} ${data?.joined} ${data?.paused}`;

// The start and the end arrive with no message of their own, so ask when a countdown runs out.
function refresh() {
  for (const el of document.querySelectorAll('[data-tour-until]')) el.textContent = left(Number(el.dataset.tourUntil) - now());
  if (!data || Date.now() - asked < 3000) return;
  // Only players who joined are told of changes, so anyone else looking at it asks now and then.
  const tab = app.tab();
  if (!data.joined && Date.now() - asked > (tab === 'tour' ? 5000 : 30_000) && (tab === 'tour' || tab === 'play')) {
    asked = Date.now();
    return askTour();
  }
  const t = data.tour;
  if (!t || t.state === 'done') return;
  if ((t.state === 'upcoming' && now() >= t.starts) || (t.state === 'running' && now() >= t.ends) || t.state === 'finishing') {
    asked = Date.now();
    askTour();
  }
}

// On the main screen only while one is planned or running.
export function tourCard() {
  const t = data?.tour;
  if (!t || t.state === 'done') return '';
  const line = t.state === 'upcoming' ? `Starts in ${count(t.starts)}` : t.state === 'running' ? `On now · ends in ${count(t.ends)}` : 'Last games are being played';
  return `<button class="tour-card" data-tour>${backdrop('tour')}<img alt="" src="${trophyArt}"><span><b>Tournament</b><small>${line}</small></span><i>${data.joined ? 'Open' : 'Join'}</i></button>`;
}

const row = (r) => `<div class="rank-row${r.you ? ' you' : ''}"><i class="place${r.place <= 3 ? ` p${r.place}` : ''}">${r.place}</i>${app.face(r.name, r.photo)}
  <span class="who"><b><span class="nm">${app.esc(r.name)}</span>${crownMark(r.crown)}</b><small>${many(r.wins, 'win')} · ${many(r.played, 'game')}</small></span>
  <em>${r.prize ? stars(r.prize) : `${r.points} pts`}</em></div>`;

function table(d) {
  if (!d.rows.length) return '';
  const extra = d.you && !d.rows.some((r) => r.you) ? row(d.you) : '';
  return `<div class="rank-list">${d.rows.map(row).join('')}${extra}</div>`;
}

function action(d) {
  const { state, starts } = d.tour;
  if (state === 'done' || state === 'finishing') return '';
  if (!d.joined) return '<button class="primary big" data-join>Join</button>';
  if (d.paused) return `<div class="card tour-now"><b>You are paused</b><span class="muted">Your points are kept.</span><button class="primary big" data-join>Resume</button></div>`;
  if (state === 'upcoming') return `<div class="card tour-now"><b>You are in</b><span class="muted">Keep Crypto Chess open. Your first game starts by itself in ${count(starts)}.</span><button data-leave>Pause</button></div>`;
  return `<div class="card tour-now"><span class="tour-spin" aria-hidden="true"></span><b>Finding your next opponent</b><span class="muted">The game starts by itself.</span><button data-leave>Pause</button></div>`;
}

export function tourPage(el) {
  const d = data;
  if (!d?.tour) {
    el.innerHTML = `<h2>Tournament</h2><div class="page-art">${scene('trophy')}</div><div class="card empty"><p>No tournament is planned.</p></div>`;
    return;
  }
  const t = d.tour;
  const over = t.state === 'done';
  const clock = { upcoming: ['Starts in', count(t.starts)], running: ['Ends in', count(t.ends)], finishing: ['Time is up', '<b>Last games</b>'], done: ['Ended', `<b>${when(t.ends)}</b>`] }[t.state];
  const noPrizes = over && !d.rows.some((r) => r.prize);
  const live = t.state === 'running' || t.state === 'finishing';
  const line = (label, value) => `<div class="line"><span>${label}</span>${value}</div>`;
  const facts = live
    ? line(clock[0], clock[1]) + line('Players', `<b>${app.big(d.players)}</b>`) + line('Each game', `<b>${TIME_CONTROLS[t.tc].label}</b>`)
    : line(clock[0], clock[1])
      + (t.state === 'upcoming' ? line('Start, your time', `<b>${when(t.starts)}</b>`) : '')
      + (over ? '' : line('Length', `<b>${Math.round((t.ends - t.starts) / 60000)} min</b>`))
      + line('Each game', `<b>${TIME_CONTROLS[t.tc].label}</b>`) + line('Players', `<b>${app.big(d.players)}</b>`);
  const rules = `<div class="card"><b>Prizes in play dollars</b>${t.prizes.map((p, i) => line(ordinal(i + 1), `<b>${stars(p)}</b>`)).join('')}</div>
    <p class="muted center">Free to join. No money is staked in the games. A win is 2 points, a draw 1. Prizes need ${t.need} players.</p>`;
  // While it runs the picture is small, so the table is on the first screen.
  el.innerHTML = `<h2>${over ? 'Tournament over' : 'Tournament'}</h2>
    <div class="page-art${live ? ' slim' : ''}">${scene('trophy')}</div>
    <div class="card week">${facts}</div>
    ${action(d)}
    ${over && d.you ? `<div class="card tour-now"><b>${d.you.points ? `You came ${ordinal(d.you.place)}` : 'Thanks for playing'}</b>${d.you.prize ? `<span class="tour-won">+${stars(d.you.prize)}</span>` : ''}</div>` : ''}
    ${t.state === 'upcoming' ? '' : table(d)}
    ${over ? `${noPrizes ? `<p class="muted center">No prizes were given. ${t.need} players have to play a game.</p>` : ''}<button class="primary big" data-home>Home</button>` : rules}`;
  el.querySelector('[data-join]')?.addEventListener('click', () => { if (!app.net.send({ type: 'tour_join' })) app.notify('Not connected. Try again in a moment.'); });
  el.querySelector('[data-leave]')?.addEventListener('click', () => app.net.send({ type: 'tour_leave' }));
  el.querySelector('[data-home]')?.addEventListener('click', () => app.showTab('play'));
}

/* ---------- the owner ---------- */

export function ownerTourCard(owner) {
  if (!data || !owner) return ''; // tournaments are switched off on the server
  const t = owner.tour;
  if (t) return `<div class="card why"><b>Tournament</b>
    <span>${when(t.starts)}, ${Math.round((t.ends - t.starts) / 60000)} min, ${TIME_CONTROLS[t.tc].label}. Prizes: ${t.prizes.map(usd).join(', ')}.</span>
    <button type="button" data-tour-cancel>${cancelSure ? 'Press again to cancel it' : 'Cancel tournament'}</button></div>`;
  const field = (name, label, extra = '') => `<label class="field"><span>${label}</span><input type="text" inputmode="numeric" name="${name}" value="${app.esc(form[name])}" ${extra}></label>`;
  return `<form class="card why" data-tournew><b>New tournament</b>
    ${field('inMinutes', 'Starts in (minutes)', 'maxlength="5"')}
    ${field('minutes', 'Lasts (10 to 180 minutes)', 'maxlength="3"')}
    <span class="muted">Each game</span>
    <div class="seg steps four">${Object.entries(TIME_CONTROLS).map(([key, c]) => `<button type="button" data-tour-tc="${key}" aria-pressed="${form.tc === key}">${c.label}</button>`).join('')}</div>
    ${field('prizes', 'Prizes in $, 1st place first')}
    <button class="primary">Make the tournament</button></form>`;
}

export function wireOwnerTour(el) {
  const f = el.querySelector('[data-tournew]');
  if (f) {
    f.querySelectorAll('input').forEach((i) => (i.oninput = () => { form[i.name] = i.value; }));
    f.querySelectorAll('[data-tour-tc]').forEach((b) => (b.onclick = () => {
      form.tc = b.dataset.tourTc;
      f.querySelectorAll('[data-tour-tc]').forEach((o) => o.setAttribute('aria-pressed', o === b));
    }));
    f.onsubmit = (e) => {
      e.preventDefault();
      const whole = (v) => (/^\d+$/.test(v.trim()) ? Number(v) : -1);
      const prizes = form.prizes.split(/[\s,]+/).filter(Boolean).map(parseUsd);
      app.net.send({ type: 'tour_new', inMinutes: whole(form.inMinutes), minutes: whole(form.minutes), tc: form.tc, prizes });
      document.activeElement?.blur();
    };
  }
  el.querySelector('[data-tour-cancel]')?.addEventListener('click', (e) => {
    if (!cancelSure) {
      cancelSure = true;
      e.target.textContent = 'Press again to cancel it';
      return;
    }
    cancelSure = false;
    app.net.send({ type: 'tour_cancel' });
  });
}

/* ---------- server messages ---------- */

// True when the message was one of these.
export function onTour(msg) {
  if (msg.type === 'welcome') {
    queueMicrotask(askTour); // no answer while tournaments are switched off
    return false;
  }
  if (msg.type === 'tour') {
    data = msg;
    app.changed();
  } else if (msg.type === 'tour_note' && msg.kind === 'paused') {
    app.notify('You did not move, so your tournament games are paused.', [['Open', () => app.showTab('tour')]]);
  } else if (msg.type === 'tour_over') {
    if (msg.stars) queueMicrotask(() => moment({ art: trophyArt, title: `+${app.money(msg.stars)}`, sub: `${ordinal(msg.place)} in the tournament`, to: '#wallet', ms: 2200 }));
    else if (app.tab() !== 'tour') app.notify('The tournament is over.', [['See the table', () => app.showTab('tour')]]);
  } else if (msg.type === 'error' && msg.code === 'tour_closed') {
    app.notify('The tournament is closed.');
  } else return false;
  return true;
}
