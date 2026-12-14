// DB Companion: the current Deutsche Bahn journey (train, platform, delay),
// parsed from DB Navigator notifications by the boot code. The state is
// persisted, so it is still there after the notifications are gone.

Bangle.loadWidgets(); // widget bar stays visible, like in the clock

const W = g.getWidth();
const AR = Bangle.appRect;
const TOP = AR.y; // bottom of the widget bar
const AH = AR.h; // app area height
const TRAIN_Y = Math.round(TOP + AH * 0.20); // train designation
const HINT_Y = Math.round(TOP + AH * 0.38); // empty state: hint block
const LABEL_Y = Math.round(TOP + AH * 0.345); // "Gleis" label
const PLAT_Y = Math.round(TOP + AH * 0.545); // platform number, the hero
const DELAY_Y = Math.round(TOP + AH * 0.71); // delay / cancellation line
const STAMP_Y = Math.round(TOP + AH * 0.905); // last update
const FONT_TRAIN = Math.max(16, Math.round(AH / 11));
const FONT_LABEL = Math.max(11, Math.round(AH / 17));
const FONT_PLAT = Math.max(30, Math.round(AH / 4.6));
const FONT_DELAY = Math.max(15, Math.round(AH / 11));
const FONT_STAMP = Math.max(10, Math.round(AH / 16));

function draw() {
  g.reset();
  g.clearRect(AR.x, AR.y, AR.x2, AR.y2); // keep the widget bar at the top
  const state = require("Storage").readJSON("dbcompanion.json", true);
  g.setFontAlign(0, 0);

  if (!state || !state.train) {
    // waiting for the first usable DB Navigator notification
    g.setFont("Vector", FONT_DELAY);
    g.drawString("Keine DB-Reise", W / 2, Math.round(TOP + AH * 0.25));
    g.setFont("Vector", FONT_STAMP);
    g.wrapString("Benachrichtigungen der DB-Navigator-App werden hier " +
      "gespeichert, sobald sie über Gadgetbridge eintreffen.", W - 16)
      .forEach((line, i) =>
        g.drawString(line, W / 2, HINT_Y + i * (FONT_STAMP + 2)));
  } else {
    g.setFont("Vector", FONT_TRAIN);
    g.drawString(state.train, W / 2, TRAIN_Y);

    g.setFont("Vector", FONT_LABEL);
    g.drawString("Gleis", W / 2, LABEL_Y);
    g.setFont("Vector", FONT_PLAT);
    g.drawString(state.platform || "–", W / 2, PLAT_Y);

    if (state.cancelled) {
      g.setColor(1, 0, 0);
      g.setFont("Vector", FONT_DELAY);
      g.drawString("FÄLLT AUS", W / 2, DELAY_Y);
      g.setColor(0, 0, 0);
    } else if (state.delay !== undefined) {
      if (state.delay === 0) g.setColor(0, 1, 0); // green: on time
      else g.setColor(1, 1, 0); // yellow: delayed
      g.setFont("Vector", FONT_DELAY);
      g.drawString(state.delay === 0 ? "pünktlich" : "+" + state.delay + " Min",
        W / 2, DELAY_Y);
      g.setColor(0, 0, 0);
    }

    const stale = state.stamp && (Date.now() - state.stamp) > 12 * 60 * 60 * 1000;
    g.setFont("Vector", FONT_STAMP);
    g.drawString("Stand: " + (state.clock || "?") + (stale ? " (alt)" : ""),
      W / 2, STAMP_Y);
  }

  Bangle.drawWidgets();
}

// live update while the app is open (the boot code refreshes the state file)
Bangle.on("message", (type, msg) => {
  if (msg && msg.t !== "remove") draw();
});

Bangle.setUI({ mode: "custom", back: () => load() });
draw();
