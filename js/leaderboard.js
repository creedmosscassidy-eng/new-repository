'use strict';   // part of the Me Tanks game script; see index.html for the load order
// ---------- Leaderboard ----------
// Kills (by tank type) and deaths for each player. Single player: the whole run, until you go back to the menu.
// Multiplayer: the whole match, counted by the host and sent in every snapshot.
const LB_TROPHY = document.querySelector('.lbOpen svg').outerHTML;
const lbTankIcon = c => `<svg class="tk" viewBox="0 0 22 18" aria-hidden="true"><rect x="1" y="11" width="20" height="6" rx="3" fill="#3b3b3b"/><rect x="2.5" y="5" width="17" height="8" rx="2.5" fill="${c}" stroke="#0003"/><rect x="11" y="6.2" width="10" height="2.6" rx="1.3" fill="${c}" stroke="#0004" stroke-width=".8"/><circle cx="10" cy="7.5" r="4" fill="${c}" stroke="#0004"/><ellipse cx="9" cy="6" rx="1.6" ry="1" fill="#fff8"/></svg>`;
const lbEsc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
function lbRows() {
  if (!mp.active) return [{ name: 'You', color: PLAYER.color, d: runDeaths, k: runKills }];
  return mpPlayers().map(p => { const r = mp.lb[p.pid] || {}; return { name: p.pid === mp.localPid ? 'You' : p.name, color: mpColor(p.slot), d: r.d | 0, k: r.k || {} }; });
}
function lbHtml(rows, closeBtn) {
  const kinds = [...Object.values(TYPES).map(t => [t.name, t.color]), ['Players', '#fff4df']].filter(([n]) => rows.some(r => r.k[n]));
  const total = r => Object.values(r.k).reduce((a, b) => a + (b | 0), 0);
  const many = rows.length > 1;
  let h = `<div class="lbTitle">${LB_TROPHY}Leaderboard${closeBtn ? '<button class="x" aria-label="Close leaderboard">&times;</button>' : ''}</div><table><thead><tr><th></th>`;
  h += rows.map(r => `<th><span class="h"><span class="dot" style="background:${r.color}"></span><span class="n">${lbEsc(r.name)}</span></span></th>`).join('');
  h += `</tr></thead><tbody><tr class="big k"><td>Kills</td>${rows.map(r => `<td>${total(r)}</td>`).join('')}</tr>`;
  h += `<tr class="big d"><td>Deaths</td>${rows.map(r => `<td>${r.d}</td>`).join('')}</tr>`;
  h += `<tr class="sep"><td colspan="${rows.length + 1}"><div></div></td></tr>`;
  for (const [n, c] of kinds) {
    const best = Math.max(...rows.map(r => r.k[n] | 0));
    h += `<tr class="t"><td><span class="nmCell">${lbTankIcon(c)}${n}</span></td>` + rows.map(r => { const v = r.k[n] | 0; return `<td class="${v ? '' : 'zero'}${many && v && v === best ? ' lead' : ''}">${v || '–'}</td>`; }).join('') + '</tr>';
  }
  h += '</tbody></table>';
  if (!kinds.length) h += '<div class="none">No tanks destroyed yet</div>';
  return h;
}
let lbKey = '', lbSideKey = '', lbPausedIt = false;
const lbModalOpen = () => !$('lbModal').classList.contains('hidden');
function lbOpen() {
  if (lbModalOpen()) return lbClose();
  if (!mp.active && state === 'play' && !paused) { setPaused(true, false); lbPausedIt = true; }   // single player: the game waits while you read
  lbKey = ''; $('lbModal').classList.remove('hidden');
}
function lbClose() {
  $('lbModal').classList.add('hidden');
  if (lbPausedIt && !mp.active && paused) setPaused(false);
  lbPausedIt = false;
}
document.querySelectorAll('.lbOpen').forEach(b => b.addEventListener('click', e => { e.currentTarget.blur(); lbOpen(); }));
$('lbModal').addEventListener('click', e => { if (e.target.id === 'lbModal' || e.target.closest('.x')) lbClose(); });
function lbTick() {
  const inGame = mp.active ? mp.phase !== 'lobby' : gameStarted;
  const fs = isFullscreen(), touchPlay = document.body.classList.contains('touchPlay');
  const r = $('wrap').getBoundingClientRect();
  // beside the board on a computer when the window has room for it; full screen hides it so the board can grow
  const side = inGame && !fs && !touchPlay && r.right + 14 + 230 + 12 <= innerWidth;
  const btn = inGame && !side && (!fs || isTouch);
  document.querySelectorAll('.lbOpen').forEach(b => b.classList.toggle('hidden', !btn));
  if ((!inGame || side || (fs && !isTouch)) && lbModalOpen()) lbClose();
  const sideEl = $('lbSide'); sideEl.classList.toggle('hidden', !side);
  const rows = lbRows(), key = JSON.stringify(rows);
  if (side) {
    const pos = `${Math.round(r.right + 14)}|${Math.round(r.top)}|${Math.round(r.height)}`;
    if (pos !== lbSideKey) { lbSideKey = pos; sideEl.style.left = `${Math.round(r.right + 14)}px`; sideEl.style.top = `${Math.round(r.top)}px`; sideEl.style.maxHeight = `${Math.round(r.height)}px`; }
    if (key !== sideEl.dataset.key) { sideEl.dataset.key = key; $('lbSideCard').innerHTML = lbHtml(rows, false); }
  }
  if (lbModalOpen() && key !== lbKey) { lbKey = key; $('lbModalCard').innerHTML = lbHtml(rows, true); }
}
