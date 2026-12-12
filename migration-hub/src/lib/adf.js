/**
 * adf.js — the rewrite engine
 * ---------------------------
 * Confluence Cloud stores page bodies as ADF (Atlassian Document Format): a
 * JSON tree of nodes such as "paragraph", "table" and "extension".
 *
 * What a broken (migrated) DC user macro looks like in ADF:
 *
 *   {
 *     "type": "extension",                       // or bodiedExtension / inlineExtension
 *     "attrs": {
 *       "extensionType": "com.atlassian.confluence.macro.core",
 *       "extensionKey": "worldclock",            // the old user macro's name
 *       "parameters": {
 *         "macroParams": { "city1": { "value": "London" } },
 *         "macroMetadata": { ... }
 *       }
 *     }
 *   }
 *
 * Cloud has no macro called "worldclock", so readers see "unknown macro".
 * The name and parameters are still there, which is what makes repair possible.
 *
 * What a Forge macro looks like in ADF:
 *
 *   {
 *     "type": "extension",
 *     "attrs": {
 *       "extensionType": "com.atlassian.ecosystem",
 *       "extensionKey": "<app id>/<environment id>/static/world-clock",
 *       "parameters": { "guestParams": { "location1": "city:london" }, ... }
 *     }
 *   }
 *
 * Rather than hard-coding that second shape (it differs between apps and
 * environments, and Atlassian can add fields), the hub copies it from a real
 * page: the "template". The admin inserts the target macro once on any page,
 * the hub reads that node, clears its settings, and uses it as a stencil.
 *
 * Everything in this file is pure (no Forge or network calls) so it can be
 * unit tested with plain Node.js. See test/adf.test.js.
 */
import { applyTransform } from './transforms.js';

/** extensionType used by classic Confluence macros, including user macros. */
export const LEGACY_EXTENSION_TYPE = 'com.atlassian.confluence.macro.core';

/** extensionType used by Forge macros. */
export const FORGE_EXTENSION_TYPE = 'com.atlassian.ecosystem';

/** The three ADF node types that represent a macro. */
const EXTENSION_TYPES = new Set(['extension', 'bodiedExtension', 'inlineExtension']);

/**
 * Parameters DC adds to every macro automatically. They mean nothing to the
 * new macro, so we never warn that they are "not mapped".
 */
const IGNORED_LEGACY_PARAMS = new Set(['', 'atlassian-macro-output-type']);

/** Deep copy for plain JSON data. */
const clone = (value) => JSON.parse(JSON.stringify(value));

/** Default id generator. Forge's Node.js runtime has crypto.randomUUID. */
const defaultIdFactory = () => globalThis.crypto.randomUUID();

/* -------------------------------------------------------------------------- */
/*  Finding macros                                                            */
/* -------------------------------------------------------------------------- */

/** True if the node is any kind of macro. */
export const isExtensionNode = (node) =>
  Boolean(node && EXTENSION_TYPES.has(node.type) && node.attrs);

/**
 * True if the node is the legacy macro we're looking for.
 * DC macro names are case-insensitive, so we compare in lower case.
 */
export const isLegacyMacro = (node, legacyName) =>
  isExtensionNode(node) &&
  node.attrs.extensionType === LEGACY_EXTENSION_TYPE &&
  String(node.attrs.extensionKey || '').toLowerCase() === String(legacyName).toLowerCase();

/**
 * Reads a legacy macro's parameters into a flat { name: "value" } object.
 * ADF wraps each value as { value: "..." }; we unwrap it.
 */
export const readLegacyParams = (node) => {
  const macroParams = node.attrs.parameters?.macroParams || {};
  const flat = {};
  for (const [name, wrapped] of Object.entries(macroParams)) {
    const value = wrapped && typeof wrapped === 'object' ? wrapped.value : wrapped;
    if (value !== undefined && value !== null) {
      flat[name] = String(value);
    }
  }
  return flat;
};

