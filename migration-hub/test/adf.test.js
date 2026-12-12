/**
 * Unit tests for the rewrite engine and transforms. Run with: npm test
 * Uses Node's built-in test runner, so there is nothing extra to install.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTemplate,
  collectLegacyParams,
  findLegacyMacros,
  listExtensions,
  rewriteDocument,
} from '../src/lib/adf.js';
import { applyTransform } from '../src/lib/transforms.js';
import { PRESETS } from '../src/lib/presets.js';

/* ------------------------------ fixtures --------------------------------- */

/** A legacy DC user macro as it looks in ADF after migration. */
const legacy = (params, type = 'extension', content) => {
  const node = {
    type,
    attrs: {
      extensionType: 'com.atlassian.confluence.macro.core',
      extensionKey: 'worldclock',
      parameters: {
        macroParams: Object.fromEntries(Object.entries(params).map(([k, v]) => [k, { value: v }])),
        macroMetadata: { macroId: { value: 'old-id' }, schemaVersion: { value: '1' }, title: 'worldclock' },
      },
      layout: 'default',
      localId: 'old-local-id',
    },
  };
  if (content) node.content = content;
  return node;
};

/** A real-looking World Clock Forge macro node, used as the template. */
const forgeWorldClock = {
  type: 'extension',
  attrs: {
    layout: 'default',
    extensionType: 'com.atlassian.ecosystem',
    extensionKey: 'aae910f8-e6a3-4159-9f81-335d2583043c/env-123/static/world-clock',
    text: 'World Clock',
    parameters: {
      layout: 'extension',
      guestParams: { location1: 'city:tokyo' },
      localId: 'tpl-local',
      extensionId: 'ari:cloud:ecosystem::extension/aae910f8-e6a3-4159-9f81-335d2583043c/env-123/static/world-clock',
      extensionTitle: 'World Clock',
      forgeEnvironment: 'DEVELOPMENT',
      render: 'native',
    },
    localId: 'tpl-local',
  },
};

const paragraph = (text) => ({ type: 'paragraph', content: [{ type: 'text', text }] });

const page = {
  type: 'doc',
  version: 1,
  content: [
    paragraph('Team clocks'),
    legacy({ city1: 'London', city2: 'Asia/Kolkata', label2: 'Pune office', format: '12h' }),
    {
      type: 'table',
      content: [
        {
          type: 'tableRow',
          content: [
            { type: 'tableCell', content: [legacy({ city1: 'Tokyo', theme: 'dark' })] },
            { type: 'tableCell', content: [paragraph('n/a')] },
          ],
        },
      ],
    },
    { type: 'paragraph', content: [{ type: 'text', text: 'Inline: ' }, legacy({ city1: 'Paris' }, 'inlineExtension')] },
    legacy({ city1: 'Atlantis' }),
    // An unrelated macro must never be touched.
    {
      type: 'extension',
      attrs: { extensionType: 'com.atlassian.confluence.macro.core', extensionKey: 'toc', parameters: {} },
    },
  ],
};

const worldClockMapping = { legacyMacro: 'worldclock', params: PRESETS[0].params };
let counter = 0;
const ids = () => `new-${++counter}`;

/* -------------------------------- tests ---------------------------------- */

test('finds every legacy macro, including nested and inline ones', () => {
  assert.equal(findLegacyMacros(page, 'worldclock').length, 4);
  assert.equal(findLegacyMacros(page, 'WorldClock').length, 4, 'names are case-insensitive');
  assert.equal(findLegacyMacros(page, 'toc').length, 1);
});

test('template keeps identity and clears settings', () => {
  const template = buildTemplate(forgeWorldClock);
  assert.equal(template.paramStyle, 'guestParams');
  assert.equal(template.title, 'World Clock');
  assert.deepEqual(template.attrs.parameters.guestParams, {});
  assert.equal(template.attrs.extensionKey, forgeWorldClock.attrs.extensionKey);
  // The original node is not modified.
  assert.equal(forgeWorldClock.attrs.parameters.guestParams.location1, 'city:tokyo');
});

test('rewrites the page with the World Clock preset', () => {
  const template = buildTemplate(forgeWorldClock);
  const before = JSON.stringify(page);
  const result = rewriteDocument(page, worldClockMapping, template, ids);

  assert.equal(JSON.stringify(page), before, 'input document is not mutated');
  assert.equal(result.macros.length, 4);
  assert.equal(result.converted, 3);
  assert.equal(result.status, 'blocked'); // the inline one can't become a block

  // 1st macro: clean conversion.
  const first = result.doc.content[1];
  assert.equal(first.attrs.extensionType, 'com.atlassian.ecosystem');
  assert.equal(first.attrs.extensionKey, forgeWorldClock.attrs.extensionKey);
  assert.deepEqual(first.attrs.parameters.guestParams, {
    location1: 'city:london',
    location2: 'city:mumbai',
    label2: 'Pune office',
    hourFormat: '12',
  });
  assert.notEqual(first.attrs.localId, 'tpl-local', 'gets a fresh localId');
  assert.equal(first.attrs.localId, first.attrs.parameters.localId);
  assert.equal(result.macros[0].warnings.length, 0);
  assert.match(result.macros[0].notes[0], /Mumbai/);

  // 2nd macro (in a table cell): converted, but the unmapped "theme" is flagged.
  const cellMacro = result.doc.content[2].content[0].content[0].content[0];
  assert.deepEqual(cellMacro.attrs.parameters.guestParams, { location1: 'city:tokyo' });
  assert.match(result.macros[1].warnings[0], /"theme"/);

  // 3rd macro (inline): left exactly as it was, with an error.
  const inline = result.doc.content[3].content[1];
  assert.equal(inline.attrs.extensionKey, 'worldclock');
  assert.match(result.macros[2].error, /line of text/);

  // 4th macro: unknown city produces a warning and no location.
  assert.deepEqual(result.doc.content[4].attrs.parameters.guestParams, {});
  assert.match(result.macros[3].warnings[0], /Atlantis/);

  // Unrelated macro untouched.
  assert.equal(result.doc.content[5].attrs.extensionKey, 'toc');
});

