import { LIFECYCLE_DEFAULTS } from '@/components/calculator/lifecycle';
import { switchLocalePath } from '@/lib/i18n/i18n';
import { OVERVIEW_SEARCH_ORDER } from '@/lib/overview/overview-search-keys';
import {
  dashboardRouteForPathname,
  FEATURED_MODEL_PAGES,
  getDashboardRoute,
  shareLiveParamsFor,
} from '@/lib/routing/dashboard-routes';
import {
  DEFAULT_ROUTE_MODEL,
  routeModelForPathname,
  tabDefaultModelForPathname,
} from '@/lib/routing/model-routes';
import { replaceClientPathname } from '@/lib/routing/client-navigation';
import { getInferenceNavigationModel } from '@/lib/routing/inference-navigation-state';
import {
  inferenceModelForPathname,
  inferenceModelRouteForSelection,
  PUBLIC_INFERENCE_MODEL_SLUGS,
} from '@/lib/routing/inference-model-slug';
import {
  PROFIT_ROUTE_PARAMS,
  profitRouteParams,
  profitRoutePathname,
  profitRouteSearch,
} from '@/lib/routing/profit-estimator-routes';
import { isUnofficialRunParam } from '@/lib/routing/unofficial-run-param';

const URL_STATE_KEYS = [
  'g_model',
  'g_rundate',
  'g_runid',
  'g_tco',
  'g_chips',
  'g_engine',
  'i_seq',
  'i_prec',
  'i_metric',
  'i_costs',
  'i_revenue',
  'i_pctl',
  'i_mstat',
  'i_tokens',
  'i_mem',
  'i_putil',
  'i_pbview',
  'i_pbpoint',
  'i_xmetric',
  'i_e2e_xmetric',
  'i_xmode',
  'i_vx',
  'i_vwork',
  'i_scale',
  'i_gpus',
  'i_dates',
  'i_dstart',
  'i_dend',
  'i_optimal',
  'i_best',
  'i_label',
  'i_nolabel',
  'i_hc',
  'i_log',
  'i_legend',
  'i_advlabel',
  'i_conclabel',
  'i_offloadlabel',
  'i_frameworklabel',
  'i_gradlabel',
  'i_frontier',
  'i_linelabel',
  'i_active',
  'i_vendor',
  'i_fw',
  'i_disagg',
  'i_spec',
  'i_focus',
  'i_focus_date',
  'i_neon',
  'i_neon_keys',
  'i_power',
  'i_topology',
  'i_ptlines',
  'i_ptaxis',
  'i_ptwindow',
  'i_ptfocus',
  'i_ptutility',
  'i_ptraw',
  'i_ptconc',
  'i_rulers',
  'i_hrulers',
  'i_pcompare',
  'i_role',
  'i_at',
  'i_szat',
  'i_szhr',
  'i_szgpu',
  'i_vpoint',
  'i_vat',
  'i_szmetric',
  'i_overview_current',
  'i_overview_baseline',
  'e_rundate',
  'e_bench',
  'e_hc',
  'e_labels',
  'e_legend',
  'e_active',
  'r_range',
  'r_pct',
  'r_hc',
  'r_legend',
  'r_active',
  'c_mw',
  'c_costcap',
  'c_price',
  'c_oprice',
  'c_ramp',
  'c_cache',
  'c_ly',
  'c_mtbi',
  'c_rec',
  'c_life',
  'c_power',
  'c_ivmin',
  'c_ttft',
  'c_cfg',
  'c_recipe',
  'c_ivtarget',
  'c_tpmode',
] as const;

export type UrlStateKey = (typeof URL_STATE_KEYS)[number];
export type UrlStateParams = Partial<Record<UrlStateKey, string>>;

export const DEFAULT_Y_AXIS_METRIC = 'y_tokensPerDollarH';

export const DEFAULT_FLEET_MW = '10';
export const DEFAULT_LIFECYCLE_RAMP_MONTHS = String(LIFECYCLE_DEFAULTS.rampMonths);

