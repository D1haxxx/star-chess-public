// The ready messages the owner can send: a picture, a short text and one button that opens the right
// screen. Nothing here goes out by itself.
import { describe } from './promos.js';
import { TIME_CONTROLS } from '../shared/game.js';

const when = (at) => `${new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' })}, ${new Date(at).toISOString().slice(11, 16)} UTC`;
const MONEY = 'Play stars only. They are not money.';

export function readyPosts({ gifts, promos, daily, top, referrals, tours, store, now }) {
  const list = [];
  const add = (kind, title, button, query, text) => list.push({ kind, title, button, query, text });
  const gift = gifts.list().find((g) => gifts.open(g));
  if (gift) add('gift', 'Gift check', 'Activate', `gift=${gift.code}`, `🎁 A gift check: ${gift.stars} play stars for the first ${gift.people} players.\nActive until ${when(gift.ends)}.\n\n${MONEY}`);
  const promo = promos.list().find((p) => p.active && p.used < p.uses && (!p.ends || p.ends > now));
  if (promo) add('promo', 'Promo code', 'Use the code', `promo=${promo.code}`, `🏷 Code ${promo.code}: ${describe(promo)}.\n\n${MONEY}`);
  const gifted = daily.settings();
  if (gifted.on) add('daily', 'Daily gift', 'Open', 'go=daily', `🎁 Your daily gift is ready.\nCome every day: up to ${Math.max(...gifted.amounts)} play stars.\n\n${MONEY}`);
  const weekly = top.view(null, now);
  if (weekly.prizes) {
    const names = (rows) => rows.slice(0, 3).map((r, i) => `${i + 1}. ${r.name}`).join('\n');
    const leaders = weekly.rows.filter((r) => r.place);
    const news = leaders.length ? `Leading now:\n${names(leaders)}` : weekly.last.length ? `Most wins last week:\n${names(weekly.last)}` : 'Be the first on the table.';
    add('top', 'Most wins', 'See the table', 'go=top', `🏆 Most wins this week\nPrizes: ${weekly.prizes.slice(0, 3).join(', ')} play stars, and more down to place 10.\n\n${news}\n\n${MONEY}`);
  }
  const invite = referrals.settings();
  if (invite.on) add('invite', 'Invite a friend', 'Invite', 'go=invite', `👋 Invite a friend: you both get ${invite.stars} play stars after their first game.\n\n${MONEY}`);
  const tour = tours?.current();
  if (tour) {
    const start = tour.starts > now ? `Starts ${when(tour.starts)}` : `On now, until ${when(tour.ends)}`;
    add('tournament', 'Tournament', 'Join', 'go=tour', `♟ Tournament, free to join\n${start}. ${TIME_CONTROLS[tour.tc].label} games.\nPrizes: ${tour.prizes.join(', ')} play stars.\n\n${MONEY}`);
  }
  add('play', 'Go play', 'Play', '', `Go play! ♟\n\nOpen games are waiting.\n\n${MONEY}`);
  return list;
}
