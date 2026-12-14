// DB Companion: show the current journey state collected by boot.js.
// View 1 (overview): arrival and departure columns, each with its own train,
// time, platform and a traffic-light delay bubble.
// View 2 (details): full information per leg, the transfer time and the
// original text of the last notification.
// Swipe left/right switches the view, up/down scrolls the details.
// NOTE: no array arguments to g.setColor -- the 3-argument form is the only
// one that works on-device.
Bangle.loadWidgets();

const W = g.getWidth();
const AR = Bangle.appRect;
const TOP = AR.y, AH = AR.h;
const COL_L = Math.round(W * 0.28);
const COL_R = Math.round(W * 0.72);
const HEAD_Y = Math.round(TOP + AH * 0.075);
const TRAIN_Y = Math.round(TOP + AH * 0.185);
const TIME_Y = Math.round(TOP + AH * 0.335);
const GLEIS_Y = Math.round(TOP + AH * 0.47);
const LABEL_Y = Math.round(TOP + AH * 0.575);
const DELAY_Y = Math.round(TOP + AH * 0.68);
const TRANSFER_Y = Math.round(TOP + AH * 0.81);
const STAMP_Y = Math.round(TOP + AH * 0.945);
const EMPTY_Y = Math.round(TOP + AH * 0.25);
const HINT_Y = Math.round(TOP + AH * 0.38);
const FONT_SMALL = Math.max(10, Math.round(AH / 16));
const FONT_TRAIN = Math.max(13, Math.round(AH / 13));
const FONT_TIME = Math.max(22, Math.round(AH / 6.8));
const FONT_LABEL = Math.max(9, Math.round(AH / 17));
const BUBBLE_R = Math.max(3, Math.round(AH / 40));
const BUBBLE_DX = 26; // overview: bubble sits this far left of the column center
const MARGIN = 8;    // details: left margin
const RH = Math.max(14, Math.round(AH / 8)); // one details row

let view = 0;      // 0 = overview, 1 = details
let scroll = 0;    // details scroll offset in pixels
let scrollMax = 0; // recomputed by drawDetails

// "14:30" -> minutes since midnight; state times are pre-normalized by boot.js
function parseHM(s) {
  const i = s.indexOf(":");
  if (i < 1) return null;
  const h = parseInt(s.slice(0, i), 10);
  const m = parseInt(s.slice(i + 1), 10);
  if (isNaN(h) || isNaN(m) || h > 24 || m > 59) return null;
  return h * 60 + m;
}

// minutes between arrival and departure, or null if not computable
function transferMin(state) {
  if (!state.arrTime || !state.depTime) return null;
  const a = parseHM(state.arrTime), d = parseHM(state.depTime);
  if (a === null || d === null) return null;
  return d < a ? d + 24 * 60 - a : d - a; // departure after midnight wraps
}

// traffic-light bubble plus text for one leg's delay; (bx, y) = bubble center.
// Colors are pure palette values: the screen is 3-bit, anything in between
// is dithered. An unknown delay is a hollow circle instead of a gray fill.
function drawDelayRow(bx, y, delay, cancelled) {
  let text, cr, cg, cb;
  if (cancelled) { text = "fällt aus"; cr = 1; cg = 0; cb = 0; }
  else if (delay === undefined) { text = "--"; cr = 0; cg = 0; cb = 0; }
  else if (delay === 0) { text = "pünktlich"; cr = 0; cg = 1; cb = 0; }
  else { text = "+" + delay + " Min"; cr = 1; cg = 1; cb = 0; }
  g.setFont("Vector", FONT_TRAIN);
  if (delay === undefined && !cancelled) g.drawCircle(bx, y, BUBBLE_R);
  else {
    g.setColor(cr, cg, cb);
    g.fillCircle(bx, y, BUBBLE_R);
  }
  g.setColor(0, 0, 0);
  g.setFontAlign(-1, 0);
  g.drawString(text, bx + BUBBLE_R + 5, y);
  g.setFontAlign(0, 0);
}

// "Stand" line shared by both views: show a hint when over 12h old
function staleStr(state) {
  return state.stamp && Date.now() - state.stamp > 12 * 60 * 60 * 1000;
}

// small page indicator at the bottom right: overview left, details right.
// The active view is a filled dot, the other a hollow ring (no fractional
// grays: the screen dithers them).
function drawDots() {
  const y = AR.y2 - 4;
  const r = Math.max(2, Math.round(AH / 60));
  const gap = 2 * r + 5;
  g.setColor(0, 0, 0);
  for (let i = 0; i < 2; i++) {
    const x = W - 10 - (1 - i) * gap;
    if (i === view) g.fillCircle(x, y, r);
    else g.drawCircle(x, y, r - 1);
  }
}

function drawOverview(state) {
  // two columns: arrival on the left, departure on the right
  g.setFont("Vector", FONT_SMALL);
  g.drawString("Ankunft", COL_L, HEAD_Y);
  g.drawString("Abfahrt", COL_R, HEAD_Y);
  g.setFont("Vector", FONT_TRAIN);
  g.drawString(state.arrTrain || state.train || "-", COL_L, TRAIN_Y);
  g.drawString(state.depTrain || state.train || "-", COL_R, TRAIN_Y);
  g.setFont("Vector", FONT_TIME);
  g.drawString(state.arrTime || "--:--", COL_L, TIME_Y);
  g.drawString(state.depTime || "--:--", COL_R, TIME_Y);
  g.setFont("Vector", FONT_SMALL);
  g.drawString("Gleis " + (state.arrPlat || state.platform || "-"), COL_L, GLEIS_Y);
  g.drawString("Gleis " + (state.depPlat || "-"), COL_R, GLEIS_Y);

  g.setFont("Vector", FONT_LABEL);
  g.drawString("Verspätung", W / 2, LABEL_Y);
  drawDelayRow(COL_L - BUBBLE_DX, DELAY_Y,
    state.arrDelay !== undefined ? state.arrDelay : state.delay,
    state.cancelled || state.arrCancelled);
  drawDelayRow(COL_R - BUBBLE_DX, DELAY_Y,
    state.depDelay !== undefined ? state.depDelay : state.delay,
    state.cancelled || state.depCancelled);

  g.setFont("Vector", FONT_TRAIN);
  const t = transferMin(state);
  if (t !== null) g.drawString("Umstiegszeit " + t + " Min", W / 2, TRANSFER_Y);

  g.setFont("Vector", FONT_SMALL);
  g.drawString("Stand: " + (state.clock || "?") + (staleStr(state) ? " (alt)" : ""),
    W / 2, STAMP_Y);
}

