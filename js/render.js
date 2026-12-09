// Three.js rendering: arena, snake, food, obstacles, first/third-person camera.
// Reads game state and interpolates between ticks; never mutates game state.

import * as THREE from "../vendor/three.module.min.js";

const BG = 0x05060f;
const cellCenter = (c, out = new THREE.Vector3()) => out.set(c[0] + 0.5, c[1] + 0.5, c[2] + 0.5);

function lerpCell(a, b, t) {
  // Snap across wrap-around portals instead of flying through the arena.
  if (Math.abs(a[0] - b[0]) > 1.5 || Math.abs(a[1] - b[1]) > 1.5 || Math.abs(a[2] - b[2]) > 1.5) return b;
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function orientation(f, u, out = new THREE.Quaternion()) {
  const F = new THREE.Vector3(f[0], f[1], f[2]);
  const U = new THREE.Vector3(u[0], u[1], u[2]);
  const R = new THREE.Vector3().crossVectors(F, U);
  const m = new THREE.Matrix4().makeBasis(R, U, F.clone().negate());
  return out.setFromRotationMatrix(m);
}

export class Renderer {
  constructor(canvas, getSettings) {
    this.canvas = canvas;
    this.getSettings = getSettings;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(BG);
    this.camera = new THREE.PerspectiveCamera(75, 1, 0.05, 200);
    this.scene.add(new THREE.AmbientLight(0xffffff, 1.4));
    const dir = new THREE.DirectionalLight(0xffffff, 1.6);
    dir.position.set(0.4, 1, 0.6);
    this.scene.add(dir);

    this.levelGroup = null;
    this.bursts = [];
    this.time = 0;
    this.shake = 0;
    this._q1 = new THREE.Quaternion();
    this._q2 = new THREE.Quaternion();
    this._v = new THREE.Vector3();
    this._m = new THREE.Matrix4();
    this._c = new THREE.Color();
    this.resize();
    window.addEventListener("resize", () => this.resize());
  }

  resize() {
    const s = this.getSettings();
    const cap = s.quality === "low" ? 1 : s.quality === "medium" ? 1.5 : 2;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cap));
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  disposeLevel() {
    if (!this.levelGroup) return;
    this.levelGroup.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
    });
    this.scene.remove(this.levelGroup);
    this.levelGroup = null;
    for (const b of this.bursts) {
      this.scene.remove(b.points);
      b.points.geometry.dispose();
      b.points.material.dispose();
    }
    this.bursts = [];
  }

  /** Builds the scene for a level. Call whenever a Game is created or reset. */
  setLevel(game) {
    this.disposeLevel();
    const g = new THREE.Group();
    this.levelGroup = g;
    this.game = game;
    const [sx, sy, sz] = game.size;
    const is2d = game.mode === "2d";
    const accent = game.wrap ? 0xff4fd8 : 0x27e6ff;
    const far = Math.max(sx, sz) * (is2d ? 1.6 : 1.9);
    this.scene.fog = new THREE.Fog(BG, far * 0.4, far * 1.3);

    // Arena: faint translucent shell + grid on every face.
    const shell = new THREE.Mesh(
      new THREE.BoxGeometry(sx, sy, sz).translate(sx / 2, sy / 2, sz / 2),
      new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: is2d ? 0.04 : 0.05, side: THREE.BackSide, depthWrite: false }),
    );
    g.add(shell);
    if (is2d) {
      const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(sx, sz).rotateX(-Math.PI / 2).translate(sx / 2, 0.001, sz / 2),
        new THREE.MeshBasicMaterial({ color: 0x0b1d33 }),
      );
      g.add(floor);
    }
    const pts = [];
    const line = (a, b) => pts.push(...a, ...b);
    for (let i = 0; i <= sy; i++) { // z faces
      line([0, i, 0], [sx, i, 0]); line([0, i, sz], [sx, i, sz]);
    }
    for (let i = 0; i <= sx; i++) {
      line([i, 0, 0], [i, sy, 0]); line([i, 0, sz], [i, sy, sz]);
    }
    for (let i = 0; i <= sz; i++) { // x faces
      line([0, 0, i], [0, sy, i]); line([sx, 0, i], [sx, sy, i]);
    }
    for (let i = 0; i <= sy; i++) {
      line([0, i, 0], [0, i, sz]); line([sx, i, 0], [sx, i, sz]);
    }
    for (let i = 0; i <= sz; i++) { // y faces
      line([0, 0, i], [sx, 0, i]); line([0, sy, i], [sx, sy, i]);
    }
    for (let i = 0; i <= sx; i++) {
      line([i, 0, 0], [i, 0, sz]); line([i, sy, 0], [i, sy, sz]);
    }
    const gridGeo = new THREE.BufferGeometry();
    gridGeo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    g.add(new THREE.LineSegments(gridGeo, new THREE.LineBasicMaterial({ color: accent, transparent: true, opacity: 0.45 })));
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(sx, sy, sz).translate(sx / 2, sy / 2, sz / 2)),
      new THREE.LineBasicMaterial({ color: 0xffffff }),
    );
    g.add(edges);

    // Static obstacles (instanced).
    const obs = [...game.staticObstacles].map((k) => k.split(",").map(Number));
    if (obs.length) {
      const mesh = new THREE.InstancedMesh(
        new THREE.BoxGeometry(0.94, 0.94, 0.94),
        new THREE.MeshLambertMaterial({ color: 0xff7a2f, emissive: 0x3a1500 }),
        obs.length,
      );
      obs.forEach((c, i) => {
        this._m.makeTranslation(c[0] + 0.5, c[1] + 0.5, c[2] + 0.5);
        mesh.setMatrixAt(i, this._m);
      });
      mesh.instanceMatrix.needsUpdate = true;
      g.add(mesh);
    }

    // Moving obstacles.
    this.moverMeshes = game.movers.map(() => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(0.94, 0.94, 0.94),
        new THREE.MeshLambertMaterial({ color: 0xff2f5a, emissive: 0x550a1c }),
      );
      g.add(m);
      return m;
    });

    // Snake body (instanced) and head marker for third-person.
    this.snakeCap = Math.min(600, sx * sy * sz);
    this.snakeMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.78, 0.78, 0.78),
      new THREE.MeshLambertMaterial({ color: 0xffffff }),
      this.snakeCap,
    );
    this.snakeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.snakeMesh.frustumCulled = false;
    this.snakeMesh.count = 0;
    g.add(this.snakeMesh);

    // Food.
    this.foodGroup = new THREE.Group();
    this.foodCore = new THREE.Mesh(new THREE.SphereGeometry(0.28, 20, 14), new THREE.MeshBasicMaterial({ color: 0xff3d6e }));
    this.foodHalo = new THREE.Mesh(
      new THREE.SphereGeometry(0.5, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xff3d6e, transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    this.foodGroup.add(this.foodCore, this.foodHalo);
    g.add(this.foodGroup);
    if (!is2d) { // drop line to the floor gives a depth cue in 3D
      this.dropGeo = new THREE.BufferGeometry();
      this.dropGeo.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0], 3));
      this.dropLine = new THREE.Line(this.dropGeo, new THREE.LineBasicMaterial({ color: 0xff3d6e, transparent: true, opacity: 0.35 }));
      this.dropLine.frustumCulled = false;
      g.add(this.dropLine);
    } else {
      this.dropLine = null;
    }

    // Bonus (golden) food.
    this.bonusMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.38), new THREE.MeshBasicMaterial({ color: 0xffd23d }));
    this.bonusMesh.add(new THREE.Mesh(
      new THREE.SphereGeometry(0.62, 14, 10),
      new THREE.MeshBasicMaterial({ color: 0xffd23d, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending }),
    ));
    this.bonusMesh.visible = false;
    g.add(this.bonusMesh);

    this.scene.add(g);
    this.camPos = null;
  }

  /** Emits a small particle burst at a grid cell. */
  burst(cell, color = 0xffffff) {
    const s = this.getSettings();
    if (s.reducedMotion || s.quality === "low") return;
    const n = s.quality === "high" ? 36 : 18;
    const pos = new Float32Array(n * 3);
    const vel = [];
    const c = cellCenter(cell);
    for (let i = 0; i < n; i++) {
      pos.set([c.x, c.y, c.z], i * 3);
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(1.5 + Math.random() * 2.5);
      vel.push(v);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color, size: 0.16, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    this.scene.add(points);
    this.bursts.push({ points, vel, life: 0.7, age: 0 });
  }

  kick(amount = 1) {
    if (!this.getSettings().reducedMotion) this.shake = amount;
  }

  render(game, alpha, dt) {
    if (!this.levelGroup || game !== this.game) return;
    const s = this.getSettings();
    this.time += dt;
    const third = s.camera === "third";
    const a = Math.min(1, Math.max(0, alpha));

    // Snake segments.
    const n = Math.min(game.snake.length, this.snakeCap);
    const prev = game.prevSnake;
    for (let i = 0; i < n; i++) {
      const p = lerpCell(prev[Math.min(i, prev.length - 1)], game.snake[i], a);
      const sc = i === 0 && !third ? 0.0001 : i === 0 ? 1.15 : 1;
      this._v.set(p[0] + 0.5, p[1] + 0.5, p[2] + 0.5);
      this._m.makeScale(sc, sc, sc).setPosition(this._v);
      this.snakeMesh.setMatrixAt(i, this._m);
      const t = n > 1 ? i / (n - 1) : 0;
      this._c.setHSL(0.33 - t * 0.12, 0.9, i === 0 ? 0.7 : 0.55 - t * 0.15);
      this.snakeMesh.setColorAt(i, this._c);
    }
    this.snakeMesh.count = n;
    this.snakeMesh.instanceMatrix.needsUpdate = true;
    if (this.snakeMesh.instanceColor) this.snakeMesh.instanceColor.needsUpdate = true;

    // Movers.
    const mp = game.moverPositions();
    this.moverMeshes.forEach((m, i) => {
      const p = lerpCell(game.prevMovers[i], mp[i], a);
      m.position.set(p[0] + 0.5, p[1] + 0.5, p[2] + 0.5);
    });

    // Food + bonus.
    if (game.food) {
      this.foodGroup.visible = true;
      cellCenter(game.food, this.foodGroup.position);
      const pulse = 1 + Math.sin(this.time * 6) * 0.15;
      this.foodHalo.scale.setScalar(pulse);
      if (this.dropLine) {
        const attr = this.dropGeo.getAttribute("position");
        attr.setXYZ(0, game.food[0] + 0.5, game.food[1] + 0.5, game.food[2] + 0.5);
        attr.setXYZ(1, game.food[0] + 0.5, 0, game.food[2] + 0.5);
        attr.needsUpdate = true;
        this.dropLine.visible = true;
      }
    } else {
      this.foodGroup.visible = false;
      if (this.dropLine) this.dropLine.visible = false;
    }
    if (game.bonus) {
      this.bonusMesh.visible = game.bonus.ttl > 14 || Math.floor(this.time * 8) % 2 === 0; // blink when expiring
      cellCenter(game.bonus.pos, this.bonusMesh.position);
      this.bonusMesh.rotation.y = this.time * 2.5;
      this.bonusMesh.rotation.x = this.time * 1.7;
    } else {
      this.bonusMesh.visible = false;
    }

    // Camera.
    const head = lerpCell(prev[0], game.snake[0], a);
    const q1 = orientation(game.prevF, game.prevU, this._q1);
    const q2 = orientation(game.f, game.u, this._q2);
    const turnA = s.reducedMotion ? 1 : Math.min(1, a * 2.4);
    const q = q1.slerp(q2, turnA);
    const fwd = this._v.set(0, 0, -1).applyQuaternion(q);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    const hp = new THREE.Vector3(head[0] + 0.5, head[1] + 0.5, head[2] + 0.5);
    this.camera.fov = s.fov;
    this.camera.updateProjectionMatrix();
    if (third) {
      this.camera.position.copy(hp).addScaledVector(fwd, -4.2).addScaledVector(up, 2.3);
      this.camera.quaternion.copy(q).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.38));
    } else {
      this.camera.position.copy(hp).addScaledVector(fwd, -0.32);
      this.camera.quaternion.copy(q);
    }
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 2.5);
      const k = this.shake * 0.18;
      this.camera.position.x += (Math.random() - 0.5) * k;
      this.camera.position.y += (Math.random() - 0.5) * k;
      this.camera.position.z += (Math.random() - 0.5) * k;
    }

    // Particles.
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.age += dt;
      const attr = b.points.geometry.getAttribute("position");
      for (let j = 0; j < b.vel.length; j++) {
        attr.setXYZ(j, attr.getX(j) + b.vel[j].x * dt, attr.getY(j) + b.vel[j].y * dt, attr.getZ(j) + b.vel[j].z * dt);
      }
      attr.needsUpdate = true;
      b.points.material.opacity = Math.max(0, 1 - b.age / b.life);
      if (b.age >= b.life) {
        this.scene.remove(b.points);
        b.points.geometry.dispose();
        b.points.material.dispose();
        this.bursts.splice(i, 1);
      }
    }

    this.renderer.render(this.scene, this.camera);
  }

  /** Renders the scene without a running game (menu backdrop). */
  renderIdle(dt) {
    this.time += dt;
    if (!this.levelGroup) return;
    const [sx, sy, sz] = this.game.size;
    const t = this.time * 0.15;
    const r = Math.max(sx, sz) * 1.1;
    this.camera.fov = 70;
    this.camera.updateProjectionMatrix();
    this.camera.position.set(sx / 2 + Math.cos(t) * r, sy / 2 + r * 0.45, sz / 2 + Math.sin(t) * r);
    this.camera.lookAt(sx / 2, sy / 2, sz / 2);
    this.renderer.render(this.scene, this.camera);
  }
}
