/**
 * The three.js scene of the UltraServer. This module is only ever loaded through the dynamic
 * import of `Topology3D`, so the engine stays out of the page's first load.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import {
  boundingSphere,
  easeInOut,
  focusView,
  HOME_DIRECTION,
  refitDirection,
  rememberView,
  sameView,
  settleControls,
  travelView,
  type View,
} from './camera';
import { classColor, SCENE_COLORS } from './colors';
import {
  canDraw,
  holdsStill,
  keepsRunning,
  sways,
  wheelGesture,
  type LoopState,
} from './interaction';
import {
  buildLayout3D,
  linkPolyline3D,
  pairChord3D,
  pickSegment,
  SCENE,
  seeThrough,
  type Box3,
  type SeeThrough,
  type Vec3,
} from './layout';
import { TOPOLOGY_STRUCTURE, topologyLinks } from './measure';
import type { SceneTarget } from './scene-types';
import { LINK_CLASSES, type LinkClass, type TopologyClass } from './structure';
import { linkColor, type ColorMode, type Highlight } from './view-model';

/** How close, in screen pixels, the pointer must come to a thin line to pick it. */
const PICK_PIXELS = 7;
const FOV = 32;
/** The camera sways this far to each side of where the reader left it, in radians. */
const SWAY = 0.36;
const SWAY_SPEED = 0.55;
/** The page counts as scrolling for this long after its last scroll event, in milliseconds. */
const SCROLL_QUIET_MS = 160;
/** The loop is reported as idle once no frame was drawn for this long, in milliseconds. */
const IDLE_REPORT_MS = 200;
/**
 * Frames the loop keeps running after the camera last moved. OrbitControls reports a damped
 * camera as unchanged as soon as one step falls under its threshold, although the motion has not
 * run out; these frames let it finish instead of resuming at the next input.
 */
const SETTLE_FRAMES = 24;
/** How long the camera takes to reach a selection or to return to a view, in milliseconds. */
const TRAVEL_MS = 520;
/** A selection is framed as if it were at least this large, in world units: about one chip. */
const FOCUS_MIN_RADIUS = 3.2;
/** How much of what stands over the selection is left: it is drawn see-through. */
const FADED_OPACITY = 0.1;
/** How much of a link that ends on a see-through chip is left. */
const FADED_LINK = 0.12;
const FOCUS_MARGIN = 1.3;

const OPACITY: Record<LinkClass, number> = {
  seng: 1,
  r: 1,
  d2d: 1,
  tray: 1,
  cable: 0.7,
  'plane-node': 0.42,
  'plane-rack': 0.26,
};

export interface SceneLabelElement {
  position: Vec3;
  element: HTMLElement;
}

export interface Scene3DOptions {
  container: HTMLElement;
  labels: readonly SceneLabelElement[];
  reducedMotion: boolean;
  onPick: (target: SceneTarget | null) => void;
  onHover: (target: SceneTarget | null, position: { x: number; y: number } | null) => void;
  /** Called after the first frame is on screen. */
  onReady: () => void;
  /** The reader turned the plain wheel over a resting scene: the page scrolls, the model does not zoom. */
  onPlainWheel: () => void;
  /** How many views "Return to last view" can go back through changed. */
  onViews: (count: number) => void;
}

export interface Scene3D {
  canvas: HTMLCanvasElement;
  setLinks: (mode: ColorMode, hidden: ReadonlySet<LinkClass>) => void;
  setHighlight: (
    selected: Highlight,
    selectedChord: TopologyClass | null,
    hinted: Highlight,
    hintedChord: TopologyClass | null,
  ) => void;
  setAutoRotate: (enabled: boolean) => void;
  /** Width in pixels that a panel covers at the left of the scene: views are centred beside it. */
  setInset: (left: number) => void;
  /** Moves the camera onto these points and as close as they allow, remembering where it was. */
  focus: (points: readonly Vec3[]) => void;
  /** Goes back to the view the camera had before the last `focus`. */
  returnToLastView: () => void;
  resetView: () => void;
  /** Keyboard and button control: turn by radians, tilt by radians, or zoom by a factor. */
  nudge: (turn: number, tilt: number, zoom: number) => void;
  /** Draws the current view now and returns it as a PNG data URL, for the image export. */
  snapshot: () => string;
  dispose: () => void;
}

const color = new THREE.Color();
const matrix = new THREE.Matrix4();
const vector = new THREE.Vector3();

/** Empties a group of raised marks. Their geometry goes; their materials belong to the scene. */
const clearMarks = (group: THREE.Group) => {
  for (const child of group.children) (child as THREE.Mesh | THREE.Line).geometry.dispose();
  group.clear();
};

