/**
 * index.jsx — Macro Migration Hub admin page (UI Kit)
 * ---------------------------------------------------
 * Three tabs, matching an admin's workflow:
 *
 *   1. Mappings     Say which legacy macro maps to which Cloud macro, and how
 *                   each parameter carries over. Start from a preset (World
 *                   Clock) or from a blank mapping.
 *   2. Find & fix   Find pages that use the legacy macro, dry-run the change
 *                   (nothing is saved), then fix pages one by one or in bulk.
 *   3. History      Every page the hub changed, with the version to restore
 *                   if you need to undo.
 *
 * Forge notes:
 *   - UI Kit looks like React but only components from @forge/react render.
 *   - invoke('<name>', payload) calls a backend resolver in src/resolvers.
 *     Each resolver returns either data or { error: "message" }.
 */
import React, { useEffect, useRef, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  ButtonGroup,
  Code,
  DynamicTable,
  EmptyState,
  Heading,
  HelperMessage,
  Inline,
  Label,
  Link,
  Lozenge,
  ProgressBar,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Strong,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
  Textfield,
  Toggle,
  useProductContext,
  xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';

/* -------------------------------------------------------------------------- */
/*  Shared helpers                                                            */
/* -------------------------------------------------------------------------- */

/**
 * Calls a resolver and throws if it returned { error }, so callers can use a
 * single try/catch for both network and business errors.
 */
const call = async (name, payload = {}) => {
  const result = await invoke(name, payload);
  if (result && result.error) throw new Error(result.error);
  return result;
};

/** Status lozenges used in the results table. */
const STATUS = {
  none: { text: 'No macro', appearance: 'default' },
  ready: { text: 'Ready', appearance: 'success' },
  review: { text: 'Needs review', appearance: 'moved' },
  blocked: { text: 'Partly blocked', appearance: 'removed' },
  fixed: { text: 'Fixed', appearance: 'new' },
  error: { text: 'Error', appearance: 'removed' },
};

const StatusLozenge = ({ status }) => {
  const s = STATUS[status] || { text: 'Not checked', appearance: 'default' };
  return <Lozenge appearance={s.appearance}>{s.text}</Lozenge>;
};

const EMPTY_DRAFT = {
  legacyMacro: '',
  presetId: null,
  targetLabel: '',
  template: null,
  templatePageId: null,
  params: [{ from: '', to: '', transform: 'copy' }],
};

const panelStyle = xcss({
  backgroundColor: 'elevation.surface.sunken',
  borderRadius: 'border.radius.200',
  padding: 'space.200',
});

/* -------------------------------------------------------------------------- */
/*  Tab 1: Mappings                                                           */
/* -------------------------------------------------------------------------- */

const MappingsTab = ({ setup, onSaved, onError }) => {
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [pageRef, setPageRef] = useState('');
  const [candidates, setCandidates] = useState([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);

  const presetOptions = setup.presets.map((p) => ({ label: p.name, value: p.id }));
  const savedOptions = setup.mappings.map((m) => ({
    label: `${m.legacyMacro} → ${m.targetLabel}`,
    value: m.legacyMacro,
  }));
  const preset = setup.presets.find((p) => p.id === draft.presetId);

  const update = (changes) => setDraft((current) => ({ ...current, ...changes }));

  const updateRow = (index, changes) =>
    update({ params: draft.params.map((row, i) => (i === index ? { ...row, ...changes } : row)) });

  const loadPreset = (option) => {
    const p = setup.presets.find((x) => x.id === option?.value);
    if (!p) return;
    setDraft({
      ...EMPTY_DRAFT,
      legacyMacro: p.legacyMacro,
      presetId: p.id,
      targetLabel: p.targetLabel,
      params: p.params.map((row) => ({ ...row })),
    });
    setCandidates([]);
    setMessage(null);
  };

  const loadSaved = (option) => {
    const m = setup.mappings.find((x) => x.legacyMacro === option?.value);
    if (!m) return;
    setDraft({ ...m, params: m.params.map((row) => ({ ...row })) });
    setCandidates([]);
    setMessage(null);
  };

  const readTemplate = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const result = await call('readTemplatePage', { pageRef, matcher: preset?.targetMatcher });
      setCandidates(result.candidates);
      update({ templatePageId: result.pageId });
      if (result.preselectedIndex !== null) {
        const picked = result.candidates[result.preselectedIndex];
        update({ template: picked.template, templatePageId: result.pageId, targetLabel: draft.targetLabel || picked.title });
      }
    } catch (error) {
      onError(error);
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    setBusy(true);
    try {
      const { mapping } = await call('saveMapping', { mapping: draft });
      setDraft({ ...mapping, params: mapping.params.map((row) => ({ ...row })) });
      setMessage(`Saved. "${mapping.legacyMacro}" now maps to ${mapping.targetLabel}.`);
      onSaved();
    } catch (error) {
      onError(error);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await call('deleteMapping', { legacyMacro: draft.legacyMacro });
      setDraft(EMPTY_DRAFT);
      setMessage('Mapping deleted. Pages already fixed are not affected.');
      onSaved();
    } catch (error) {
      onError(error);
    } finally {
      setBusy(false);
    }
  };

  const candidateOptions = candidates.map((c) => ({
    label: `${c.title} (${c.extensionKey})`,
    value: c.index,
  }));
  const isSaved = setup.mappings.some((m) => m.legacyMacro === draft.legacyMacro);

  return (
    <Stack space="space.200">
      <Inline space="space.200" shouldWrap>
        <Stack space="space.050">
          <Label labelFor="preset">Start from a preset</Label>
          <Select id="preset" options={presetOptions} onChange={loadPreset} placeholder="Choose a preset" />
        </Stack>
        <Stack space="space.050">
          <Label labelFor="saved">…or edit a saved mapping</Label>
          <Select id="saved" options={savedOptions} onChange={loadSaved} placeholder="Saved mappings" />
        </Stack>
        <Stack space="space.050">
          <Label labelFor="blank">…or start blank</Label>
          <Button onClick={() => { setDraft(EMPTY_DRAFT); setCandidates([]); }}>New blank mapping</Button>
        </Stack>
      </Inline>
      {preset && <Text color="color.text.subtle">{preset.description}</Text>}

      <Heading size="small">1. Legacy macro (from Data Center)</Heading>
      <Label labelFor="legacyMacro">Macro name, as it appears in "Unknown macro: …"</Label>
      <Textfield
        id="legacyMacro"
        value={draft.legacyMacro}
        onChange={(e) => update({ legacyMacro: e.target.value })}
        placeholder="e.g. worldclock"
      />

      <Heading size="small">2. Target macro (in Cloud)</Heading>
      <Text>
        Insert the target macro once on any page (a scratch page is fine), publish, and paste that
        page's URL. The hub copies the macro's exact identity from it, so it works in every Forge
        environment and for any app.
      </Text>
      <Inline space="space.100" alignBlock="end">
        <Box xcss={xcss({ flexGrow: 1 })}>
          <Textfield
            id="templatePage"
            value={pageRef}
            onChange={(e) => setPageRef(e.target.value)}
            placeholder="https://your-site.atlassian.net/wiki/spaces/KEY/pages/123456/..."
          />
        </Box>
        <Button onClick={readTemplate} isDisabled={busy || !pageRef}>Read macros from page</Button>
      </Inline>
      {candidates.length > 1 && (
        <Select
          options={candidateOptions}
          placeholder="Several macros found: pick the target"
          onChange={(option) => {
            const picked = candidates[option.value];
            update({ template: picked.template, targetLabel: picked.title });
          }}
        />
      )}
      {draft.template ? (
        <Inline space="space.100" alignBlock="center">
          <Lozenge appearance="success">Target set</Lozenge>
          <Text>
            <Strong>{draft.targetLabel || draft.template.title}</Strong> ({draft.template.paramStyle === 'guestParams' ? 'Forge macro' : 'Confluence macro'})
          </Text>
        </Inline>
      ) : (
        <Lozenge>No target yet</Lozenge>
      )}

      <Heading size="small">3. Parameters</Heading>
      <HelperMessage>
        Left: the old macro's parameter name. Middle: the new macro's setting. Right: how the value
        is converted. Old parameters with no row are flagged in the dry run.
      </HelperMessage>
      {draft.params.map((row, index) => (
        <Inline key={index} space="space.100" alignBlock="center">
          <Textfield
            value={row.from}
            onChange={(e) => updateRow(index, { from: e.target.value })}
            placeholder="old name, e.g. city1"
          />
          <Text>→</Text>
          <Textfield
            value={row.to}
            onChange={(e) => updateRow(index, { to: e.target.value })}
            placeholder="new name, e.g. location1"
          />
          <Box xcss={xcss({ minWidth: '260px' })}>
            <Select
              options={setup.transforms}
              value={setup.transforms.find((t) => t.value === row.transform)}
              onChange={(option) => updateRow(index, { transform: option.value })}
            />
          </Box>
          <Button
            appearance="subtle"
            onClick={() => update({ params: draft.params.filter((_, i) => i !== index) })}
          >
            Remove
          </Button>
        </Inline>
      ))}
      <Box>
        <Button onClick={() => update({ params: [...draft.params, { from: '', to: '', transform: 'copy' }] })}>
          Add parameter
        </Button>
      </Box>

      {message && (
        <SectionMessage appearance="success">
          <Text>{message}</Text>
        </SectionMessage>
      )}
      <ButtonGroup>
        <Button appearance="primary" onClick={save} isDisabled={busy || !draft.legacyMacro || !draft.template}>
          Save mapping
        </Button>
        {isSaved && (
          <Button appearance="danger" onClick={remove} isDisabled={busy}>
            Delete mapping
          </Button>
        )}
      </ButtonGroup>
      {busy && <Spinner label="Working" />}
    </Stack>
  );
};

/* -------------------------------------------------------------------------- */
/*  Tab 2: Find & fix                                                         */
/* -------------------------------------------------------------------------- */

const MODE_OPTIONS = [
  { label: 'Search index (fast): macro = "name"', value: 'macro' },
  { label: 'Full space scan (slower, checks every page)', value: 'space' },
];

/** Shows the dry-run detail for one page: each macro, old → new settings. */
const PreviewDetail = ({ row }) => (
  <Box xcss={panelStyle}>
    <Stack space="space.150">
      <Heading size="xsmall">Dry run: {row.title}</Heading>
      {row.preview.macros.length === 0 && <Text>No instances of the legacy macro on this page.</Text>}
      {row.preview.macros.map((macro, index) => (
        <Stack key={index} space="space.050">
          <Text>
            <Strong>Macro {index + 1}</Strong>
          </Text>
          <Text>
            Before: <Code>{JSON.stringify(macro.before)}</Code>
          </Text>
          {!macro.error && (
            <Text>
              After: <Code>{JSON.stringify(macro.after)}</Code>
            </Text>
          )}
          {macro.error && (
            <SectionMessage appearance="error">
              <Text>{macro.error}</Text>
            </SectionMessage>
          )}
          {macro.warnings.map((w, i) => (
            <SectionMessage key={`w${i}`} appearance="warning">
              <Text>{w}</Text>
            </SectionMessage>
          ))}
          {macro.notes.map((n, i) => (
            <Text key={`n${i}`} color="color.text.subtle">ℹ️ {n}</Text>
          ))}
        </Stack>
      ))}
    </Stack>
  </Box>
);

const FindFixTab = ({ setup, siteUrl, onError }) => {
  const [legacyMacro, setLegacyMacro] = useState(null);
  const [mode, setMode] = useState(MODE_OPTIONS[0]);
  const [spaceKey, setSpaceKey] = useState('');
  const [rows, setRows] = useState([]);
  const [selected, setSelected] = useState(null);
  const [progress, setProgress] = useState(null); // { label, done, total }
  const [confirmed, setConfirmed] = useState(false);
  const stopRequested = useRef(false);

  const mappingOptions = setup.mappings.map((m) => ({
    label: `${m.legacyMacro} → ${m.targetLabel}`,
    value: m.legacyMacro,
  }));

  const patchRow = (pageId, changes) =>
    setRows((current) => current.map((r) => (r.id === pageId ? { ...r, ...changes } : r)));

  /** Runs `task` for each row in turn, updating the progress bar. */
  const runSequentially = async (label, targets, task) => {
    stopRequested.current = false;
    setProgress({ label, done: 0, total: targets.length });
    for (let i = 0; i < targets.length; i += 1) {
      if (stopRequested.current) break;
      await task(targets[i]);
      setProgress({ label, done: i + 1, total: targets.length });
    }
    setProgress(null);
  };

  const findPages = async () => {
    setRows([]);
    setSelected(null);
    setConfirmed(false);
    setProgress({ label: 'Searching', done: 0, total: 0 });
    try {
      let cursor = null;
      const found = [];
      // Follow the search cursor up to 2,000 pages; narrow by space beyond that.
      do {
        const batch = await call('findPages', { legacyMacro: legacyMacro.value, mode: mode.value, spaceKey, cursor });
        found.push(...batch.pages);
        cursor = batch.nextCursor;
      } while (cursor && found.length < 2000);
      setRows(found.map((p) => ({ ...p, status: null })));
    } catch (error) {
      onError(error);
    } finally {
      setProgress(null);
    }
  };

  const previewOne = async (row) => {
    try {
      const preview = await call('previewPage', { legacyMacro: legacyMacro.value, pageId: row.id });
      patchRow(row.id, { preview, status: preview.status, error: null });
      return preview;
    } catch (error) {
      patchRow(row.id, { status: 'error', error: error.message });
      return null;
    }
  };

  const fixOne = async (row) => {
    try {
      const result = await call('fixPage', { legacyMacro: legacyMacro.value, pageId: row.id });
      patchRow(row.id, {
        status: result.saved ? 'fixed' : result.status,
        fix: result,
        error: null,
      });
    } catch (error) {
      patchRow(row.id, { status: 'error', error: error.message });
    }
  };

  const dryRunAll = () => runSequentially('Dry run', rows, previewOne);
  const fixAllReady = () =>
    runSequentially('Fixing', rows.filter((r) => r.status === 'ready'), fixOne);

  const counts = rows.reduce((acc, r) => ({ ...acc, [r.status || 'unchecked']: (acc[r.status || 'unchecked'] || 0) + 1 }), {});
  const busy = Boolean(progress);
  const pageUrl = (id) => `${siteUrl}/wiki/pages/viewpage.action?pageId=${id}`;
  const historyUrl = (id) => `${siteUrl}/wiki/pages/viewpreviousversions.action?pageId=${id}`;

  // In a full space scan most pages won't contain the macro: hide those after the dry run.
  const visibleRows = rows.filter((r) => r.status !== 'none');

  const head = {
    cells: [
      { key: 'title', content: 'Page' },
      { key: 'space', content: 'Space' },
      { key: 'found', content: 'Macros' },
      { key: 'status', content: 'Status' },
      { key: 'actions', content: 'Actions' },
    ],
  };

  const tableRows = visibleRows.map((row) => ({
    key: row.id,
    cells: [
      { key: 'title', content: <Link href={pageUrl(row.id)} openNewTab>{row.title}</Link> },
      { key: 'space', content: row.spaceName },
      {
        key: 'found',
        content: row.preview ? `${row.preview.converted} of ${row.preview.found} convertible` : '—',
      },
      {
        key: 'status',
        content: (
          <Stack space="space.050">
            <StatusLozenge status={row.status} />
            {row.error && <Text size="small" color="color.text.danger">{row.error}</Text>}
            {row.fix?.saved && (
              <Link href={historyUrl(row.id)} openNewTab>
                v{row.fix.fromVersion} → v{row.fix.toVersion}
              </Link>
            )}
          </Stack>
        ),
      },
      {
        key: 'actions',
        content: (
          <ButtonGroup>
            <Button
              spacing="compact"
              isDisabled={busy}
              onClick={async () => {
                const preview = await previewOne(row);
                if (preview) setSelected(row.id);
              }}
            >
              Preview
            </Button>
            <Button
              spacing="compact"
              appearance="warning"
              isDisabled={busy || !row.preview || row.preview.converted === 0 || row.status === 'fixed'}
              onClick={() => fixOne(row)}
            >
              Fix
            </Button>
          </ButtonGroup>
        ),
      },
    ],
  }));

  const selectedRow = rows.find((r) => r.id === selected && r.preview);

  if (setup.mappings.length === 0) {
    return (
      <EmptyState
        header="No mappings yet"
        description="Create a mapping in the Mappings tab first, for example from the World Clock preset."
      />
    );
  }

  return (
    <Stack space="space.200">
      <Inline space="space.200" alignBlock="end" shouldWrap>
        <Stack space="space.050">
          <Label labelFor="mapping">Mapping</Label>
          <Select id="mapping" options={mappingOptions} value={legacyMacro} onChange={setLegacyMacro} />
        </Stack>
        <Stack space="space.050">
          <Label labelFor="mode">How to find pages</Label>
          <Select id="mode" options={MODE_OPTIONS} value={mode} onChange={setMode} />
        </Stack>
        <Stack space="space.050">
          <Label labelFor="space">Space key {mode.value === 'space' ? '(required)' : '(optional)'}</Label>
          <Textfield id="space" value={spaceKey} onChange={(e) => setSpaceKey(e.target.value.trim())} placeholder="e.g. ENG" />
        </Stack>
        <Button
          appearance="primary"
          onClick={findPages}
          isDisabled={busy || !legacyMacro || (mode.value === 'space' && !spaceKey)}
        >
          Find pages
        </Button>
      </Inline>

      {progress && (
        <Stack space="space.050">
          <Text>
            {progress.label}
            {progress.total ? ` ${progress.done} of ${progress.total}` : '…'}
          </Text>
          <ProgressBar value={progress.total ? progress.done / progress.total : 0} isIndeterminate={!progress.total} />
          {progress.total > 0 && (
            <Box>
              <Button appearance="subtle" onClick={() => { stopRequested.current = true; }}>
                Stop after current page
              </Button>
            </Box>
          )}
        </Stack>
      )}

      {rows.length > 0 && (
        <Stack space="space.150">
          <Text>
            Found {rows.length} page(s). Ready: {counts.ready || 0} · Needs review: {counts.review || 0} ·
            Partly blocked: {counts.blocked || 0} · Fixed: {counts.fixed || 0} · Errors: {counts.error || 0}
            {counts.none ? ` · Without the macro: ${counts.none}` : ''}
          </Text>
          <Inline space="space.200" alignBlock="center" shouldWrap>
            <Button onClick={dryRunAll} isDisabled={busy}>Dry run all (saves nothing)</Button>
            <Toggle id="confirm" isChecked={confirmed} onChange={() => setConfirmed(!confirmed)} />
            <Label labelFor="confirm">I've reviewed the dry run</Label>
            <Button
              appearance="warning"
              onClick={fixAllReady}
              isDisabled={busy || !confirmed || !counts.ready}
            >
              Fix {counts.ready || 0} ready page(s)
            </Button>
          </Inline>
          <HelperMessage>
            Bulk fix only touches "Ready" pages. Pages that need review can be fixed one at a time
            after you read their dry run. Every fix is a new page version you can restore.
          </HelperMessage>
          <DynamicTable head={head} rows={tableRows} rowsPerPage={20} />
          {selectedRow && <PreviewDetail row={selectedRow} />}
        </Stack>
      )}
    </Stack>
  );
};

/* -------------------------------------------------------------------------- */
/*  Tab 3: History                                                            */
/* -------------------------------------------------------------------------- */

const HistoryTab = ({ siteUrl, onError, refreshKey }) => {
  const [history, setHistory] = useState(null);

  useEffect(() => {
    call('getHistory')
      .then((result) => setHistory(result.history))
      .catch(onError);
  }, [refreshKey]);

  if (!history) return <Spinner label="Loading history" />;
  if (history.length === 0) {
    return <EmptyState header="Nothing changed yet" description="Pages you fix will be listed here." />;
  }

  return (
    <DynamicTable
      head={{
        cells: [
          { key: 'at', content: 'When' },
          { key: 'page', content: 'Page' },
          { key: 'change', content: 'Change' },
          { key: 'undo', content: 'To undo' },
        ],
      }}
      rowsPerPage={25}
      rows={history.map((h, index) => ({
        key: `${h.pageId}-${h.at}-${index}`,
        cells: [
          { key: 'at', content: new Date(h.at).toLocaleString() },
          {
            key: 'page',
            content: (
              <Link href={`${siteUrl}/wiki/pages/viewpage.action?pageId=${h.pageId}`} openNewTab>
                {h.title}
              </Link>
            ),
          },
          {
            key: 'change',
            content: `${h.converted} × ${h.legacyMacro} → ${h.targetLabel}${h.skipped ? ` (${h.skipped} left unchanged)` : ''}`,
          },
          {
            key: 'undo',
            content: (
              <Link href={`${siteUrl}/wiki/pages/viewpreviousversions.action?pageId=${h.pageId}`} openNewTab>
                Restore v{h.fromVersion}
              </Link>
            ),
          },
        ],
      }))}
    />
  );
};

/* -------------------------------------------------------------------------- */
/*  App shell                                                                 */
/* -------------------------------------------------------------------------- */

const App = () => {
  const context = useProductContext();
  const [setup, setSetup] = useState(null);
  const [error, setError] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const loadSetup = () =>
    call('getSetup')
      .then((result) => {
        setSetup(result);
        setError(null);
      })
      .catch((e) => setError(e.message));

  useEffect(() => {
    loadSetup();
  }, []);

  const onError = (e) => setError(e.message || String(e));
  const siteUrl = context?.siteUrl || '';

  if (!setup) {
    return error ? (
      <SectionMessage appearance="error" title="Can't open the hub">
        <Text>{error}</Text>
      </SectionMessage>
    ) : (
      <Spinner label="Loading" />
    );
  }

  return (
    <Stack space="space.200">
      <Text>
        Repair custom Data Center macros that show as "Unknown macro" after migrating to Cloud: map
        each one to a Cloud macro, dry-run the change, then fix the pages. Each fix saves a new page
        version, so it can be undone from page history.
      </Text>
      {error && (
        <SectionMessage appearance="error" title="Something went wrong">
          <Text>{error}</Text>
          <Button appearance="subtle" onClick={() => setError(null)}>Dismiss</Button>
        </SectionMessage>
      )}
      <Tabs id="hub-tabs" onChange={() => setRefreshKey((k) => k + 1)}>
        <TabList>
          <Tab>Mappings</Tab>
          <Tab>Find & fix</Tab>
          <Tab>History</Tab>
        </TabList>
        <TabPanel>
          <Box xcss={xcss({ paddingBlock: 'space.200', width: '100%' })}>
            <MappingsTab setup={setup} onSaved={loadSetup} onError={onError} />
          </Box>
        </TabPanel>
        <TabPanel>
          <Box xcss={xcss({ paddingBlock: 'space.200', width: '100%' })}>
            <FindFixTab setup={setup} siteUrl={siteUrl} onError={onError} />
          </Box>
        </TabPanel>
        <TabPanel>
          <Box xcss={xcss({ paddingBlock: 'space.200', width: '100%' })}>
            <HistoryTab siteUrl={siteUrl} onError={onError} refreshKey={refreshKey} />
          </Box>
        </TabPanel>
      </Tabs>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
