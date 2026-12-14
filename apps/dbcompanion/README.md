# DB Companion

Shows the current Deutsche Bahn journey - train, platform and delay - on the
watch, without touching the phone.

written by: [Spiegie](https://github.com/Spiegie)

# Usage

- Notifications of the DB Navigator Android app are parsed on the watch and
  the journey state is stored persistently. Arrival and departure are tracked
  as separate legs, each with its own train number (e.g. "ICE 502"), time,
  platform ("Gleis"), delay ("Verspätung") and cancellation ("fällt aus"),
  so a transfer between two different trains is shown correctly.
- The screen shows two columns: arrival ("Ankunft", time and platform) on
  the left, departure ("Abfahrt", time and platform) on the right. When
  both times are known, the computed transfer time ("Umstiegszeit") is
  shown between them.
- Each column has its own delay row with a traffic-light bubble: green means
  "pünktlich" (on time), yellow means "+N Min" delay, red means "FÄLLT AUS"
  (cancelled), a hollow circle means no delay is known for that leg.
- The app has two views: the overview and a detail page. Swipe left for the
  details, swipe right for the overview (the dots in the bottom right show
  which page you are on). The detail page shows the full information per leg
  plus the original text of the last notification, and scrolls with
  up/down swipes.
- "Stand" shows when the last update arrived. Updates older than 12 hours
  are marked "(alt)".
- Deleting the notifications on the phone does not change the stored state.
- A new journey only starts when a notification without arrival or departure
  context names a train that belongs to neither stored leg; connection
  notifications only update their leg, and delay notices for a known train
  never reset the state.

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
- The parser uses only two simple regular expressions (source check and time
  extraction); everything else is scanned manually. Espruino's regex engine
  supports neither {m,n} quantifiers, ?, \b nor (?:...), and its indexOf()
  reports matches at the end of a string when only the first characters of the
  search word are available.
- Keywords are matched case-insensitively after folding every non-ASCII
  character run to a marker, so umlauts work no matter whether they arrive
  as single bytes or as two-byte UTF-8.
- The watch screen is 3-bit color: only the 8 palette colors exist as solid
  fills, anything in between is dithered. The app therefore sticks to pure
  palette colors and uses hollow circles instead of gray fills.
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
