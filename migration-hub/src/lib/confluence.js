/**
 * confluence.js
 * -------------
 * Thin wrappers around the Confluence Cloud REST APIs the hub needs.
 *
 * Every call uses api.asUser(): Confluence runs the request with the signed-in
 * admin's own permissions. That means:
 *   - the hub only finds pages the admin can see,
 *   - it can only change pages the admin can edit (restricted pages are
 *     reported as errors instead of being silently skipped), and
 *   - each fix shows up in page history under the admin's name.
 *
 * The first time an admin opens the hub, Forge asks them to "Allow access" so
 * the app can act on their behalf. That is expected.
 */
import api, { route } from '@forge/api';

/**
 * Turns a non-2xx response into an Error with a readable message.
 * Confluence usually returns JSON like { message: "..." } or { errors: [...] }.
 */
const failure = async (response, action) => {
  let detail = '';
  try {
    const body = await response.json();
    detail = body.message || body.errors?.[0]?.title || JSON.stringify(body).slice(0, 300);
  } catch (error) {
    detail = response.statusText;
  }
  const err = new Error(`${action} failed (HTTP ${response.status}): ${detail}`);
  err.status = response.status;
  return err;
};

/**
 * True when the signed-in user is a Confluence administrator.
 *
 * Confluence has no official "am I an admin?" endpoint for Forge yet
 * (see CONFCLOUD-84789). The widely used approach is the user's
 * "operations" list: admins have { operation: "administer", targetType: "application" }.
 */
export const isConfluenceAdmin = async () => {
  const response = await api
    .asUser()
    .requestConfluence(route`/wiki/rest/api/user/current?expand=operations`, {
      headers: { Accept: 'application/json' },
    });
  if (!response.ok) throw await failure(response, 'Checking admin permission');
  const user = await response.json();
  return (user.operations || []).some(
    (op) => op.operation === 'administer' && op.targetType === 'application'
  );
};

/**
 * Runs a CQL search for pages and returns one page of results.
 * The cursor from one call is passed to the next to get more results.
 *
 * @param {string} cql e.g. 'macro = "worldclock" AND type = page'
 * @param {string} [cursor]
 * @returns {Promise<{ pages: {id, title, spaceKey, spaceName}[], nextCursor: string|null, total: number|null }>}
 */
export const searchPages = async (cql, cursor) => {
  const request = cursor
    ? route`/wiki/rest/api/search?cql=${cql}&limit=50&cursor=${cursor}`
    : route`/wiki/rest/api/search?cql=${cql}&limit=50`;

  const response = await api
    .asUser()
    .requestConfluence(request, { headers: { Accept: 'application/json' } });
  if (!response.ok) throw await failure(response, 'Searching pages');

  const data = await response.json();
  const pages = (data.results || [])
    .filter((result) => result.content && result.content.type === 'page')
    .map((result) => ({
      id: result.content.id,
      title: result.content.title,
      spaceName: result.resultGlobalContainer?.title || '',
    }));

  // The "next" link carries an opaque cursor parameter; pull it out.
  const nextLink = data._links?.next;
  const nextCursor = nextLink ? new URLSearchParams(nextLink.split('?')[1]).get('cursor') : null;

  return { pages, nextCursor, total: data.totalSize ?? null };
};

/**
 * Reads a page with its body in ADF.
 *
 * @returns {Promise<{ id, title, status, spaceId, version: number, adf: object, webui: string }>}
 */
export const getPage = async (pageId) => {
  const response = await api
    .asUser()
    .requestConfluence(route`/wiki/api/v2/pages/${pageId}?body-format=atlas_doc_format`, {
      headers: { Accept: 'application/json' },
    });
  if (!response.ok) throw await failure(response, `Reading page ${pageId}`);

  const page = await response.json();
  // The ADF arrives as a JSON string inside the JSON response.
  const adf = JSON.parse(page.body?.atlas_doc_format?.value || '{"type":"doc","version":1,"content":[]}');
  return {
    id: page.id,
    title: page.title,
    status: page.status,
    spaceId: page.spaceId,
    version: page.version?.number,
    adf,
    webui: page._links?.webui || '',
  };
};

/**
 * Saves a new version of a page.
 *
 * Confluence rejects the update (HTTP 409) if someone else saved the page
 * after we read it, because the version number we send must be exactly one
 * higher than the current one. That protects concurrent edits.
 */
export const updatePage = async ({ id, title, status, version, adf, message }) => {
  const response = await api.asUser().requestConfluence(route`/wiki/api/v2/pages/${id}`, {
    method: 'PUT',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id,
      status: status || 'current',
      title,
      body: { representation: 'atlas_doc_format', value: JSON.stringify(adf) },
      version: { number: version + 1, message },
    }),
  });
  if (!response.ok) throw await failure(response, `Saving page ${id}`);
  const saved = await response.json();
  return { version: saved.version?.number, webui: saved._links?.webui || '' };
};

/**
 * Accepts a page id ("123456") or any Confluence page URL that contains
 * "/pages/<id>" and returns the id, or null if none can be found.
 */
export const parsePageId = (input) => {
  const text = String(input || '').trim();
  if (/^\d+$/.test(text)) return text;
  const match = text.match(/\/pages\/(?:edit-v2\/|edit\/)?(\d+)/) || text.match(/[?&]pageId=(\d+)/);
  return match ? match[1] : null;
};
