// PetScene: a Three.js diorama for the active workspace's pets.
//
// Pets are procedural low-poly creatures built from primitives, driven by
// their effective mood: resting (idle bob, breathing, random wandering) or
// working (typing at a laptop with code glyphs). Clicking a pet cycles its
// state. Species come from the extension system's `pets` contributions.

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { extensionManager } from "../extensions";
import type { PetSpec } from "../extensions/types";
import { moodFor, rosterFor, useWorkspacePets } from "./workspacePets";
import type { PetInstance, PetMood } from "./types";

const FALLBACK_SPEC: PetSpec = {
  color: "#8b93a3",
  accent: "#5d6474",
  detail: "#ffd166",
};

const GLYPHS = [">", "{", "}", "(", ")", ";", "λ", "=", "?", "!"];

const STATE_CYCLE = ["auto", "working", "resting"] as const;

interface Glyph {
  sprite: THREE.Sprite;
  speed: number;
  life: number;
  maxLife: number;
  sway: number;
}

interface PetRig {
  uid: string;
  pet: PetInstance;
  spec: PetSpec;
  group: THREE.Group;
  body: THREE.Mesh;
  head: THREE.Group;
  eyeBalls: THREE.Mesh[];
  ears: THREE.Group[];
  tail: THREE.Group;
  arms: THREE.Group[];
  antennaTip: THREE.Mesh | null;
  wings: THREE.Group[];
  laptop: THREE.Group;
  label: THREE.Sprite;
  labelMood: PetMood | null;
  glyphs: Glyph[];
  zzz: Glyph | null;
  walkTarget: THREE.Vector3 | null;
  walkTimer: number;
  turn: number;
  blinkTimer: number;
  spawn: number;
  mood: PetMood;
  disposables: Array<{ dispose(): void }>;
}

function makeLabelTexture(text: string, mood: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(226, 232, 240, 0.95)";
  ctx.font = "700 34px -apple-system, 'PingFang SC', 'Segoe UI', sans-serif";
  ctx.fillText(text, 128, 42);
  ctx.fillStyle = "rgba(148, 163, 184, 0.85)";
  ctx.font = "500 22px -apple-system, 'PingFang SC', 'Segoe UI', sans-serif";
  ctx.fillText(mood, 128, 74);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  return texture;
}

function makeGlyphSprite(character: string, color: string): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, 64, 64);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = color;
  ctx.font = "600 40px ui-monospace, Menlo, monospace";
  ctx.fillText(character, 32, 34);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    }),
  );
  sprite.scale.set(0.22, 0.22, 1);
  return sprite;
}

function mat(color: string, options: Partial<THREE.MeshStandardMaterialParameters> = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...options });
}

function disposeRig(rig: PetRig): void {
  rig.group.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(material)) material.forEach((m) => m.dispose());
    else if (material) material.dispose();
  });
  for (const disposable of rig.disposables) {
    try {
      disposable.dispose();
    } catch {
      // Ignore disposal errors (e.g. shared resources already gone).
    }
  }
}

