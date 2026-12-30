import { usd, parseUsd } from '../shared/money.js';
// Play a friend, Play again, Top players of the week and Invite a friend.
// main.js hands over what these screens share with the rest of the app.
import { TIME_CONTROLS } from '../shared/game.js';
import { scene, backdrop } from './scene.js';
import { shareToChat } from './telegram.js';
import { moment } from './moments.js';
import crownArt from './art/crown.webp';
import chestArt from './art/chest.webp';
import trophyArt from './art/trophy.webp';

let app = null; // { net, esc, face, ICON, starIcon, big, notify, showTab, openDialog, me, gameId, opponent, openCreate }
let invite = null; // my own friend link, while it is open
let asked = null; // a friend's code from the address, until it has been looked at
let wanted = null; // the screen a bot message's button asked for (?go=)
let top = null;
let referral = null;
let again = null; // the "play again" request on screen
let ticker = 0;

export const initSocial = (ctx) => {
  app = ctx;
  asked = new URLSearchParams(location.search).get('game');
  wanted = new URLSearchParams(location.search).get('go');
  setInterval(tick, 1000);
};

export const myInvite = () => invite;
export const crownMark = (has) => (has ? `<img class="crown-mark" alt="Most wins last week" src="${crownArt}">` : '');

const clock = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const long = (ms) => {
  const m = Math.max(0, Math.floor(ms / 60000));
  return m >= 1440 ? `${Math.floor(m / 1440)}d ${Math.floor(m / 60) % 24}h` : m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
};
const now = () => Date.now() + app.offset();
const stars = (n) => `${app.ICON(app.starIcon)}${app.money(n)}`;

function tick() {
  for (const el of document.querySelectorAll('[data-until]')) {
    const left = Number(el.dataset.until) - now();
    el.textContent = el.dataset.long ? long(left) : clock(left);
  }
  if (invite && now() >= invite.expires) {
    invite = null;
    app.changed();
  }
}

function copy(text) {
  navigator.clipboard?.writeText(text).then(() => app.notify('Link copied.'), () => app.notify('Press and hold the link to copy it.'));
}
const linkRow = (link) => `<div class="link-row"><input type="text" readonly aria-label="Your link" value="${app.esc(link)}"><button type="button" data-copy>Copy</button></div>`;
function wireLink(el, data) {
  el.querySelector('[data-copy]')?.addEventListener('click', () => copy(data.link));
  el.querySelector('[data-share]')?.addEventListener('click', () => shareToChat(null, data.share));
  el.querySelector('.link-row input')?.addEventListener('focus', (e) => e.target.select());
}

/* ---------- play a friend ---------- */

export function createFriend(tc, amount) {
  if (!app.net.send({ type: 'invite_new', tc, stars: amount })) app.notify('Not connected. Try again in a moment.');
}

export function friendPage(el) {
  if (!invite) {
    el.innerHTML = `<h2>Play a friend</h2><div class="card empty"><p>No friend link is open.</p><button class="primary" data-new>Make a link</button></div>`;
    el.querySelector('[data-new]').onclick = () => createFriend('5+0', 0.5);
    return;
  }
  el.innerHTML = `<h2>Play a friend</h2>
    <div class="card friend-wait"><div class="art-box wait">${backdrop('open')}${scene('open')}</div>
      <b class="wait-title">Waiting for your friend</b>
      <span class="terms-big"><b>${stars(invite.stars)} a move</b><b>${TIME_CONTROLS[invite.tc].label}</b></span></div>
    <div class="card">
      ${invite.link ? `${linkRow(invite.link)}<button class="primary big" data-share>Share with a friend</button>` : '<p class="muted center">The link needs the Telegram bot.</p>'}
      <p class="muted center">The link works for <b data-until="${invite.expires}">${clock(invite.expires - now())}</b>. The game starts when your friend accepts.</p>
    </div>
    <button class="quiet-wide" data-cancel>Cancel the link</button>`;
  wireLink(el, invite);
  el.querySelector('[data-cancel]').onclick = () => {
    app.net.send({ type: 'invite_cancel' });
    invite = null;
    app.showTab('play');
  };
}

