/**
 * presets.js
 * ----------
 * Pre-mapped "packs": ready-made mappings for legacy macros we already know
 * about. An admin picks a preset, adjusts the legacy macro name if their DC
 * instance used a different one, points the hub at a page that contains the
 * target macro, and saves. No parameter typing needed.
 *
 * A preset is just a starting point. Everything in it can be edited in the
 * Mappings tab before saving, and the saved mapping is what the hub uses.
 *
 * Fields:
 *   id              unique id, stored with the mapping so we know where it came from
 *   name            shown in the preset dropdown
 *   description     one line shown under the dropdown
 *   legacyMacro     the default DC macro name (the "name" of the old user macro)
 *   targetMatcher   how to recognise the target macro on the template page:
 *                   an extension key that ENDS WITH this text. Forge macro keys
 *                   look like "<app id>/<environment id>/static/<module key>",
 *                   so matching the end works in every environment.
 *   targetLabel     friendly name of the target, shown in the UI
 *   params          the parameter map: legacy name -> new name, with a transform
 *                   (see transforms.js for the list)
 *
 * To add a pack: copy the World Clock entry, change the fields, and add it to
 * PRESETS. Packs could later be loaded from a JSON file or from storage.
 */

export const PRESETS = [
  {
    id: 'world-clock',
    name: 'World Clock (legacy clock macro)',
    description:
      'Maps a DC clock user macro with up to three cities to the World Clock Forge macro.',
    legacyMacro: 'worldclock',
    targetMatcher: '/static/world-clock',
    targetLabel: 'World Clock',
    params: [
      // Location slots: accept city names or IANA zones from the old macro.
      { from: 'city1', to: 'location1', transform: 'worldClockLocation' },
      { from: 'city2', to: 'location2', transform: 'worldClockLocation' },
      { from: 'city3', to: 'location3', transform: 'worldClockLocation' },
      // Optional display names ("HQ", "Pune office").
      { from: 'label1', to: 'label1', transform: 'worldClockLabel' },
      { from: 'label2', to: 'label2', transform: 'worldClockLabel' },
      { from: 'label3', to: 'label3', transform: 'worldClockLabel' },
      // 12/24-hour format.
      { from: 'format', to: 'hourFormat', transform: 'worldClockHourFormat' },
    ],
  },
];

/** Looks up a preset by id. Returns undefined when there is none. */
export const findPreset = (id) => PRESETS.find((preset) => preset.id === id);