function buildRig(pet: PetInstance, spec: PetSpec, scene: THREE.Scene): PetRig {
  const group = new THREE.Group();
  group.position.set(pet.x, 0, pet.z);
  group.rotation.y = Math.random() * Math.PI * 2;
  scene.add(group);

  const body = new THREE.Mesh(
    new THREE.SphereGeometry(0.42, 20, 16),
    mat(spec.color),
  );
  if (spec.body === "egg") body.scale.set(1, 1.18, 0.95);
  body.position.y = 0.5;
  body.castShadow = true;
  group.add(body);

  const belly = new THREE.Mesh(
    new THREE.SphereGeometry(0.3, 16, 12),
    mat(spec.accent),
  );
  belly.scale.set(1, 0.82, 1.12);
  belly.position.set(0, 0.42, 0.26);
  group.add(belly);

  const head = new THREE.Group();
  head.position.set(0, 0.84, 0.16);
  group.add(head);

  const headMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.24, 16, 12),
    mat(spec.color),
  );
  headMesh.castShadow = true;
  head.add(headMesh);

  const eyeBalls: THREE.Mesh[] = [];
  const eyeMat = mat(spec.detail ?? "#22262e");
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), eyeMat);
    eye.position.set(side * 0.09, 0.03, 0.2);
    head.add(eye);
    eyeBalls.push(eye);
    const glint = new THREE.Mesh(
      new THREE.SphereGeometry(0.018, 6, 6),
      new THREE.MeshBasicMaterial({ color: "#ffffff" }),
    );
    glint.position.set(side * 0.1, 0.05, 0.24);
    head.add(glint);
  }

  const ears: THREE.Group[] = [];
  const earMat = mat(spec.accent);
  for (const side of [-1, 1]) {
    const earGroup = new THREE.Group();
    earGroup.position.set(side * 0.11, 0.2, 0);
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.2, 8), earMat);
    ear.position.y = 0.08;
    ear.castShadow = true;
    earGroup.add(ear);
    head.add(earGroup);
    ears.push(earGroup);
  }

  const tail = new THREE.Group();
  tail.position.set(0, 0.48, -0.38);
  group.add(tail);
  const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), mat(spec.accent));
  tailTip.position.set(0, 0.08, -0.12);
  tail.add(tailTip);

  const arms: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const armGroup = new THREE.Group();
    armGroup.position.set(side * 0.24, 0.6, 0.3);
    const arm = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), mat(spec.color));
    arm.position.set(0, -0.08, 0);
    arm.castShadow = true;
    armGroup.add(arm);
    group.add(armGroup);
    arms.push(armGroup);
  }

  let antennaTip: THREE.Mesh | null = null;
  if (spec.features?.includes("antenna")) {
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, 0.3, 6),
      mat(spec.accent),
    );
    stem.position.set(0, 0.34, 0);
    head.add(stem);
    antennaTip = new THREE.Mesh(
      new THREE.SphereGeometry(0.05, 10, 8),
      new THREE.MeshStandardMaterial({
        color: spec.detail ?? "#ffd166",
        emissive: spec.detail ?? "#ffd166",
        emissiveIntensity: 0.8,
      }),
    );
    antennaTip.position.set(0, 0.5, 0);
    head.add(antennaTip);
  }

  const wings: THREE.Group[] = [];
  if (spec.features?.includes("wings")) {
    const wingMat = mat(spec.accent);
    for (const side of [-1, 1]) {
      const wingGroup = new THREE.Group();
      wingGroup.position.set(side * 0.4, 0.62, 0);
      const wing = new THREE.Mesh(
        new THREE.SphereGeometry(0.14, 10, 8),
        wingMat,
      );
      wing.scale.set(1, 0.45, 1.6);
      wing.position.x = side * 0.1;
      wingGroup.add(wing);
      group.add(wingGroup);
      wings.push(wingGroup);
    }
  }

  const laptop = new THREE.Group();
  laptop.position.set(0, 0.3, 0.62);
  laptop.visible = false;
  const laptopBase = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 0.05, 0.34),
    mat("#2c3340"),
  );
  laptopBase.position.y = 0.025;
  laptopBase.castShadow = true;
  laptop.add(laptopBase);
  const screen = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.28, 0.035),
    new THREE.MeshStandardMaterial({
      color: "#0f1219",
      emissive: "#2dd4bf",
      emissiveIntensity: 0.65,
    }),
  );
  screen.position.y = 0.19;
  screen.rotation.x = -0.28;
  laptop.add(screen);
  group.add(laptop);

  const label = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: makeLabelTexture(pet.name, "…"),
      transparent: true,
      depthWrite: false,
      opacity: 0.9,
    }),
  );
  label.position.y = 1.35;
  label.scale.set(1.7, 0.64, 1);
  group.add(label);

  const rig: PetRig = {
    uid: pet.uid,
    pet,
    spec,
    group,
    body,
    head,
    eyeBalls,
    ears,
    tail,
    arms,
    antennaTip,
    wings,
    laptop,
    label,
    labelMood: null,
    glyphs: [],
    zzz: null,
    walkTarget: null,
    walkTimer: 2 + Math.random() * 4,
    turn: Math.random() * Math.PI * 2,
    blinkTimer: 2 + Math.random() * 3,
    spawn: performance.now(),
    mood: "resting",
    disposables: [],
  };
  rig.disposables.push({
    dispose() {
      (label.material as THREE.SpriteMaterial).map?.dispose();
      (label.material as THREE.SpriteMaterial).dispose();
    },
  });
  return rig;
}