// word-wrapped text at the current font, at most one screen line per word
function wrapWords(s, maxW) {
  const lines = [];
  let line = "";
  const words = s.split(" ");
  for (let i = 0; i < words.length; i++) {
    const t = line ? line + " " + words[i] : words[i];
    if (line && g.stringWidth(t) > maxW) { lines.push(line); line = words[i]; }
    else line = t;
  }
  if (line) lines.push(line);
  return lines;
}

function drawDetails(state) {
  // clip to the app area so scrolled rows never touch the widgets
  g.setClipRect(AR.x, AR.y, AR.x2, AR.y2);
  g.setFontAlign(-1, 0);
  let y = TOP - scroll;
  const rowY = () => { const cy = y + RH / 2; y += RH; return cy; };

  g.setFont("Vector", FONT_SMALL);
  g.drawString("Ankunft", MARGIN, rowY());
  g.setFont("Vector", FONT_TRAIN);
  g.drawString(state.arrTrain || state.train || "-", MARGIN, rowY());
  g.drawString((state.arrTime || "--:--") + "  Gleis " +
    (state.arrPlat || state.platform || "-"), MARGIN, rowY());
  drawDelayRow(MARGIN + BUBBLE_R, rowY(),
    state.arrDelay !== undefined ? state.arrDelay : state.delay,
    state.cancelled || state.arrCancelled);

  g.setFont("Vector", FONT_SMALL);
  g.drawString("Abfahrt", MARGIN, rowY());
  g.setFont("Vector", FONT_TRAIN);
  g.drawString(state.depTrain || state.train || "-", MARGIN, rowY());
  g.drawString((state.depTime || "--:--") + "  Gleis " +
    (state.depPlat || "-"), MARGIN, rowY());
  drawDelayRow(MARGIN + BUBBLE_R, rowY(),
    state.depDelay !== undefined ? state.depDelay : state.delay,
    state.cancelled || state.depCancelled);

  const t = transferMin(state);
  if (t !== null) {
    g.setFont("Vector", FONT_TRAIN);
    g.drawString("Umstiegszeit " + t + " Min", MARGIN, rowY());
  }

  if (state.raw) {
    g.setFont("Vector", FONT_SMALL);
    g.drawString("Letzte Meldung:", MARGIN, rowY());
    const parts = state.raw.split("\n");
    for (let i = 0; i < parts.length; i++) {
      if (!parts[i]) continue;
      const lines = wrapWords(parts[i], W - 2 * MARGIN);
      for (let j = 0; j < lines.length; j++) g.drawString(lines[j], MARGIN, rowY());
    }
  }

  g.setFont("Vector", FONT_SMALL);
  g.drawString("Stand: " + (state.clock || "?") + (staleStr(state) ? " (alt)" : ""),
    MARGIN, rowY());

  // content height does not depend on the scroll offset
  scrollMax = Math.max(0, y - scroll - TOP - AH);
  g.setFontAlign(0, 0);
  g.setClipRect(0, 0, W - 1, g.getHeight() - 1);
}

function draw() {
  g.reset();
  g.clearRect(AR.x, AR.y, AR.x2, AR.y2);
  const state = require("Storage").readJSON("dbcompanion.json", true);
  g.setFontAlign(0, 0);
  const hasJourney = state && (state.train || state.arrTrain || state.depTrain);
  const hasState = state && (hasJourney || state.raw);
  if (!hasState || (view === 0 && !hasJourney)) {
    g.setFont("Vector", FONT_SMALL);
    g.drawString("Noch keine Reiseinfo", W / 2, EMPTY_Y);
    g.drawString("DB Navigator auf dem", W / 2, HINT_Y);
    g.drawString("Telefon startet und sendet", W / 2, HINT_Y + FONT_SMALL * 1.5);
    g.drawString("dann Benachrichtigungen.", W / 2, HINT_Y + FONT_SMALL * 3);
  } else if (view === 0) {
    drawOverview(state);
  } else {
    drawDetails(state);
    if (scroll > scrollMax) { scroll = scrollMax; drawDetails(state); }
  }
  drawDots();
  Bangle.drawWidgets();
}

Bangle.on("message", (type, msg) => {
  // redraw live when a matching notification arrives; removals keep the state
  if (msg && msg.t !== "remove") draw();
});

Bangle.setUI({ mode: "custom", back: () => load(), swipe: (lr, ud) => {
  if (lr) { // swipe left shows the details, swipe right returns the overview
    view = lr < 0 ? 1 : 0;
    scroll = 0;
    draw();
  } else if (view === 1) { // in the details: up/down scrolls the content
    scroll = scroll - ud * RH * 2;
    if (scroll < 0) scroll = 0;
    if (scroll > scrollMax) scroll = scrollMax;
    draw();
  }
} });
draw();
