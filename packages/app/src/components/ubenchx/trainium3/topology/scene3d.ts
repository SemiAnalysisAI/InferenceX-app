/**
 * The three.js scene of the UltraServer. This module is only ever loaded through the dynamic
 * import of `Topology3D`, so the engine stays out of the page's first load.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import { classColor, SCENE_COLORS } from './colors';
import {
  buildLayout3D,
  linkPolyline3D,
  pairChord3D,
  pickSegment,
  SCENE,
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
  resetView: () => void;
  /** Keyboard control: turn by radians, tilt by radians, or zoom by a factor. */
  nudge: (turn: number, tilt: number, zoom: number) => void;
  dispose: () => void;
}

const color = new THREE.Color();
const matrix = new THREE.Matrix4();
const vector = new THREE.Vector3();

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

  // ---- NeuronCores, chips and trays as instanced boxes -----------------------------------------
  const unitBox = keep(new THREE.BoxGeometry(1, 1, 1));
  const solid = keep(new THREE.MeshLambertMaterial());
  const cores = new THREE.InstancedMesh(unitBox, solid, layout.cores.length);
  const placeCore = (id: number, scale: number) => {
    const [x, y, z] = layout.cores[id];
    matrix.makeScale(SCENE.core * scale, SCENE.coreHeight * scale, SCENE.core * scale);
    matrix.setPosition(x, y, z);
    cores.setMatrixAt(id, matrix);
  };
  for (let id = 0; id < layout.cores.length; id++) {
    placeCore(id, 1);
    cores.setColorAt(id, color.set(SCENE_COLORS.core));
  }
  const boxes = (items: typeof layout.chips, fill: string) => {
    const mesh = new THREE.InstancedMesh(unitBox, solid, items.length);
    for (const [index, box] of items.entries()) {
      matrix.makeScale(...box.size);
      matrix.setPosition(...box.center);
      mesh.setMatrixAt(index, matrix);
      mesh.setColorAt(index, color.set(fill));
    }
    return mesh;
  };
  const chips = boxes(layout.chips, SCENE_COLORS.chip);
  const trays = boxes(layout.trays, SCENE_COLORS.tray);
  scene.add(trays, chips, cores);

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
    const colors = new THREE.Float32BufferAttribute(new Float32Array(positions.length), 3);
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
  const raised = new THREE.Group();
  scene.add(raised);
  const clearRaised = () => {
    while (raised.children.length > 0) {
      const child = raised.children[0];
      raised.remove(child);
      const mesh = child as THREE.Mesh | THREE.Line;
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
  };
  const tube = (points: readonly Vec3[], fill: string, radius: number) => {
    const path = new THREE.CatmullRomCurve3(
      points.map((point) => new THREE.Vector3(...point)),
      false,
      'catmullrom',
      0,
    );
    raised.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(path, Math.max(1, (points.length - 1) * 2), radius, 6),
        new THREE.MeshBasicMaterial({ color: fill }),
      ),
    );
  };
  const chord = (pair: readonly [number, number], fill: string) => {
    const geometry = new THREE.BufferGeometry().setFromPoints(
      pairChord3D(layout, pair[0], pair[1]).map((point) => new THREE.Vector3(...point)),
    );
    const line = new THREE.Line(
      geometry,
      new THREE.LineDashedMaterial({ color: fill, dashSize: 0.42, gapSize: 0.3 }),
    );
    line.computeLineDistances();
    raised.add(line);
  };

  let mode: ColorMode = 'class';
  let hidden: ReadonlySet<LinkClass> = new Set();
  let marked: { cores: number[]; chips: number[] } = { cores: [], chips: [] };
  let dirty = true;

  const setLinks: Scene3D['setLinks'] = (nextMode, nextHidden) => {
    mode = nextMode;
    hidden = nextHidden;
    for (const [name, { object, colors, spans }] of lines) {
      object.visible = !hidden.has(name);
      for (const [index, first, count] of spans) {
        color.set(linkColor(links[index], mode));
        for (let vertex = first; vertex < first + count; vertex++)
          colors.setXYZ(vertex, color.r, color.g, color.b);
      }
      colors.needsUpdate = true;
    }
    dirty = true;
  };

  const setHighlight: Scene3D['setHighlight'] = (selected, selectedChord, hinted, hintedChord) => {
    for (const id of marked.cores) {
      placeCore(id, 1);
      cores.setColorAt(id, color.set(SCENE_COLORS.core));
    }
    for (const id of marked.chips) chips.setColorAt(id, color.set(SCENE_COLORS.chip));
    clearRaised();
    marked = {
      cores: [...hinted.cores, ...selected.cores],
      chips: [...hinted.chips, ...selected.chips],
    };
    for (const id of hinted.cores) {
      placeCore(id, 1.25);
      cores.setColorAt(id, color.set(SCENE_COLORS.coreHover));
    }
    for (const id of hinted.chips) chips.setColorAt(id, color.set(SCENE_COLORS.chipSelected));
    for (const id of selected.cores) {
      placeCore(id, 1.4);
      cores.setColorAt(id, color.set(SCENE_COLORS.coreSelected));
    }
    for (const id of selected.chips) chips.setColorAt(id, color.set(SCENE_COLORS.chipSelected));
    const byId = new Map(links.map((entry, index) => [entry.id, index]));
    for (const id of hinted.links) {
      const index = byId.get(id)!;
      tube(polylines[index], linkColor(links[index], mode), 0.045);
    }
    for (const id of selected.links) {
      const index = byId.get(id)!;
      tube(polylines[index], linkColor(links[index], mode), selected.links.size > 4 ? 0.05 : 0.085);
    }
    if (hinted.chord && hintedChord) chord(hinted.chord, classColor(hintedChord));
    if (selected.chord && selectedChord) chord(selected.chord, classColor(selectedChord));
    cores.instanceMatrix.needsUpdate = true;
    if (cores.instanceColor) cores.instanceColor.needsUpdate = true;
    if (chips.instanceColor) chips.instanceColor.needsUpdate = true;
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

  /** Places the camera so the whole UltraServer fits the canvas, a little above and to the side. */
  const frame = () => {
    const vertical = THREE.MathUtils.degToRad(FOV) / 2;
    const horizontal = Math.atan(Math.tan(vertical) * camera.aspect);
    // Room for the nearer rack at either end of the sway, and for the rack labels above.
    const halfWidth = layout.radius * 1.02;
    const halfHeight = layout.radius * 0.68;
    const distance = Math.max(halfWidth / Math.tan(horizontal), halfHeight / Math.tan(vertical));
    camera.position
      .copy(center)
      .add(vector.set(0.34, 0.26, 1).normalize().multiplyScalar(distance));
    camera.lookAt(center);
    controls.update();
    controls.saveState();
  };

  let moved = false;
  let swayHome = 0;
  let swayDirection = 1;
  let autoRotate = false;
  let pointerInside = false;
  controls.addEventListener('start', () => {
    moved = true;
  });
  controls.addEventListener('end', () => {
    swayHome = controls.getAzimuthalAngle();
  });

  const resize = () => {
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    if (!moved) {
      frame();
      swayHome = controls.getAzimuthalAngle();
    }
    dirty = true;
  };
  const observer = new ResizeObserver(resize);
  observer.observe(container);

  const placeLabels = () => {
    const width = container.clientWidth;
    const height = container.clientHeight;
    for (const label of options.labels) {
      vector.set(...label.position).project(camera);
      const visible = vector.z < 1 && Math.abs(vector.x) < 1.1 && Math.abs(vector.y) < 1.1;
      label.element.style.display = visible ? '' : 'none';
      label.element.style.transform = `translate(-50%, -50%) translate(${((vector.x + 1) / 2) * width}px, ${((1 - vector.y) / 2) * height}px)`;
    }
  };

  // ---- frame loop: runs only while the scene is on screen and the tab is visible ---------------
  let frameId = 0;
  let onScreen = true;
  let ready = false;
  let disposed = false;
  const tick = () => {
    frameId = 0;
    if (disposed) return;
    controls.autoRotate = autoRotate && !pointerInside;
    if (controls.autoRotate) {
      // Sway about the angle the reader last left the camera at, instead of turning all the way
      // round: the racks are thin, and edge-on they cannot be read.
      const turned = controls.getAzimuthalAngle() - swayHome;
      const offset = Math.atan2(Math.sin(turned), Math.cos(turned));
      if (offset > SWAY) swayDirection = -1;
      else if (offset < -SWAY) swayDirection = 1;
      controls.autoRotateSpeed = -swayDirection * SWAY_SPEED;
    }
    const changed = controls.update();
    if (changed || dirty) {
      dirty = false;
      renderer.render(scene, camera);
      placeLabels();
      if (!ready) {
        ready = true;
        options.onReady();
      }
    }
    schedule();
  };
  const schedule = () => {
    if (!frameId && onScreen && !document.hidden && !disposed)
      frameId = requestAnimationFrame(tick);
  };
  const visibility = new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    schedule();
  });
  visibility.observe(container);
  const onVisibility = () => schedule();
  document.addEventListener('visibilitychange', onVisibility);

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
    const coreHit = raycaster.intersectObject(cores, false)[0];
    if (coreHit?.instanceId !== undefined) return { kind: 'core', core: coreHit.instanceId };
    const { origin, direction } = raycaster.ray;
    // World size of one pixel at unit distance from the eye.
    const pixel = (2 * Math.tan(THREE.MathUtils.degToRad(FOV) / 2)) / box.height;
    const line = pickSegment(
      [origin.x, origin.y, origin.z],
      [direction.x, direction.y, direction.z],
      pickSegments,
      pickOwners,
      PICK_PIXELS * pixel,
      (owner) => hidden.has(links[owner].class),
    );
    const chipHit = raycaster.intersectObject(chips, false)[0];
    // A link lying on a chip wins over the chip; a chip in front of a far link wins over it.
    if (line && (!chipHit || line.along <= chipHit.distance + 1)) {
      return { kind: 'link', id: links[line.owner].id };
    }
    if (chipHit?.instanceId !== undefined) return { kind: 'chip', chip: chipHit.instanceId };
    return null;
  };

  let pending: PointerEvent | null = null;
  let hoverFrame = 0;
  let down: { x: number; y: number } | null = null;
  let hovering = false;
  const flushHover = () => {
    hoverFrame = 0;
    if (!pending || disposed) return;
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
    schedule();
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

  const spherical = new THREE.Spherical();
  const nudge: Scene3D['nudge'] = (turn, tilt, zoom) => {
    moved = true;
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
    schedule();
  };

  setLinks('class', hidden);
  resize();
  schedule();

  return {
    canvas,
    setLinks: (nextMode, nextHidden) => {
      setLinks(nextMode, nextHidden);
      schedule();
    },
    setHighlight: (...parameters) => {
      setHighlight(...parameters);
      schedule();
    },
    setAutoRotate: (enabled) => {
      autoRotate = enabled && !options.reducedMotion;
      swayHome = controls.getAzimuthalAngle();
      schedule();
    },
    resetView: () => {
      moved = false;
      controls.reset();
      frame();
      swayHome = controls.getAzimuthalAngle();
      dirty = true;
      schedule();
    },
    nudge,
    dispose: () => {
      disposed = true;
      if (frameId) cancelAnimationFrame(frameId);
      if (hoverFrame) cancelAnimationFrame(hoverFrame);
      observer.disconnect();
      visibility.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerenter', onPointerEnter);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      controls.dispose();
      clearRaised();
      for (const mesh of [cores, chips, trays]) mesh.dispose();
      for (const item of disposables) item.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
