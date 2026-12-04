import type { GameRecord, Recording } from '@fgm/sim';
import { cameraTarget, nextCamera } from './camera.js';
import { drawScene } from './draw.js';
import { attackDir, cardAt, clockText, locate, matchupText, positionsAt, rainLevel, scoreboardAt, snowCover, totalDuration } from './timeline.js';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $('field') as HTMLCanvasElement, ctx = canvas.getContext('2d')!;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const ord = (n: number) => ['1st', '2nd', '3rd', '4th'][n - 1] ?? `${n}th`;
const UNIT: Record<string, string> = { kickoff: 'Kickoff', punt: 'Punt', fieldGoal: 'Field goal', try: 'Try' };
/** A yard line in words: the offense's own territory below its 50. `attack` is the way the offense attacks this period. */
const spot = (x: number, offense: 'home' | 'away', attack: 1 | -1, rec: Recording) => {
  const own = attack > 0 ? x : 100 - x;
  if (own === 50) return 'midfield';
  const team = (own < 50) === (offense === 'home') ? rec.home : rec.away;
  return `${team.abbreviation} ${Math.round(own < 50 ? own : 100 - own)}`;
};

let rec: Recording, t = 0, speed = 1, playing = true, cam = { x: 30 }, last = 0, end = 0;
let shownPlay = -1, shownChecks = -1, shownPbp = -1;

async function load(): Promise<void> {
  const name = new URLSearchParams(location.search).get('rec') ?? 'recordings/scrimmage.json';
  try {
    const res = await fetch(name);
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    rec = await res.json() as Recording;
  } catch (e) {
    $('status').textContent = `Could not load ${name}: ${(e as Error).message}. Create one with: npm run lab -- scrimmage (or game)`;
    $('status').hidden = false; return;
  }
  end = totalDuration(rec);
  for (const [side, team] of [['home', rec.home], ['away', rec.away]] as const) {
    const chip = $(`${side}-chip`); chip.textContent = team.abbreviation; chip.style.background = team.colors.primary; chip.style.color = team.colors.text;
    chip.title = `${team.city} ${team.nickname} (${side === 'home' ? 'solid rings' : 'dashed rings'})`;
    $(`${side}-name`).textContent = `${team.city} ${team.nickname}`;
  }
  ($('scrub') as HTMLInputElement).max = String(end);
  const game = 'weather' in rec ? rec as GameRecord : null, head = $('matchup');
  if (game) { head.replaceChildren(...matchupText(game).map(line => { const d = document.createElement('div'); d.textContent = line; return d; })); head.hidden = false; }
  requestAnimationFrame(frame);
}

