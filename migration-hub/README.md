# Macro Migration Hub (Forge prototype)

A Confluence Cloud admin app that repairs **custom Data Center user macros that
show up as "Unknown macro" after a DC to Cloud migration**, by swapping each
one for a Cloud macro (for example the World Clock macro in this repo).

> Status: prototype. The rewrite logic is unit tested. The app itself has not
> been deployed to a live site yet, so try it on a test site or test space first.

## Why this works

When a page moves from DC to Cloud, a user macro that Cloud doesn't know isn't
deleted. Its **name and parameters stay in the page**, and readers just see
"Unknown macro: worldclock". In the page's stored format (ADF) it looks like:

```json
{ "type": "extension",
  "attrs": { "extensionType": "com.atlassian.confluence.macro.core",
             "extensionKey": "worldclock",
             "parameters": { "macroParams": { "city1": { "value": "London" } } } } }
```

The hub finds those nodes, converts the parameters, and puts a real Cloud macro
in their place. Atlassian's own app migration path only covers Marketplace
apps, so custom user macros are otherwise left for admins to fix by hand.

## What an admin does

Open **Confluence administration → Macro Migration Hub** (left menu).

### 1. Mappings tab: say what maps to what

1. **Start from a preset** ("World Clock") or a blank mapping.
2. **Legacy macro name**: the name shown in "Unknown macro: …" (preset default
   `worldclock`; change it if your DC macro had another name).
3. **Target macro**: insert the target macro once on any page (a scratch page is
   fine), publish, then paste that page's URL and click *Read macros from page*.
   The hub copies the macro's exact identity from that page. This is why it
   works for any app, in any Forge environment (development, staging,
   production), without hard-coding app or environment ids.
4. **Parameters**: one row per old parameter → new setting, with a converter:

   | Converter | Example |
   | --- | --- |
   | Copy as is / trim / lower-case | `Warning` → `warning` |
   | Yes/No to true/false | `yes` → `true` |
   | World Clock: city or time zone | `London`, `Europe/London`, `NYC`, `Asia/Calcutta` → `city:…`; any other IANA zone → `tz:…` |
   | World Clock: 12/24-hour | `12h`, `h:mm a` → `12`; `HH:mm` → `24` |
   | World Clock: display name | trimmed to the 24-character limit |

5. **Save mapping.**

The World Clock preset assumes the old macro used `city1..3`, `label1..3` and
`format`. If yours used other names, edit the left column. The dry run shows
every old parameter that has no row, so nothing is dropped silently.

### 2. Find & fix tab: dry run first, then fix

1. Pick the mapping and click **Find pages**.
   - *Search index* uses CQL `macro = "worldclock"` (fast).
   - *Full space scan* reads every page in one space. Use it if the search
     index doesn't list the unknown macro on your site.
2. Click **Dry run all**. Nothing is saved. Each page gets a status:
   - **Ready**: every instance converts cleanly.
   - **Needs review**: converts, but with warnings, such as an unmapped
     parameter, a city it couldn't match, or body text that would be removed.
     Click *Preview* to see before → after for each macro.
   - **Partly blocked**: some instances can't be converted (for example an
     inline macro inside a sentence while the target is a block macro). Those
     stay as they are, and the rest can still be fixed.
3. Turn on **I've reviewed the dry run** and click **Fix N ready pages**.
   Pages that need review are fixed one at a time with their own *Fix* button.

### 3. History tab: undo

Every fix saves a **new page version** with a comment such as
*"Macro Migration Hub: replaced 2 "worldclock" macro(s) with World Clock.
Restore version 7 to undo."* To undo, open page history and restore that
version. The History tab links straight to it.

## Safety built in

- **Admins only.** Every backend call checks the user is a Confluence admin.
- **Runs as you** (`asUser`). The hub only sees and edits pages you can, and
  page history shows your name. Restricted pages you can't edit show an error
  instead of being skipped silently.
- **No lost edits.** Each page is re-read right before saving, and Confluence
  rejects the save if someone else published in between.
- **One page per call.** Big sites don't hit Forge time limits, and *Stop after
  current page* halts a bulk run.
- Handles macros nested in tables, panels, layouts, expands and other macros.

## Install

Requires Node.js 22 or 24 and the Forge CLI (`npm i -g @forge/cli`, then `forge login`).

```
cd migration-hub
npm install
forge register          # creates your own app id in manifest.yml
forge lint
forge deploy --non-interactive -e development
forge install --non-interactive --site <your-site>.atlassian.net --product confluence --environment development
```

The first time you open the hub, Forge asks you to **Allow access** so it can act
as you. That is expected.

**Scopes** (and why):

| Scope | Used for |
| --- | --- |
| `read:page:confluence`, `write:page:confluence` | Read page bodies, save the repaired version |
| `search:confluence` | CQL search for the legacy macro |
| `read:confluence-user` | Check that the signed-in user is a Confluence admin |
| `storage:app` | Save mappings and fix history (Forge Key-Value Storage) |

## Project layout

| File | Purpose |
| --- | --- |
| `manifest.yml` | `confluence:globalSettings` admin page, resolver function, scopes |
| `src/frontend/index.jsx` | UI Kit admin page (Mappings, Find & fix, History) |
| `src/resolvers/index.js` | Backend calls: admin check, mappings, find, dry run, fix, history |
| `src/lib/adf.js` | Rewrite engine: finds legacy macros in ADF, builds replacements |
| `src/lib/transforms.js` | Value converters (World Clock city/zone, 12/24h, yes/no, …) |
| `src/lib/presets.js` | Pre-mapped packs. Add a new entry to ship another known mapping |
| `src/lib/confluence.js` | REST calls (CQL search, read/update page, admin check) |
| `src/lib/worldClockCities.js` | Copy of World Clock's city list (keep in sync) |
| `test/adf.test.js` | Unit tests: `npm test` |

## Limits of this prototype

- Pages only (not blog posts) and the current published version (not drafts).
- An inline legacy macro can only be replaced by an inline target.
- Up to 2,000 pages per search. Narrow by space key for larger sites.
- The admin check uses the user's `operations` list, the common workaround,
  because Confluence has no official admin-check API for Forge yet
  ([CONFCLOUD-84789](https://jira.atlassian.com/browse/CONFCLOUD-84789)).

## Ideas for next steps

- Load preset packs from a JSON file so new mappings need no code change.
- Scheduled background runs (Forge async events) for very large sites.
- One-click undo by restoring the recorded version through the API.
- An AI assist (Rovo agent) that reads a page with an unknown macro and
  suggests the closest Cloud macro and parameter map.