// What the friend sees before accepting.
function invitedDialog(m) {
  const d = app.openDialog('#modal', 'A friend invites you', `
    <div class="invite-from">${app.face(m.name, m.photo)}<span><b>${app.esc(m.name)} ${crownMark(m.crown)}</b><small>${m.rating} Elo</small></span></div>
    <div class="terms-big"><b>${stars(m.stars)} a move</b><b>${TIME_CONTROLS[m.tc].label}</b></div>
    <p class="muted center">Every move adds to the pot and the winner takes it, less the game fee.</p>
    <button class="primary big" data-yes>Play</button>
    <button data-no>Not now</button>`);
  d.querySelector('[data-yes]').onclick = () => { d.close(); app.net.send({ type: 'invite_accept', code: m.code }); };
  d.querySelector('[data-no]').onclick = () => d.close();
}

function hostAway() {
  const d = app.openDialog('#modal', 'Almost there', `<div class="art-box wait">${scene('clock')}</div>
    <p class="center">Your friend is not here yet. The game starts as soon as they open Chessbuck. We told them.</p>
    <button class="primary big" data-ok>OK</button>`);
  d.querySelector('[data-ok]').onclick = () => d.close();
}

/* ---------- play again ---------- */

function againSheet(state, m) {
  clearTimeout(ticker);
  const name = app.esc(again?.name ?? m.name ?? 'Your opponent');
  const terms = again ? `<div class="terms-big"><b>${stars(again.stars)} a move</b><b>${TIME_CONTROLS[again.tc].label}</b></div><p class="muted center">The pot starts at 0.</p>` : '';
  const left = again ? `<b class="count-ring" data-until="${again.expires}">${clock(again.expires - now())}</b>` : '';
  const views = {
    sent: ['Play again', `${terms}<p class="center">Waiting for ${name}…</p>${left}<button data-stop>Cancel</button>`],
    offer: [`${again?.name ?? ''} wants a rematch`, `${terms}${left}<button class="primary big" data-yes>Accept</button><button data-no>No thanks</button>`],
    declined: ['Not this time', `<p class="center">${name} said no.</p><button class="primary big" data-create>Create game</button><button data-ok>Close</button>`],
    expired: ['No answer', `<p class="center">The request ran out.</p><button class="primary big" data-create>Create game</button><button data-ok>Close</button>`],
    gone: ['Your opponent left', `<p class="center">You can open a new game instead.</p><button class="primary big" data-create>Create game</button><button data-ok>Close</button>`],
  };
  const [title, body] = views[state];
  const d = app.openDialog('#sheet', title, `<div class="again">${body}</div>`);
  const gameId = m.gameId;
  d.querySelector('[data-yes]')?.addEventListener('click', () => app.net.send({ type: 'rematch_accept', gameId }));
  const drop = () => { app.net.send({ type: 'rematch_decline', gameId }); again = null; d.close(); };
  d.querySelector('[data-stop]')?.addEventListener('click', drop);
  d.querySelector('[data-no]')?.addEventListener('click', drop);
  d.querySelector('[data-ok]')?.addEventListener('click', () => d.close());
  d.querySelector('[data-create]')?.addEventListener('click', () => { d.close(); app.openCreate(); });
}

export function askRematch(gameId) {
  if (!app.net.send({ type: 'rematch', gameId })) app.notify('Not connected. Try again in a moment.');
}

/* ---------- top players of the week ---------- */

const podium = (place) => `<i class="place${place && place <= 3 ? ` p${place}` : ''}">${place ?? '–'}</i>`;
const player = (r) => `<div class="rank-row${r.you ? ' you' : ''}">${podium(r.place)}${app.face(r.name, r.photo)}
  <span class="who"><b><span class="nm">${app.esc(r.name)}</span>${crownMark(r.crown)}</b><small>${r.points} ${r.points === 1 ? 'win' : 'wins'}</small></span>
  ${r.prize ? `<em>${stars(r.prize)}</em>` : ''}</div>`;

