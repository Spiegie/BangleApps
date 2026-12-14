# DB Companion

Shows the current Deutsche Bahn journey - train, platform and delay - on the
watch, without touching the phone.

written by: [Spiegie](https://github.com/Spiegie)

# Usage

- Notifications of the DB Navigator Android app are parsed on the watch and
  the journey state is stored persistently: train (e.g. "ICE 502"),
  arrival and departure times, platforms ("Gleis"), delay ("Verspätung")
  and cancellation ("fällt aus").
- The screen shows two columns: arrival ("Ankunft", time and platform) on
  the left, departure ("Abfahrt", time and platform) on the right. When
  both times are known, the computed transfer time ("Umstiegszeit") is
  shown between them.
- The delay line below is green ("pünktlich") when the train is on time,
  yellow ("Verspätung +N Min") when delayed, red "FÄLLT AUS" when it is
  cancelled.
- "Stand" shows when the last update arrived. Updates older than 12 hours
  are marked "(alt)".
- Deleting the notifications on the phone does not change the stored state.
- When a notification names a different train, the state starts over for
  the new journey.

# Setup

- Gadgetbridge (or the Bangle.js Gadgetbridge app) must be connected and the
  notifications of the DB Navigator app must be allowed for the watch in
  Gadgetbridge's notification settings.
- Requires the default "Messages" app ecosystem (`messages`/`messagegui`)
  as installed by default.

# Notes

- Only the journey that DB Navigator actively sends notifications for is
  tracked; there is no initial state and no way to request updates from the
  watch. Parsing is heuristic and may break when DB Navigator changes its
  notification texts.
- The parser avoids regular expressions: Espruino's regex engine supports
  neither {m,n} quantifiers, ?, \b nor (?:...), and its indexOf() reports
  matches at the end of a string when only the first characters of the
  search word are available. Everything is scanned manually instead.
- The boot file is designed to be unbrickable: at startup it only defines
  functions and registers one message handler (no I/O, so nothing can
  throw during boot), the handler itself is wrapped in try/catch, and the
  keyword scan is guaranteed to terminate. Even in the worst case, the
  watch boots without running any storage code when the button is held
  during boot, so a bad app can always be removed via the App Loader.
- The notification sources are matched case-insensitively against
  "DB Navigator" and "Deutsche Bahn".
- Planned: trip search in the App Loader and live queries via
  Bangle.http() as a second milestone.

# Contribution

This app currently only understands notifications from the German DB
Navigator app. A broader travel companion that works for railway and
public transport apps in other countries, with configurable parsing
rules, would be a natural follow-up - as a separate app rather than a
fork of this one.