/** Keeps a lost WebGL context restorable instead of letting the browser discard it. */
const onContextLost = (event: Event) => event.preventDefault();

/** Builds the scene in `container`. Throws when the browser cannot give a WebGL context. */
export function createScene3D(options: Scene3DOptions): Scene3D {
  const { container } = options;
  const layout = buildLayout3D(TOPOLOGY_STRUCTURE);
  const links = topologyLinks();
  const polylines = links.map((entry) => linkPolyline3D(layout, entry));
  const disposables: { dispose: () => void }[] = [];
  const keep = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const canvas = renderer.domElement;
  canvas.className = 'block h-full w-full outline-none';
  container.prepend(canvas);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(SCENE_COLORS.background);
  scene.add(new THREE.AmbientLight(SCENE_COLORS.highlight, 1.5));
  const sun = new THREE.DirectionalLight(SCENE_COLORS.highlight, 1.6);
  sun.position.set(-0.5, 1.2, 1);
  scene.add(sun);

  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 600);
  // The camera looks from above, so the near rack reaches lower on screen than the far one:
  // aiming a little below the middle keeps both inside the canvas.
  const center = new THREE.Vector3(layout.center[0], layout.center[1] - 0.3, layout.center[2]);

  // ---- NeuronCores, SEngines, chips and boards as instanced boxes ------------------------------
  // Every box is in two meshes, a solid one and a see-through one: it is drawn in one of them and
  // has no size in the other. What stands over the selection can so go see-through box by box,
  // while a selected component of the same node stays solid.
  const unitBox = keep(new THREE.BoxGeometry(1, 1, 1));
  const sengineColor = new THREE.Color(SCENE_COLORS.sengine);
  const meshes = (material: THREE.Material) => {
    const mesh = (count: number) => {
      const item = new THREE.InstancedMesh(unitBox, material, count);
      scene.add(item);
      return item;
    };
    return {
      boards: mesh(layout.boards.length),
      chips: mesh(layout.chips.length),
      sengines: mesh(layout.sengines.length),
      cores: mesh(layout.cores.length),
    };
  };
  const solid = meshes(keep(new THREE.MeshLambertMaterial()));
  const ghost = meshes(
    keep(
      new THREE.MeshLambertMaterial({
        transparent: true,
        opacity: FADED_OPACITY,
        depthWrite: false,
      }),
    ),
  );
  type Kind = keyof typeof solid;
  const boxMeshes = [...Object.values(solid), ...Object.values(ghost)];
  /** What stands over the selection and is drawn see-through. */
  let veil: SeeThrough = seeThrough(TOPOLOGY_STRUCTURE, { cores: [], chips: [] });
  const veiled = (kind: Kind, id: number) => {
    if (kind === 'cores') return veil.core(id);
    if (kind === 'chips') return veil.chip(id);
    // An SEngine plate goes with its chip, a board with its node.
    return kind === 'sengines' ? veil.chip(id >> 2) : veil.nodes.includes(id);
  };
  /** Draws a box in the solid mesh or in the see-through one, and takes it out of the other. */
  const put = (kind: Kind, id: number, at: Vec3, boxSize: Vec3, fill: THREE.Color | string) => {
    const [shown, other] = veiled(kind, id)
      ? [ghost[kind], solid[kind]]
      : [solid[kind], ghost[kind]];
    matrix.makeScale(...boxSize).setPosition(...at);
    shown.setMatrixAt(id, matrix);
    shown.setColorAt(id, color.set(fill));
    matrix.makeScale(0, 0, 0).setPosition(...at);
    other.setMatrixAt(id, matrix);
  };
  const placeCore = (id: number, scale: number, fill: string) =>
    put(
      'cores',
      id,
      layout.cores[id],
      [SCENE.core * scale, SCENE.coreHeight * scale, SCENE.core * scale],
      fill,
    );
  const paintChip = (id: number, fill: string) => {
    put('chips', id, layout.chips[id].center, layout.chips[id].size, fill);
    // The four SEngine plates of a marked chip are lit with it.
    for (let plate = 4 * id; plate < 4 * id + 4; plate++) {
      const box: Box3 = layout.sengines[plate];
      put(
        'sengines',
        plate,
        box.center,
        box.size,
        fill === SCENE_COLORS.chip ? sengineColor : color.set(fill).lerp(sengineColor, 0.35),
      );
    }
  };
  /** Draws every box unmarked, each in the mesh the selection puts it in. */
  const paintBoxes = () => {
    for (const [id, box] of layout.boards.entries())
      put('boards', id, box.center, box.size, SCENE_COLORS.tray);
    for (let id = 0; id < layout.chips.length; id++) paintChip(id, SCENE_COLORS.chip);
    for (let id = 0; id < layout.cores.length; id++) placeCore(id, 1, SCENE_COLORS.core);
    // The meshes cache the sphere around their boxes, for culling and for picking.
    for (const mesh of boxMeshes) mesh.boundingSphere = null;
  };
  paintBoxes();

  // ---- links as line segments, one object per class --------------------------------------------
  const segmentCount = polylines.reduce((sum, points) => sum + points.length - 1, 0);
  /** Both ends of every segment, and the link each segment belongs to, for picking. */
  const pickSegments = new Float32Array(segmentCount * 6);
  const pickOwners = new Int32Array(segmentCount);
  let cursor = 0;
  const lines = new Map<
    LinkClass,
    { object: THREE.LineSegments; colors: THREE.BufferAttribute; spans: [number, number, number][] }
  >();
  for (const name of LINK_CLASSES) {
    const positions: number[] = [];
    /** Link index, first vertex and vertex count of each link of the class. */
    const spans: [number, number, number][] = [];
    for (const [index, entry] of links.entries()) {
      if (entry.class !== name) continue;
      const points = polylines[index];
      const first = positions.length / 3;
      for (let step = 0; step < points.length - 1; step++) {
        positions.push(...points[step], ...points[step + 1]);
        pickSegments.set([...points[step], ...points[step + 1]], cursor * 6);
        pickOwners[cursor++] = index;
      }
      spans.push([index, first, positions.length / 3 - first]);
    }
    const geometry = keep(new THREE.BufferGeometry());
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    // Red, green, blue and how much of the link is left: a link over the selection is see-through.
    const colors = new THREE.Float32BufferAttribute(
      new Float32Array((positions.length / 3) * 4),
      4,
    );
    geometry.setAttribute('color', colors);
    const material = keep(
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: OPACITY[name] < 1,
        opacity: OPACITY[name],
        depthWrite: OPACITY[name] === 1,
      }),
    );
    const object = new THREE.LineSegments(geometry, material);
    scene.add(object);
    lines.set(name, { object, colors, spans });
  }

  // ---- raised marks: the selection and what the pointer is on ----------------------------------
  // Their materials live as long as the scene. Disposing the material of the last raised mark
  // deletes its shader program, and the next mark then compiles and links it again: tens of
  // milliseconds of main-thread time for every link the pointer crosses.
  const tubeMaterials = new Map<string, THREE.MeshBasicMaterial>();
  const chordMaterials = new Map<string, THREE.LineDashedMaterial>();
  const tubeMaterial = (fill: string) => {
    let material = tubeMaterials.get(fill);
    if (!material) {
      material = keep(new THREE.MeshBasicMaterial({ color: fill }));
      tubeMaterials.set(fill, material);
    }
    return material;
  };
  const chordMaterial = (fill: string) => {
    let material = chordMaterials.get(fill);
    if (!material) {
      material = keep(new THREE.LineDashedMaterial({ color: fill, dashSize: 0.42, gapSize: 0.3 }));
      chordMaterials.set(fill, material);
    }
    return material;
  };
  const hintedMarks = new THREE.Group();
  const selectedMarks = new THREE.Group();
  scene.add(hintedMarks, selectedMarks);
  const tube = (group: THREE.Group, points: readonly Vec3[], fill: string, radius: number) => {
    const path = new THREE.CatmullRomCurve3(
      points.map((point) => new THREE.Vector3(...point)),
      false,
      'catmullrom',
      0,
    );
    group.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(path, Math.max(1, (points.length - 1) * 2), radius, 6),
        tubeMaterial(fill),
      ),
    );
  };
  const chord = (group: THREE.Group, pair: readonly [number, number], fill: string) => {
    const geometry = new THREE.BufferGeometry().setFromPoints(
      pairChord3D(layout, pair[0], pair[1]).map((point) => new THREE.Vector3(...point)),
    );
    const line = new THREE.Line(geometry, chordMaterial(fill));
    line.computeLineDistances();
    group.add(line);
  };

  let mode: ColorMode = 'class';
  let hidden: ReadonlySet<LinkClass> = new Set();
  let marked: { cores: number[]; chips: number[] } = { cores: [], chips: [] };
  /** The selection the see-through boxes and links were last worked out for. */
  let veiledFor: Highlight | null = null;
  /** The selected links: they keep their colour also where they end on a see-through chip. */
  let raised: ReadonlySet<string> = new Set();
  let dirty = true;

  container.dataset.faded = '';
  /** Whether a link goes see-through with what stands over the selection: an end is on it. */
  const linkFaded = (index: number) => {
    const entry = links[index];
    return (
      veil.nodes.length > 0 &&
      !raised.has(entry.id) &&
      (veil.chip(entry.chips[0]) || veil.chip(entry.chips[1]))
    );
  };
  const paintLinks = () => {
    for (const [name, { object, colors, spans }] of lines) {
      object.visible = !hidden.has(name);
      // A class that is drawn solid needs blending while some of its links are see-through.
      const material = object.material as THREE.LineBasicMaterial;
      const blended = OPACITY[name] < 1 || veil.nodes.length > 0;
      if (material.transparent !== blended) {
        material.transparent = blended;
        material.depthWrite = !blended;
        material.needsUpdate = true;
      }
      for (const [index, first, count] of spans) {
        color.set(linkColor(links[index], mode));
        const left = linkFaded(index) ? FADED_LINK : 1;
        for (let vertex = first; vertex < first + count; vertex++)
          colors.setXYZW(vertex, color.r, color.g, color.b, left);
      }
      colors.needsUpdate = true;
    }
    dirty = true;
  };
  const setLinks: Scene3D['setLinks'] = (nextMode, nextHidden) => {
    mode = nextMode;
    hidden = nextHidden;
    paintLinks();
  };

  const linkIndex = new Map(links.map((entry, index) => [entry.id, index]));
  interface Drawn {
    highlight: Highlight;
    chord: TopologyClass | null;
    mode: ColorMode;
  }
  /** Rebuilds the raised links and the chord of one group, unless it already shows them. */
  const drawMarks = (
    group: THREE.Group,
    drawn: Drawn | null,
    highlight: Highlight,
    chordClass: TopologyClass | null,
    radius: number,
  ): Drawn => {
    if (drawn?.highlight === highlight && drawn.chord === chordClass && drawn.mode === mode)
      return drawn;
    clearMarks(group);
    for (const id of highlight.links) {
      const index = linkIndex.get(id)!;
      tube(group, polylines[index], linkColor(links[index], mode), radius);
    }
    if (highlight.chord && chordClass) chord(group, highlight.chord, classColor(chordClass));
    return { highlight, chord: chordClass, mode };
  };
  let drawnHinted: Drawn | null = null;
  let drawnSelected: Drawn | null = null;

  const setHighlight: Scene3D['setHighlight'] = (selected, selectedChord, hinted, hintedChord) => {
    if (selected === veiledFor) {
      // Only the pointer moved: what it left goes back to unmarked.
      for (const id of marked.cores) placeCore(id, 1, SCENE_COLORS.core);
      for (const id of marked.chips) paintChip(id, SCENE_COLORS.chip);
    } else {
      // What stands over the selected components goes see-through; the pointer changes nothing.
      const before = veil.nodes.length;
      veiledFor = selected;
      veil = seeThrough(TOPOLOGY_STRUCTURE, selected);
      raised = selected.links;
      container.dataset.faded = veil.nodes.join(',');
      paintBoxes();
      if (before > 0 || veil.nodes.length > 0) paintLinks();
    }
    marked = {
      cores: [...hinted.cores, ...selected.cores],
      chips: [...hinted.chips, ...selected.chips],
    };
    for (const id of hinted.cores) placeCore(id, 1.25, SCENE_COLORS.coreHover);
    for (const id of hinted.chips) paintChip(id, SCENE_COLORS.chipSelected);
    for (const id of selected.cores) placeCore(id, 1.4, SCENE_COLORS.coreSelected);
    for (const id of selected.chips) paintChip(id, SCENE_COLORS.chipSelected);
    // A moving pointer changes only what is hinted: the selection's tubes are left as they are.
    drawnHinted = drawMarks(hintedMarks, drawnHinted, hinted, hintedChord, 0.045);
    drawnSelected = drawMarks(
      selectedMarks,
      drawnSelected,
      selected,
      selectedChord,
      selected.links.size > 4 ? 0.05 : 0.085,
    );
    for (const mesh of boxMeshes) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    dirty = true;
  };

  // ---- camera ----------------------------------------------------------------------------------
  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(center);
  controls.enableDamping = !options.reducedMotion;
  controls.dampingFactor = 0.1;
  controls.rotateSpeed = 0.7;
  controls.zoomSpeed = 0.9;
  controls.screenSpacePanning = true;
  controls.minDistance = layout.radius * 0.12;
  controls.maxDistance = layout.radius * 7;
  controls.maxPolarAngle = Math.PI * 0.92;
  // A vertical swipe scrolls the page on a touch screen; a sideways one turns the model.
  canvas.style.touchAction = 'pan-y';

  /**
   * Places the camera so the whole UltraServer fits the canvas, a little above and to the side.
   * A re-fit, after the canvas or the free part of it changed, keeps the direction the camera
   * stands in: a sway in progress is then not thrown back to where it started.
   */
  const frame = (refit = false) => {
    const vertical = THREE.MathUtils.degToRad(FOV) / 2;
    const horizontal = Math.atan(Math.tan(vertical) * freeAspect());
    // Room for the nearer rack at either end of the sway, and for the rack labels above.
    const halfWidth = layout.radius * 1.02;
    const halfHeight = layout.radius * 0.68;
    const distance = Math.max(halfWidth / Math.tan(horizontal), halfHeight / Math.tan(vertical));
    const direction = refitDirection(
      refit ? { position: camera.position.toArray(), target: center.toArray() } : null,
      HOME_DIRECTION,
    );
    camera.position.copy(center).add(vector.set(...direction).multiplyScalar(distance));
    camera.lookAt(center);
    controls.update();
    controls.saveState();
  };

  let moved = false;
  let swayHome = 0;
  let swayDirection = 1;
  let autoRotate = false;
  let pointerInside = false;
  /** The page counts as scrolling until this time, on the `performance.now()` clock. */
  let scrollQuietAt = 0;
  let size = { width: 1, height: 1 };
  let inset = 0;
  /** Width over height of the part of the picture that no panel covers. */
  function freeAspect() {
    return Math.max(1, size.width - inset) / size.height;
  }
  /** Shifts the picture so that the camera's target sits in the middle of the free part. */
  const project = () => {
    camera.aspect = size.width / size.height;
    if (inset > 0 && inset < size.width)
      camera.setViewOffset(size.width, size.height, -inset / 2, 0, size.width, size.height);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  };

  const resize = () => {
    size = {
      width: Math.max(1, container.clientWidth),
      height: Math.max(1, container.clientHeight),
    };
    renderer.setSize(size.width, size.height, false);
    project();
    if (!moved) refitHome();
    dirty = true;
    requestFrame();
  };

  let homeFitted = false;
  /**
   * Fits the untouched home view to the canvas: the first time from the home direction, later,
   * after the canvas or the free part of it changed, from the direction the camera stands in.
   * While auto-rotate is on, the camera so keeps its place in the sway and the angle the sway
   * turns about.
   */
  function refitHome() {
    frame(homeFitted);
    homeFitted = true;
    if (!autoRotate) swayHome = controls.getAzimuthalAngle();
  }

  // ---- views: where the camera goes for a selection, and the way back --------------------------
  const currentView = (): View => ({
    position: [camera.position.x, camera.position.y, camera.position.z],
    target: [controls.target.x, controls.target.y, controls.target.z],
  });
  const placeCamera = (view: View) => {
    camera.position.set(...view.position);
    controls.target.set(...view.target);
    camera.lookAt(controls.target);
  };
  let history: View[] = [];
  const setHistory = (next: View[]) => {
    if (next.length !== history.length) options.onViews(next.length);
    history = next;
  };
  let travel: { from: View; to: View; start: number } | null = null;
  const travelTo = (to: View) => {
    moved = true;
    // The rest of a drag must not ride along and be applied where the camera arrives.
    settleControls(controls);
    const from = currentView();
    if (sameView(from, to)) return;
    if (options.reducedMotion) {
      travel = null;
      placeCamera(to);
      controls.update();
      swayHome = controls.getAzimuthalAngle();
    } else travel = { from, to, start: performance.now() };
    dirty = true;
    requestFrame();
  };
  /** Moves the camera along its way. Returns whether it is still travelling. */
  const advanceTravel = () => {
    if (!travel) return false;
    const share = (performance.now() - travel.start) / TRAVEL_MS;
    placeCamera(travelView(travel.from, travel.to, easeInOut(share)));
    dirty = true;
    if (share < 1) return true;
    travel = null;
    // OrbitControls takes the camera over again from where it now stands.
    controls.update();
    swayHome = controls.getAzimuthalAngle();
    return false;
  };

  /** What each label last had written to its style: an unmoved label costs no DOM write. */
  const placed = options.labels.map(() => ({ visible: false, transform: '' }));
  const placeLabels = () => {
    for (const [index, label] of options.labels.entries()) {
      vector.set(...label.position).project(camera);
      const visible = vector.z < 1 && Math.abs(vector.x) < 1.1 && Math.abs(vector.y) < 1.1;
      const transform = visible
        ? `translate(-50%, -50%) translate(${(((vector.x + 1) / 2) * size.width).toFixed(1)}px, ${(((1 - vector.y) / 2) * size.height).toFixed(1)}px)`
        : placed[index].transform;
      if (placed[index].visible !== visible) label.element.style.display = visible ? '' : 'none';
      if (placed[index].transform !== transform) label.element.style.transform = transform;
      placed[index] = { visible, transform };
    }
  };

  // ---- frame loop: draws on demand ---------------------------------------------------------------
  // Nothing is scheduled while the scene rests. An input, a selection, a resize or the scene
  // coming back on screen asks for one frame; only auto-rotate and a settling camera ask for the
  // next one. See `interaction.ts` for the rules.
  let frameId = 0;
  let onScreen = true;
  let ready = false;
  let disposed = false;
  let frames = 0;
  let lastFrameAt = 0;
  let reportTimer = 0;
  let settleFrames = 0;
  const loopState = (): LoopState => ({
    onScreen,
    tabHidden: document.hidden,
    autoRotate,
    pointerInside,
    scrolling: performance.now() < scrollQuietAt,
    travelling: travel !== null,
    settling: settleFrames > 0,
  });

  /** Test hooks on the container, written when the loop starts and when it comes to rest. */
  const report = () => {
    reportTimer = 0;
    if (disposed) return;
    if (frameId || performance.now() - lastFrameAt < IDLE_REPORT_MS) {
      reportTimer = window.setTimeout(report, IDLE_REPORT_MS);
      return;
    }
    container.dataset.frames = String(frames);
    container.dataset.distance = camera.position.distanceTo(controls.target).toFixed(2);
    container.dataset.azimuth = controls.getAzimuthalAngle().toFixed(2);
    container.dataset.polar = controls.getPolarAngle().toFixed(2);
    container.dataset.target = controls.target
      .toArray()
      .map((value) => value.toFixed(2))
      .join(',');
    container.dataset.views = String(history.length);
    container.dataset.loop = 'idle';
  };

  const draw = () => {
    dirty = false;
    renderer.render(scene, camera);
    placeLabels();
    frames += 1;
    lastFrameAt = performance.now();
    if (container.dataset.loop !== 'running') container.dataset.loop = 'running';
    reportTimer ||= window.setTimeout(report, IDLE_REPORT_MS);
    if (!ready) {
      ready = true;
      options.onReady();
    }
  };

  const tick = () => {
    frameId = 0;
    if (disposed) return;
    if (!canDraw(loopState())) return;
    const travelling = advanceTravel();
    const state = loopState();
    controls.autoRotate = sways(state);
    if (controls.autoRotate) {
      // Sway about the angle the reader last left the camera at, instead of turning all the way
      // round: the racks are thin, and edge-on they cannot be read.
      const turned = controls.getAzimuthalAngle() - swayHome;
      const offset = Math.atan2(Math.sin(turned), Math.cos(turned));
      if (offset > SWAY) swayDirection = -1;
      else if (offset < -SWAY) swayDirection = 1;
      controls.autoRotateSpeed = -swayDirection * SWAY_SPEED;
    }
    if (!travelling && !holdsStill(state)) {
      if (settleFrames > 0) settleFrames -= 1;
      // A camera that moved raises `change`, which marks the scene dirty and restarts the count.
      controls.update();
    }
    if (dirty) draw();
    if (keepsRunning(loopState())) requestFrame();
  };
  function requestFrame() {
    if (!frameId && !disposed && canDraw(loopState())) frameId = requestAnimationFrame(tick);
  }

  controls.addEventListener('start', () => {
    moved = true;
    // The reader's hand takes over from a camera on its way.
    travel = null;
  });
  controls.addEventListener('end', () => {
    swayHome = controls.getAzimuthalAngle();
  });
  controls.addEventListener('change', () => {
    dirty = true;
    if (controls.enableDamping) settleFrames = SETTLE_FRAMES;
    requestFrame();
  });

  const observer = new ResizeObserver(resize);
  observer.observe(container);
  const visibility = new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    requestFrame();
  });
  visibility.observe(container);
  const onVisibility = () => requestFrame();
  document.addEventListener('visibilitychange', onVisibility);
  // Capture, so the scroll of any scroller on the page is seen, not only the window's.
  const onScroll = () => {
    scrollQuietAt = performance.now() + SCROLL_QUIET_MS;
  };
  window.addEventListener('scroll', onScroll, { passive: true, capture: true });

  // ---- picking ---------------------------------------------------------------------------------
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const pick = (clientX: number, clientY: number): SceneTarget | null => {
    const box = canvas.getBoundingClientRect();
    pointer.set(
      ((clientX - box.left) / box.width) * 2 - 1,
      -((clientY - box.top) / box.height) * 2 + 1,
    );
    raycaster.setFromCamera(pointer, camera);
    const { origin, direction } = raycaster.ray;
    // World size of one pixel at unit distance from the eye.
    const pixel = (2 * Math.tan(THREE.MathUtils.degToRad(FOV) / 2)) / box.height;
    /** The nearest box of one kind that the ray meets, among the solid or the see-through ones. */
    const nearest = (kind: 'cores' | 'chips' | 'boards', through: boolean) => {
      const hit = raycaster.intersectObject((through ? ghost : solid)[kind], false)[0];
      return hit?.instanceId === undefined ? null : { id: hit.instanceId, distance: hit.distance };
    };
    /** What the ray picks among the solid boxes and links, or among the see-through ones. */
    const among = (through: boolean): SceneTarget | 'blocked' | null => {
      // A board hides what is under it: nothing behind the nearest board can be picked.
      const board = nearest('boards', through);
      const limit = board ? board.distance : Infinity;
      const core = nearest('cores', through);
      if (core && core.distance <= limit) return { kind: 'core', core: core.id };
      const chip = nearest('chips', through);
      const line = pickSegment(
        [origin.x, origin.y, origin.z],
        [direction.x, direction.y, direction.z],
        pickSegments,
        pickOwners,
        PICK_PIXELS * pixel,
        (owner) => hidden.has(links[owner].class) || linkFaded(owner) !== through,
      );
      // A link lying on a chip wins over the chip; a chip in front of a far link wins over it.
      if (line && line.along <= Math.min(limit, chip ? chip.distance : Infinity) + 1)
        return { kind: 'link', id: links[line.owner].id };
      if (chip && chip.distance <= limit) return { kind: 'chip', chip: chip.id };
      return board ? 'blocked' : null;
    };
    // The solid boxes first: what stands see-through over the selection lets the pointer pass,
    // and is picked only where nothing solid is behind it.
    const front = among(false);
    if (front) return front === 'blocked' ? null : front;
    const through = among(true);
    return through === 'blocked' ? null : through;
  };

  let pending: PointerEvent | null = null;
  let hoverFrame = 0;
  let hoverTimer = 0;
  let down: { x: number; y: number } | null = null;
  let hovering = false;
  const flushHover = () => {
    hoverFrame = 0;
    if (!pending || disposed) return;
    // While the page scrolls, the scene moves under a resting pointer and every frame would pick
    // a new mark. The pick waits until the page has stopped.
    const wait = scrollQuietAt - performance.now();
    if (wait > 0) {
      hoverTimer ||= window.setTimeout(() => {
        hoverTimer = 0;
        hoverFrame ||= requestAnimationFrame(flushHover);
      }, wait + 10);
      return;
    }
    const event = pending;
    pending = null;
    const target = event.buttons === 0 ? pick(event.clientX, event.clientY) : null;
    canvas.style.cursor = target ? 'pointer' : 'grab';
    if (!target && !hovering) return;
    hovering = target !== null;
    const box = canvas.getBoundingClientRect();
    options.onHover(
      target,
      target ? { x: event.clientX - box.left, y: event.clientY - box.top } : null,
    );
  };
  const onPointerMove = (event: PointerEvent) => {
    pending = event;
    hoverFrame ||= requestAnimationFrame(flushHover);
  };
  const onPointerEnter = () => {
    pointerInside = true;
  };
  const onPointerLeave = () => {
    pointerInside = false;
    swayHome = controls.getAzimuthalAngle();
    pending = null;
    if (hovering) {
      hovering = false;
      options.onHover(null, null);
    }
    requestFrame();
  };
  const onPointerDown = (event: PointerEvent) => {
    down = { x: event.clientX, y: event.clientY };
  };
  const onPointerUp = (event: PointerEvent) => {
    // A press that did not move is a click; anything else was a drag of the camera.
    if (
      down &&
      event.button === 0 &&
      !event.shiftKey &&
      Math.hypot(event.clientX - down.x, event.clientY - down.y) < 5
    )
      options.onPick(pick(event.clientX, event.clientY));
    down = null;
  };
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerenter', onPointerEnter);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('webglcontextlost', onContextLost);
  // A restored context starts with an empty drawing buffer.
  const onContextRestored = () => {
    dirty = true;
    requestFrame();
  };
  canvas.addEventListener('webglcontextrestored', onContextRestored);

  const spherical = new THREE.Spherical();
  const nudge: Scene3D['nudge'] = (turn, tilt, zoom) => {
    moved = true;
    travel = null;
    vector.copy(camera.position).sub(controls.target);
    spherical.setFromVector3(vector);
    spherical.theta += turn;
    spherical.phi = Math.max(0.15, Math.min(controls.maxPolarAngle, spherical.phi + tilt));
    spherical.radius = Math.max(
      controls.minDistance,
      Math.min(controls.maxDistance, spherical.radius * zoom),
    );
    camera.position.copy(controls.target).add(vector.setFromSpherical(spherical));
    camera.lookAt(controls.target);
    swayHome = spherical.theta;
    dirty = true;
    requestFrame();
  };

  // ---- wheel -----------------------------------------------------------------------------------
  // OrbitControls zooms on every wheel event and cancels it, so the page cannot scroll while the
  // pointer is over the scene. This listener sits in front of it and keeps every wheel event from
  // it: the plain wheel is left to the page, and only Ctrl or Cmd + wheel zooms. A trackpad pinch
  // arrives as Ctrl + wheel without the key, in smaller steps.
  let ctrlDown = false;
  const onCtrl = (event: KeyboardEvent) => {
    if (event.key === 'Control') ctrlDown = event.type === 'keydown';
  };
  const onBlur = () => {
    ctrlDown = false;
  };
  const onWheel = (event: WheelEvent) => {
    event.stopPropagation();
    const gesture = wheelGesture(event, event.ctrlKey && !ctrlDown && !event.metaKey);
    if (gesture.kind === 'scroll') {
      // A wheel event that arrives while the page already moves is a reader scrolling past.
      if (performance.now() >= scrollQuietAt) options.onPlainWheel();
      return;
    }
    event.preventDefault();
    nudge(0, 0, gesture.factor);
  };
  container.addEventListener('wheel', onWheel, { capture: true, passive: false });
  window.addEventListener('keydown', onCtrl, { capture: true, passive: true });
  window.addEventListener('keyup', onCtrl, { capture: true, passive: true });
  window.addEventListener('blur', onBlur);

  setLinks('class', hidden);
  resize();

  return {
    canvas,
    setLinks: (nextMode, nextHidden) => {
      setLinks(nextMode, nextHidden);
      requestFrame();
    },
    setHighlight: (...parameters) => {
      setHighlight(...parameters);
      requestFrame();
    },
    setAutoRotate: (enabled) => {
      autoRotate = enabled && !options.reducedMotion;
      swayHome = controls.getAzimuthalAngle();
      requestFrame();
    },
    setInset: (left) => {
      if (left === inset) return;
      inset = left;
      project();
      if (!moved) refitHome();
      dirty = true;
      requestFrame();
    },
    focus: (points) => {
      settleControls(controls);
      // The view to return to is where the camera stands, or where it was already heading.
      const from = travel?.to ?? currentView();
      const to = focusView(from, boundingSphere(points), {
        fovDegrees: FOV,
        aspect: freeAspect(),
        minRadius: FOCUS_MIN_RADIUS,
        margin: FOCUS_MARGIN,
        minDistance: controls.minDistance,
        maxDistance: controls.maxDistance,
      });
      if (sameView(from, to)) return;
      setHistory(rememberView(history, from));
      travelTo(to);
    },
    returnToLastView: () => {
      const last = history.at(-1);
      if (!last) return;
      setHistory(history.slice(0, -1));
      travelTo(last);
    },
    resetView: () => {
      moved = false;
      travel = null;
      setHistory([]);
      controls.reset();
      frame();
      swayHome = controls.getAzimuthalAngle();
      dirty = true;
      requestFrame();
    },
    nudge,
    snapshot: () => {
      // Without a preserved drawing buffer the pixels can be read only in the task that drew them.
      renderer.render(scene, camera);
      return canvas.toDataURL('image/png');
    },
    dispose: () => {
      disposed = true;
      if (frameId) cancelAnimationFrame(frameId);
      if (hoverFrame) cancelAnimationFrame(hoverFrame);
      window.clearTimeout(hoverTimer);
      window.clearTimeout(reportTimer);
      observer.disconnect();
      visibility.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('scroll', onScroll, { capture: true });
      container.removeEventListener('wheel', onWheel, { capture: true });
      window.removeEventListener('keydown', onCtrl, { capture: true });
      window.removeEventListener('keyup', onCtrl, { capture: true });
      window.removeEventListener('blur', onBlur);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerenter', onPointerEnter);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      controls.dispose();
      clearMarks(hintedMarks);
      clearMarks(selectedMarks);
      for (const mesh of boxMeshes) mesh.dispose();
      for (const item of disposables) item.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
