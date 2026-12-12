# World Clock — Confluence macro (Forge, UI Kit)

A small Confluence Cloud macro that shows the current local time and date for
up to three locations, as a row of compact cards:

```
┃ London      ☀️   ┃ Pune office ☀️   ┃ Tokyo       🌙
┃ 09:05            ┃ 14:35            ┃ 18:05
┃ Sat, 28 Nov · GMT┃ Sat, 28 Nov · GMT+5:30 ...
```

- Pick 1 to 3 locations from ~60 well-known cities or any IANA time zone.
- Optional display name per location (e.g. "Sydney office").
- 12-hour or 24-hour format.
- Sun / moon marker shows whether it's daytime there (06:00–17:59).
- Updates on the minute, follows daylight saving automatically, and adapts to
  light and dark themes via Atlassian Design System tokens.
- No backend, no storage and no API scopes: everything runs in the viewer's
  browser using the built-in `Intl` API.

## Project layout

| File | Purpose |
| --- | --- |
| `manifest.yml` | Declares the `macro` module with `config: true` (enables the config panel). |
| `src/frontend/index.jsx` | UI Kit code: the config panel (`<Config />`) and the clock display (`<App />`). |
| `src/frontend/locations.js` | Curated city list and helpers to read saved config values. |
| `src/frontend/time.js` | Pure `Intl`-based formatting helpers (time, date, UTC offset, day/night). |

## Using the macro

1. In a Confluence page, type `/World Clock` and insert the macro.
2. In the side panel, choose up to three locations, optionally give each a
   display name, and pick a time format.
3. Publish. Readers see the live clock; hovering a card shows its exact time zone.

## Requirements

- Node.js `^22.23.4`, `^24.22.1` or `>=26.12.1` (required by Forge CLI 16).
- Forge CLI logged in (`forge login`). See
  [Set up Forge](https://developer.atlassian.com/platform/forge/set-up-forge/).

## Build, deploy, install

```
npm install
forge lint
forge deploy --non-interactive -e development
forge install --non-interactive --site <your-site>.atlassian.net --product confluence --environment development
```

After the first install, later `forge deploy` runs are picked up by the site
automatically. Re-run `install --upgrade` only if you add scopes or egress
permissions to the manifest.

## Companion app: Macro Migration Hub

[`migration-hub/`](migration-hub/README.md) is a separate Forge admin app
(prototype) that repairs custom DC user macros showing as "Unknown macro"
after a DC to Cloud migration. It ships a World Clock preset that turns a
legacy clock user macro into this World Clock macro.
