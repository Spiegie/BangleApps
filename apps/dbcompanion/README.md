# DB Companion

Shows the current Deutsche Bahn journey - train, platform and delay - on the
watch, without touching the phone.

written by: [Spiegie](https://github.com/Spiegie)

# Usage

- Notifications of the DB Navigator Android app are parsed on the watch and
  the journey state is stored persistently: train (e.g. "ICE 502"),
  platform ("Gleis"), delay ("+5 Min") and cancellation ("fällt aus").
- The middle of the screen shows the platform, the currently most important
  bit of information. The line below shows the delay - green when the train
  is on time, yellow when delayed, red "FÄLLT AUS" when it is cancelled.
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
- The notification sources are matched case-insensitively against
  "DB Navigator" and "Deutsche Bahn".
- Planned: trip search in the App Loader and live queries via
  Bangle.http() as a second milestone.

# Contribution

This app currently only understands notifications from the German DB
Navigator app - but it would be great as a companion for railway apps in
other countries as well. If you would like to make that happen, fork the
[BangleApps repository](https://github.com/espruino/BangleApps), extend the
`dbcompanion` app and open a pull request.

A good way to approach it:

- Move the source filter ("DB Navigator" / "Deutsche Bahn") and the parsing
  rules for train, platform, delay and cancellation into a settings page, so
  the app can be configured for a country without changing the code.
- Add the notification format of another railway app (e.g. ÖBB, SBB, SNCF)
  as a second parser.

Bug reports are welcome too: DB Navigator changes its notification texts
from time to time, and a fresh example sentence helps to fix the parser
quickly.