export const PARAM_DEFAULTS: Record<UrlStateKey, string> = {
  g_model: DEFAULT_ROUTE_MODEL,
  g_rundate: '',
  g_runid: '',
  g_tco: 'external',
  g_chips: 'pool',
  g_engine: '',
  i_seq: '',
  i_prec: '',
  i_metric: '',
  i_costs: '',
  i_revenue: 'normalized',
  i_pctl: 'p90',
  i_mstat: 'median',
  i_tokens: 'total',
  i_mem: 'provisioned',
  i_putil: '100',
  i_pbview: 'area',
  i_pbpoint: '',
  i_xmetric: 'p90_ttft',
  i_e2e_xmetric: 'p90_ttft',
  i_xmode: '',
  i_vx: 'p50',
  i_vwork: '',
  i_scale: 'auto',
  i_gpus: '',
  i_dates: '',
  i_dstart: '',
  i_dend: '',
  i_optimal: '',
  i_best: '',
  i_label: '',
  i_nolabel: '',
  i_hc: '',
  i_log: '',
  i_legend: '',
  i_advlabel: '',
  i_conclabel: '',
  i_offloadlabel: '0',
  i_frameworklabel: '1',
  i_gradlabel: '',
  i_frontier: '',
  i_linelabel: '',
  i_active: '',
  i_vendor: '',
  i_fw: '',
  i_disagg: '',
  i_spec: '',
  i_focus: '',
  i_focus_date: '',
  i_neon: '',
  i_neon_keys: '',
  i_power: '',
  i_topology: '',
  i_ptlines: '',
  i_ptaxis: '',
  i_ptwindow: '',
  i_ptfocus: '',
  i_ptutility: '',
  i_ptraw: '',
  i_ptconc: '',
  i_rulers: '',
  i_hrulers: '',
  i_pcompare: '',
  i_role: '',
  i_at: '',
  i_szat: '',
  i_szhr: '',
  i_szgpu: '',
  i_vpoint: '',
  i_vat: '',
  i_szmetric: '',
  i_overview_current: '',
  i_overview_baseline: '',
  e_rundate: '',
  e_bench: '',
  e_hc: '',
  e_labels: '',
  e_legend: '',
  e_active: '',
  r_range: 'last-3-months',
  r_pct: '',
  r_hc: '',
  r_legend: '',
  r_active: '',
  c_mw: DEFAULT_FLEET_MW,
  c_costcap: '',
  c_price: '',
  c_oprice: '',
  c_life: '',
  c_power: 'provisioned',
  c_ivmin: '',
  c_ttft: '',
  c_cfg: '',
  c_recipe: '',
  c_ivtarget: '',
  c_tpmode: '',
  c_ly: '',
  c_ramp: DEFAULT_LIFECYCLE_RAMP_MONTHS,
  c_cache: '10',
  c_mtbi: '24',
  c_rec: '12',
};

const currentState: Record<string, string> = {};

const _initialParams: UrlStateParams = {};
const explicitUrlParams: UrlStateParams = {};
/**
 * /vgx keeps its own state in the address bar under the same `g_` and `i_` names, with values
 * only VideoGenX understands, so its query is never read into the state other tabs share.
 */
const ownsAddressBar = (pathname: string) => dashboardRouteForPathname(pathname)?.key === 'video';

export function isNeonKey(key: string): boolean {
  return /^[\w.-]{1,128}$/u.test(key);
}