export function topPage(el) {
  if (!top) {
    el.innerHTML = '<h2>Most wins</h2><div class="skeleton"></div><div class="skeleton"></div>';
    return;
  }
  const t = top;
  const short = Math.max(t.need - t.you.points, t.need - (t.you.opponents ?? 0));
  const mine = t.you.place ? `You are number ${t.you.place}` : t.you.points ? `Win ${short} more, against new players, to get a place` : `Win ${t.need} games against ${t.need} different players to get a place`;
  el.innerHTML = `<h2>Most wins</h2>
    <div class="page-art">${scene('trophy')}</div>
    <div class="card week"><div class="line"><span>This week ends in</span><b data-until="${t.ends}" data-long="1">${long(t.ends - now())}</b></div>
      <div class="line"><span>${mine}</span><b>${t.you.points} ${t.you.points === 1 ? 'win' : 'wins'}</b></div></div>
    ${t.prizes ? `<div class="card"><b>Prizes in play dollars</b><div class="prizes">
      ${[0, 1, 2].map((i) => `<div class="p${i + 1}">${i === 0 ? `<img alt="" src="${crownArt}">` : `<img alt="" src="${trophyArt}">`}<span>${['1st', '2nd', '3rd'][i]}</span><b>${stars(t.prizes[i])}</b></div>`).join('')}</div>
      <div class="line"><span>Places 4 to 10</span><b>${Math.min(...t.prizes.slice(3)) === Math.max(...t.prizes.slice(3)) ? `${stars(t.prizes[3])} each` : `${app.money(t.prizes[3])} to ${app.money(t.prizes[9])}`}</b></div>
      <p class="muted">Number 1 also wears the crown for a week.</p></div>` : ''}
    <div class="rank-list">${t.rows.length ? t.rows.map(player).join('') : '<div class="card empty"><p>No wins yet this week. Be the first.</p></div>'}</div>
    ${t.last.length ? `<h3>Last week</h3><div class="rank-list">${t.last.slice(0, 3).map(player).join('')}</div>` : ''}
    <p class="muted center">One win a day counts against the same player. A game needs at least ${Math.ceil(t.minMoves / 2)} moves each.</p>`;
}

/* ---------- invite a friend ---------- */

