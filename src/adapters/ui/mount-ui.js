// Mounts the UI on the shell markup in index.html (a driving adapter): one tools panel on the left
// with collapsible sections (COAs, Units, Lines & areas, Map, Export), the storage status, the Leaflet map and the views.
// Views talk to the application only through the app client and share UI state: which COA is
// active (`selection`), which unit is being edited (`symbolSelection`), which line/area is selected
// (`graphicSelection`), "Pick on map" (`picker`) and "Draw on map" (`drawer`).
import { mountCollapsibleGroups } from './collapsible-groups.js';
import { describeError } from './views/dom.js';
import { createSelection } from './selection.js';
import { createPicker } from './map-picker.js';
import { createDrawer } from './map-drawer.js';
import { createActiveCoa } from './active-coa.js';
import { createStorageHealth } from './storage-health.js';
import { backupAllCoas } from './backup.js';
import { mountStorageBanner } from './views/storage-banner.js';
import { createUndoHistory } from './undo-history.js';
import { mountUndoControls } from './views/undo-controls.js';
import { createCrossWindowSync } from './cross-window-sync.js';
import { mountKeyboardShortcuts } from './views/keyboard-shortcuts.js';
import { mountUnitTemplatesView } from './views/unit-templates-view.js';
import { mountWeatherForecastsView } from './views/weather-forecasts-view.js';
import { mountWeatherCriteriaView } from './views/weather-criteria-view.js';
import { mountWeatherBoard } from './views/weather-board.js';
import { createThreatModelStore } from './threat-model-store.js';
import { mountTemplateCanvas } from './views/template-canvas.js';
import { mountThreatModelsView } from './views/threat-models-view.js';
import { mountTemplateEditorView } from './views/template-editor-view.js';
import { mountZoneGridView } from './views/zone-grid-view.js';
import { mountUnitTrayView } from './views/unit-tray-view.js';
import { createOrbatList } from './orbat-list.js';
import { mountPanelResizer } from './panel-resizer.js';
import { mountSystemsView } from './views/systems-view.js';
import { mountEventMatrixView } from './views/event-matrix-view.js';
import { mountProcessView } from './views/process-view.js';
import { createTemperatureUnit } from './temperature-unit.js';
import { mountTerrainView } from './views/terrain-view.js';
import { mountPlacementPreview } from './views/placement-preview.js';
import { mountWorkbookView } from './views/workbook-view.js';
import { mountSheetsView } from './views/sheets-view.js';
import { mountThreatCoasView } from './views/threat-coas-view.js';
import { VERSION, BUILD } from '../../shared/version.js';
import { downloadBlob } from '../export/paint-slide.js';
import { createPrefs } from './prefs.js';
import { mountCoaListView } from './views/coa-list-view.js';
import { mountMapView } from './views/map-view.js';
import { mountSymbolEditorView } from './views/symbol-editor-view.js';
import { mountExportView } from './views/export-view.js';
import { mountGraphicsLayer } from './views/graphics-layer.js';
import { mountDrawTool } from './views/draw-tool.js';
import { mountGraphicsView } from './views/graphics-view.js';
import { createSnapSettings, createSnapper, coaSnapTargets, latLngGrid } from './snapper.js';
import { mountSnapControl } from './views/snap-control.js';
import { mountMeasureTool } from './views/measure-tool.js';
import { mountDeselectControl } from './views/deselect-control.js';
import { mountCoaVersionView } from './views/coa-version-view.js';
import { mountCoaSyncView } from './views/coa-sync-view.js';
import { createLayersStore } from './layers-store.js';
import { mountLayersView, mountLayersOnMap } from './views/layers-view.js';
import { mountOrbatView } from './views/orbat-view.js';
import { mountWorksheetsView } from './views/worksheets-view.js';
import { mountOverlayView } from './views/overlay-view.js';
import { mountAoView } from './views/ao-view.js';
import { mountUnderlayView } from './views/underlay-view.js';
import { createAoStore } from './ao-store.js';
import { readSheetName, cellText } from '../files/workbook.js';
import { mountSheetSlideView, hasSlide } from './views/sheet-slide-view.js';
import { readTypedPoints } from '../../domain/typed-points.js';
import { stepFor } from './views/grid-layer.js';
import { createMgrsLayer } from './views/mgrs-layer.js';

/**
 * @param {{ client: object, L: object, root: HTMLElement, narrow?: boolean, media?: object, prefs?: object,
 *           saveFile?: (blob: Blob, name: string) => Promise<void>, session?: object|null }} options
 *   session: the workbook session (D51, workbook-session.js): the Workbook section and the header's file status.
 *   saveFile: where exported and backup files go (default: a browser download).
 *   narrow: fixes small-screen mode (panel starts closed and slides over the map). Without it the mode
 *   follows `media` (default: the same max-width query as the CSS), also when the window is resized.
 *   prefs: per-viewer UI preferences; defaults to browser storage.
 * @returns {{ map: object, selection: object, symbolSelection: object, graphicSelection: object, picker: object, drawer: object, ready: Promise<void>, destroy: () => void }}
 */
