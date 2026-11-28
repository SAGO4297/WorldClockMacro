/**
 * index.jsx — World Clock macro (UI Kit frontend)
 * ------------------------------------------------
 * This file contains two UI Kit "screens":
 *
 *   1. <Config />  The configuration panel Confluence shows when an author
 *                  inserts or edits the macro. Whatever the fields hold is
 *                  saved by Confluence alongside the page, so no storage API
 *                  or backend is needed. Registered via ForgeReconciler.addConfig.
 *
 *   2. <App />     What readers see on the page: a row of up to three small
 *                  clock cards. Registered via ForgeReconciler.render.
 *
 * Forge notes for newcomers:
 *   - UI Kit looks like React (hooks, JSX) but you may ONLY use components
 *     exported by @forge/react. Plain HTML tags like <div> will not render.
 *   - Because the manifest uses `render: native`, this code runs in the
 *     viewer's browser. That means the clock uses the viewer's own system
 *     clock and needs no network calls, scopes, or backend functions.
 *   - `useConfig()` returns the values saved from the <Config /> panel.
 */
import React, { Fragment, useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Heading,
  Inline,
  Label,
  RadioGroup,
  Select,
  Stack,
  Text,
  Textfield,
  Tooltip,
  useConfig,
  xcss,
} from '@forge/react';
import { buildLocationOptions, resolveLocation } from './locations';
import { formatDate, formatOffset, formatTime, getViewerTimeZone, isDaytime } from './time';

// The macro supports at most three locations. The config panel renders one
// field group per slot, so the limit is enforced by the UI itself.
const LOCATION_SLOTS = [1, 2, 3];

// Built once when the module loads rather than on every render; the list
// contains a few hundred entries so there's no point rebuilding it.
const LOCATION_OPTIONS = buildLocationOptions();

const HOUR_FORMAT_OPTIONS = [
  { name: 'hourFormat', label: '24-hour (14:30)', value: '24' },
  { name: 'hourFormat', label: '12-hour (2:30 PM)', value: '12' },
];

/* -------------------------------------------------------------------------- */
/*  Configuration panel                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Each field's `name` becomes a key in the saved config object, e.g.
 * { location1: 'city:london', label1: 'HQ', hourFormat: '24' }.
 * Those keys are read back by <App /> below, so keep them in sync.
 */
const Config = () => (
  <>
    {LOCATION_SLOTS.map((slot) => (
      <Fragment key={slot}>
        <Label labelFor={`location${slot}`}>Location {slot}</Label>
        <Select
          id={`location${slot}`}
          name={`location${slot}`}
          options={LOCATION_OPTIONS}
          placeholder="Search for a city or time zone"
          isClearable
          isSearchable
        />
        <Label labelFor={`label${slot}`}>Display name for location {slot} (optional)</Label>
        <Textfield
          id={`label${slot}`}
          name={`label${slot}`}
          placeholder="e.g. Sydney office"
          maxLength={24}
        />
      </Fragment>
    ))}
    <Label labelFor="hourFormat">Time format</Label>
    <RadioGroup id="hourFormat" name="hourFormat" options={HOUR_FORMAT_OPTIONS} defaultValue="24" />
  </>
);

/* -------------------------------------------------------------------------- */
/*  Clock display                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Re-renders the component once per minute, in step with the real clock.
 *
 * We check every second (cheap), but only store the *minute number*. React
 * skips re-rendering when state is set to the same primitive value, so the
 * UI actually updates just once a minute, right as the minute changes.
 *
 * @returns {Date} The start of the current minute.
 */
const useCurrentMinute = () => {
  const getMinute = () => Math.floor(Date.now() / 60000);
  const [minute, setMinute] = useState(getMinute);

  useEffect(() => {
    const timerId = setInterval(() => setMinute(getMinute()), 1000);
    // Cleanup: stop the timer when the macro is removed from the page.
    return () => clearInterval(timerId);
  }, []);

  return new Date(minute * 60000);
};

/**
 * Card styling via xcss, Forge's safe subset of CSS. Values are Atlassian
 * Design System tokens, so the card automatically adapts to light and dark
 * themes. The coloured left edge makes the clock easy to spot on a busy page
 * while the muted background keeps it from shouting.
 */
const cardStyle = xcss({
  backgroundColor: 'elevation.surface.sunken',
  borderRadius: 'border.radius.200',
  borderLeftStyle: 'solid',
  borderLeftWidth: 'border.width.indicator',
  borderLeftColor: 'color.border.brand',
  paddingBlock: 'space.100',
  paddingInline: 'space.150',
  minWidth: '136px',
});

/**
 * A single compact clock card:
 *
 *   ┃ LONDON          ☀️
 *   ┃ 14:05
 *   ┃ Sat, 28 Nov · GMT
 */
const ClockCard = ({ location, now, use12Hour }) => {
  const { name, timeZone } = location;
  const time = formatTime(now, timeZone, use12Hour);
  const offset = formatOffset(now, timeZone);
  const dateLine = offset ? `${formatDate(now, timeZone)} · ${offset}` : formatDate(now, timeZone);
  const marker = isDaytime(now, timeZone) ? '☀️' : '🌙';

  return (
    // Hovering a card reveals the exact IANA time zone, which helps when a
    // custom display name like "HQ" hides which zone is being shown.
    <Tooltip content={`${name} · ${timeZone}`}>
      <Box xcss={cardStyle}>
        <Stack space="space.025">
          <Inline space="space.100" alignBlock="center" spread="space-between">
            <Text size="small" weight="semibold" color="color.text.subtle" maxLines={1}>
              {name}
            </Text>
            <Text size="small">{marker}</Text>
          </Inline>
          {/* as="span" keeps the time out of the page's heading outline. */}
          <Heading size="medium" as="span">
            {time}
          </Heading>
          <Text size="small" color="color.text.subtlest">
            {dateLine}
          </Text>
        </Stack>
      </Box>
    </Tooltip>
  );
};

/**
 * A Select value may be saved as a plain string or as a { label, value }
 * option depending on the editor version, so read it either way.
 */
const readValue = (value) => (value && typeof value === 'object' ? value.value : value);

const App = () => {
  // Saved macro configuration, or undefined if the author hasn't configured it yet.
  const config = useConfig() || {};
  const now = useCurrentMinute();
  const use12Hour = readValue(config.hourFormat) === '12';

  // Turn the saved slots into location objects, dropping empty or invalid ones.
  const configuredLocations = LOCATION_SLOTS.map((slot) =>
    resolveLocation(config[`location${slot}`], config[`label${slot}`])
  ).filter(Boolean);

  const isConfigured = configuredLocations.length > 0;

  // Until the author picks locations, show the reader's own time so the macro
  // is never an empty box, plus a one-line hint on how to configure it.
  const locations = isConfigured
    ? configuredLocations
    : [{ name: 'Your time', timeZone: getViewerTimeZone() }];

  return (
    <Stack space="space.075">
      <Inline space="space.100" shouldWrap>
        {locations.map((location, index) => (
          <ClockCard
            key={`${location.timeZone}-${index}`}
            location={location}
            now={now}
            use12Hour={use12Hour}
          />
        ))}
      </Inline>
      {!isConfigured && (
        <Text size="small" color="color.text.subtlest">
          Edit this macro to choose up to 3 locations.
        </Text>
      )}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// Registers the configuration panel shown in the Confluence editor.
ForgeReconciler.addConfig(<Config />);
