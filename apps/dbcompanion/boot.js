// DB Companion: parse DB Navigator notifications (sent from the phone via
// Gadgetbridge) into a persistent trip state, so platform and delay survive
// the lifecycle of the notification itself.
(function () {
  const STATE_FILE = "dbcompanion.json";
  // only notifications from these sources are parsed
  const SRC_RE = /db\s*navigator|deutsche bahn/i;
  // "ICE 502", "RE 4711", "S 6", ...
  const TRAIN_RE = /\b(ICE|ECE|IC|EC|EN|TGV|RJ|NJ|IRE|RE|RB|S)\s?(\d{1,5})\b/i;
  // platform: "Gleis 8", "Bahnsteig 12 a", "... von Gleis 3"
  const PLATFORM_RE = /(?:^|\W)(?:gleis|bahnsteig|steig)\W{0,8}(\d{1,3}\s?[a-c]?)\b/i;
  // delay: "+15 Min", "+5 Minuten"
  const DELAY_RE = /\+(\d{1,3})\s*(?:min|minuten\b)/i;
  // cancellation: "fällt aus", "fällt heute aus", "ausgefallen", "Ausfall"
  const CANCEL_RE = /\bfällt[^.]{0,20}?\baus\b|\bausgefallen\b|\bausfall\b/i;

  Bangle.on("message", (type, msg) => {
    // a notification deleted on the phone must not touch the stored state
    if (!msg || msg.t === "remove") return;
    if (!msg.src || !SRC_RE.test(msg.src)) return;
    const text = (msg.title || "") + " " + (msg.subject || "") + " " + (msg.body || "");
    const train = text.match(TRAIN_RE);
    const platform = text.match(PLATFORM_RE);
    const delay = text.match(DELAY_RE);
    const cancelled = CANCEL_RE.test(text);
    if (!train && !platform && !delay && !cancelled) return; // nothing usable

    const storage = require("Storage");
    let state = storage.readJSON(STATE_FILE, true) || {};
    // a different train number means a new journey has started: start over
    if (train && state.train &&
        train[0].replace(/\s+/g, "") !== state.train.replace(/\s+/g, ""))
      state = {};
    if (train) state.train = train[0];
    if (platform) state.platform = platform[1].replace(/\s+/g, "").toUpperCase();
    if (delay) state.delay = parseInt(delay[1], 10);
    if (cancelled) state.cancelled = true;
    const d = new Date();
    state.clock = ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
    state.stamp = d.getTime();
    storage.writeJSON(STATE_FILE, state);
  });
})();
