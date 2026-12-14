// DB Companion: show the current journey state collected by boot.js.
// Two columns: arrival (Ankunft) on the left, departure (Abfahrt) on the
// right, transfer time (Umstiegszeit) and delay in between.
// NOTE: no array arguments to g.setColor -- the 3-argument form is the only
// one that works on-device.
Bangle.loadWidgets();

const W = g.getWidth();
const AR = Bangle.appRect;
const TOP = AR.y, AH = AR.h;
const COL_L = Math.round(W * 0.28);
const COL_R = Math.round(W * 0.72);
const TRAIN_Y = Math.round(TOP + AH * 0.14);
const LABEL_Y = Math.round(TOP + AH * 0.275);
const TIME_Y = Math.round(TOP + AH * 0.43);
const GLEIS_Y = Math.round(TOP + AH * 0.555);
const TRANSFER_Y = Math.round(TOP + AH * 0.69);
const DELAY_Y = Math.round(TOP + AH * 0.815);
const STAMP_Y = Math.round(TOP + AH * 0.945);
const EMPTY_Y = Math.round(TOP + AH * 0.25);
const HINT_Y = Math.round(TOP + AH * 0.38);
const FONT_TRAIN = Math.max(16, Math.round(AH / 11));
const FONT_TIME = Math.max(22, Math.round(AH / 6.8));
const FONT_SMALL = Math.max(10, Math.round(AH / 16));
const FONT_DELAY = Math.max(14, Math.round(AH / 13));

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

function draw() {
  g.reset();
  g.clearRect(AR.x, AR.y, AR.x2, AR.y2);
  const state = require("Storage").readJSON("dbcompanion.json", true);
  g.setFontAlign(0, 0);
  if (!state || !state.train) {
    g.setFont("Vector", FONT_SMALL);
    g.drawString("Noch keine Reiseinfo", W / 2, EMPTY_Y);
    g.drawString("DB Navigator auf dem", W / 2, HINT_Y);
    g.drawString("Telefon startet und sendet", W / 2, HINT_Y + FONT_SMALL * 1.5);
    g.drawString("dann Benachrichtigungen.", W / 2, HINT_Y + FONT_SMALL * 3);
  } else {
    g.setFont("Vector", FONT_TRAIN);
    g.drawString(state.train, W / 2, TRAIN_Y);

    // two columns: arrival on the left, departure on the right
    g.setFont("Vector", FONT_SMALL);
    g.drawString("Ankunft", COL_L, LABEL_Y);
    g.drawString("Abfahrt", COL_R, LABEL_Y);
    g.setFont("Vector", FONT_TIME);
    g.drawString(state.arrTime || "--:--", COL_L, TIME_Y);
    g.drawString(state.depTime || "--:--", COL_R, TIME_Y);
    g.setFont("Vector", FONT_SMALL);
    g.drawString("Gleis " + (state.arrPlat || state.platform || "-"), COL_L, GLEIS_Y);
    g.drawString("Gleis " + (state.depPlat || "-"), COL_R, GLEIS_Y);

    g.setFont("Vector", FONT_DELAY);
    const t = transferMin(state);
    if (t !== null) g.drawString("Umstiegszeit " + t + " Min", W / 2, TRANSFER_Y);

    if (state.cancelled) {
      g.setColor(1, 0, 0);
      g.drawString("FÄLLT AUS", W / 2, DELAY_Y);
      g.setColor(0, 0, 0);
    } else if (state.delay !== undefined) {
      if (state.delay === 0) g.setColor(0, 1, 0);
      else g.setColor(1, 1, 0);
      g.drawString(state.delay === 0 ? "pünktlich" :
        "Verspätung +" + state.delay + " Min", W / 2, DELAY_Y);
      g.setColor(0, 0, 0);
    }

    // "Stand" line: show a hint when the info is over 12h old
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
