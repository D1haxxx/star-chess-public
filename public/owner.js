const $ = (s) => document.querySelector(s);
const cash = (n = 0) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n / 10);
const el = (tag, text, cls) => { const x = document.createElement(tag); if (text != null) x.textContent = text; if (cls) x.className = cls; return x; };
async function api(path, body) {
  const res = await fetch('/owner/api/' + path, { method: body ? 'POST' : 'GET', credentials: 'same-origin', ...(body && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
  const result = await res.json();
  if (!res.ok) throw new Error(result.error || 'Request failed.');
  return result;
}
function row(label, value) { const r = el('div', null, 'row'); r.append(el('span', label), el('b', value)); return r; }
function render(data) {
  const h = data.stats.house, s = data.summary;
  $('#metrics').replaceChildren(...[['Players · 7 days', s.players], ['Games finished · 7 days', s.finished], ['House net', cash(h.net)], ['House games', h.games]].map(([label, value]) => {
    const m = el('div', null, 'metric'); m.append(el('span', label), el('b', value)); return m;
  }));
  const house = $('#house'); house.replaceChildren(row('Gains', cash(h.gains)), row('Losses', cash(h.losses)), row('Minimum gains · 110% of losses', cash(Math.ceil(h.losses * 11 - 1e-8) / 10)), row('Goal · 150% of losses', cash(Math.ceil(h.losses * 15 - 1e-8) / 10)));
  const progress = el('div', null, 'progress'), fill = el('i'); fill.style.width = (h.losses ? Math.min(100, h.gains / (h.losses * 1.5) * 100) : 0) + '%'; progress.append(fill); house.append(progress, el('p', h.losses ? h.gains >= h.losses * 1.5 ? 'Goal reached' : h.gains >= h.losses * 1.1 ? 'Minimum reached' : 'Below minimum target' : 'No losses recorded yet.'));
  const days = [...s.days].reverse(), max = Math.max(1, ...days.map(d => d.games));
  $('#chart').replaceChildren(...days.map(d => { const b = el('div', null, 'bar'), i = el('i'); i.style.height = Math.max(2, d.games / max * 110) + 'px'; b.append(el('b', d.games), i, el('span', new Date(d.at).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }))); return b; }));
  $('#summary').replaceChildren(row('Returning players', s.cameBack), row('Games started', s.started), row('Aborted', s.aborted));
  $('#games').replaceChildren(...(data.activity.games.length ? data.activity.games.map(g => row(g.white + ' vs ' + g.black, g.reason || 'Finished')) : [el('p', 'No completed games yet.')]));
  $('#login').hidden = true; $('#dashboard').hidden = false; $('#logout').hidden = false; $('#error').textContent = '';
}
async function refresh() { try { render(await api('data')); } catch (e) { $('#error').textContent = e.message; if ($('#dashboard').hidden) $('#login-note').textContent = e.message; } }
for (const name of ['help','promo','gift','announce','send','daily','welcome','referral','prizes','tournament','auto','invite']) {
  const b = el('button', '/' + name); b.type = 'button'; b.onclick = () => { $('#command').value = '/' + name + ' '; $('#command').focus(); }; $('#commands').append(b);
}
$('#command-form').onsubmit = async e => { e.preventDefault(); try { const r = await api('command', { command: $('#command').value.trim() }); $('#answer').hidden = false; $('#answer').textContent = typeof r.answer === 'string' ? r.answer : JSON.stringify(r.answer, null, 2); await refresh(); } catch (err) { $('#answer').hidden = false; $('#answer').textContent = err.message; } };
$('#refresh').onclick = refresh;
$('#logout').onclick = async () => { await api('logout', {}); location.reload(); };
const key = location.hash.slice(1);
if (key) {
  history.replaceState(null, '', '/owner');
  try { await api('session', { token: key }); } catch (e) { $('#login-note').textContent = e.message; }
}
await refresh();
