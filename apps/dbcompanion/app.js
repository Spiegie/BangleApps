// DB Companion: show the current journey state collected by boot.js.
// Two columns: arrival (Ankunft) on the left, departure (Abfahrt) on the
// right, each with its own train, time, platform and delay. The delay status
// is shown as a traffic-light bubble next to the text.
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
const BUBBLE_DX = 26; // bubble sits this far left of the column center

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

// traffic-light bubble plus text for one leg's delay
function drawLegDelay(colX, delay, cancelled) {
  let text, color;
  if (cancelled) { text = "fällt aus"; color = [1, 0, 0]; }
  else if (delay === undefined) { text = "--"; color = [0.5, 0.5, 0.5]; }
  else if (delay === 0) { text = "pünktlich"; color = [0, 1, 0]; }
  else { text = "+" + delay + " Min"; color = [1, 1, 0]; }
  const bx = colX - BUBBLE_DX;
  g.setFont("Vector", FONT_TRAIN);
  g.setColor(color[0], color[1], color[2]);
  g.fillCircle(bx, DELAY_Y, BUBBLE_R);
  g.setColor(0, 0, 0);
  g.setFontAlign(-1, 0);
  g.drawString(text, bx + BUBBLE_R + 5, DELAY_Y);
  g.setFontAlign(0, 0);
}

function draw() {
  g.reset();
  g.clearRect(AR.x, AR.y, AR.x2, AR.y2);
  const state = require("Storage").readJSON("dbcompanion.json", true);
  g.setFontAlign(0, 0);
  if (!state || (!state.train && !state.arrTrain && !state.depTrain)) {
    g.setFont("Vector", FONT_SMALL);
    g.drawString("Noch keine Reiseinfo", W / 2, EMPTY_Y);
    g.drawString("DB Navigator auf dem", W / 2, HINT_Y);
    g.drawString("Telefon startet und sendet", W / 2, HINT_Y + FONT_SMALL * 1.5);
    g.drawString("dann Benachrichtigungen.", W / 2, HINT_Y + FONT_SMALL * 3);
  } else {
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
    drawLegDelay(COL_L,
      state.arrDelay !== undefined ? state.arrDelay : state.delay,
      state.cancelled || state.arrCancelled);
    drawLegDelay(COL_R,
      state.depDelay !== undefined ? state.depDelay : state.delay,
      state.cancelled || state.depCancelled);

    g.setFont("Vector", FONT_TRAIN);
    const t = transferMin(state);
    if (t !== null) g.drawString("Umstiegszeit " + t + " Min", W / 2, TRANSFER_Y);

    // "Stand" line: show a hint when the info is over 12H old
    const stale = state.stamp && Date.now() - state.stamp > 12 * 60 * 60 * 1000;
    g.setFont("Vector", FONT_SMALL);
    g.drawString("Stand: " + (state.clock || "?") + (stale ? " (alt)" : ""), W / 2, STAMP_Y);
  }
  Bangle.drawWidgets();
}

Bangle.on("message", (type, msg) => {
  // redraw live when a matching notification arrives; removals keep the state
  if (msg && msg.t !== "remove") draw();
});

Bangle.setUI({ mode: "custom", back: () => load() });
draw();