test('status is "ready" when every macro converts cleanly', () => {
  const doc = { type: 'doc', version: 1, content: [legacy({ city1: 'Sydney', format: '24' })] };
  const result = rewriteDocument(doc, worldClockMapping, buildTemplate(forgeWorldClock), ids);
  assert.equal(result.status, 'ready');
  assert.equal(rewriteDocument({ type: 'doc', content: [paragraph('x')] }, worldClockMapping, buildTemplate(forgeWorldClock)).status, 'none');
});

test('bodied legacy macro: body kept for a bodied target, flagged for a plain target', () => {
  const body = [paragraph('Inside the old macro')];
  const doc = { type: 'doc', version: 1, content: [legacy({ title: 'Note' }, 'bodiedExtension', body)] };
  const mapping = { legacyMacro: 'worldclock', params: [{ from: 'title', to: 'title', transform: 'copy' }] };

  // Target: a classic Confluence "expand"-style bodied macro (macroParams style).
  const bodiedTarget = buildTemplate({
    type: 'bodiedExtension',
    attrs: {
      extensionType: 'com.atlassian.confluence.macro.core',
      extensionKey: 'expand',
      parameters: { macroParams: { title: { value: 'x' } }, macroMetadata: { macroId: { value: 'm1' }, title: 'Expand' } },
      localId: 'l1',
    },
    content: [paragraph('template body')],
  });
  const kept = rewriteDocument(doc, mapping, bodiedTarget, ids);
  assert.equal(kept.status, 'ready');
  assert.deepEqual(kept.doc.content[0].content, body);
  assert.deepEqual(kept.doc.content[0].attrs.parameters.macroParams, { title: { value: 'Note' } });
  assert.notEqual(kept.doc.content[0].attrs.parameters.macroMetadata.macroId.value, 'm1');

  const dropped = rewriteDocument(doc, mapping, buildTemplate(forgeWorldClock), ids);
  assert.equal(dropped.status, 'review');
  assert.match(dropped.macros[0].warnings[0], /body text/);
  assert.equal(dropped.doc.content[0].content, undefined);
});

test('legacy macro nested in another legacy macro body is converted too', () => {
  const inner = legacy({ city1: 'Berlin' });
  const outer = {
    type: 'bodiedExtension',
    attrs: { extensionType: 'com.atlassian.confluence.macro.core', extensionKey: 'section', parameters: {} },
    content: [inner],
  };
  const result = rewriteDocument({ type: 'doc', content: [outer] }, worldClockMapping, buildTemplate(forgeWorldClock), ids);
  assert.equal(result.converted, 1);
  assert.equal(result.doc.content[0].content[0].attrs.parameters.guestParams.location1, 'city:berlin');
});

test('helpers for the template picker and parameter discovery', () => {
  const doc = { type: 'doc', content: [forgeWorldClock, ...page.content] };
  const titles = listExtensions(doc).map((e) => e.title);
  assert.equal(titles[0], 'World Clock');
  assert.deepEqual(Object.keys(collectLegacyParams(page, 'worldclock')).sort(), ['city1', 'city2', 'format', 'label2', 'theme']);
});

test('World Clock transforms', () => {
  const loc = (v) => applyTransform('worldClockLocation', v);
  assert.equal(loc('London').value, 'city:london');
  assert.equal(loc('  são paulo ').value, 'city:sao-paulo');
  assert.equal(loc('New York, USA').value, 'city:new-york');
  assert.equal(loc('NYC').value, 'city:new-york');
  assert.equal(loc('Bangalore').value, 'city:bengaluru');
  assert.equal(loc('GMT').value, 'city:utc');
  assert.equal(loc('europe/london').value, 'city:london');
  assert.equal(loc('America/Halifax').value, 'tz:America/Halifax');
  assert.equal(loc('city:tokyo').value, 'city:tokyo');
  assert.equal(loc('').value, undefined);
  assert.ok(loc('Atlantis').warning);

  const fmt = (v) => applyTransform('worldClockHourFormat', v).value;
  assert.equal(fmt('12h'), '12');
  assert.equal(fmt('h:mm a'), '12');
  assert.equal(fmt('HH:mm'), '24');
  assert.equal(fmt('24'), '24');
  assert.ok(applyTransform('worldClockHourFormat', 'sometimes').warning);

  assert.equal(applyTransform('worldClockLabel', 'A very long office name that goes on').value.length, 24);
  assert.equal(applyTransform('boolean', 'Yes').value, 'true');
  assert.equal(applyTransform('unknown-transform', 'x').value, 'x', 'unknown transform falls back to copy');
});

test('zone aliases match the same curated city', () => {
  assert.equal(applyTransform('worldClockLocation', 'Asia/Calcutta').value, 'city:mumbai');
  assert.equal(applyTransform('worldClockLocation', 'Asia/Kolkata').value, 'city:mumbai');
  assert.equal(applyTransform('worldClockLocation', 'UTC').value, 'city:utc');
});