export function invitePage(el) {
  if (!referral) {
    el.innerHTML = '<h2>Invite a friend</h2><div class="skeleton"></div>';
    return;
  }
  const r = referral;
  if (!r.on && !r.percentOn) {
    el.innerHTML = '<h2>Invite a friend</h2><div class="card empty"><p>Invites are off right now.</p></div>';
    return;
  }
  el.innerHTML = `<h2>Invite a friend</h2>
    <div class="card hero invite-hero">${scene('treasure')}</div>
    ${r.on ? `<div class="card both"><b>You both get ${stars(r.stars)}</b><span class="muted">after your friend's first game</span></div>` : ''}
    ${r.percentOn ? `<div class="card both"><b>You get ${r.percent}% of your friend's top ups</b><span class="muted">added by the game, not taken from them</span></div>` : ''}
    <div class="card">${r.link ? `${linkRow(r.link)}<button class="primary big" data-share>Share with a friend</button>` : '<p class="muted center">The link needs the Telegram bot.</p>'}</div>
    <div class="card kpis two"><div><span>Friends joined</span><strong>${app.big(r.joined)}</strong></div><div><span>Played a game</span><strong>${app.big(r.rewarded)}</strong></div>${r.percentOn || r.earned ? `<div><span>From top ups</span><strong>${app.money(r.earned)}</strong></div>` : ''}</div>
    ${r.history?.length ? `<div class="card ref-history">${r.history.slice(0, 5).map((h) => `<div><span class="muted">${new Date(h.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span><b>+${stars(h.stars)}</b></div>`).join('')}</div>` : ''}
    <p class="muted center">Only new players count.</p>`;
  wireLink(el, r);
}

// The same two doors as tiles on the main screen.
export const homeDoors = () => [
  { page: 'top', art: 'top', colour: 'gold', title: 'Most wins', sub: top ? `Ends in ${long(top.ends - now())}` : 'Weekly prizes' },
  ...(referral && !referral.on && !referral.percentOn ? [] : [{ page: 'invite', art: 'invite', colour: 'green', title: 'Invite friends', sub: referral ? (referral.on ? `${usd(referral.stars)} each` : `${referral.percent}% of top ups`) : 'Money for you both' }]),
];

// The two doors on the Profile page.
export const socialCards = () => `<div class="doors">
  <button class="ltile" data-go="top"><img alt="" src="${trophyArt}"><b>Most wins</b><small>${top ? `Ends in ${long(top.ends - now())}` : 'Weekly prizes'}</small></button>
  ${referral && !referral.on && !referral.percentOn ? '' : `<button class="ltile" data-go="invite"><img alt="" src="${chestArt}"><b>Invite a friend</b><small>${referral ? (referral.on ? `${usd(referral.stars)} each` : `${referral.percent}% of top ups`) : 'Money for you both'}</small></button>`}</div>`;

export function openPage(name) {
  if (name === 'top') app.net.send({ type: 'top' });
  if (name === 'invite') app.net.send({ type: 'referral' });
  if (name === 'tour') app.net.send({ type: 'tour' });
  app.showTab(name);
}
export const refreshDoors = () => {
  app.net.send({ type: 'top' });
  app.net.send({ type: 'referral' });
};

/* ---------- owner switches ---------- */

export const ownerSocialCards = (data) => `${data?.top ? `<form class="card why" data-topset><label class="check"><span><b>Weekly prizes</b></span><input type="checkbox" name="on" ${data.top.on ? 'checked' : ''}></label>
    <label class="field"><span>Places 1 to 10, $</span><input type="text" name="prizes" inputmode="decimal" value="${data.top.prizes.map((n) => n / 10).join(' ')}"></label><button class="primary">Save</button></form>` : ''}
  ${data?.referral ? `<form class="card why" data-refset><label class="check"><span><b>Invite a friend</b></span><input type="checkbox" name="on" ${data.referral.on ? 'checked' : ''}></label>
    <label class="field"><span>Play dollars each</span><input type="text" name="stars" inputmode="decimal" maxlength="6" value="${data.referral.stars / 10}"></label>
    <label class="check"><span><b>${data.referral.percent}% of friends' top ups</b></span><input type="checkbox" name="percentOn" ${data.referral.percentOn ? 'checked' : ''}></label><button class="primary">Save</button></form>` : ''}`;

export function wireOwnerSocial(el) {
  el.querySelector('[data-topset]')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const prizes = f.get('prizes').split(/\s+/).filter(Boolean).map(parseUsd);
    if (prizes.length !== 10 || !prizes.every((n) => Number.isInteger(n) && n >= 0 && n <= 10_000)) return app.notify('Give ten amounts from $0 to $1,000.');
    app.net.send({ type: 'top_set', on: f.has('on'), prizes });
    document.activeElement?.blur();
    app.notify('Saved.');
  });
  el.querySelector('[data-refset]')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const n = parseUsd(f.get('stars'));
    if (!Number.isInteger(n) || n < 1 || n > 1000) return app.notify('Give an amount from $0.10 to $100.');
    app.net.send({ type: 'referral_set', on: f.has('on'), stars: n, percentOn: f.has('percentOn') });
    document.activeElement?.blur();
    app.notify('Saved.');
  });
}

/* ---------- messages the bot sends by itself ---------- */

export function ownerAutoCard(auto, tours) {
  if (!auto) return '';
  const zone = auto.zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const toggle = (key, label) => `<label class="check"><span><b>${label}</b></span><input type="checkbox" data-auto="${key}" ${auto[key] ? 'checked' : ''}></label>`;
  return `<div class="card why" data-autocard><b>Automatic messages</b>
    ${auto.noDaily ? '' : `${toggle('daily', 'Daily gift')}
    <label class="field"><span>Daily gift time</span><select data-auto-hour>${Array.from({ length: 12 }, (_, i) => i + 9).map((h) => `<option value="${h}" ${h === auto.dailyHour ? 'selected' : ''}>${h}:00</option>`).join('')}</select></label>`}
    ${toggle('wins', 'Most wins, on Mondays')}
    ${tours ? toggle('tour', 'Tournaments') : ''}
    <span class="muted">Times are ${app.esc(zone)}. Nothing goes at night, and a player gets at most one a day.</span></div>`;
}

export function wireOwnerAuto(el) {
  const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
  const send = (change) => {
    if (!app.net.send({ type: 'auto_set', ...change })) app.notify('Not connected. Try again in a moment.');
  };
  el.querySelectorAll('[data-auto]').forEach((box) => (box.onchange = () => send({ [box.dataset.auto]: box.checked, ...(box.checked && { zone: zone() }) })));
  el.querySelector('[data-auto-hour]')?.addEventListener('change', (e) => send({ dailyHour: Number(e.target.value), zone: zone() }));
}

/* ---------- server messages ---------- */

// Looks at a friend's link once the player has accepted the rules.
export function lookAtLink() {
  if (!app.accepted() || !app.net.online) return;
  if (wanted) {
    // A new player's Elo test comes first. The daily gift is on the main screen already.
    if (document.querySelector('#page')?.dataset.page !== 'elo' && (wanted === 'top' || wanted === 'invite' || wanted === 'tour')) openPage(wanted);
    wanted = null;
  }
  if (!asked) return;
  app.net.send({ type: 'invite_view', code: asked });
  asked = null;
}

const prizeSeen = (p) => {
  try {
    if (localStorage.getItem('sc.prizeWeek') === String(p.week)) return true;
    localStorage.setItem('sc.prizeWeek', String(p.week));
  } catch {
    return true;
  }
  return false;
};

// True when the message was one of these.
export function onSocial(msg) {
  if (msg.type === 'welcome' || msg.type === 'profile') {
    if (msg.type === 'welcome') {
      invite = msg.invite ?? null;
      queueMicrotask(lookAtLink);
    }
    const p = msg.player?.prize;
    if (p?.stars && !prizeSeen(p)) queueMicrotask(() => moment({ art: p.place === 1 ? crownArt : trophyArt, title: `+${app.money(p.stars)}`, sub: `Number ${p.place} last week`, to: '#wallet', ms: 2200 }));
    return false;
  }
  if (msg.type === 'invited') {
    invite = msg.invite;
    if (invite) app.showTab('friend');
  } else if (msg.type === 'invite') {
    if (msg.mine) app.notify('This is your own link. Send it to a friend.');
    else invitedDialog(msg);
  } else if (msg.type === 'invite_waiting') {
    hostAway();
  } else if (msg.type === 'friend_waiting') {
    app.notify(`${msg.name} is ready to play your game.`);
  } else if (msg.type === 'game') {
    if (!msg.game.result) {
      invite = null;
      again = null;
    }
    return false;
  } else if (msg.type === 'rematch_sent') {
    again = { ...msg, name: app.opponent() };
    againSheet('sent', msg);
  } else if (msg.type === 'rematch_offer') {
    again = msg;
    againSheet('offer', msg);
  } else if (msg.type === 'rematch_declined' || msg.type === 'rematch_expired' || msg.type === 'rematch_gone') {
    const name = again?.name ?? app.opponent();
    again = null;
    againSheet(msg.type.slice(8), { ...msg, name });
  } else if (msg.type === 'top') {
    top = msg;
    app.changed();
  } else if (msg.type === 'referral_bonus') {
    app.notify(`+${app.money(msg.stars)} from a friend's top up.`);
    app.net.send({ type: 'referral' });
  } else if (msg.type === 'referral') {
    referral = msg;
    app.changed();
  } else if (msg.type === 'error' && (msg.code === 'invite_gone' || msg.code === 'host_busy')) {
    app.notify(msg.code === 'host_busy' ? 'They are playing another game. Try the link again later.' : 'That game link is no longer open.');
  } else return false;
  return true;
}