// The agentic detail page is nested under inference but has no scatter chart.
export function isNeonAvailable(pathname: string | null): boolean {
  const path = pathname
    ?.split(/[?#]/u, 1)[0]
    ?.replace(/^\/zh(?=\/)/u, '')
    .replace(/\/$/u, '');
  return path === getDashboardRoute('inference').path || inferenceModelForPathname(path) !== null;
}

// Other dashboards also share i_ parameters, but Neon belongs only to inference.
function normalizeNeonParams(params: URLSearchParams, pathname: string): void {
  if (params.get('i_neon') !== '1' || !isNeonAvailable(pathname)) {
    params.delete('i_neon');
    params.delete('i_neon_keys');
    return;
  }
  const keys = new Set(params.get('i_neon_keys')?.split(',').filter(isNeonKey));
  if (keys.size > 0) params.set('i_neon_keys', [...keys].join(','));
  else params.delete('i_neon_keys');
}

if (typeof window !== 'undefined') {
  const { explicit } = navigationUrlParams(window.location.pathname, window.location.search);
  Object.assign(_initialParams, explicit);
  Object.assign(explicitUrlParams, explicit);
  Object.assign(currentState, explicit);
}

export function readUrlParams(): UrlStateParams {
  flushPendingParams();
  return _initialParams;
}

interface NavigationUrlParams {
  /** Values present in the URL. The page reports these through `hasExplicitUrlParam`. */
  explicit: UrlStateParams;
  /** Keys the destination drops instead of restoring a remembered value. */
  cleared: UrlStateKey[];
}

function navigationUrlParams(pathname: string, search: string): NavigationUrlParams {
  const searchParams = profitRouteSearch(pathname, search);
  const onProfitRoute = profitRouteParams(pathname) !== null;
  const explicit: UrlStateParams = {};
  const cleared: UrlStateKey[] = [];
  if (ownsAddressBar(pathname)) return { explicit, cleared };
  normalizeNeonParams(searchParams, pathname);
  for (const key of URL_STATE_KEYS) {
    const value = searchParams.get(key);
    if (value !== null) explicit[key] = value;
    else if (onProfitRoute || key === 'i_neon' || key === 'i_neon_keys') cleared.push(key);
  }
  return { explicit, cleared };
}

export function refreshUrlParams(): UrlStateParams {
  if (typeof window === 'undefined') return _initialParams;
  return applyNavigationUrlParams(window.location.pathname, window.location.search);
}

function applyNavigationUrlParams(pathname: string, search: string): UrlStateParams {
  flushPendingParams();
  for (const key of URL_STATE_KEYS) delete explicitUrlParams[key];
  if (broughtBack) {
    Object.assign(explicitUrlParams, _initialParams);
    return _initialParams;
  }
  const { explicit, cleared } = navigationUrlParams(pathname, search);
  for (const key of cleared) {
    delete _initialParams[key];
    delete currentState[key];
  }
  for (const [key, value] of Object.entries(explicit) as [UrlStateKey, string][]) {
    explicitUrlParams[key] = value;
    _initialParams[key] = value;
    currentState[key] = value;
  }
  return _initialParams;
}

/** What the other pages remember, kept while a profit route is open. */
let setAside: UrlStateParams | null = null;
/** What each page had set when the reader last left it for a profit route. */
const leftForProfit = new Map<string, UrlStateParams>();
/** Back returned to such a page. It reads what it had set as if its URL named it. */
let broughtBack = false;

/**
 * A profit route's URL is its whole state, so opening one drops what the other pages remember.
 * This keeps it and brings it back when the reader leaves.
 */
function crossProfitRoute(pathname: string, leaving: string | null, tabSwitch: boolean): void {
  broughtBack = false;
  if (profitRouteParams(pathname) !== null) {
    if (setAside) return;
    setAside = lastRefreshedPathname === null ? {} : { ..._initialParams };
    if (leaving !== null && dashboardRouteForPathname(leaving)) {
      leftForProfit.set(leaving, setAside);
    }
    return;
  }
  if (!setAside) return;
  // Only Back and Forward show a page's address before it renders.
  const left = window.location.pathname === pathname ? leftForProfit.get(pathname) : undefined;
  const params = left ?? setAside;
  setAside = null;
  broughtBack = left !== undefined;
  for (const key of URL_STATE_KEYS) {
    if (broughtBack) {
      delete _initialParams[key];
      delete currentState[key];
    }
    const value = params[key];
    // A tab switch names every chart option it keeps.
    if (value === undefined || currentState[key] !== undefined) continue;
    if (tabSwitch && /^[gi]_/u.test(key)) continue;
    _initialParams[key] = value;
    currentState[key] = value;
  }
}

/** What the dashboards remember, kept while a page about its own model and chips is open. */
let dashboardState: UrlStateParams | null = null;

function rememberOnly(params: UrlStateParams): void {
  for (const key of URL_STATE_KEYS) {
    delete currentState[key];
    delete _initialParams[key];
  }
  Object.assign(currentState, params);
  Object.assign(_initialParams, params);
}

/**
 * Comparisons, model pages and articles are about a model and chips of their own, so they open
 * without what the dashboards remember. The next dashboard gets it back.
 */
function openOwnPage(pathname: string): void {
  const previous = lastRefreshedPathname;
  // The language switch opens the same page again, with what the reader set there.
  if (previous !== null && switchLocalePath(previous) === pathname) return;
  dashboardState ??= previous === null ? {} : { ..._initialParams };
  rememberOnly({});
}

/** Which lines a chart shows. Lines picked for one model mean nothing for another. */
const LINE_KEYS = ['i_active', 'i_best', 'i_overview_current', 'i_overview_baseline'] as const;

/** What the reader left each dashboard model with, except the one on screen. */
let linesByModel = new Map<string, UrlStateParams>();
/** The state holds the lines of the model on screen. */
let linesOpen = false;

function setLines(lines: UrlStateParams = {}): void {
  for (const key of LINE_KEYS) {
    const value = lines[key];
    if (value) {
      currentState[key] = value;
      _initialParams[key] = value;
    } else {
      delete currentState[key];
      delete _initialParams[key];
    }
  }
}

function leaveLines(): void {
  if (!linesOpen) return;
  const model = getInferenceNavigationModel();
  if (model !== undefined) linesByModel.set(model, { ..._initialParams });
  setLines();
  linesOpen = false;
}

/**
 * Opens a dashboard chart on the lines its URL names, else on those the reader left `model` with.
 * Later calls of the same page change nothing.
 */
export function openLines(model: string): void {
  if (typeof window === 'undefined' || linesOpen || dashboardState) return;
  setLines(LINE_KEYS.some(hasExplicitUrlParam) ? explicitUrlParams : linesByModel.get(model));
  linesByModel.delete(model);
  linesOpen = true;
}

/**
 * The URL state a client navigation to `pathname` and `search` would hand the page, without
 * applying it. `params` is what `getUrlParam` returns there, remembered values included.
 * `explicit` is what `hasExplicitUrlParam` reports.
 */
export function peekNavigationUrlParams(
  pathname: string,
  search: string,
): { params: UrlStateParams; explicit: UrlStateParams } {
  const { explicit, cleared } = navigationUrlParams(pathname, search);
  const live = readUrlParams();
  const params: UrlStateParams = { ...setAside, ...(dashboardState ?? live) };
  for (const key of cleared) delete params[key];
  return { params: { ...params, ...explicit }, explicit };
}

/** The page the URL state belongs to. */
let lastRefreshedPathname: string | null = null;
/** The page on screen, while one of its hooks is mounted. */
let shownPathname: string | null = null;
let mountedHooks = 0;

interface UrlStateSnapshot {
  pathname: string | null;
  current: Record<string, string>;
  initial: UrlStateParams;
  explicit: UrlStateParams;
  setAside: UrlStateParams | null;
  broughtBack: boolean;
  dashboardState: UrlStateParams | null;
  linesByModel: Map<string, UrlStateParams>;
  linesOpen: boolean;
}

/**
 * A page that rendered but is not on screen yet. The page being left can render again until the
 * router commits, so its own state is kept.
 */
let uncommitted: { pathname: string; query: string; source: UrlStateSnapshot } | null = null;
/** The tab switch the app started. */
let tabSwitch: { pathname: string; query: string } | null = null;

function restoreShownPage(): void {
  if (!uncommitted) return;
  const { source } = uncommitted;
  uncommitted = null;
  for (const key of URL_STATE_KEYS) {
    delete currentState[key];
    delete _initialParams[key];
    delete explicitUrlParams[key];
  }
  Object.assign(currentState, source.current);
  Object.assign(_initialParams, source.initial);
  Object.assign(explicitUrlParams, source.explicit);
  ({
    pathname: lastRefreshedPathname,
    setAside,
    broughtBack,
    dashboardState,
    linesByModel,
    linesOpen,
  } = source);
}

/** Marks `pathname` as the page on screen until the returned cleanup of its last hook runs. */
export function showUrlStatePage(pathname: string): () => void {
  shownPathname = pathname;
  mountedHooks++;
  if (uncommitted?.pathname === pathname) uncommitted = null;
  return () => {
    mountedHooks--;
    if (mountedHooks === 0) shownPathname = null;
  };
}

/** Announces the tab switch to `href` that the app is about to start. */
export function prepareNavigationUrlParams(href: string): void {
  if (typeof window === 'undefined') return;
  const url = new URL(href, window.location.origin);
  // A write still waiting for its debounce belongs to the page being left.
  if (writeTimer !== null) {
    clearTimeout(writeTimer);
    settlePendingWrite();
  }
  tabSwitch = { pathname: url.pathname, query: url.searchParams.toString() };
}

/**
 * Forgets a tab switch the router no longer runs. If a destination rendered, the page on screen
 * gets its own state back.
 */
export function dropPreparedNavigation(): void {
  tabSwitch = null;
  restoreShownPage();
}

/**
 * Reads the URL of the page being rendered, once per navigation. A link renders its page before
 * the address bar shows it, so `search` is the query the router opens the page with.
 */
export function refreshUrlParamsOnNavigation(
  pathname: string,
  search: URLSearchParams | null = null,
): boolean {
  if (typeof window === 'undefined') return false;
  if (pathname === shownPathname) {
    restoreShownPage();
    return false;
  }
  const query = (search ?? new URLSearchParams(window.location.search)).toString();
  if (uncommitted?.pathname === pathname && uncommitted.query === query) return false;
  restoreShownPage();
  const address = window.location.pathname;
  // After Back from a page without URL state, the state is still this page's.
  if (lastRefreshedPathname === pathname && address === pathname) return false;
  // Until the router commits, the address bar shows the page being left, which owns this write.
  if (writeTimer !== null && address !== pathname) {
    clearTimeout(writeTimer);
    settlePendingWrite(true);
  }
  flushPendingParams();
  uncommitted = {
    pathname,
    query,
    source: {
      pathname: lastRefreshedPathname,
      current: { ...currentState },
      initial: { ..._initialParams },
      explicit: { ...explicitUrlParams },
      setAside,
      broughtBack,
      dashboardState,
      linesByModel: new Map(linesByModel),
      linesOpen,
    },
  };
  leaveLines();
  const isDashboard = dashboardRouteForPathname(pathname) !== undefined;
  if (isDashboard && dashboardState) {
    rememberOnly(dashboardState);
    dashboardState = null;
  }
  crossProfitRoute(
    pathname,
    address === pathname ? shownPathname : address,
    tabSwitch?.pathname === pathname && tabSwitch.query === query,
  );
  if (!isDashboard) openOwnPage(pathname);
  applyNavigationUrlParams(pathname, query);
  lastRefreshedPathname = pathname;
  return true;
}

export function hasExplicitUrlParam(key: UrlStateKey): boolean {
  return explicitUrlParams[key] !== undefined;
}

export function hasAnyUrlParams(): boolean {
  if (typeof window === 'undefined') return false;
  const searchParams = new URLSearchParams(window.location.search);
  return URL_STATE_KEYS.some((key) => searchParams.has(key));
}

let writeTimer: ReturnType<typeof setTimeout> | null = null;
let pendingParams: UrlStateParams = {};
let liveAddressBar = false;

/**
 * Opt a page into a live address bar: every URL-state write also lands in the location
 * (replaceState, no history entry), so the active tab and options survive a reload or a
 * copied address. Pages that never call this keep the address bar until Share.
 */
export function setLiveAddressBar(enabled: boolean): void {
  liveAddressBar = enabled;
}

export function writeUrlParams(params: UrlStateParams): void {
  Object.assign(pendingParams, params);

  if (writeTimer !== null) {
    clearTimeout(writeTimer);
  }

  writeTimer = setTimeout(settlePendingWrite, 150);
}

function settlePendingWrite(duringRender = false): void {
  writeTimer = null;
  flushPendingParams();
  if (liveAddressBar) rememberChartStateInUrl();
  else syncProfitRoute(duringRender);
}

function syncProfitRoute(duringRender = false): void {
  if (typeof window === 'undefined') return;
  const params = collectTabParams();
  const pathname = profitRoutePathname(window.location.pathname, params);
  if (pathname === null) return;
  replaceClientPathname(
    pathname,
    [
      ...URL_STATE_KEYS,
      'percentile',
      'c_chmode',
      ...[...new URLSearchParams(window.location.search).keys()].filter((key) =>
        isUnofficialRunParam(key),
      ),
    ],
    { deferNotification: duringRender },
  );
}

/**
 * A tab with its own default model (PowerX) keeps a pick of the global default in the URL and
 * drops its own default, so that default never follows the reader to other tabs.
 */
function defaultParamValue(key: UrlStateKey): string {
  const tabModel =
    key === 'g_model' && typeof window !== 'undefined'
      ? tabDefaultModelForPathname(window.location.pathname)
      : null;
  return tabModel ?? PARAM_DEFAULTS[key];
}

function flushPendingParams(): void {
  if (Object.keys(pendingParams).length === 0) return;

  for (const [key, value] of Object.entries(pendingParams)) {
    const urlKey = key as UrlStateKey;
    const defaultValue = defaultParamValue(urlKey);

    if (value === undefined || value === defaultValue) {
      delete currentState[urlKey];
      delete _initialParams[urlKey];
    } else {
      currentState[urlKey] = value;
      _initialParams[urlKey] = value;
    }
  }

  pendingParams = {};
}

function collectTabParams(): URLSearchParams {
  flushPendingParams();

  const route = dashboardRouteForPathname(window.location.pathname);
  const prefixes = route?.shareParamScopes ?? getDashboardRoute('inference').shareParamScopes;
  const filtered = new URLSearchParams();
  const onProfitRoute = profitRouteParams(window.location.pathname) !== null;
  const profitKeys: readonly string[] = Object.values(PROFIT_ROUTE_PARAMS);
  for (const [key, value] of Object.entries(currentState)) {
    if (
      route?.key !== 'video' &&
      prefixes.some((p) => key.startsWith(p)) &&
      (!onProfitRoute || key === 'g_model' || profitKeys.includes(key))
    ) {
      filtered.set(key, value);
    }
  }

  // Named even at its default, so that a link keeps its model when the default changes.
  const enPathname = window.location.pathname.replace(/^\/zh(?=\/)/u, '').replace(/\/$/u, '');
  if (FEATURED_MODEL_PAGES.some((page) => enPathname === getDashboardRoute(page).path)) {
    const model = getInferenceNavigationModel();
    if (model) filtered.set('g_model', model);
  }

  if (routeModelForPathname(window.location.pathname) === filtered.get('g_model')) {
    filtered.delete('g_model');
  }

  const liveParams = profitRouteSearch(window.location.pathname, window.location.search);
  // Video controls own their URL state; share every registered video scope
  // from the live address bar.
  if (route?.key === 'video') {
    for (const [key, value] of liveParams) {
      if (prefixes.some((prefix) => key.startsWith(prefix))) filtered.set(key, value);
    }
  }

  copyLiveParams(liveParams, filtered, shareLiveParamsFor(route));

  // Carry over any unofficial-run IDs currently reflected in the address bar.
  // Only the first match is forwarded and it's always emitted under the plural
  // `unofficialruns` key — the canonical form the app writes on dismiss/load
  // and the one we want shared links to use going forward.
  for (const [key, value] of liveParams) {
    if (isUnofficialRunParam(key) && value) {
      filtered.set('unofficialruns', value);
      break;
    }
  }

  normalizeNeonParams(filtered, window.location.pathname);
  return filtered;
}

function copyLiveParams(live: URLSearchParams, target: URLSearchParams, keys: readonly string[]) {
  for (const key of keys) {
    // Preserve malformed CollectiveX links so reopening a share shows the
    // same validation error instead of silently running a broader query.
    if (key.startsWith('cx_') && live.has(key)) {
      target.delete(key);
      const values = live.getAll(key);
      for (const value of values) {
        // A pre-selector cache hit could leave this placeholder in a live link.
        if (key === 'cx_workload' && values.length === 1 && value === 'unknown') continue;
        target.append(key, value);
      }
    } else {
      const value = live.get(key);
      if (value) target.set(key, value);
    }
  }
}

function standaloneShareKeys(path: string): readonly string[] | null {
  if (path === '/overview') return OVERVIEW_SEARCH_ORDER;
  if (path === '/news') return ['engine', 'vendor'];
  if (path === '/ubx/trainium3/topology') return ['view', 'select'];
  if (path.startsWith('/ubx/')) {
    return [...new URLSearchParams(window.location.search).keys()].filter((key) =>
      key.startsWith('u_'),
    );
  }
  return null;
}

function detailShareKeys(path: string): readonly string[] {
  if (/^\/infx\/inference\/agentic\/[^/]+$/u.test(path)) return ['view'];
  const explorer = getDashboardRoute('agentic-workload-explorer').path;
  if (path === `${explorer}/sessions`) return ['harness', 'minReqs'];
  if (path === `${explorer}/tool-analytics`) return ['harness'];
  if (path.startsWith(`${explorer}/sessions/`) && path.endsWith('/tokens-over-time')) {
    return ['view', 'mode', 'agent'];
  }
  return [];
}

export function buildShareUrl(): string {
  const { origin, pathname, hash } = window.location;
  const path = pathname.replace(/^\/zh(?=\/)/u, '').replace(/\/$/u, '');
  const standalone = standaloneShareKeys(path);
  const params = standalone ? new URLSearchParams() : collectTabParams();
  const profitPath = profitRoutePathname(pathname, params);
  const shared = profitPath === null ? params : new URLSearchParams();
  const liveKeys =
    profitPath === null
      ? (standalone ?? detailShareKeys(path))
      : shareLiveParamsFor(dashboardRouteForPathname(pathname));
  copyLiveParams(new URLSearchParams(window.location.search), shared, liveKeys);
  // Link previews read the model in the path, even when the chart was opened
  // with a different model in the query.
  const selected = shared.get('g_model');
  const model =
    selected && inferenceModelForPathname(pathname)
      ? PUBLIC_INFERENCE_MODEL_SLUGS.find((entry) => entry.model === selected)
      : undefined;
  const modelPath = model && inferenceModelRouteForSelection(pathname, model.model);
  if (modelPath) shared.delete('g_model');
  const search = shared.toString();
  return `${origin}${profitPath ?? modelPath ?? pathname}${search ? `?${search}` : ''}${hash}`;
}

export function currentChartSearch(): string {
  if (typeof window === 'undefined') return '';
  return collectTabParams().toString();
}

export function rememberChartStateInUrl(): string {
  if (typeof window === 'undefined') return '';
  if (profitRouteParams(window.location.pathname) !== null) {
    syncProfitRoute();
    return collectTabParams().toString();
  }
  const { pathname, hash, search: liveSearch } = window.location;
  const chartParams = collectTabParams();

  const merged = new URLSearchParams(liveSearch);
  for (const key of URL_STATE_KEYS) merged.delete(key);
  const unofficialKeys: string[] = [];
  for (const key of merged.keys()) {
    if (isUnofficialRunParam(key)) unofficialKeys.push(key);
  }
  for (const key of unofficialKeys) merged.delete(key);
  for (const [key, value] of chartParams) merged.set(key, value);

  const search = merged.toString();
  window.history.replaceState(
    window.history.state,
    '',
    `${pathname}${search ? `?${search}` : ''}${hash}`,
  );
  return chartParams.toString();
}

export function chartStateHref(overrides: Record<string, string>): string {
  const { origin, pathname, hash, search } = window.location;
  const merged = new URLSearchParams(search);
  for (const key of URL_STATE_KEYS) merged.delete(key);
  const staleRunKeys = [...merged.keys()].filter((key) => isUnofficialRunParam(key));
  for (const key of staleRunKeys) merged.delete(key);
  for (const [key, value] of collectTabParams()) merged.set(key, value);
  // An empty override drops the key, as an empty URL-state value does.
  for (const [key, value] of Object.entries(overrides)) {
    if (value) merged.set(key, value);
    else merged.delete(key);
  }
  const query = merged.toString();
  return `${origin}${pathname}${query ? `?${query}` : ''}${hash}`;
}

export function withChartState(href: string): string {
  if (typeof window === 'undefined') return href;
  const params = collectTabParams();
  normalizeNeonParams(params, href);
  const search = params.toString();
  if (!search) return href;
  return `${href}${href.includes('?') ? '&' : '?'}${search}`;
}