function updateLabel(rig: PetRig, mood: PetMood): void {
  if (rig.labelMood === mood) return;
  rig.labelMood = mood;
  const moodText =
    mood === "working" ? "working..." : mood === "sleeping" ? "zzz" : "resting";
  const material = rig.label.material as THREE.SpriteMaterial;
  material.map?.dispose();
  material.map = makeLabelTexture(rig.pet.name, moodText);
}

function cycleState(rig: PetRig, workspace: string): void {
  const index = STATE_CYCLE.indexOf(rig.pet.state as (typeof STATE_CYCLE)[number]);
  const next = STATE_CYCLE[(index + 1) % STATE_CYCLE.length];
  useWorkspacePets.getState().setState(workspace, rig.uid, next);
}

function animateRig(rig: PetRig, mood: PetMood, t: number, dt: number): void {
  const phase = rig.spawn / 500 + rig.uid.length;
  const speed = mood === "working" ? 6 : 1.6;

  // Breathing + idle bob.
  const breath = Math.sin(t * (mood === "sleeping" ? 1.1 : speed) + phase) * 0.025;
  rig.body.scale.set(1 + breath, 1 - breath * 0.6, 1 + breath);

  const walkSpeed = mood === "resting" ? 0.4 : 0;
  if (mood === "resting") {
    rig.walkTimer -= dt;
    if (rig.walkTimer <= 0 || !rig.walkTarget) {
      rig.walkTimer = 5 + Math.random() * 5;
      const angle = Math.random() * Math.PI * 2;
      const radius = 0.5 + Math.random() * 1.7;
      rig.walkTarget = new THREE.Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
      rig.turn = Math.random() * 0.8 - 0.4;
    }
  } else {
    rig.walkTarget = null;
  }

  let bob = 0;
  if (rig.walkTarget) {
    const to = rig.walkTarget.clone().sub(rig.group.position);
    to.y = 0;
    const distance = to.length();
    if (distance < 0.05) {
      rig.walkTarget = null;
    } else {
      to.normalize();
      const targetYaw = Math.atan2(to.x, to.z);
      rig.group.rotation.y = THREE.MathUtils.damp(
        rig.group.rotation.y,
        targetYaw,
        6,
        dt,
      );
      rig.group.position.x += to.x * walkSpeed * dt;
      rig.group.position.z += to.z * walkSpeed * dt;
      bob = Math.abs(Math.sin(t * 9 + phase)) * 0.06;
    }
  }
  const yaw = rig.turn * Math.sin(t * 0.35 + phase) * 0.35;
  if (!rig.walkTarget) {
    rig.group.rotation.y = THREE.MathUtils.damp(rig.group.rotation.y, yaw, 2, dt);
  }

  const breathe = Math.sin(t * (mood === "sleeping" ? 0.9 : speed) + phase) * 0.03;
  rig.group.position.y = bob + breathe;

  // Head: gentle sway when resting, busy nods when working, droop when sleeping.
  rig.head.rotation.x =
    mood === "working"
      ? 0.15 + Math.sin(t * 7 + phase) * 0.06
      : mood === "sleeping"
        ? 0.35 + Math.sin(t * 1.2 + phase) * 0.03
        : Math.sin(t * 0.8 + phase) * 0.08;
  rig.head.rotation.y = mood === "working" ? 0 : Math.sin(t * 0.6 + phase) * 0.12;

  // Eyes: blink; closed while sleeping.
  rig.blinkTimer -= dt;
  const closed = mood === "sleeping" ? 1 : rig.blinkTimer <= 0 ? 0.1 : 1;
  if (rig.blinkTimer <= 0) rig.blinkTimer = 2.5 + Math.random() * 3;
  for (const eye of rig.eyeBalls) eye.scale.y = closed;

  // Ears: perked while working, relaxed while resting.
  for (const [i, ear] of rig.ears.entries()) {
    const side = i === 0 ? -1 : 1;
    ear.rotation.z =
      mood === "working"
        ? side * 0.22
        : side * (0.1 + Math.sin(t * 1.4 + phase) * 0.06);
  }

  // Tail: excited wiggle while working, lazy sway while resting.
  const tailSpeed = mood === "working" ? 12 : mood === "sleeping" ? 0 : 2.5;
  rig.tail.rotation.y =
    mood === "sleeping" ? 0 : Math.sin(t * tailSpeed + phase) * (mood === "working" ? 0.4 : 0.18);

  // Wings flutter when working.
  for (const [i, wing] of rig.wings.entries()) {
    wing.rotation.z =
      mood === "working"
        ? Math.sin(t * 14 + phase + i) * 0.25
        : Math.sin(t * 2 + phase + i) * 0.05;
  }

  // Antenna glow pulses with activity.
  if (rig.antennaTip) {
    const material = rig.antennaTip.material as THREE.MeshStandardMaterial;
    material.emissiveIntensity =
      mood === "working" ? 1.2 + Math.sin(t * 9 + phase) * 0.5 : 0.35;
  }

  // Arms: typing at the laptop while working.
  const laptopVisible = mood === "working";
  if (rig.laptop.visible !== laptopVisible) {
    rig.laptop.visible = laptopVisible;
    if (laptopVisible) rig.laptop.scale.set(0.01, 0.01, 0.01);
  }
  if (laptopVisible) {
    rig.laptop.scale.lerp(new THREE.Vector3(1, 1, 1), 0.15);
    for (const [i, arm] of rig.arms.entries()) {
      arm.rotation.x =
        i === 0
          ? -Math.max(0, Math.sin(t * 13 + phase)) * 1.1
          : -Math.max(0, Math.sin(t * 13 + phase + Math.PI)) * 1.1;
    }
  } else {
    rig.laptop.scale.lerp(new THREE.Vector3(0.01, 0.01, 0.01), 0.2);
    for (const arm of rig.arms) arm.rotation.x = 0;
  }

  // Code glyphs drifting up while working.
  if (mood === "working") {
    if (rig.glyphs.length < 6) {
      const glyph = makeGlyphSprite(
        GLYPHS[Math.floor(Math.random() * GLYPHS.length)],
        rig.spec.detail ?? "#7dd3fc",
      );
      glyph.position.set(
        rig.head.position.x + (Math.random() - 0.5) * 0.5,
        rig.head.position.y + 0.35,
        rig.head.position.z,
      );
      rig.glyphs.push({
        sprite: glyph,
        speed: 0.22 + Math.random() * 0.18,
        life: 0,
        maxLife: 1.6 + Math.random() * 0.8,
        sway: Math.random() * Math.PI * 2,
      });
      rig.group.add(glyph);
    }
  }
  for (const glyph of rig.glyphs) {
    glyph.life += dt;
    glyph.sprite.position.y += glyph.speed * dt;
    glyph.sprite.position.x += Math.sin(glyph.sway + glyph.life * 2) * 0.004;
    (glyph.sprite.material as THREE.SpriteMaterial).opacity =
      1 - glyph.life / glyph.maxLife;
    if (glyph.life >= glyph.maxLife) {
      rig.group.remove(glyph.sprite);
      (glyph.sprite.material as THREE.SpriteMaterial).map?.dispose();
      (glyph.sprite.material as THREE.SpriteMaterial).dispose();
    }
  }
  rig.glyphs = rig.glyphs.filter((glyph) => glyph.life < glyph.maxLife);

  // One rising "z" while sleeping.
  if (mood === "sleeping") {
    if (!rig.zzz) {
      const zzz = makeGlyphSprite("z", "#93a4bd");
      zzz.position.set(0.3, rig.head.position.y + 0.3, 0);
      rig.zzz = { sprite: zzz, speed: 0.18, life: 0, maxLife: 2.2, sway: 0 };
      rig.group.add(zzz);
    }
    const zzz = rig.zzz;
    zzz.life += dt;
    zzz.sprite.position.y += zzz.speed * dt;
    zzz.sprite.position.x += Math.sin(zzz.life * 1.6) * 0.005;
    (zzz.sprite.material as THREE.SpriteMaterial).opacity =
      Math.max(0, 1 - zzz.life / zzz.maxLife) * 0.85;
    if (zzz.life >= zzz.maxLife) {
      rig.group.remove(zzz.sprite);
      rig.zzz = null;
    }
  } else if (rig.zzz) {
    rig.group.remove(rig.zzz.sprite);
    rig.zzz = null;
  }

  // Persist wandering position back into the roster occasionally.
  if (rig.group.position.x !== rig.pet.x || rig.group.position.z !== rig.pet.z) {
    rig.pet.x = rig.group.position.x;
    rig.pet.z = rig.group.position.z;
  }

  updateLabel(rig, mood);
}

