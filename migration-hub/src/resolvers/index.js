/**
 * resolvers/index.js — the hub's backend
 * --------------------------------------
 * The UI (src/frontend/index.jsx) calls these functions with
 * `invoke('<name>', payload)` from @forge/bridge. Each one runs as a Forge
 * function on Atlassian's infrastructure.
 *
 * Design notes:
 *   - Every resolver first checks the caller is a Confluence admin. The
 *     settings page is only linked from Confluence administration, but a
 *     resolver can be called directly, so the check must live here too.
 *   - Page reads and writes use asUser() (see lib/confluence.js).
 *   - Mappings and the fix history live in Forge Key-Value Storage (KVS),
 *     which only this app can read.
 *   - Long jobs are split into one call per page, driven by the UI, so no
 *     single call gets near Forge's function time limit, and an admin can see
 *     progress and stop half way.
 */
import Resolver from '@forge/resolver';
import { kvs, WhereConditions } from '@forge/kvs';
import { PRESETS } from '../lib/presets.js';
import { TRANSFORMS } from '../lib/transforms.js';
import { buildTemplate, collectLegacyParams, listExtensions, rewriteDocument } from '../lib/adf.js';
import { getPage, isConfluenceAdmin, parsePageId, searchPages, updatePage } from '../lib/confluence.js';

const resolver = new Resolver();

// KVS keys. Mappings are stored one per legacy macro name.
const MAPPING_PREFIX = 'mapping:';
const HISTORY_KEY = 'history';
const HISTORY_LIMIT = 200;

/** DC macro names are lower-case letters, digits, dashes and underscores. */
const MACRO_NAME_PATTERN = /^[a-z0-9][a-z0-9_.-]{0,99}$/;

/* -------------------------------------------------------------------------- */
/*  Helpers                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Wraps a resolver so that:
 *   - non-admins get a clear "admins only" error, and
 *   - any thrown error comes back to the UI as { error: "message" } instead
 *     of a generic failure, so the admin sees what went wrong.
 */
const adminOnly = (fn) => async (request) => {
  try {
    if (!(await isConfluenceAdmin())) {
      return { error: 'Only Confluence administrators can use the Macro Migration Hub.' };
    }
    return await fn(request);
  } catch (error) {
    console.error(error);
    return { error: error.message || String(error) };
  }
};