function frame(now: number): void {
  const dt = last ? Math.min(0.05, (now - last) / 1000) : 0; last = now;
  if (playing) { t = Math.min(end, t + dt * speed); if (t >= end) playing = false; }
  const view = positionsAt(rec, t), board = scoreboardAt(rec, t), loc = locate(rec, t);
  const dir = attackDir(view.play);
  cam.x = nextCamera(cam.x, cameraTarget(view.ball[0], dir), dt, reduced.matches);
  const r = canvas.getBoundingClientRect(), dpr = devicePixelRatio || 1;
  if (canvas.width !== Math.round(r.width * dpr) || canvas.height !== Math.round(r.height * dpr)) { canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const upcoming = rec.plays[loc.phase === 'play' ? loc.playIndex : loc.playIndex + 1], kick = upcoming?.kind === 'special' ? upcoming : undefined;
  const wx = (rec as Partial<GameRecord>).weather;
  const fx = wx && wx.roof !== 'dome' ? { cover: snowCover(rec, t), snow: wx.sky === 'snow' ? wx.intensity : 0, rain: rainLevel(rec), windMph: wx.windMph, windAngle: wx.windAngle, now: now / 1000, reduced: reduced.matches } : undefined;
  drawScene(ctx, r.width, r.height, rec, view, cam, { losX: board.losX, firstDownX: kick ? -1 : board.firstDownX }, fx);
  updateText(board, loc.playIndex, loc.phase === 'play' ? loc.local : Infinity);
  if (kick) $('situation').textContent = `${UNIT[kick.phase ?? ''] ?? 'Special teams'} · ${spot(kick.losX, kick.offense, attackDir(kick), rec)}`;
  const card = cardAt(rec, t), cardEl = $('card');
  if (card) { cardEl.textContent = card; cardEl.hidden = false; } else cardEl.hidden = true;
  ($('scrub') as HTMLInputElement).value = String(t);
  $('play').textContent = playing ? 'Pause' : 'Play';
  requestAnimationFrame(frame);
}

function updateText(b: ReturnType<typeof scoreboardAt>, playIndex: number, local: number): void {
  $('home-score').textContent = String(b.home); $('away-score').textContent = String(b.away);
  $('situation').textContent = `${ord(b.down)} & ${b.distance >= 100 - (b.attack > 0 ? b.losX : 100 - b.losX) ? 'Goal' : b.distance} · ${spot(b.losX, b.offense, b.attack, rec)}`;
  $('possession').textContent = `${(b.offense === 'home' ? rec.home : rec.away).abbreviation} ball`;
  const clockEl = $('clock');
  if (b.quarter !== undefined && b.clock !== undefined) {
    clockEl.textContent = `${b.quarter > 4 ? 'OT' : ord(b.quarter)} · ${clockText(b.clock)}`; clockEl.hidden = false;
    if (b.timeouts) for (const side of ['home', 'away'] as const) { const n = b.timeouts[side]; const el = $(`${side}-timeouts`); el.textContent = '●'.repeat(n) + '○'.repeat(Math.max(0, 3 - n)); el.title = `${n} timeout${n === 1 ? '' : 's'} left`; }
  } else clockEl.hidden = true;
  const p = rec.plays[playIndex];
  $('call').textContent = p.kind === 'abstractPunt' ? 'Punt (stand-in)' : p.kind === 'special' ? `${UNIT[p.phase ?? ''] ?? 'Special teams'}: ${p.offenseCall.name} vs ${p.defenseCall.name}`
    : p.kind === 'marker' ? '' : p.defenseCall.name ? `${p.offenseCall.name} vs ${p.defenseCall.name}` : p.offenseCall.name;
  const banner = $('banner');
  if (p.kind === 'abstractPunt' && Number.isFinite(local)) { banner.textContent = p.summary; banner.hidden = false; } else banner.hidden = true;
  const doneThrough = Number.isFinite(local) ? playIndex - 1 : playIndex;
  if (doneThrough !== shownPbp) {
    shownPbp = doneThrough;
    $('pbp').replaceChildren(...rec.plays.slice(0, doneThrough + 1).reverse().map(q => { const li = document.createElement('li'); li.textContent = q.summary; return li; }));
  }
  const visible = p.checks.filter(c => c.t <= local).length;
  if (playIndex !== shownPlay || visible !== shownChecks) {
    shownPlay = playIndex; shownChecks = visible;
    $('checks').replaceChildren(...p.checks.slice(0, visible).map(c => {
      const li = document.createElement('li'); li.className = c.ok ? 'ok' : 'bad';
      const time = document.createElement('time'); time.textContent = `${c.t.toFixed(1)}s`;
      const kind = document.createElement('strong'); kind.textContent = c.kind;
      const text = document.createElement('span'); text.textContent = `${c.actors.join(' vs ')}: ${c.outcome}`;
      li.append(time, kind, text); return li;
    }));
    const list = $('checks'); list.scrollTop = list.scrollHeight;
  }
}

function seekPlay(delta: number): void {
  const i = Math.max(0, Math.min(rec.plays.length - 1, locate(rec, t).playIndex + delta));
  t = rec.plays[i].startT; shownPlay = -1;
}
const setSpeed = (v: number) => { speed = v; document.querySelectorAll<HTMLButtonElement>('[data-speed]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.speed) === v))); };

$('play').onclick = () => { if (t >= end) t = 0; playing = !playing; };
$('back').onclick = () => { t = Math.max(0, t - 5); };
$('fwd').onclick = () => { t = Math.min(end, t + 5); };
$('prev').onclick = () => seekPlay(-1);
$('next').onclick = () => seekPlay(1);
$('scrub').oninput = (e) => { t = Number((e.target as HTMLInputElement).value); };
document.querySelectorAll<HTMLButtonElement>('[data-speed]').forEach(b => { b.onclick = () => setSpeed(Number(b.dataset.speed)); });
($('audience') as HTMLInputElement).onchange = (e) => { document.body.classList.toggle('audience', (e.target as HTMLInputElement).checked); };
addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).tagName === 'INPUT' && (e.target as HTMLInputElement).type === 'range' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) return;
  if (e.key === ' ') { e.preventDefault(); $('play').click(); }
  else if (e.key === 'ArrowLeft') t = Math.max(0, t - 5);
  else if (e.key === 'ArrowRight') t = Math.min(end, t + 5);
  else if (e.key === 'p' || e.key === 'P') seekPlay(-1);
  else if (e.key === 'n' || e.key === 'N') seekPlay(1);
  else if (['1', '2', '3', '4'].includes(e.key)) setSpeed([0.25, 0.5, 1, 2][Number(e.key) - 1]);
});
setSpeed(1);
void load();