export function PetScene({ workspace }: { workspace: string }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    let disposeControls: () => void;
    let rigs = new Map<string, PetRig>();
    let disposed = false;

    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      container.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color("#10131b");
      scene.fog = new THREE.Fog("#10131b", 9, 20);

      const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 50);
      camera.position.set(4.2, 3.4, 5.6);

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.target.set(0, 0.85, 0);
      controls.enableDamping = true;
      controls.dampingFactor = 0.08;
      controls.minDistance = 2.2;
      controls.maxDistance = 11;
      controls.maxPolarAngle = Math.PI / 2.05;
      disposeControls = () => controls.dispose();

      const hemi = new THREE.HemisphereLight("#42506e", "#12141b", 0.9);
      scene.add(hemi);

      const sun = new THREE.DirectionalLight("#fff4e0", 1.7);
      sun.position.set(4, 7, 3);
      sun.castShadow = true;
      sun.shadow.mapSize.set(1024, 1024);
      sun.shadow.camera.left = -4;
      sun.shadow.camera.right = 4;
      sun.shadow.camera.top = 4;
      sun.shadow.camera.bottom = -4;
      scene.add(sun);

      const platform = new THREE.Mesh(
        new THREE.CylinderGeometry(3.15, 3.4, 0.16, 48),
        mat("#1a1f2b", { roughness: 0.95 }),
      );
      platform.position.y = -0.08;
      platform.receiveShadow = true;
      scene.add(platform);

      const rim = new THREE.Mesh(
        new THREE.TorusGeometry(3.28, 0.035, 8, 64),
        new THREE.MeshStandardMaterial({
          color: "#2dd4bf",
          emissive: "#2dd4bf",
          emissiveIntensity: 0.35,
          roughness: 0.4,
        }),
      );
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.01;
      scene.add(rim);

      const grid = new THREE.GridHelper(14, 14, "#262c3a", "#1d2230");
      (grid.material as THREE.Material).transparent = true;
      (grid.material as THREE.Material).opacity = 0.5;
      grid.position.y = -0.01;
      scene.add(grid);

      const raycaster = new THREE.Raycaster();
      const pointer = new THREE.Vector2();
      let downX = 0;
      let downY = 0;
      let downTime = 0;

      const onPointerDown = (event: PointerEvent) => {
        downX = event.clientX;
        downY = event.clientY;
        downTime = performance.now();
      };

      const onPointerUp = (event: PointerEvent) => {
        const moved = Math.hypot(event.clientX - downX, event.clientY - downY);        if (moved > 6 || performance.now() - downTime > 450) return;
        const rect = renderer.domElement.getBoundingClientRect();
        pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(
          [...rigs.values()].map((rig) => rig.group),
          true,
        );
        if (hits.length === 0) return;
        for (const rig of rigs.values()) {
          let node: THREE.Object3D | null = hits[0].object;
          while (node && node !== rig.group) node = node.parent;
          if (node === rig.group) {
            cycleState(rig, workspace);
            break;
          }
        }
      };

      renderer.domElement.addEventListener("pointerdown", onPointerDown);
      renderer.domElement.addEventListener("pointerup", onPointerUp);

      const syncRigs = () => {
        const pets = rosterFor(workspace);
        const specs = new Map<string, PetSpec>();
        for (const pet of pets) {
          const def = extensionManager.getPet(pet.speciesId);
          specs.set(pet.speciesId, def?.spec ?? FALLBACK_SPEC);
        }

        const current = new Set(rigs.keys());
        const wanted = new Set(pets.map((pet) => pet.uid));
        for (const uid of current) {
          if (!wanted.has(uid)) {
            const rig = rigs.get(uid)!;
            disposeRig(rig);
            scene.remove(rig.group);
            rigs.delete(uid);
          }
        }
        for (const pet of pets) {
          const existing = rigs.get(pet.uid);
          if (existing) {
            existing.spec = specs.get(pet.speciesId) ?? FALLBACK_SPEC;
            existing.pet = pet;
          } else {
            const rig = buildRig(pet, specs.get(pet.speciesId) ?? FALLBACK_SPEC, scene);
            rigs.set(pet.uid, rig);
          }
        }
      };
      syncRigs();

      const unsubscribeRoster = useWorkspacePets.subscribe(syncRigs);
      const unsubscribeExtensions = extensionManager.subscribe(syncRigs);

      const resize = () => {
        const width = container.clientWidth;
        const height = container.clientHeight;
        if (width === 0 || height === 0) return;
        renderer.setSize(width, height);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
      };
      resize();
      const observer = new ResizeObserver(resize);
      observer.observe(container);

      const timer = new THREE.Timer();
      let frame = 0;
      const loop = () => {
        if (disposed) return;
        frame = requestAnimationFrame(loop);
        timer.update();
        const dt = Math.min(timer.getDelta(), 0.05);
        const t = timer.getElapsed();
        controls.update();
        for (const rig of rigs.values()) {
          const mood = moodFor(rig.pet, true);
          animateRig(rig, mood, t, dt);
        }
        renderer.render(scene, camera);
      };
      loop();

      const teardown = () => {
        disposed = true;
        cancelAnimationFrame(frame);
        observer.disconnect();
        unsubscribeRoster();
        unsubscribeExtensions();
        disposeControls();
        renderer.domElement.removeEventListener("pointerdown", onPointerDown);
        renderer.domElement.removeEventListener("pointerup", onPointerUp);
        for (const rig of rigs.values()) {
          disposeRig(rig);
          scene.remove(rig.group);
        }
        rigs.clear();
        scene.traverse((object) => {
          const mesh = object as THREE.Mesh;
          if (mesh.geometry) mesh.geometry.dispose();
        });
        renderer.dispose();
        renderer.domElement.remove();
      };
      return teardown;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      return () => undefined;
    }
  }, [workspace]);

  if (error) {
    return (
      <div className="pet-scene-error">
        3D scene unavailable: {error}
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="pet-scene"
      style={{ width: "100%", height: "100%", cursor: "grab" }}
      aria-label="Workspace pet scene"
    />
  );
}