export function mountUi({ client: appClient, L, root, narrow, media, prefs, saveFile = (blob, name) => downloadBlob(blob, name), session = null, welcome = false, tutorial = null, tutorialProblem = null }) {
  if (!(root instanceof HTMLElement)) throw new TypeError('mountUi: a root element is required');
  if (typeof L?.map !== 'function') throw new TypeError('mountUi: Leaflet (L) is required');

  const win = root.ownerDocument.defaultView;
  const uiPrefs = prefs ?? createPrefs(win.localStorage);
  const query = narrow === undefined ? (media ?? win.matchMedia('(max-width: 720px)')) : null;
  const isNarrow = () => narrow ?? query.matches;
  const map = L.map(root.querySelector('#map'), { center: [20, 0], zoom: 2, worldCopyJump: true });
  const cleanups = [];
  const listen = (target, type, fn) => { target.addEventListener(type, fn); cleanups.push(() => target.removeEventListener(type, fn)); };

  // ---- the panel ----
  const panel = root.querySelector('#side-panel');
  const panelToggle = root.querySelector('[aria-controls="side-panel"]');
  // With a workbook, Sheets is the one screen (D136) and the tools are tabs of its Form quadrant (D137).
  const home = Boolean(session);
  const setPanelOpen = (wanted) => {
    const open = home ? true : wanted; // in the Form quadrant the tools are always there: the tab picked shows
    panelToggle.setAttribute('aria-expanded', String(open));
    panel.dataset.open = String(open);
    map.invalidateSize();
  };
  setPanelOpen(!isNarrow());
  // In Sheets the whole width is for the data (D132): Tools is a menu in the top bar, and the section
  // picked from it opens over the screen's left edge until it is closed. Elsewhere the panel is docked.
  const doc = root.ownerDocument;
  // With a workbook, Sheets is the one screen (D136): the map and the other boards are visuals in its Picture
  // quadrant, the mode switch is gone, and the tools always open over the left edge.
  if (home) { root.dataset.home = 'sheets'; cleanups.push(() => { delete root.dataset.home; }); }
  const floating = () => !home && root.dataset.workspace === 'sheets';
  // Modes (D133): Map, MCOO and Export are the same map with different tools beside it.
  const MAP_MODES = ['map', 'mcoo', 'export'];
  const onMap = (name = root.dataset.workspace) => MAP_MODES.includes(name);
  const modesOf = (x) => (x.dataset.workspace ?? '').split(/\s+/).filter(Boolean);
  const inMode = (x, name = root.dataset.workspace) => !x.dataset.workspace || modesOf(x).includes(name);
  let toolsWrap = panelToggle.parentElement.classList.contains('menu') ? panelToggle.parentElement : null;
  if (!toolsWrap) { toolsWrap = doc.createElement('span'); toolsWrap.className = 'menu tools-menu'; panelToggle.replaceWith(toolsWrap); toolsWrap.append(panelToggle); }
  const toolsList = doc.createElement('div');
  toolsList.className = 'menu-list';
  toolsList.setAttribute('role', 'menu');
  toolsList.dataset.toolsMenu = '';
  toolsList.hidden = true;
  toolsWrap.append(toolsList);
  const panelClose = doc.createElement('button');
  panelClose.type = 'button';
  panelClose.className = 'panel-close link';
  panelClose.textContent = 'Close tools';
  panelClose.dataset.panelClose = '';
  panel.prepend(panelClose);
  cleanups.push(() => { toolsList.remove(); panelClose.remove(); });
  const closeToolsMenu = () => { toolsList.hidden = true; };
  function openToolsMenu() {
    const sections = [...panel.querySelectorAll('.panel-section')].filter((x) => inMode(x));
    const open = panelToggle.getAttribute('aria-expanded') === 'true';
    const whole = doc.createElement('button');
    whole.type = 'button';
    whole.className = 'menu-item';
    whole.setAttribute('role', 'menuitem');
    whole.dataset.toolPanel = open ? 'hide' : 'show';
    whole.textContent = open ? 'Hide the tools' : 'Show the tools';
    whole.addEventListener('click', () => { closeToolsMenu(); setPanelOpen(!open); panelToggle.focus(); });
    toolsList.replaceChildren(whole, ...sections.map((x) => {
      const b = doc.createElement('button');
      b.type = 'button';
      b.className = 'menu-item';
      b.setAttribute('role', 'menuitem');
      b.dataset.tool = x.dataset.section;
      b.textContent = x.querySelector('.section-name')?.textContent ?? x.dataset.section;
      b.addEventListener('click', () => { closeToolsMenu(); openSection(x.dataset.section); });
      return b;
    }));
    toolsList.hidden = false;
    toolsList.querySelector('button')?.focus();
  }
  listen(panelToggle, 'click', () => {
    if (toolsList.hidden) openToolsMenu(); else closeToolsMenu();
  });
  listen(panelClose, 'click', () => { setPanelOpen(false); panelToggle.focus(); });
  listen(toolsWrap, 'keydown', (e) => {
    if (toolsList.hidden) return;
    const all = [...toolsList.querySelectorAll('button')];
    if (e.key === 'Escape') { e.preventDefault(); closeToolsMenu(); panelToggle.focus(); } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); all[(all.indexOf(doc.activeElement) + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus(); }
  });
  listen(doc, 'click', (e) => {
    if (!e.target.closest?.('.tools-menu')) closeToolsMenu();
    const onVisual = home && root.dataset.workspace !== 'sheets' && e.target.closest?.('.sheet-pane-preview'); // work goes between the tools and the map: they stay
    if (floating() && panel.dataset.open === 'true' && !onVisual && !e.target.closest?.('#side-panel, .tools-menu, dialog') && doc.body.contains(e.target)) setPanelOpen(false);
  });
  listen(panel, 'keydown', (e) => { if (e.key === 'Escape' && floating() && !e.defaultPrevented) { setPanelOpen(false); panelToggle.focus(); } });

  // ---- groups inside a section fold away too (D114) ----
  const groups = mountCollapsibleGroups({ root: panel, prefs: uiPrefs });
  cleanups.push(() => groups.destroy());

  // ---- collapsible sections (remembered per browser) ----
  // A section marked data-open="false" in the markup starts collapsed until the viewer opens it.
  const startCollapsed = [...root.querySelectorAll('[data-section][data-open="false"]')].map((section) => section.dataset.section);
  const collapsed = new Set(uiPrefs.get('collapsedSections', startCollapsed));
  const sectionOpeners = new Map(); // name → open it (and remember that)
  for (const section of root.querySelectorAll('[data-section]')) {
    const toggle = section.querySelector('.section-toggle');
    const setOpen = (open) => {
      toggle.setAttribute('aria-expanded', String(open));
      section.dataset.open = String(open);
    };
    setOpen(!collapsed.has(section.dataset.section));
    sectionOpeners.set(section.dataset.section, () => { setOpen(true); collapsed.delete(section.dataset.section); uiPrefs.set('collapsedSections', [...collapsed]); });
    listen(toggle, 'click', () => {
      const open = toggle.getAttribute('aria-expanded') !== 'true';
      setOpen(open);
      if (open) collapsed.delete(section.dataset.section); else collapsed.add(section.dataset.section);
      uiPrefs.set('collapsedSections', [...collapsed]);
    });
  }

  root.querySelector('.app-title').title = `COA Builder ${VERSION} (build ${BUILD})`;
  map.invalidateSize();

  // ---- views ----
  const selection = createSelection();
  const symbolSelection = createSelection();
  const picker = createPicker();
  const graphicSelection = createSelection();
  const drawer = createDrawer();
  // Every view talks through the health-watching client, so any storage failure raises the banner.
  const health = createStorageHealth(appClient);
  const client = health.client;
  const activeCoa = createActiveCoa({ client, selection }); // one load per change, shared by the views
  const aoStore = createAoStore({ client }); // the area of operations, for flags (E6-6)
  cleanups.push(() => aoStore.destroy());
  // Snapping (B-2): one set of settings for the map and the template canvas, remembered per browser.
  const snapSettings = createSnapSettings(uiPrefs);
  // The grid snapped to is the MGRS grid when it is shown (and fine enough at this zoom), else the lat/long grid.
  const mgrsGrid = createMgrsLayer(L);
  const latLngGridAt = latLngGrid(map, stepFor);
  const snapper = createSnapper({ L, map, settings: snapSettings, targets: () => coaSnapTargets(activeCoa.get()), gridAt: (ll) => mgrsGrid.snap(ll) ?? latLngGridAt(ll) });
  const snapControl = mountSnapControl({ L, map, settings: snapSettings });
  const measureTool = mountMeasureTool({ L, map, snapper, picker, drawer, client, selection }); // D86
  let shortcuts = null; // mounted below: the Delete button does what its Delete key does (D96)
  const deselectControl = mountDeselectControl({ L, map, selections: [symbolSelection, graphicSelection], onDelete: () => shortcuts?.removeSelected() }); // D92
  cleanups.push(() => { deselectControl.destroy(); measureTool.destroy(); snapControl.destroy(); snapper.destroy(); });
  const backup = () => backupAllCoas({ client, activeCoa, saveFile });
  const history = createUndoHistory({ client, activeCoa }); // undo/redo per selected COA (D19)
  const summary = (name) => root.querySelector(`[data-section="${name}"] [data-summary]`);
  const coaList = mountCoaListView({ client, root: root.querySelector('[data-region="coa-list"]'), selection, levels: true, prefs: uiPrefs, summary: summary('coas'), backup });
  const layers = createLayersStore({ client, prefs: uiPrefs }); // the project's own graphics, under every COA (Epic 8)
  cleanups.push(() => layers.destroy());
  const exportView = mountExportView({ client, root: root.querySelector('[data-region="export"]'), L, map, selection, prefs: uiPrefs, activeCoa, saveFile, layers, aoStore });
  let workState = { typed: 0, problems: 0 }; // what is typed in the sheets and not applied (D147)
  const workbookView = session
    ? mountWorkbookView({ work: () => workState,  client, session, root: root.querySelector('[data-region="workbook"]'), bar: root.querySelector('[data-region="workbook-bar"]'), summary: summary('workbook'), headerName: root.querySelector('[data-project-name]'), saveFile, welcome,
        tutorial: tutorial ? { title: tutorial.title, minutes: tutorial.lessons.reduce((n, l) => n + (l.minutes ?? 0), 0), start: () => { setWorkspace('sheets'); sheetsView.tutorial.open(); } } : null })
    : { ready: Promise.resolve(), refresh() {}, destroy() {} };
  // ---- Sheets workspace (D103): the workbook's tables, to edit where there is no spreadsheet program ----
  // D141: the loop is sheet → form → picture. Each sheet has one picture and the tools that fill it; nothing else.
  const lowerName = (x) => String(x ?? '').trim().toLowerCase();
  const TOOL_SHEETS = {
    process: () => true, // the guide
    'weather-forecasts': (n) => n === 'forecast', // NOAA, light data, CSV
    terrain: (n) => n === 'ao' || n.startsWith('mcoo_'), // the terrain draft fills the MCOO layer from the AO
    orbats: (n) => n === 'types' || n.startsWith('orbat_'), // bring in an order of battle
    'threat-coas': (n) => n.startsWith('tm_'), // place the threat model on the map
    export: (n) => readSheetName(n).kind === 'items', // the map slide's frame, legend and background; data files (its tab reads Frame and data)
    slide: (n) => hasSlide(n), // the sheet's own slide (D142): a table, a chart, a template, the weather
  };
  const toolTab = (x, sheet) => TOOL_SHEETS[x.dataset.section]?.(lowerName(sheet)) ?? false;
  const pictureOf = (sheet, tool = 'row') => {
    if (tool === 'slide' && hasSlide(sheet)) return 'slide';
    const read = readSheetName(sheet);
    if (lowerName(sheet) === 'ao' || read.kind === 'items') return 'map';
    if (read.kind === 'threat') return 'threat';
    if (lowerName(sheet) === 'critical values') return 'weather';
    return 'row';
  };
  /** A row of an index sheet (COAs, Threats) by its `sheet` code: { id, type }. */
  const indexed = (sheets, index, code) => {
    const rows = sheets.find((x) => lowerName(x.name) === index)?.rows ?? [];
    const head = (rows[0] ?? []).map((h) => lowerName(cellText(h)));
    const row = rows.slice(1).find((r) => lowerName(cellText(r[head.indexOf('sheet')])) === lowerName(code));
    return row ? { id: cellText(row[head.indexOf('id')]), type: lowerName(cellText(row[head.indexOf('type')])) } : null;
  };
  const fit = (points) => { if (points.length) map.fitBounds(L.latLngBounds(points.map((p) => [p.lat, p.lng])), { padding: [24, 24], animate: false, maxZoom: 14 }); };
  let fitted = null; // what the map was last fitted to: a sheet of the same thing leaves it where it was put
  let expanded = false;
  let shownSheet = null;
  /** Narrow the map (or the threat canvas) to what the sheet shown draws. */
  async function focusOn(sheet, sheets) {
    shownSheet = { sheet, sheets };
    draftOnMap(null);
    if (expanded) return;
    const read = readSheetName(sheet);
    if (lowerName(sheet) === 'ao') {
      layers.setFocus([]); selection.set(null);
      await aoStore.ready;
      if (fitted !== 'ao') { fitted = 'ao'; fit(aoStore.get()?.points ?? []); }
    } else if (read.kind === 'items') {
      const found = indexed(sheets, 'coas', read.code);
      if (!found?.id) { layers.setFocus([]); selection.set(null); return; } // not applied yet: nothing is drawn
      if (found.type === 'layer') { layers.setFocus([found.id]); selection.set(null); } else { layers.setFocus([]); selection.set(found.id); }
      if (fitted !== found.id) {
        fitted = found.id;
        const got = await client.ask('coa.get', { coaId: found.id });
        if (got.ok && fitted === found.id) {
          const own = [...got.value.symbols.map((x) => x.position), ...got.value.graphics.flatMap((g) => g.points ?? (g.center ? [g.center] : []))];
          fit(own.length ? own : aoStore.get()?.points ?? []); // nothing in it yet: where the work is
        }
      }
    } else { // not a map sheet: the map is not shown, so it is left as it is (redrawing it unseen made every switch slow)
      if (read.kind === 'threat') { const found = indexed(sheets, 'threats', read.code); if (found?.id) modelSelection.set(found.id); }
    }
  }
  // The row being written, on the map before it is added (D141): yellow, dashed.
  let draftLayer = null;
  function draftOnMap(draft) {
    draftLayer?.remove(); draftLayer = null;
    if (!draft || pictureOf(draft.sheet) !== 'map') return;
    const look = { color: '#b58900', weight: 3, dashArray: '6 6', fillColor: '#ffe14d', fillOpacity: 0.25, interactive: false };
    const v = Object.fromEntries(Object.entries(draft.values).map(([k, x]) => [lowerName(k), String(x ?? '').trim()]));
    const at = () => { const read = readTypedPoints(v.center || v.mgrs || (v.lat && v.lng ? `${v.lat}, ${v.lng}` : '')); return !read.problem && read.points.length === 1 ? read.points[0] : null; };
    const p = draft.preview;
    const made = [];
    if (p.kind === 'shape' && p.points?.length > 1) made.push(p.closed ? L.polygon(p.points.map((q) => [q.lat, q.lng]), look) : L.polyline(p.points.map((q) => [q.lat, q.lng]), { ...look, fill: false }));
    else if (p.kind === 'place' && p.point) made.push(L.circleMarker([p.point.lat, p.point.lng], { ...look, radius: 9 }));
    else if (p.kind === 'ring' && at() && p.radius) made.push(L.circle([at().lat, at().lng], { ...look, radius: p.radius }));
    else if (at()) made.push(L.circleMarker([at().lat, at().lng], { ...look, radius: 14 }));
    if (!made.length) return;
    draftLayer = L.featureGroup(made).addTo(map);
    if (map.getZoom() < 7) map.setView(draftLayer.getBounds().getCenter(), 12, { animate: false }); // the map was nowhere yet: go to the row
    else if (!map.getBounds().contains(draftLayer.getBounds())) map.fitBounds(map.getBounds().extend(draftLayer.getBounds()), { padding: [24, 24], animate: false });
  }
  cleanups.push(() => draftLayer?.remove());
  // The sheet's slide (D142): its controls are a tab on the Form quadrant, its canvas a picture. Made here, for the workbook screen only.
  let slideView = null;
  let slideBoard = null;
  if (session) {
    const section = doc.createElement('section');
    section.className = 'panel-section';
    section.dataset.section = 'slide';
    section.dataset.open = 'true';
    section.innerHTML = '<h2 class="section-heading"><button type="button" class="section-toggle" aria-expanded="true"><span class="section-name">Export</span></button></h2><div class="section-body" data-region="slide"></div>';
    panel.append(section);
    slideBoard = doc.createElement('div');
    slideBoard.id = 'slide-board';
    slideBoard.className = 'map slide-board';
    slideBoard.setAttribute('role', 'region');
    slideBoard.setAttribute('aria-label', 'The slide of the sheet shown');
    slideBoard.dataset.workspace = 'slide';
    root.querySelector('.app-main').append(slideBoard);
    slideView = mountSheetSlideView({ client, root: section.querySelector('[data-region="slide"]'), board: slideBoard, saveFile, prefs: uiPrefs, temperatureUnit: { get: () => (uiPrefs.get('temperatureUnit', 'F') === 'C' ? 'C' : 'F') },
      mapSlide: (o) => exportView.slideFor(o), title: () => (root.querySelector('[data-project-name]')?.textContent ?? '').trim() });
    const exportName = root.querySelector('[data-section="export"] .section-name');
    const exportWas = exportName?.textContent;
    if (exportName) exportName.textContent = 'Frame and data'; // Export is the slide's tab now
    cleanups.push(() => { if (exportName) exportName.textContent = exportWas; });
    cleanups.push(() => { slideView.destroy(); section.remove(); slideBoard.remove(); });
  }
  const sheetsView = session
    ? mountSheetsView({ client, session, root: root.querySelector('#sheet-board'), prefs: uiPrefs, tutorial, tutorialProblem,
        visuals: [
          { name: 'map', label: 'Map', title: 'The map: courses of action, units, graphics', element: root.querySelector('#map') },
          { name: 'mcoo', label: 'MCOO', title: 'The map with the terrain tools', element: root.querySelector('#map') },
          { name: 'threat', label: 'Threat', title: 'The threat template canvas', element: root.querySelector('#template-canvas') },
          { name: 'weather', label: 'Weather', title: 'The weather board: effects matrix, forecast, light data', element: root.querySelector('#weather-board') },
          { name: 'export', label: 'Export', title: 'The map with the export tools', element: root.querySelector('#map') },
          { name: 'slide', label: 'Slide', title: 'The slide of the sheet shown', element: slideBoard },
        ],
        pictureOf,
        side: root.querySelector('[data-section="layers"]'),
        onPending: (typed, problems) => { if (typed === workState.typed && problems === workState.problems) return; workState = { typed, problems }; workbookView.paint?.(); },
        onVisual: (name, sheet, sheets) => {
          setWorkspace(name === 'row' ? 'sheets' : name);
          if (name === 'slide') { draftOnMap(null); layers.setFocus(null); slideView.show(sheet, sheets); return; } // a map slide carries the layers chosen in the layers column
          slideView.show(null);
          if (sheet) focusOn(sheet, sheets);
        },
        onView: (name) => { // the picture alone: the whole map, every layer as the layers column has it
          const now = name === 'picture';
          if (now === expanded) return;
          expanded = now;
          if (expanded) { layers.setFocus(null); draftOnMap(null); }
        },
        onDraft: (draft, row) => {
          if (root.dataset.workspace === 'slide') { slideView.show(row.sheet, sheetsView.sheets(), row.values); return; } // the slide fills as the sheet is typed
          if (!expanded) draftOnMap(draft);
        },
        tools: {
          element: panel,
          list: (sheet) => [...panel.querySelectorAll('.panel-section')].filter((x) => toolTab(x, sheet)).map((x) => ({ name: x.dataset.section, label: x.querySelector('.section-name')?.textContent ?? x.dataset.section })),
          open: (name) => openSection(name),
        } })
    : { ready: Promise.resolve(), show: async () => {}, pending: () => 0, view() {}, visual() {}, go: () => false, destroy() {} };
  // ---- Weather workspace (Epic 4): forecasts and critical values in the panel, the board beside ----
  const forecastSelection = createSelection(uiPrefs.get('weatherForecast', null));
  cleanups.push(forecastSelection.subscribe((id) => uiPrefs.set('weatherForecast', id)));
  const temperatureUnit = createTemperatureUnit({ prefs: uiPrefs }); // °F unless changed (D78)
  const forecastsView = mountWeatherForecastsView({ client, root: root.querySelector('[data-region="weather-forecasts"]'), forecastSelection, summary: summary('weather-forecasts'), saveFile, temperatureUnit, aoStore });
  const criteriaView = mountWeatherCriteriaView({ client, root: root.querySelector('[data-region="weather-criteria"]'), summary: summary('weather-criteria'), temperatureUnit });
  const weatherBoard = mountWeatherBoard({ client, root: root.querySelector('#weather-board'), forecastSelection, temperatureUnit });
  const templatesView = mountUnitTemplatesView({ client, root: root.querySelector('[data-region="unit-templates"]'), saveFile, summary: summary('unit-templates') });

  // ---- Threat models workspace (Epic 3): models, the template canvas (metres, no terrain), the editor ----
  const modelSelection = createSelection(uiPrefs.get('threatModel', null));
  const unitSelection = createSelection();
  const playSelection = createSelection('formation'); // the formation, or one threat COA's play
  const cellSelection = createSelection(); // the zone grid cell shown (D59)
  const orbatList = createOrbatList(client); // for drawing units as task-organised (D60)
  cleanups.push(() => orbatList.destroy());
  const threatStore = createThreatModelStore({ client, modelSelection, playSelection });
  const canvas = mountTemplateCanvas({ client, L, container: root.querySelector('#template-canvas'), store: threatStore, unitSelection, snapSettings, cellSelection, orbatList, layers });
  const modelsView = mountThreatModelsView({ client, root: root.querySelector('[data-region="threat-models"]'), modelSelection, store: threatStore, saveFile });
  // Place on map (T-5): the play is previewed on the main map; placing it creates and selects a SITTEMP COA.
  const placement = mountPlacementPreview({
    client, L, map, selection,
    onDone: (coa, { moving = false } = {}) => undoControls.note(`${moving ? 'Moved' : 'Placed'} ${coa.name}`),
    onCancel: ({ moving = false } = {}) => { if (!moving && root.dataset.workspace !== 'threat') setWorkspace('threat'); },
  });
  cleanups.push(() => placement.destroy());
  const placeOnMap = (play) => {
    const model = threatStore.get();
    if (!model) return;
    setWorkspace('map');
    placement.start({ model, play, phase: threatStore.phased()?.phase.id });
  };
  // Move or turn a placed COA (D30): the same preview, starting where the COA is.
  const rePlaceOnMap = async (coa) => {
    const got = await client.ask('threat-model.get', { modelId: coa.source.threatModelId });
    if (!got.ok) { undoControls.note(describeError(got.error)); return; }
    setWorkspace('map');
    placement.start({ model: got.value, play: coa.source.play, coa });
  };
  const threatCoasView = mountThreatCoasView({ client, root: root.querySelector('[data-region="threat-coas"]'), store: threatStore, onPlace: placeOnMap, saveFile, gridStep: () => snapSettings.get().templateGrid, layers });
  const templateEditor = mountTemplateEditorView({ client, root: root.querySelector('[data-region="template-editor"]'), store: threatStore, unitSelection, canvas });
  const unitTray = mountUnitTrayView({ client, root: root.querySelector('[data-region="unit-tray"]'), store: threatStore, canvas, prefs: uiPrefs, summary: summary('unit-tray') }); // D106
  const zoneGrid = mountZoneGridView({ client, root: root.querySelector('[data-region="zone-grid"]'), store: threatStore, cellSelection, summary: summary('zone-grid') }); // D59
  cleanups.push(() => zoneGrid.destroy());
  cleanups.push(() => unitTray.destroy());
  cleanups.push(modelSelection.subscribe((id) => uiPrefs.set('threatModel', id)));
  cleanups.push(() => threatStore.destroy());
  const undoControls = mountUndoControls({ root: root.querySelector('[data-region="history"]'), history });
  // D141: with a workbook the map is to look at; only a placed threat model (a situation template) is moved on it.
  const mapEditable = () => !home || Boolean(activeCoa.get()?.source);
  const views = [
    workbookView,
    sheetsView,
    coaList,
    mountCoaVersionView({ client, root: root.querySelector('[data-region="coa-version"]'), activeCoa, aoStore }), // E6-3
    mountCoaSyncView({ client, root: root.querySelector('[data-region="coa-sync"]'), activeCoa, saveFile }), // Epic 7
    mountAoView({ client, root: root.querySelector('[data-region="ao"]'), L, map, aoStore, layers }), // E6-6
    mountUnderlayView({ root: root.querySelector('[data-region="underlay"]'), L, map }), // E6-5
    mountWorksheetsView({ client, root: root.querySelector('[data-region="worksheets"]'), activeCoa, prefs: uiPrefs, saveFile }), // E6-2
    mountOverlayView({ client, root: root.querySelector('[data-region="overlay"]'), activeCoa, layers, prefs: uiPrefs, saveFile }), // E6-4
    mountLayersView({ client, root: root.querySelector('[data-region="layers"]'), layers, selection, activeCoa, summary: summary('layers'), onZoom: (points) => map.fitBounds(L.latLngBounds(points.map((p) => [p.lat, p.lng])), { padding: [24, 24], animate: false, maxZoom: 15 }) }), // Epic 8
    mountLayersOnMap({ L, map, layers, selection }),
    mountSystemsView({ client, root: root.querySelector('[data-region="systems"]'), summary: summary('systems') }), // D63
    mountProcessView({ client, root: root.querySelector('[data-region="process"]'), summary: summary('process'), onGo: (item) => goTo(item) }), // D75
    mountEventMatrixView({ client, root: root.querySelector('[data-region="event-matrix"]'), summary: summary('event-matrix') }), // D69
    mountTerrainView({ client, root: root.querySelector('[data-region="terrain"]'), L, map, aoStore, layers, prefs: uiPrefs, summary: summary('terrain') }), // D71
    mountOrbatView({ client, root: root.querySelector('[data-region="orbats"]'), activeCoa, picker, summary: summary('orbats'), prefs: uiPrefs, saveFile }), // Epic 8
    mountMapView({ client, L, map, selection, symbolSelection, picker, layersRoot: root.querySelector('[data-region="map-layers"]'), prefs: uiPrefs, activeCoa, snapper, mgrsGrid, orbatList, layers, editable: () => mapEditable() }),
    mountSymbolEditorView({ client, root: root.querySelector('[data-region="symbol-editor"]'), selection, symbolSelection, picker, activeCoa, onRePlace: rePlaceOnMap, aoStore }),
    mountGraphicsLayer({ client, L, map, selection, graphicSelection, drawer, activeCoa, snapper, orbatList, layers, editable: () => mapEditable() }),
    mountDrawTool({ L, map, drawer, snapper }),
    mountGraphicsView({ client, root: root.querySelector('[data-region="graphics"]'), selection, graphicSelection, drawer, activeCoa }),
    exportView,
    templatesView,
    forecastsView,
    criteriaView,
    weatherBoard,
    canvas,
    modelsView,
    threatCoasView,
    templateEditor,
    mountStorageBanner({ root: root.querySelector('.app-main'), health, backup }),
    undoControls,
    (shortcuts = mountKeyboardShortcuts({ client, map, activeCoa, symbolSelection, graphicSelection, picker, drawer, note: (text) => undoControls.note(text) })),
  ];
  // Other windows of this app (same person, D20): show their changes here as they happen.
  const sync = createCrossWindowSync({
    client, win, activeCoa,
    refreshList: () => { workbookView.refresh(); coaList.refresh(); templatesView.refresh(); forecastsView.refresh(); criteriaView.refresh(); weatherBoard.refresh(); modelsView.refresh(); threatStore.refresh(); }, refreshSettings: () => exportView.refreshSettings(), onUpdated: (text) => undoControls.note(text),
  });
  cleanups.push(() => sync.destroy());

  // Picking a position and drawing both take the next map clicks: starting one stops the other.
  cleanups.push(picker.subscribe((active) => { if (active) drawer.cancel(); }));
  cleanups.push(drawer.subscribe((request) => { if (request) picker.cancel(); }));

  // Keep Leaflet's idea of the map size right when the layout switches between wide and narrow.
  if (query) listen(query, 'change', () => map.invalidateSize());

  // On a narrow screen the panel covers the map: step aside while picking a position or drawing.
  let reopenPanel = false;
  const stepAside = (active) => {
    if (active && isNarrow()) {
      if (panelToggle.getAttribute('aria-expanded') === 'true') reopenPanel = true;
      setPanelOpen(false);
    } else if (!active && reopenPanel && !picker.isActive() && !drawer.isActive()) {
      reopenPanel = false; // brought back even if the window was widened meanwhile
      setPanelOpen(true);
    }
  };
  cleanups.push(picker.subscribe((active) => stepAside(active)));
  cleanups.push(drawer.subscribe((request) => stepAside(request !== null)));
  cleanups.push(canvas.picker.subscribe((active) => stepAside(active)));
  cleanups.push(canvas.drawer.subscribe((request) => stepAside(request !== null)));

  // ---- workspace: Map | Threat models (remembered per browser) ----
  const switchInputs = [...root.querySelectorAll('[data-workspace-switch] input')];
  // The map is the last of the Sheets screens (D131): from it, the same keys go back to the others.
  const onScreenKey = (e) => {
    if (!session || home || !onMap() || !e.altKey || e.ctrlKey || e.metaKey) return;
    const to = e.key === ']' ? 'all' : e.key === '[' ? 'sheet' : /^[1-6]$/.test(e.key) ? ['all', 'input', 'data', 'term', 'form', 'sheet'][Number(e.key) - 1] : null;
    if (!to) return;
    e.preventDefault();
    setWorkspace('sheets');
    sheetsView.view(to);
  };
  root.ownerDocument.addEventListener('keydown', onScreenKey);
  cleanups.push(() => root.ownerDocument.removeEventListener('keydown', onScreenKey));
  let dockedOpen = panelToggle.getAttribute('aria-expanded') === 'true'; // the panel's state outside Sheets
  const setWorkspace = (name) => {
    const was = root.dataset.workspace;
    if (!home && name === 'sheets' && was !== 'sheets') { dockedOpen = panelToggle.getAttribute('aria-expanded') === 'true'; setPanelOpen(false); }
    if (!home && name !== 'sheets' && was === 'sheets') setPanelOpen(dockedOpen);
    closeToolsMenu();
    root.dataset.workspace = name;
    if (home) sheetsView.visual(name === 'sheets' ? 'row' : name); // its tab on the picture, and that visual's tools on the form quadrant
    switchInputs.forEach((input) => { input.checked = input.value === name; });
    uiPrefs.set('workspace', name);
    if (!onMap(name)) { picker.cancel(); drawer.cancel(); placement.cancel(); measureTool.stop(); }
    if (name !== 'threat') { canvas.picker.cancel(); canvas.drawer.cancel(); }
    resizer?.restore();
    if (name === 'threat') canvas.invalidate(); else if (onMap(name)) map.invalidateSize(); else if (name === 'sheets' && !home) sheetsView.show(); // with a workbook the sheets are always up, and reload themselves when the app changes
  };
  switchInputs.forEach((input) => listen(input, 'change', () => setWorkspace(input.value)));
  // D137: one tool shows at a time, the one whose tab is picked.
  function markTool(name) { for (const x of panel.querySelectorAll('.panel-section')) x.classList.toggle('is-tool', x.dataset.section === name); }
  if (home) {
    // The top bar: the logo, the workbook as a drop-down (open, save, field desk), then the sheet and its menus.
    const header = root.querySelector('.app-header');
    const badge = root.querySelector('[data-project-name]');
    const workbookSection = root.querySelector('[data-section="workbook"]');
    const opener = doc.createElement('button');
    opener.type = 'button';
    opener.className = 'menu-opener workbook-opener';
    opener.setAttribute('aria-haspopup', 'true');
    opener.setAttribute('aria-expanded', 'false');
    opener.dataset.workbookMenu = '';
    opener.title = 'The workbook or field desk folder: open, save, new';
    const caret = doc.createElement('span');
    caret.textContent = ' ▾';
    const pop = doc.createElement('div');
    pop.className = 'menu-list workbook-pop';
    pop.hidden = true;
    const wrap = doc.createElement('span');
    wrap.className = 'menu workbook-menu';
    const badgeHome = badge.parentElement;
    const badgeNext = badge.nextSibling;
    const sectionNext = workbookSection.nextSibling;
    opener.append(badge, caret);
    pop.append(workbookSection);
    wrap.append(opener, pop);
    header.insertBefore(wrap, root.querySelector('[data-workspace-switch]'));
    sectionOpeners.get('workbook')?.();
    // the layers column of the expanded map (D141): the Map layers section, moved beside the map by the Sheets view
    const layersSection = root.querySelector('[data-section="layers"]');
    const layersNext = root.querySelector('[data-section="terrain"]');
    sectionOpeners.get('layers')?.();
    cleanups.push(() => { if (layersSection && layersNext?.parentElement === panel) panel.insertBefore(layersSection, layersNext); });
    const shut = () => { pop.hidden = true; opener.setAttribute('aria-expanded', 'false'); };
    listen(opener, 'click', () => { pop.hidden = !pop.hidden; opener.setAttribute('aria-expanded', String(!pop.hidden)); });
    listen(doc, 'click', (e) => { if (!pop.hidden && !e.target.closest?.('.workbook-menu, dialog') && doc.body.contains(e.target)) shut(); });
    listen(wrap, 'keydown', (e) => { if (e.key === 'Escape' && !pop.hidden) { e.preventDefault(); shut(); opener.focus(); } });
    const bar = sheetsView.bar;
    const barHome = bar?.parentElement;
    const barNext = bar?.nextSibling;
    if (bar) wrap.after(bar);
    // D147: the one next step sits with the state: Check and apply while edits are typed, Save once they are applied.
    const applyButton = bar?.querySelector('[data-sheet-apply]');
    const applyHome = applyButton?.parentElement;
    const stateBar = root.querySelector('[data-region="workbook-bar"]');
    if (applyButton && stateBar) { stateBar.append(applyButton); cleanups.push(() => applyHome.append(applyButton)); }
    cleanups.push(() => {
      badgeHome.insertBefore(badge, badgeNext);
      panel.insertBefore(workbookSection, sectionNext);
      wrap.remove();
      if (bar && barHome) barHome.insertBefore(bar, barNext);
      root.querySelector('.app-main').insertBefore(panel, root.querySelector('.panel-resizer') ?? root.querySelector('#sheet-board'));
    });
    // the boards live in the Picture quadrant now: they follow its size (a screen change, the window), and go back on destroy
    const main = root.querySelector('.app-main');
    const boards = ['#map', '#template-canvas', '#weather-board'].map((q) => root.querySelector(q));
    const Observer = root.ownerDocument.defaultView.ResizeObserver;
    const watch = Observer ? new Observer(() => { if (onMap()) map.invalidateSize(); else if (root.dataset.workspace === 'threat') canvas.invalidate(); }) : null;
    boards.forEach((b) => watch?.observe(b));
    cleanups.push(() => { watch?.disconnect(); boards.forEach((b) => main.insertBefore(b, root.querySelector('#sheet-board'))); });
  }
  // Go to where a step is done (D133): its sheet if the workbook has it, else the mode and its tools section.
  function goTo({ sheet = null, mode = null, section = null } = {}) {
    if (sheet && session && sheetsView.go(sheet)) {
      if (home) return; // the sheet brings its own picture (D141)
      if (root.dataset.workspace !== 'sheets') setWorkspace('sheets'); else setPanelOpen(false);
      return;
    }
    if (home && section && TOOL_SHEETS[section]) { // a tool goes with its sheet: the first sheet that has it, then the tool
      const at = sheetsView.names().find((n) => TOOL_SHEETS[section](lowerName(n)));
      if (at) { sheetsView.go(at); openSection(section); }
      return;
    }
    if (home) return;
    if (section && section !== 'process') openSection(section, mode); else if (mode) setWorkspace(mode);
  }
  // Go to a section (the Process list, D75): its workspace, opened, scrolled to, its heading focused.
  function openSection(name, mode = null) {
    const section = root.querySelector(`[data-section="${name}"]`);
    if (!section) return;
    if (!home && mode && inMode(section, mode) && mode !== root.dataset.workspace) setWorkspace(mode);
    if (!home && !inMode(section)) setWorkspace(modesOf(section)[0]); // with a workbook a tool opens beside its sheet, whatever the picture
    if (panelToggle.getAttribute('aria-expanded') !== 'true') setPanelOpen(true);
    sectionOpeners.get(name)?.();
    if (home) { markTool(name); sheetsView.tool(name); }
    section.scrollIntoView({ block: 'start' });
    section.querySelector('.section-toggle').focus({ preventScroll: true });
  }
  // The panel's width, by drag or arrow keys, per workspace (D61); the maps follow it.
  let resizeFrame = 0;
  const resizer = mountPanelResizer({
    main: root.querySelector('.app-main'), panel, prefs: uiPrefs, workspace: () => root.dataset.workspace ?? 'map',
    onResize: () => { win.cancelAnimationFrame(resizeFrame); resizeFrame = win.requestAnimationFrame(() => { map.invalidateSize(); canvas.map.invalidateSize(); }); },
  });
  cleanups.push(() => resizer.destroy());
  const startMode = (session ? 'sheets' : uiPrefs.get('workspace', 'map')) /* with a workbook the sheet shown decides (D141) */; // with a workbook open, the work starts in its sheets
  setWorkspace(['mcoo', 'export', 'threat', 'weather', ...(session ? ['sheets'] : [])].includes(startMode) ? startMode : 'map');
  if (home) setPanelOpen(false); // the screen is the sheets; the tools come when asked for

  return {
    map,
    selection,
    symbolSelection,
    graphicSelection,
    picker,
    drawer,
    health,
    history,
    modelSelection,
    playSelection,
    unitSelection,
    canvas,
    setWorkspace,
    openSection,
    ready: Promise.all(views.map((v) => v.ready)).then(() => {}),
    destroy() {
      views.forEach((v) => v.destroy());
      history.destroy();
      activeCoa.destroy();
      health.destroy();
      cleanups.forEach((off) => off());
      map.remove();
    },
  };
}
