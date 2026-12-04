import type { Recording, TeamMeta } from '@fgm/sim';
import type { View } from './timeline.js';

const FIELD_HALF = 26.65, VIEW_H = 56.5, HASH = 3.08, RADIUS = 0.88;
/** Broadcast-style short labels. */
const LABEL: Record<string, string> = { OT: 'T', OG: 'G', EDGE: 'DE', IDL: 'DT' };
const GRASS_A = '#1f4d2e', GRASS_B = '#235634', LINE = 'rgba(255,255,255,0.78)';

export interface Lines { losX: number; firstDownX: number }
export interface Camera { x: number }
/**
 * Weather on the field, from the record (the viewer only draws): snow cover 0..1 (builds up over the game), falling snow and rain
 * intensities 0..1, the wind (mph, and its angle in field coordinates) for the slant, the time in seconds for the animation, and
 * whether motion is reduced (then nothing falls; rain shows as a sparse static overlay).
 */
export interface Weather { cover: number; snow: number; rain: number; windMph: number; windAngle: number; now: number; reduced: boolean }
/** A stable pseudo-random number in 0..1 for particle k. */
const hash = (k: number) => { const s = Math.sin(k * 12.9898 + 78.233) * 43758.5453; return s - Math.floor(s); };

export function drawScene(ctx: CanvasRenderingContext2D, w: number, h: number, rec: Recording, view: View, cam: Camera, lines: Lines | null, fx?: Weather): void {
  const S = h / VIEW_H, X = (x: number) => w / 2 + (x - cam.x) * S, Y = (y: number) => h / 2 + y * S;
  ctx.fillStyle = '#163a22'; ctx.fillRect(0, 0, w, h);
  for (let yd = -10; yd < 110; yd += 5) { ctx.fillStyle = (Math.floor(yd / 5) % 2 === 0) ? GRASS_A : GRASS_B; ctx.fillRect(X(yd), Y(-FIELD_HALF), 5 * S + 0.5, 2 * FIELD_HALF * S); }
  endZone(ctx, X(-10), Y(-FIELD_HALF), 10 * S, 2 * FIELD_HALF * S, rec.home);
  endZone(ctx, X(100), Y(-FIELD_HALF), 10 * S, 2 * FIELD_HALF * S, rec.away);
  // Wet turf darkens; snow lies on the field under the players and builds up, the lines fading beneath it.
  if (fx && fx.rain > 0) { ctx.fillStyle = `rgba(0,0,0,${0.1 + 0.1 * fx.rain})`; ctx.fillRect(0, 0, w, h); }
  if (fx && fx.cover > 0) snowLayer(ctx, w, h, X(-10), 120 * S, fx.cover, S);
  const fade = fx ? 1 - 0.6 * fx.cover : 1;
  ctx.globalAlpha = fade;
  ctx.strokeStyle = LINE; ctx.lineWidth = 1.5; ctx.beginPath();
  for (let yd = 0; yd <= 100; yd += 5) { ctx.moveTo(X(yd), Y(-FIELD_HALF)); ctx.lineTo(X(yd), Y(FIELD_HALF)); }
  ctx.stroke();
  ctx.lineWidth = 1; ctx.beginPath();
  for (let yd = 1; yd < 100; yd++) for (const y of [-FIELD_HALF + 0.4, -HASH, HASH, FIELD_HALF - 0.4]) { ctx.moveTo(X(yd), Y(y - 0.35)); ctx.lineTo(X(yd), Y(y + 0.35)); }
  ctx.stroke();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3; ctx.strokeRect(X(-10), Y(-FIELD_HALF), 120 * S, 2 * FIELD_HALF * S);
  ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.font = `700 ${Math.round(S * 2)}px Georgia, 'Times New Roman', serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (let yd = 10; yd <= 90; yd += 10) { const n = String(yd > 50 ? 100 - yd : yd); for (const y of [-14.6, 14.6]) ctx.fillText(n, X(yd), Y(y)); }
  ctx.globalAlpha = 1;
  if (lines) {
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#4aa3ff'; ctx.beginPath(); ctx.moveTo(X(lines.losX), Y(-FIELD_HALF)); ctx.lineTo(X(lines.losX), Y(FIELD_HALF)); ctx.stroke();
    if (lines.firstDownX > 0 && lines.firstDownX < 100) { ctx.strokeStyle = '#ffd23f'; ctx.beginPath(); ctx.moveTo(X(lines.firstDownX), Y(-FIELD_HALF)); ctx.lineTo(X(lines.firstDownX), Y(FIELD_HALF)); ctx.stroke(); }
  }
  const r = RADIUS * S;
  view.actors.forEach((a, k) => {
    const team = a.side === 'home' ? rec.home : rec.away, x = X(view.pos[2 * k]), y = Y(view.pos[2 * k + 1]);
    ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.beginPath(); ctx.arc(x + 1.5, y + 2.5, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = team.colors.primary; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    // Home: solid ring. Away: dashed ring. Ball carrier: thick gold ring.
    const holder = view.holder === k;
    ctx.lineWidth = holder ? 3.5 : 2; ctx.strokeStyle = holder ? '#ffd23f' : team.colors.text;
    ctx.setLineDash(a.side === 'away' && !holder ? [r * 0.55, r * 0.4] : []); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = team.colors.text; const label = LABEL[a.pos] ?? a.pos;
    ctx.font = `700 ${Math.max(9, Math.round(r * (label.length > 1 ? 0.95 : 1.1)))}px system-ui, 'Segoe UI', sans-serif`;
    ctx.fillText(label, x, y + 0.5);
  });
  // Kick and pass arcs: the ball's recent flight, lifted by its height like the ball itself.
  if (view.trail.length > 1) {
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 2; ctx.setLineDash([4, 5]); ctx.beginPath();
    view.trail.forEach(([x, y, z], i) => { const px = X(x), py = Y(y) - Math.max(0, z - 1) * S * 0.35; if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); });
    ctx.stroke(); ctx.setLineDash([]);
  }
  // Penalty flags where the fouls were called.
  for (const [fx, fy] of view.flags) {
    const x = X(fx), y = Y(fy) + r * 2.4, fw = S * 1.4, fh = S * 0.95;
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(x - fw / 2 + 2, y - fh / 2 + 3, fw, fh);
    ctx.fillStyle = '#ffd400'; ctx.strokeStyle = '#1a1500'; ctx.lineWidth = 1.5; ctx.fillRect(x - fw / 2, y - fh / 2, fw, fh); ctx.strokeRect(x - fw / 2, y - fh / 2, fw, fh);
  }
  const [bx, by, bz] = view.ball, lift = Math.max(0, bz - 1) * S * 0.35, grow = 1 + Math.max(0, bz) * 0.06;
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(X(bx), Y(by), S * 0.4, S * 0.26, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#8a4b22'; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.ellipse(X(bx), Y(by) - lift, S * 0.44 * grow, S * 0.28 * grow, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  if (fx) precipitation(ctx, w, h, fx, cam.x * S);
}

/** Snow on the field: an even white layer at `cover`, with soft drifts so it doesn't read as fog. Field-anchored (scrolls with the camera). */
function snowLayer(ctx: CanvasRenderingContext2D, w: number, h: number, x0: number, width: number, cover: number, S: number): void {
  ctx.fillStyle = `rgba(236,241,245,${cover})`; ctx.fillRect(x0, 0, width, h);
  ctx.fillStyle = `rgba(255,255,255,${0.35 * cover})`;
  for (let k = 0; k < 90; k++) {
    const x = x0 + hash(k) * width, y = h * hash(k + 500), r = S * (1.5 + 3.5 * hash(k + 900));
    if (x < -r || x > w + r) continue;
    ctx.beginPath(); ctx.ellipse(x, y, r * 1.8, r, 0, 0, Math.PI * 2); ctx.fill();
  }
}

/** Falling snow and rain over the scene, slanted by the wind. Reduced motion: no falling particles; rain becomes a sparse static overlay. */
function precipitation(ctx: CanvasRenderingContext2D, w: number, h: number, fx: Weather, camPx: number): void {
  const slant = Math.max(-0.9, Math.min(0.9, (fx.windMph / 30) * Math.cos(fx.windAngle)));
  if (fx.rain > 0) {
    const n = Math.round((fx.reduced ? 40 : 260) * fx.rain), len = Math.min(w, h) * 0.045, t = fx.reduced ? 0 : fx.now;
    ctx.strokeStyle = 'rgba(200,215,230,0.45)'; ctx.lineWidth = 1.2; ctx.beginPath();
    for (let k = 0; k < n; k++) {
      const fall = h * 1.6, y = ((hash(k) * fall + t * h * 1.8) % fall) - len, x = (((hash(k + 300) * w - camPx * 0.2 + slant * y) % w) + w) % w;
      ctx.moveTo(x, y); ctx.lineTo(x + slant * len, y + len);
    }
    ctx.stroke();
  }
  if (fx.snow > 0 && !fx.reduced) {
    const n = Math.round(220 * fx.snow), t = fx.now;
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (let k = 0; k < n; k++) {
      const r = 1 + 2.2 * hash(k + 700), fall = h + 20, y = ((hash(k) * fall + t * (18 + 22 * r)) % fall) - 10;
      const x = (((hash(k + 300) * w + slant * y * 0.6 + Math.sin(t * 1.3 + k) * 6 - camPx * 0.2) % w) + w) % w;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
  }
}

function endZone(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, team: TeamMeta): void {
  ctx.fillStyle = team.colors.primary; ctx.globalAlpha = 0.6; ctx.fillRect(x, y, w, h); ctx.globalAlpha = 1;
  ctx.save(); ctx.translate(x + w / 2, y + h / 2); ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = team.colors.text; ctx.font = `800 ${Math.round(w * 0.45)}px system-ui, 'Segoe UI', sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(team.nickname.toUpperCase(), 0, 0); ctx.restore();
}
