// DB Companion: parse DB Navigator notifications (sent from the phone via
// Gadgetbridge) into a persistent journey state, so platform and delay survive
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
  // arrival / departure keywords start a window. Umlauts are written with a
  // "~" marker (see simplify): "f~hrt" matches "fährt" in any encoding,
  // "faehrt" covers the transliteration.
  const ARR_KW = ["ankunft", "ankommt", "kommt"];
  const DEP_KW = ["abfahrt", "f~hrt", "faehrt", "ab"];
  const CANCEL_KW = ["f~llt", "faellt", "ausgefallen", "ausfall"];
  const PLAT_KW = ["gleis", "bahnsteig", "steig"];
  const TRAIN_KW = ["ice", "ece", "ic", "ec", "en", "tgv", "rj", "nj", "ire", "re", "rb", "s"];
  const WINDOW = 60;

  const isDigit = (c) => c >= "0" && c <= "9";
  const isLetter = (c) => (c >= "a" && c <= "z") || (c >= "A" && c <= "Z");

  // Collapse every run of non-ASCII bytes into a single "~" marker. Umlauts
  // can arrive as one byte or as two byte UTF-8 depending on the transport
  // path (file upload, console typing, Gadgetbridge), and keywords must match
  // regardless. "~" never appears in German rail notification texts.
  function simplify(s) {
    let out = "";
    let marked = false;
    for (let i = 0; i < s.length; i++) {
      if (s.charCodeAt(i) < 128) { out += s[i]; marked = false; }
      else if (!marked) { out += "~"; marked = true; }
    }
    return out;
  }

  // read a number at position i: ["12", endIndex] or null
  function readNumber(s, i) {
    let j = i;
    while (j < s.length && isDigit(s[j])) j++;
    return j > i ? [s.slice(i, j), j] : null;
  }

  // first occurrence of any word at/after from0, required to stand between
  // non-letters. The loop is guaranteed to terminate even on a misbehaving
  // indexOf(): every iteration requires p >= from and then sets from = p + 1,
  // so the scan position strictly increases and is bounded by the text length.
  function findWord(s, words, from0) {
    let best = null;
    const startAt = from0 === undefined ? 0 : from0;
    for (let w = 0; w < words.length; w++) {
      let from = startAt;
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
    return { text: s.slice(start.index, end), index: start.index };
  }

  function findTime(s) {
    const m = s.match(TIME_RE);
    return m ? normTime(m[1]) : undefined;
  }

  // all train mentions with their positions: "ICE 502", "RE 4711", "S 6"
  function findTrains(s) {
    const out = [];
    let from = 0;
    for (;;) {
      const kw = findWord(s, TRAIN_KW, from);
      if (!kw || kw.index < from) break;
      let i = kw.index + kw.word.length;
      while (i < s.length && s[i] === " ") i++;
      const n = readNumber(s, i);
      if (n) out.push({ index: kw.index, train: kw.word.toUpperCase() + " " + n[0] });
      from = kw.index + kw.word.length;
    }
    return out;
  }

  // the train mention that belongs to a section: shortly before its keyword
  // ("ICE 502: Ankunft ...") or inside its window ("Abfahrt ICE 123 ...")
  function trainNear(trains, win) {
    if (!win) return;
    let best = null;
    let bestDist = 41; // anything beyond 40 characters away does not belong
    for (let t = 0; t < trains.length; t++) {
      const tr = trains[t];
      let dist;
      if (tr.index <= win.index) dist = win.index - tr.index;
      else if (tr.index < win.index + win.text.length) dist = tr.index - win.index;
      else continue;
      if (dist < bestDist) { best = tr; bestDist = dist; }
    }
    return best;
  }

  // all "+N Min" mentions with their positions
  function findDelays(s) {
    const out = [];
    let from = 0;
    for (;;) {
      const p = s.indexOf("+", from);
      if (p < 0 || p < from) break;
      const n = readNumber(s, p + 1);
      if (n) {
        let i = n[1], k = 0;
        while (i < s.length && k < 2 && s[i] === " ") { i++; k++; }
        if (s.slice(i, i + 3).toLowerCase() === "min")
          out.push({ index: p, value: parseInt(n[0], 10) });
      }
      from = p + 1;
    }
    return out;
  }

  // cancellation inside simplified text: "fällt/faellt ... aus" (the "aus"
  // must follow nearby) or the standalone words "ausgefallen"/"ausfall"
  function findCancel(s) {
    for (let w = 0; w < 2; w++) {
      const p = s.indexOf(CANCEL_KW[w]);
      if (p >= 0 && s.slice(p, p + 30).indexOf("aus") >= 0) return true;
    }
    for (let w = 2; w < CANCEL_KW.length; w++)
      if (s.indexOf(CANCEL_KW[w]) >= 0) return true;
    return false;
  }

  Bangle.on("message", (type, msg) => {
    // boot code runs on every start: nothing here may ever throw, so the
    // parse is wrapped and the stored state simply stays as it was on error
    try {
      // a notification deleted on the phone must not touch the stored state
      if (!msg || msg.t === "remove") return;
      if (!msg.src || !SRC_RE.test(msg.src)) return;
      // original message text for the app's detail view: the parse below
      // works on a simplified copy, but the detail view shows what the
      // phone really sent (also when nothing in it could be parsed)
      let raw = "";
      if (msg.title) raw += msg.title + " ";
      if (msg.subject) raw += msg.subject + " ";
      if (msg.body) raw += msg.body;
      raw = raw.trim();
      const rawTxt = raw.length > 200 ? raw.slice(0, 200) + "..." : raw;
      // trailing sentinel: Espruino's indexOf matches a keyword at the very
      // end of the string when only the first characters are available, so a
      // keyword prefix as the last word would otherwise phantom-match.
      // simplify() then makes the text encoding-agnostic for keyword matching.
      const text = (msg.title || "") + " " + (msg.subject || "") + " " +
                   (msg.body || "") + " ";
      const lower = simplify(text.toLowerCase());
      const arrWin = sectionWindow(lower, ARR_KW, DEP_KW);
      const depWin = sectionWindow(lower, DEP_KW, ARR_KW);
      const trains = findTrains(lower);
      const arrTrainHit = trainNear(trains, arrWin);
      const depTrainHit = trainNear(trains, depWin);
      // a bare platform is only kept when the text gives no arrival/departure context
      const platform = (!arrWin && !depWin) ? findPlatform(lower) : undefined;
      // delays: inside a window they belong to that leg, otherwise to the journey
      let arrDelayHit, depDelayHit, genericDelay;
      const delays = findDelays(lower);
      for (let i = 0; i < delays.length; i++) {
        const d = delays[i];
        if (arrWin && d.index >= arrWin.index &&
            d.index < arrWin.index + arrWin.text.length) {
          if (arrDelayHit === undefined) arrDelayHit = d;
        } else if (depWin && d.index >= depWin.index &&
                   d.index < depWin.index + depWin.text.length) {
          if (depDelayHit === undefined) depDelayHit = d;
        } else if (genericDelay === undefined) genericDelay = d;
      }
      // a cancellation applies to the leg the notification is about
      let arrCancelled = false, depCancelled = false, cancelled = false;
      if (findCancel(lower)) {
        if (arrWin && !depWin) arrCancelled = true;
        else if (depWin && !arrWin) depCancelled = true;
        else cancelled = true; // no context: the whole journey is gone
      }
      const arrTime = arrWin ? findTime(arrWin.text) : undefined;
      const depTime = depWin ? findTime(depWin.text) : undefined;
      const arrPlat = arrWin ? findPlatform(arrWin.text) : undefined;
      const depPlat = depWin ? findPlatform(depWin.text) : undefined;
      // first train without any section context anchors the journey
      const genericTrain = (!arrWin && !depWin && trains.length) ? trains[0].train : undefined;
      if (!genericTrain && !arrTrainHit && !depTrainHit && !arrTime && !depTime &&
          !arrPlat && !depPlat && !platform && !genericDelay && !arrDelayHit &&
          !depDelayHit && !cancelled && !arrCancelled && !depCancelled && !rawTxt)
        return; // nothing usable

      const storage = require("Storage");
      let state = storage.readJSON(STATE_FILE, true) || {};
      // a context-free notification naming a train that belongs to neither
      // leg starts a new journey; connection notifications only update a leg
      if (genericTrain) {
        const norm = (t) => t ? t.replace(/ /g, "") : "";
        const storedArr = state.arrTrain || state.train;
        const storedDep = state.depTrain || state.train;
        if (storedArr && norm(genericTrain) !== norm(storedArr) &&
            (!storedDep || norm(genericTrain) !== norm(storedDep)))
          state = {};
        state.train = genericTrain;
      }
      if (arrTrainHit) state.arrTrain = arrTrainHit.train;
      if (depTrainHit) state.depTrain = depTrainHit.train;
      if (arrTime) state.arrTime = arrTime;
      if (depTime) state.depTime = depTime;
      if (arrPlat) state.arrPlat = arrPlat;
      if (depPlat) state.depPlat = depPlat;
      if (platform) state.platform = platform;
      if (genericDelay) state.delay = genericDelay.value;
      if (arrDelayHit) state.arrDelay = arrDelayHit.value;
      if (depDelayHit) state.depDelay = depDelayHit.value;
      if (cancelled) state.cancelled = true;
      if (arrCancelled) state.arrCancelled = true;
      if (depCancelled) state.depCancelled = true;
      if (rawTxt) state.raw = rawTxt;
      const d = new Date();
      state.clock = ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
      state.stamp = d.getTime();
      storage.writeJSON(STATE_FILE, state);
    } catch (e) {
      // ignore: keep the previous state, never disturb the event loop
    }
  });
})();