/**
 * Visits every node in the tree, depth first. `visit` gets (node, parent).
 */
const walk = (node, visit, parent = null) => {
  if (!node || typeof node !== 'object') return;
  visit(node, parent);
  if (Array.isArray(node.content)) {
    node.content.forEach((child) => walk(child, visit, node));
  }
};

/** Returns every instance of the legacy macro in a document. */
export const findLegacyMacros = (doc, legacyName) => {
  const found = [];
  walk(doc, (node) => {
    if (isLegacyMacro(node, legacyName)) found.push(node);
  });
  return found;
};

/**
 * Lists every macro on a page in a friendly shape. Used when the admin points
 * the hub at a template page, so they can see which macro was picked up.
 */
export const listExtensions = (doc) => {
  const found = [];
  walk(doc, (node) => {
    if (!isExtensionNode(node)) return;
    const { extensionType, extensionKey, parameters = {} } = node.attrs;
    found.push({
      node,
      extensionType,
      extensionKey,
      title:
        parameters.extensionTitle ||
        node.attrs.text ||
        parameters.macroMetadata?.title ||
        extensionKey,
    });
  });
  return found;
};

/* -------------------------------------------------------------------------- */
/*  Templates                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Turns a real macro node into a reusable stencil: keeps its identity
 * (type, extension key, Forge metadata) and clears its settings.
 *
 * @returns {{ type: string, attrs: object, title: string, paramStyle: 'guestParams'|'macroParams' }}
 */
export const buildTemplate = (node) => {
  const attrs = clone(node.attrs);
  attrs.parameters = attrs.parameters || {};

  // Forge macros keep their settings in guestParams; classic Confluence
  // macros (info panel, status, ...) keep them in macroParams.
  const paramStyle = attrs.extensionType === FORGE_EXTENSION_TYPE ? 'guestParams' : 'macroParams';
  attrs.parameters[paramStyle] = {};

  const [summary] = listExtensions({ type: 'doc', content: [node] });
  return { type: node.type, attrs, title: summary.title, paramStyle };
};

/* -------------------------------------------------------------------------- */
/*  Converting one macro                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Converts one legacy macro node into the target macro.
 *
 * @param {object} legacyNode  the old macro's ADF node
 * @param {object} mapping     saved mapping: { params: [{ from, to, transform }] }
 * @param {object} template    from buildTemplate()
 * @param {Function} newId     returns a fresh unique id
 * @returns {{
 *   node?: object,            the replacement node (absent when error is set)
 *   before: object,           legacy parameters, for the dry run
 *   after: object,            new parameters, for the dry run
 *   warnings: string[],       things to review; page is not "ready" while present
 *   notes: string[],          harmless remarks
 *   error?: string            the macro cannot be converted and is left as it is
 * }}
 */
