import {
  ACESFilmicToneMapping,
  AmbientLight,
  BoxGeometry,
  Color,
  DirectionalLight,
  DynamicDrawUsage,
  Frustum,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  Scene,
  Sphere,
  WebGLRenderer,
} from 'three';

const BLOCK_COLORS = [
  '#7FB238',
  '#976D4D',
  '#707070',
  '#5CDBD5',
  '#FAE04D',
  '#51D975',
  '#8B7355',
  '#AB1B09',
  '#14121D',
  '#4A80D4',
];

const DRIFT_FPS = 60;

export interface DriftSize {
  width: number;
  height: number;
  dpr: number;
}

export interface BlockDrift {
  resize: (size: DriftSize) => void;
  animate: (active: boolean) => void;
  dispose: () => void;
}

/** Render the same translucent scene in a worker or on the document canvas. */
export function createBlockDrift(canvas: OffscreenCanvas | HTMLCanvasElement): BlockDrift {
  const options = { alpha: true, antialias: false, powerPreference: 'low-power' } as const;
  const context: unknown = canvas.getContext('webgl2', { ...options, desynchronized: true });
  const gl = new WebGLRenderer({
    canvas,
    ...options,
    context: (context as WebGL2RenderingContext | null) ?? undefined,
  });
  gl.toneMapping = ACESFilmicToneMapping;
  const scene = new Scene();
  const camera = new PerspectiveCamera(55, 1, 0.1, 1000);
  camera.position.set(0, 0, 10);

  const key = new DirectionalLight(undefined, 0.7);
  key.position.set(8, 6, 5);
  const fill = new DirectionalLight(undefined, 0.2);
  fill.position.set(-5, -3, 2);
  scene.add(new AmbientLight(undefined, 0.5), key, fill);

  const geometry = new BoxGeometry(1, 1, 1);
  const material = new MeshStandardMaterial({
    roughness: 0.85,
    metalness: 0.05,
    premultipliedAlpha: true,
  });
  // Keep opaque depth and overwrite semantics between cubes, but deliver the
  // final premultiplied translucency with the surface. This avoids grouping
  // the full-screen canvas into a separate DOM opacity effect.
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      /#include <opaque_fragment>/,
      '#include <opaque_fragment>\n  gl_FragColor.a = 0.18;',
    );
  };
  const blocks = Array.from({ length: 60 }, () => ({
    x: (Math.random() - 0.5) * 35,
    y: (Math.random() - 0.5) * 22,
    z: -3 - Math.random() * 12,
    rotX: Math.random() * Math.PI * 2,
    rotY: Math.random() * Math.PI * 2,
    scale: 0.25 + Math.random() * 0.65,
    speed: 0.15 + Math.random() * 0.35,
    phase: Math.random() * Math.PI * 2,
    colorIndex: Math.floor(Math.random() * BLOCK_COLORS.length),
  }));
  const mesh = new InstancedMesh(geometry, material, blocks.length);
  const colors = BLOCK_COLORS.map((color) => new Color(color));
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.frustumCulled = false;
  scene.add(mesh);

  const frustum = new Frustum();
  const cameraProjection = new Matrix4();
  const swept = new Sphere();
  let visible = blocks;
  const updateVisible = () => {
    camera.updateMatrixWorld();
    cameraProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(cameraProjection);
    visible = blocks.filter(({ x, y, z, scale }) => {
      // A rotating unit cube stays in its corner-radius sphere. Add the full
      // vertical bob (plus a small edge margin), so no visible frame is discarded.
      swept.center.set(x, y, z);
      swept.radius = (Math.sqrt(3) * scale) / 2 + 0.61;
      return frustum.intersectsSphere(swept);
    });
    mesh.count = visible.length;
    visible.forEach((block, index) => mesh.setColorAt(index, colors[block.colorIndex]));
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  };

  const dummy = new Object3D();
  const start = performance.now();
  let motion = false;
  let timer: ReturnType<typeof setInterval> | undefined;
  let frame: number | undefined;
  let ready = false;
  let previousWidth = 0;
  let previousHeight = 0;
  let previousRatio = 0;
  let elapsed = 0;

  const draw = (now: number) => {
    frame = undefined;
    if (!ready) return;
    if (motion) elapsed = (now - start) / 1000;
    const t = elapsed;
    visible.forEach((b, i) => {
      dummy.position.set(b.x, b.y + Math.sin(t * b.speed + b.phase) * 0.6, b.z);
      dummy.rotation.set(b.rotX + t * b.speed * 0.15, b.rotY + t * b.speed * 0.1, 0);
      dummy.scale.setScalar(b.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    gl.render(scene, camera);
  };
  const queue = () => {
    if (frame === undefined) frame = requestAnimationFrame(draw);
  };
  const animate = (active: boolean) => {
    motion = active;
    if (active && timer === undefined) timer = setInterval(queue, 1000 / DRIFT_FPS);
    if (!active && timer !== undefined) {
      clearInterval(timer);
      timer = undefined;
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
    }
  };

  return {
    resize: ({ width, height, dpr }) => {
      if (width <= 0 || height <= 0) {
        ready = false;
        return;
      }
      const ratio = Math.min(1, Math.max(0.5, dpr));
      if (ready && width === previousWidth && height === previousHeight && ratio === previousRatio)
        return;
      ready = true;
      previousWidth = width;
      previousHeight = height;
      previousRatio = ratio;
      // ResizeObserver and the viewport can report the same size. Allocate
      // at most once per actual size change, with no intermediate DPR resize.
      gl.setDrawingBufferSize(width, height, ratio);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      updateVisible();
      queue();
    },
    animate,
    dispose: () => {
      animate(false);
      if (frame !== undefined) cancelAnimationFrame(frame);
      mesh.dispose();
      material.dispose();
      geometry.dispose();
      gl.dispose();
      gl.forceContextLoss();
    },
  };
}
