// DB Companion: parse DB Navigator notifications (sent from the phone via
// Gadgetbridge) into a persistent trip state, so platform and delay survive
// the lifecycle of the notification itself.
//
// Parsing is done with manual string scanning instead of regexes wherever
// possible: Espruino's regex engine has no {m,n}/?/\b/(?:...), loses non-ASCII
// in regex literals, and can return partial matches with empty captures when
// an alternation group is followed by more pattern. The few regexes used here
// are shapes verified against the emulator: (x) capture, [ ]+ class+,
// literal tails and \s*.
(function () {
  const STATE_FILE = "dbcompanion.json";
  // only notifications from these sources are parsed
  const SRC_RE = /db\s*navigator|deutsche bahn/i;
  // "14:30" or "14.30" anywhere in a window (validated afterwards)
  const TIME_RE = /(\d+[:.]\d+)/;
  // "+15 Min", "+5 Minuten"
  const DELAY_RE = /\+(\d+)\s*min/i;
  // arrival / departure keywords start a window; umlaut keywords are matched
  // as strings, since lowercase() does not fold umlauts either
  const ARR_KW = ["ankunft", "ankommt", "kommt"];
  const DEP_KW = ["abfahrt", "fährt", "ab"];
  const PLAT_KW = ["gleis", "bahnsteig", "steig"];
  const TRAIN_KW = ["ice", "ece", "ic", "ec", "en", "tgv", "rj", "nj", "ire", "re", "rb", "s"];
  const WINDOW = 60;

  const isDigit = (c) => c >= "0" && c <= "9";
  const isLetter = (c) => (c >= "a" && c <= "z") || (c >= "A" && c <= "Z");

  // read a number at position i: ["12", endIndex] or null
  function readNumber(s, i) {
    let j = i;
    while (j < s.length && isDigit(s[j])) j++;
    return j > i ? [s.slice(i, j), j] : null;
  }

  // first occurrence of any word, required to stand between non-letters.
  // The loop is guaranteed to terminate even on a misbehaving indexOf():
  // every iteration requires p >= from and then sets from = p + 1, so
  // the scan position strictly increases and is bounded by the text length.
  function findWord(s, words) {
    let best = null;
    for (let w = 0; w < words.length; w++) {
      let from = 0;
      for (;;) {
        const p = s.indexOf(words[w], from);
        if (p < 0 || p < from) break;
        const before = p > 0 ? s[p - 1] : " ";
        const after = s[p + words[w].length] || " ";
        if (!isLetter(before) && !isLetter(after)) {
          if (!best || p < best.index) best = { index: p, word: words[w] };
          break;
        }
        from = p + 1;
      }
    }
    return best;
  }

  // "14:30"/"14.30" -> "14:30", or undefined when not a plausible time
  function normTime(s) {
    const c = s.indexOf(":");
    const d = s.indexOf(".");
    const i = c < 0 ? d : (d < 0 ? c : Math.min(c, d));
    if (i < 1) return;
    const h = parseInt(s.slice(0, i), 10);
    const m = parseInt(s.slice(i + 1), 10);
    if (isNaN(h) || isNaN(m) || h > 24 || m > 59) return;
    return h + ":" + ("0" + m).slice(-2);
  }

  // platform number after "Gleis"/"Bahnsteig"/"Steig" inside a window,
  // including an optional letter: "12 a" but not "12 an"
  function findPlatform(s) {
    const kw = findWord(s, PLAT_KW);
    if (!kw) return;
    let i = kw.index + kw.word.length;
    let skipped = 0;
    while (i < s.length && skipped < 4 && !isDigit(s[i]) &&
           (s[i] === " " || s[i] === ":" || s[i] === "." || s[i] === "-")) {
      i++; skipped++;
    }
    const n = readNumber(s, i);
    if (!n) return;
    let plat = n[0];
    const rest = s.slice(n[1]);
    if (rest.length >= 2 && rest[0] === " " && "abc".indexOf(rest[1]) >= 0 &&
        !isLetter(rest[2] || " "))
      plat += rest[1];
    else if (rest.length >= 1 && "abc".indexOf(rest[0]) >= 0 && !isLetter(rest[1] || " "))
      plat += rest[0];
    return plat.toUpperCase();
  }

  // text window from an arrival/departure keyword, cut before the next
  // section keyword (arrival window ends at a departure keyword and vice versa)
  function sectionWindow(s, starts, ends) {
    const start = findWord(s, starts);
    if (!start) return;
    let end = Math.min(s.length, start.index + WINDOW);
    const rest = s.slice(start.index + 1);
    for (let k = 0; k < ends.length; k++) {
      const hit = findWord(rest, [ends[k]]);
      if (hit && 1 + hit.index < end - start.index) end = start.index + 1 + hit.index;
    }
    return s.slice(start.index, end);
  }

  function findTime(s) {
    const m = s.match(TIME_RE);
    return m ? normTime(m[1]) : undefined;
  }

  // "ICE 502", "RE 4711", "S 6" -- train word plus number, uppercased
  function findTrain(s) {
    const kw = findWord(s, TRAIN_KW);
    if (!kw) return;
    let i = kw.index + kw.word.length;
    while (i < s.length && s[i] === " ") i++;
    const n = readNumber(s, i);
    if (!n) return;
    return kw.word.toUpperCase() + " " + n[0];
  }

  // "fällt ... aus" (checked as strings, case by case), "ausgefallen", "Ausfall"
  function findCancel(text) {
    const words = ["fällt", "Fällt", "FÄLLT"];
    for (let w = 0; w < words.length; w++) {
      const p = text.indexOf(words[w]);
      if (p >= 0 && text.slice(p, p + 30).indexOf("aus") >= 0) return true;
    }
    return text.indexOf("ausgefallen") >= 0 || text.indexOf("Ausgefallen") >= 0 ||
           text.indexOf("ausfall") >= 0 || text.indexOf("Ausfall") >= 0;
  }

  Bangle.on("message", (type, msg) => {
    // boot code runs on every start: nothing here may ever throw, so the
    // parse is wrapped and the stored state simply stays as it was on error
    try {
      // a notification deleted on the phone must not touch the stored state
      if (!msg || msg.t === "remove") return;
      if (!msg.src || !SRC_RE.test(msg.src)) return;
      // trailing sentinel: Espruino's indexOf matches a keyword at the very
      // end of the string when only the first characters are available, so a
      // keyword prefix as the last word would otherwise phantom-match
      const text = (msg.title || "") + " " + (msg.subject || "") + " " +
                   (msg.body || "") + " ";
      const lower = text.toLowerCase();
      const arrWin = sectionWindow(lower, ARR_KW, DEP_KW);
      const depWin = sectionWindow(lower, DEP_KW, ARR_KW);
      const train = findTrain(lower);
      // a bare platform is only kept when the text gives no arrival/departure context
      const platform = (!arrWin && !depWin) ? findPlatform(lower) : undefined;
      const delay = text.match(DELAY_RE);
      const cancelled = findCancel(text);
      const arrTime = arrWin ? findTime(arrWin) : undefined;
      const depTime = depWin ? findTime(depWin) : undefined;
      const arrPlat = arrWin ? findPlatform(arrWin) : undefined;
      const depPlat = depWin ? findPlatform(depWin) : undefined;
      if (!train && !arrTime && !depTime && !arrPlat && !depPlat &&
          !platform && !delay && !cancelled) return; // nothing usable

      const storage = require("Storage");
      let state = storage.readJSON(STATE_FILE, true) || {};
      // a different train number means a new journey has started: start over
      if (train && state.train &&
          train.replace(/ /g, "") !== state.train.replace(/ /g, ""))
        state = {};
      if (train) state.train = train;
      if (arrTime) state.arrTime = arrTime;
      if (depTime) state.depTime = depTime;
      if (arrPlat) state.arrPlat = arrPlat;
      if (depPlat) state.depPlat = depPlat;
      if (platform) state.platform = platform;
      if (delay) state.delay = parseInt(delay[1], 10);
      if (cancelled) state.cancelled = true;
      const d = new Date();
      state.clock = ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
      state.stamp = d.getTime();
      storage.writeJSON(STATE_FILE, state);
    } catch (e) {
      // ignore: keep the previous state, never disturb the event loop
    }
  });
})();