export const convertMacro = (legacyNode, mapping, template, newId = defaultIdFactory) => {
  const before = readLegacyParams(legacyNode);
  const after = {};
  const warnings = [];
  const notes = [];

  // ADF only allows inline nodes inside paragraphs, so an inline legacy macro
  // can only be replaced by an inline target.
  if (legacyNode.type === 'inlineExtension' && template.type !== 'inlineExtension') {
    return {
      before,
      after,
      warnings,
      notes,
      error: 'This macro sits inside a line of text, but the target macro is a block. Left unchanged.',
    };
  }

  // 1. Apply the parameter map.
  const mappedSources = new Set();
  for (const row of mapping.params || []) {
    if (!row.from || !row.to) continue;
    mappedSources.add(row.from);
    if (!(row.from in before)) continue; // this instance doesn't use that parameter

    const result = applyTransform(row.transform, before[row.from]);
    if (result.warning) warnings.push(`${row.from}: ${result.warning}`);
    if (result.note) notes.push(`${row.from}: ${result.note}`);
    if (result.value !== undefined) after[row.to] = result.value;
  }

  // 2. Flag legacy parameters the mapping doesn't cover, so nothing is lost silently.
  for (const name of Object.keys(before)) {
    if (!mappedSources.has(name) && !IGNORED_LEGACY_PARAMS.has(name)) {
      warnings.push(`Parameter "${name}" (value "${before[name]}") has no mapping and will be dropped.`);
    }
  }

  // 3. Build the new node from the template.
  const attrs = clone(template.attrs);
  const id = newId();
  if ('localId' in attrs || template.paramStyle === 'guestParams') attrs.localId = id;
  if ('localId' in attrs.parameters) attrs.parameters.localId = id;
  if (attrs.parameters.macroMetadata?.macroId) {
    attrs.parameters.macroMetadata.macroId = { value: newId() };
  }

  if (template.paramStyle === 'guestParams') {
    attrs.parameters.guestParams = { ...after };
  } else {
    attrs.parameters.macroParams = Object.fromEntries(
      Object.entries(after).map(([name, value]) => [name, { value }])
    );
  }

  const node = { type: template.type, attrs };

  // 4. Body content (rich text inside the macro).
  if (template.type === 'bodiedExtension') {
    node.content =
      legacyNode.type === 'bodiedExtension' && legacyNode.content?.length
        ? clone(legacyNode.content)
        : [{ type: 'paragraph' }]; // a bodied macro must contain at least one block
  } else if (legacyNode.type === 'bodiedExtension' && legacyNode.content?.length) {
    warnings.push("The old macro had body text, and the new macro has no body, so that text will be removed.");
  }

  return { node, before, after, warnings, notes };
};

/* -------------------------------------------------------------------------- */
/*  Rewriting a whole page                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Finds every instance of the legacy macro in a page and replaces it,
 * wherever it sits: top level, table cells, panels, layouts, expands, or
 * inside other macros' bodies.
 *
 * The input document is never modified; a new one is returned.
 *
 * @returns {{
 *   doc: object,             the rewritten document
 *   macros: object[],        one convertMacro() result per instance found (without `node`)
 *   converted: number,       how many were replaced
 *   status: 'none'|'ready'|'review'|'blocked'
 * }}
 *   none     no legacy macro on the page
 *   ready    every instance converts cleanly
 *   review   converts, but with warnings an admin should read first
 *   blocked  at least one instance can't be converted (others still can)
 */
export const rewriteDocument = (doc, mapping, template, newId = defaultIdFactory) => {
  const output = clone(doc);
  const macros = [];

  const visit = (node) => {
    if (!Array.isArray(node.content)) return;

    node.content = node.content.map((child) => {
      // Convert nested macros first, so a legacy macro inside another
      // legacy macro's body is handled too.
      visit(child);

      if (!isLegacyMacro(child, mapping.legacyMacro)) return child;

      const result = convertMacro(child, mapping, template, newId);
      const { node: replacement, ...summary } = result;
      macros.push(summary);
      if (!replacement) return child;

      // A block macro replaced by an inline one must be wrapped in a paragraph
      // to keep the document valid.
      if (child.type !== 'inlineExtension' && replacement.type === 'inlineExtension') {
        return { type: 'paragraph', content: [replacement] };
      }
      return replacement;
    });
  };
  visit(output);

  const converted = macros.filter((m) => !m.error).length;
  let status = 'none';
  if (macros.length > 0) {
    if (macros.some((m) => m.error)) status = 'blocked';
    else if (macros.some((m) => m.warnings.length > 0)) status = 'review';
    else status = 'ready';
  }

  return { doc: output, macros, converted, status };
};

/**
 * Collects every parameter name (and a sample value) used by a legacy macro
 * across one page. The scan aggregates these so admins can see which legacy
 * parameters exist before they write the mapping.
 */
export const collectLegacyParams = (doc, legacyName) => {
  const seen = {};
  for (const node of findLegacyMacros(doc, legacyName)) {
    for (const [name, value] of Object.entries(readLegacyParams(node))) {
      if (!(name in seen)) seen[name] = value;
    }
  }
  return seen;
};