/** Escapes a value for use inside double quotes in CQL. */
const cqlString = (value) => `"${String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

/** Reads a saved mapping or throws a readable error. */
const loadMapping = async (legacyMacro) => {
  const mapping = await kvs.get(`${MAPPING_PREFIX}${legacyMacro}`);
  if (!mapping) throw new Error(`No saved mapping for "${legacyMacro}". Save it in the Mappings tab first.`);
  if (!mapping.template) throw new Error(`The mapping for "${legacyMacro}" has no target macro yet.`);
  return mapping;
};

/** Adds an entry to the fix history (newest first, capped). */
const recordHistory = async (entry) => {
  const history = (await kvs.get(HISTORY_KEY)) || [];
  history.unshift(entry);
  await kvs.set(HISTORY_KEY, history.slice(0, HISTORY_LIMIT));
};

/* -------------------------------------------------------------------------- */
/*  Set-up data for the UI                                                    */
/* -------------------------------------------------------------------------- */

/** Everything the UI needs on first load: presets, transforms, saved mappings. */
resolver.define(
  'getSetup',
  adminOnly(async () => {
    const { results } = await kvs
      .query()
      .where('key', WhereConditions.beginsWith(MAPPING_PREFIX))
      .limit(100)
      .getMany();

    return {
      presets: PRESETS,
      transforms: Object.entries(TRANSFORMS).map(([value, t]) => ({ value, label: t.label })),
      mappings: results.map((result) => result.value),
    };
  })
);

/* -------------------------------------------------------------------------- */
/*  Mappings                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Reads the macros on a page so the admin can pick the target macro.
 * payload: { pageRef: "URL or id", matcher?: "/static/world-clock" }
 */
resolver.define(
  'readTemplatePage',
  adminOnly(async ({ payload }) => {
    const pageId = parsePageId(payload.pageRef);
    if (!pageId) throw new Error('Paste a page URL (containing /pages/<id>) or a numeric page id.');

    const page = await getPage(pageId);
    const candidates = listExtensions(page.adf).map((ext, index) => ({
      index,
      title: ext.title,
      extensionType: ext.extensionType,
      extensionKey: ext.extensionKey,
      template: buildTemplate(ext.node),
    }));

    if (candidates.length === 0) {
      throw new Error(`"${page.title}" has no macros. Insert the target macro on it, publish, and try again.`);
    }

    // If a preset says what to look for, pre-select the matching macro.
    const preselected = payload.matcher
      ? candidates.find((c) => String(c.extensionKey).endsWith(payload.matcher))
      : candidates.length === 1
        ? candidates[0]
        : undefined;

    return { pageId, pageTitle: page.title, candidates, preselectedIndex: preselected?.index ?? null };
  })
);

/**
 * Saves (creates or replaces) a mapping.
 * payload: { mapping: { legacyMacro, presetId, targetLabel, template, templatePageId, params } }
 */
resolver.define(
  'saveMapping',
  adminOnly(async ({ payload, context }) => {
    const input = payload.mapping || {};
    const legacyMacro = String(input.legacyMacro || '').trim().toLowerCase();

    if (!MACRO_NAME_PATTERN.test(legacyMacro)) {
      throw new Error('Enter the legacy macro name exactly as it was in DC, e.g. "worldclock".');
    }
    if (!input.template?.attrs?.extensionKey) {
      throw new Error('Choose the target macro from a template page before saving.');
    }

    // Keep only complete rows, and only known transforms.
    const params = (input.params || [])
      .map((row) => ({
        from: String(row.from || '').trim(),
        to: String(row.to || '').trim(),
        transform: TRANSFORMS[row.transform] ? row.transform : 'copy',
      }))
      .filter((row) => row.from && row.to);

    const mapping = {
      legacyMacro,
      presetId: input.presetId || null,
      targetLabel: input.targetLabel || input.template.title,
      template: input.template,
      templatePageId: input.templatePageId || null,
      params,
      updatedAt: new Date().toISOString(),
      updatedBy: context.accountId,
    };
    await kvs.set(`${MAPPING_PREFIX}${legacyMacro}`, mapping);
    return { mapping };
  })
);

/** Deletes a mapping. payload: { legacyMacro } */
resolver.define(
  'deleteMapping',
  adminOnly(async ({ payload }) => {
    await kvs.delete(`${MAPPING_PREFIX}${payload.legacyMacro}`);
    return { deleted: payload.legacyMacro };
  })
);

/* -------------------------------------------------------------------------- */
/*  Detect                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Finds candidate pages, one batch of up to 50 per call.
 * payload: { legacyMacro, spaceKey?, mode: 'macro' | 'space', cursor? }
 *
 *   mode "macro"  uses CQL `macro = "<name>"`: fast, relies on the search index.
 *   mode "space"  lists every page in one space and checks each body. Slower,
 *                 but useful if the search index doesn't list the unknown macro.
 */
resolver.define(
  'findPages',
  adminOnly(async ({ payload }) => {
    const { legacyMacro, spaceKey, mode, cursor } = payload;
    const clauses = ['type = page'];

    if (mode === 'space') {
      if (!spaceKey) throw new Error('A space key is required for a full space scan.');
      clauses.push(`space = ${cqlString(spaceKey)}`);
    } else {
      clauses.push(`macro = ${cqlString(legacyMacro)}`);
      if (spaceKey) clauses.push(`space = ${cqlString(spaceKey)}`);
    }

    return searchPages(clauses.join(' AND '), cursor);
  })
);

/* -------------------------------------------------------------------------- */
/*  Dry run and fix                                                           */
/* -------------------------------------------------------------------------- */

/**
 * Dry run for one page: reads it, rewrites it in memory, saves nothing.
 * payload: { legacyMacro, pageId }
 */
resolver.define(
  'previewPage',
  adminOnly(async ({ payload }) => {
    const mapping = await loadMapping(payload.legacyMacro);
    const page = await getPage(payload.pageId);
    const result = rewriteDocument(page.adf, mapping, mapping.template);

    return {
      pageId: page.id,
      title: page.title,
      version: page.version,
      status: result.status,
      found: result.macros.length,
      converted: result.converted,
      macros: result.macros,
      legacyParams: collectLegacyParams(page.adf, mapping.legacyMacro),
    };
  })
);

/**
 * Fixes one page: re-reads it (so we never overwrite newer edits), rewrites
 * it, and saves a new version with an explanatory version comment.
 * payload: { legacyMacro, pageId }
 */
resolver.define(
  'fixPage',
  adminOnly(async ({ payload, context }) => {
    const mapping = await loadMapping(payload.legacyMacro);
    const page = await getPage(payload.pageId);
    const result = rewriteDocument(page.adf, mapping, mapping.template);

    if (result.converted === 0) {
      return { pageId: page.id, title: page.title, status: result.status, converted: 0, saved: false };
    }

    const message =
      `Macro Migration Hub: replaced ${result.converted} "${mapping.legacyMacro}" ` +
      `macro(s) with ${mapping.targetLabel}. Restore version ${page.version} to undo.`;

    const saved = await updatePage({
      id: page.id,
      title: page.title,
      status: page.status,
      version: page.version,
      adf: result.doc,
      message,
    });

    await recordHistory({
      at: new Date().toISOString(),
      by: context.accountId,
      pageId: page.id,
      title: page.title,
      legacyMacro: mapping.legacyMacro,
      targetLabel: mapping.targetLabel,
      converted: result.converted,
      skipped: result.macros.length - result.converted,
      fromVersion: page.version,
      toVersion: saved.version,
    });

    return {
      pageId: page.id,
      title: page.title,
      status: result.status,
      converted: result.converted,
      skipped: result.macros.length - result.converted,
      saved: true,
      fromVersion: page.version,
      toVersion: saved.version,
    };
  })
);

/** Returns the fix history, newest first. */
resolver.define(
  'getHistory',
  adminOnly(async () => ({ history: (await kvs.get(HISTORY_KEY)) || [] }))
);

export const handler = resolver.getDefinitions();
