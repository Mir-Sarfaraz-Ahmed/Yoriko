import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { MeshSurfaceSampler } from 'three/examples/jsm/math/MeshSurfaceSampler.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const DEFAULT_APK_URL = 'https://github.com/Mir-Sarfaraz-Ahmed/Yoriko/releases/latest/download/yoriko.apk';

const CRITTER_PALETTE = [
  { name: 'crimson', body: '#D92B2B', tip: '#ff8a80', radius: 0.78, freq: 1.0 },
  { name: 'emerald', body: '#10B981', tip: '#a7f3d0', radius: 0.72, freq: 1.18 },
  { name: 'sky', body: '#3B82F6', tip: '#bae6fd', radius: 0.75, freq: 0.92 },
  { name: 'amber', body: '#F59E0B', tip: '#fde68a', radius: 0.68, freq: 1.28 },
  { name: 'violet', body: '#8B5CF6', tip: '#ddd6fe', radius: 0.74, freq: 0.86 },
  { name: 'coral', body: '#FB4E6E', tip: '#fecdd3', radius: 0.7, freq: 1.12 },
];

function createFurShellGeometry(baseGeom, count = 420, strandLen = 0.22) {
  const geom = baseGeom.clone();
  const nonIndexed = geom.index ? geom.toNonIndexed() : geom;
  const merged = mergeVertices(nonIndexed);
  merged.computeVertexNormals();

  const sampler = new MeshSurfaceSampler(new THREE.Mesh(merged)).build();
  const pos = new THREE.Vector3();
  const norm = new THREE.Vector3();

  const positions = new Float32Array(count * 3 * 3);
  const normals = new Float32Array(count * 3 * 3);
  const tips = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 3);

  const tangent = new THREE.Vector3();
  const bitangent = new THREE.Vector3();
  const refUp = new THREE.Vector3(0, 1, 0);
  const refSide = new THREE.Vector3(1, 0, 0);

  for (let i = 0; i < count; i++) {
    sampler.sample(pos, norm);
    norm.normalize();

    const ref = Math.abs(norm.y) > 0.9 ? refSide : refUp;
    tangent.crossVectors(norm, ref).normalize();
    bitangent.crossVectors(norm, tangent).normalize();

    const width = 0.045 + Math.random() * 0.03;
    const len = strandLen * (0.75 + Math.random() * 0.5);
    const seed = Math.random() * Math.PI * 2;
    const angle = Math.random() * Math.PI * 2;
    const ox = Math.cos(angle) * width;
    const oz = Math.sin(angle) * width;

    const p1x = pos.x + tangent.x * ox + bitangent.x * oz;
    const p1y = pos.y + tangent.y * ox + bitangent.y * oz;
    const p1z = pos.z + tangent.z * ox + bitangent.z * oz;

    const p2x = pos.x - tangent.x * ox - bitangent.x * oz;
    const p2y = pos.y - tangent.y * ox - bitangent.y * oz;
    const p2z = pos.z - tangent.z * ox - bitangent.z * oz;

    const p3x = pos.x + norm.x * len;
    const p3y = pos.y + norm.y * len;
    const p3z = pos.z + norm.z * len;

    const baseIdx = i * 9;
    positions[baseIdx] = p1x;
    positions[baseIdx + 1] = p1y;
    positions[baseIdx + 2] = p1z;
    positions[baseIdx + 3] = p2x;
    positions[baseIdx + 4] = p2y;
    positions[baseIdx + 5] = p2z;
    positions[baseIdx + 6] = p3x;
    positions[baseIdx + 7] = p3y;
    positions[baseIdx + 8] = p3z;

    for (let v = 0; v < 3; v++) {
      normals[baseIdx + v * 3] = norm.x;
      normals[baseIdx + v * 3 + 1] = norm.y;
      normals[baseIdx + v * 3 + 2] = norm.z;
    }

    const tIdx = i * 3;
    tips[tIdx] = 0;
    tips[tIdx + 1] = 0;
    tips[tIdx + 2] = 1;
    seeds[tIdx] = seed;
    seeds[tIdx + 1] = seed;
    seeds[tIdx + 2] = seed;
  }

  const furGeom = new THREE.BufferGeometry();
  furGeom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  furGeom.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  furGeom.setAttribute('aTip', new THREE.BufferAttribute(tips, 1));
  furGeom.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  return furGeom;
}

function createFurMaterial(bodyHex, tipHex) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uBodyColor: { value: new THREE.Color(bodyHex) },
      uTipColor: { value: new THREE.Color(tipHex) },
      uBrush: { value: new THREE.Vector3(0, 0, 0) },
    },
    vertexShader: `
      attribute float aTip;
      attribute float aSeed;
      uniform float uTime;
      uniform vec3 uBrush;
      varying float vTip;
      varying float vLight;
      void main() {
        vTip = aTip;
        vec3 p = position;
        float sway = sin(uTime * 2.4 + aSeed) * 0.035 * aTip;
        p.x += sway + uBrush.x * aTip * 0.28;
        p.y += uBrush.y * aTip * 0.22;
        vLight = clamp(dot(normalize(normal), normalize(vec3(0.4, 0.9, 0.6))) * 0.5 + 0.55, 0.25, 1.0);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uBodyColor;
      uniform vec3 uTipColor;
      varying float vTip;
      varying float vLight;
      void main() {
        vec3 col = mix(uBodyColor, uTipColor, pow(vTip, 1.25));
        gl_FragColor = vec4(col * vLight, 1.0);
      }
    `,
    side: THREE.DoubleSide,
  });
}

function playBlip(audioCtx, pitch = 1) {
  if (!audioCtx || audioCtx.state !== 'running') return;
  try {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    const base = 320 * pitch;
    osc.frequency.setValueAtTime(base, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(base * 1.45, audioCtx.currentTime + 0.09);
    gain.gain.setValueAtTime(0.045, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.14);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.15);
  } catch {
    // ignore audio errors
  }
}

export function mountFuzzyCritterFooter(container, options = {}) {
  if (!container) return { destroy() {} };

  const {
    apkUrl = DEFAULT_APK_URL,
    wordmark = 'yoriko.',
    onGetStarted = () => {},
    onSignIn = () => {},
  } = options;

  const reducedMotion = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  container.className = 'fcf-root';
  container.innerHTML = `
    <div class="fcf-stage" aria-hidden="true">
      <div class="fcf-word" id="fcf-word">${wordmark}</div>
      <canvas class="fcf-canvas"></canvas>
    </div>

    <div class="fcf-content">
      <div class="fcf-grid">
        <div class="fcf-brand-col">
          <div class="fcf-brand-row">
            <span class="yoriko-logo yoriko-logo--horizontal">
              <svg width="24" height="24" viewBox="22 22 56 56" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" class="yoriko-mark">
                <path d="M 25 25 L 53.5 53.5 L 53.5 68 L 46.5 75 L 46.5 56.4 L 28.4 38.3 Z" fill="currentColor" />
                <path d="M 75 25 L 71.6 38.3 L 56.4 53.5 L 51.45 48.55 Z" fill="currentColor" />
                <circle cx="50" cy="32.5" r="7.5" fill="#D92B2B" />
              </svg>
              <span class="yoriko-wordmark yoriko-wordmark--horizontal">yoriko.</span>
            </span>
          </div>
          <p class="fcf-tagline">Calm clarity for your money. Built offline-first for web and Android.</p>
        </div>

        <div class="fcf-col">
          <h3 class="fcf-col-title">Product</h3>
          <ul class="fcf-links">
            <li><button type="button" class="fcf-link-btn" data-fcf-action="signup">Get Started</button></li>
            <li><button type="button" class="fcf-link-btn" data-fcf-action="signin">Sign in</button></li>
            <li><a class="fcf-link" href="${apkUrl}" download="yoriko.apk" rel="noopener noreferrer">Download Android APK</a></li>
          </ul>
        </div>

        <div class="fcf-col">
          <h3 class="fcf-col-title">Highlights</h3>
          <ul class="fcf-links fcf-highlights">
            <li>Offline-First Ledger</li>
            <li>Automatic Cloud Sync</li>
            <li>JSON / PDF / CSV Vault</li>
          </ul>
        </div>

        <div class="fcf-col fcf-founder-col">
          <h3 class="fcf-col-title">Founder</h3>
          <div class="fcf-social-row" role="group" aria-label="Founder social links">
            <a class="fcf-social-btn" data-net="telegram" href="https://t.me/mirsarfarazahmed" target="_blank" rel="noopener noreferrer" aria-label="Telegram">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21.9 4.6c.3-1.2-.8-2.2-1.9-1.7L2.9 9.7c-1.2.5-1.1 2.2.1 2.6l4.4 1.4 1.7 5.3c.3 1 1.6 1.3 2.4.5l2.5-2.5 4.4 3.2c.9.6 2.1.1 2.3-.9l1.2-14.7zm-4.1 3.7-7.7 7.1c-.2.2-.3.4-.3.7l-.2 2.4-1.2-3.9 9.4-6.3z"/></svg>
            </a>
            <a class="fcf-social-btn" data-net="instagram" href="https://instagram.com/mirsarfarazahmed.in" target="_blank" rel="noopener noreferrer" aria-label="Instagram">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/></svg>
            </a>
            <a class="fcf-social-btn" data-net="linkedin" href="https://www.linkedin.com/in/mirsarfarazahmed/" target="_blank" rel="noopener noreferrer" aria-label="LinkedIn">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6.9 8.5H3.5V20h3.4V8.5zM5.2 3.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM20.5 13.4c0-3.2-1.7-5.1-4.3-5.1-1.9 0-2.8 1-3.3 1.8V8.5H9.6V20h3.4v-6.1c0-1.6.3-3.1 2.3-3.1s1.9 1.8 1.9 3.2V20h3.4l-.1-6.6z"/></svg>
            </a>
            <a class="fcf-social-btn" data-net="github" href="https://github.com/Mir-Sarfaraz-Ahmed" target="_blank" rel="noopener noreferrer" aria-label="GitHub">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.18-3.37-1.18-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.61.07-.61 1 .07 1.53 1.03 1.53 1.03.9 1.52 2.34 1.08 2.91.83.09-.65.35-1.08.63-1.33-2.22-.25-4.55-1.11-4.55-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.64 0 0 .84-.27 2.75 1.02a9.5 9.5 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.37.2 2.39.1 2.64.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.68-4.57 4.93.36.31.68.92.68 1.85v2.75c0 .27.18.58.69.48A10 10 0 0 0 12 2z"/></svg>
            </a>
          </div>
        </div>
      </div>

      <div class="fcf-bottom">
        <span class="fcf-copy">© 2026 Yoriko · Crafted by Mir Sarfaraz Ahmed</span>
        <button type="button" class="fcf-drop-btn" data-fcf-action="drop">Drop them again</button>
      </div>
    </div>
  `;

  const stage = container.querySelector('.fcf-stage');
  const canvas = container.querySelector('.fcf-canvas');
  const wordEl = container.querySelector('#fcf-word');

  const onActionClick = (e) => {
    const btn = e.target.closest('[data-fcf-action]');
    if (!btn) return;
    const action = btn.dataset.fcfAction;
    if (action === 'signup') onGetStarted();
    else if (action === 'signin') onSignIn();
    else if (action === 'drop') dropAllCritters();
  };
  container.addEventListener('click', onActionClick);

  let audioCtx = null;
  const unlockAudio = () => {
    if (!audioCtx && typeof window.AudioContext === 'function') {
      try {
        audioCtx = new window.AudioContext();
      } catch {
        audioCtx = null;
      }
    }
    if (audioCtx?.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
  };

  let renderer = null;
  let scene = null;
  let camera = null;
  let rafId = 0;
  let resizeObserver = null;
  const critters = [];
  const geometriesToDispose = [];
  const materialsToDispose = [];

  const pointerNDC = new THREE.Vector2(0, 0);
  const pointerWorld = new THREE.Vector3(0, 0, 0);
  const raycaster = new THREE.Raycaster();
  const dragPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  let dragged = null;
  const dragOffset = new THREE.Vector3();
  const prevPointerWorld = new THREE.Vector3();
  const pointerVel = new THREE.Vector3();

  let worldHalfW = 7;
  let worldHalfH = 2.4;

  const dropAllCritters = () => {
    const spread = Math.min(worldHalfW * 1.45, 9.5);
    critters.forEach((c, i) => {
      const t = critters.length > 1 ? i / (critters.length - 1) - 0.5 : 0;
      c.pos.set(
        t * spread + (Math.random() - 0.5) * 0.4,
        worldHalfH + 1.4 + i * 0.55,
        (Math.random() - 0.5) * 0.25
      );
      c.vel.set((Math.random() - 0.5) * 1.2, -0.5, 0);
    });
  };

  const updateWordmarkCurve = () => {
    if (!wordEl || reducedMotion) return;
    const rect = container.getBoundingClientRect();
    const vh = window.innerHeight || 800;
    const progress = THREE.MathUtils.clamp((vh - rect.top) / (vh * 0.72), 0, 1);
    const tilt = (1 - progress) * 14;
    const scale = 0.9 + progress * 0.1;
    const ty = (1 - progress) * 28;
    wordEl.style.transform = `translate3d(0, ${ty.toFixed(1)}px, 0) perspective(900px) rotateX(${tilt.toFixed(2)}deg) scale(${scale.toFixed(3)})`;
    wordEl.style.opacity = (0.35 + progress * 0.65).toFixed(3);
  };

  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(38, 16 / 6, 0.1, 100);
    camera.position.set(0, 0.2, 8.8);

    const amb = new THREE.AmbientLight(0xffffff, 0.9);
    const dir = new THREE.DirectionalLight(0xffffff, 1.15);
    dir.position.set(3, 6, 7);
    scene.add(amb, dir);

    const eyeWhiteGeom = new THREE.SphereGeometry(0.145, 16, 16);
    const pupilGeom = new THREE.SphereGeometry(0.072, 12, 12);
    const eyeWhiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x111114 });
    geometriesToDispose.push(eyeWhiteGeom, pupilGeom);
    materialsToDispose.push(eyeWhiteMat, pupilMat);

    CRITTER_PALETTE.forEach((spec, idx) => {
      const group = new THREE.Group();
      const baseGeom = new RoundedBoxGeometry(spec.radius * 1.4, spec.radius * 1.32, spec.radius * 1.18, 4, spec.radius * 0.45);
      const bodyMat = new THREE.MeshStandardMaterial({
        color: spec.body,
        roughness: 0.85,
        metalness: 0.05,
      });
      const bodyMesh = new THREE.Mesh(baseGeom, bodyMat);
      bodyMesh.userData.critterIdx = idx;
      group.add(bodyMesh);

      const furGeom = createFurShellGeometry(baseGeom, reducedMotion ? 160 : 380, 0.2);
      const furMat = createFurMaterial(spec.body, spec.tip);
      const furMesh = new THREE.Mesh(furGeom, furMat);
      group.add(furMesh);

      const leftEye = new THREE.Group();
      leftEye.position.set(-0.2, 0.14, spec.radius * 0.56);
      const lw = new THREE.Mesh(eyeWhiteGeom, eyeWhiteMat);
      const lp = new THREE.Mesh(pupilGeom, pupilMat);
      lp.position.z = 0.095;
      leftEye.add(lw, lp);

      const rightEye = new THREE.Group();
      rightEye.position.set(0.2, 0.14, spec.radius * 0.56);
      const rw = new THREE.Mesh(eyeWhiteGeom, eyeWhiteMat);
      const rp = new THREE.Mesh(pupilGeom, pupilMat);
      rp.position.z = 0.095;
      rightEye.add(rw, rp);

      group.add(leftEye, rightEye);
      scene.add(group);

      geometriesToDispose.push(baseGeom, furGeom);
      materialsToDispose.push(bodyMat, furMat);

      critters.push({
        idx,
        group,
        hitMesh: bodyMesh,
        furMat,
        leftEye,
        rightEye,
        leftPupil: lp,
        rightPupil: rp,
        radius: spec.radius * 0.72,
        freq: spec.freq,
        pos: new THREE.Vector3(0, 0, 0),
        vel: new THREE.Vector3(0, 0, 0),
        blinkTimer: 1.5 + Math.random() * 3.5,
        blinkDur: 0,
      });
    });

    const syncSize = () => {
      const rect = stage.getBoundingClientRect();
      const w = Math.max(1, Math.floor(rect.width));
      const h = Math.max(1, Math.floor(rect.height));
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      const vH = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z;
      worldHalfH = vH / 2;
      worldHalfW = (vH * camera.aspect) / 2;
    };

    syncSize();
    dropAllCritters();

    if (typeof ResizeObserver === 'function') {
      resizeObserver = new ResizeObserver(syncSize);
      resizeObserver.observe(stage);
    }
    window.addEventListener('resize', syncSize, { passive: true });
    window.addEventListener('scroll', updateWordmarkCurve, { passive: true });
    updateWordmarkCurve();

    const updatePointer = (e) => {
      const rect = canvas.getBoundingClientRect();
      pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNDC, camera);
      prevPointerWorld.copy(pointerWorld);
      raycaster.ray.intersectPlane(dragPlane, pointerWorld);
      pointerVel.subVectors(pointerWorld, prevPointerWorld);
    };

    const onPointerDown = (e) => {
      unlockAudio();
      updatePointer(e);
      const hits = raycaster.intersectObjects(critters.map((c) => c.hitMesh), false);
      if (!hits.length) return;
      const idx = hits[0].object.userData.critterIdx;
      dragged = critters[idx];
      dragOffset.subVectors(dragged.pos, pointerWorld);
      dragged.vel.set(0, 0, 0);
      canvas.setPointerCapture?.(e.pointerId);
      playBlip(audioCtx, dragged.freq);
    };

    const onPointerMove = (e) => {
      updatePointer(e);
      if (dragged) {
        dragged.pos.addVectors(pointerWorld, dragOffset);
      }
    };

    const onPointerUp = (e) => {
      if (!dragged) return;
      if (pointerVel.lengthSq() < 0.002) {
        dragged.vel.y = 4.6;
        dragged.vel.x = (Math.random() - 0.5) * 1.4;
      } else {
        dragged.vel.copy(pointerVel).multiplyScalar(32).clampLength(0, 12);
      }
      dragged = null;
      canvas.releasePointerCapture?.(e.pointerId);
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);

    let lastTime = performance.now();
    const tick = (now) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.04, (now - lastTime) / 1000);
      lastTime = now;
      const elapsed = now * 0.001;
      const floorY = -worldHalfH + 0.1;

      for (let i = 0; i < critters.length; i++) {
        const c = critters[i];
        c.furMat.uniforms.uTime.value = elapsed;

        if (c !== dragged && !reducedMotion) {
          c.vel.y -= 12.5 * dt;
          c.pos.addScaledVector(c.vel, dt);

          if (c.pos.y - c.radius < floorY) {
            c.pos.y = floorY + c.radius;
            if (Math.abs(c.vel.y) > 0.8) {
              c.vel.y = -c.vel.y * 0.42;
            } else {
              c.vel.y = 0;
            }
            c.vel.x *= 0.88;
          }
          if (c.pos.x - c.radius < -worldHalfW) {
            c.pos.x = -worldHalfW + c.radius;
            c.vel.x = Math.abs(c.vel.x) * 0.55;
          } else if (c.pos.x + c.radius > worldHalfW) {
            c.pos.x = worldHalfW - c.radius;
            c.vel.x = -Math.abs(c.vel.x) * 0.55;
          }
        }

        // Gentle brush response near pointer
        const dx = pointerWorld.x - c.pos.x;
        const dy = pointerWorld.y - c.pos.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 1.6) {
          c.furMat.uniforms.uBrush.value.lerp(
            new THREE.Vector3(pointerVel.x * 2.2, pointerVel.y * 2.2, 0),
            0.25
          );
        } else {
          c.furMat.uniforms.uBrush.value.lerp(new THREE.Vector3(0, 0, 0), 0.08);
        }

        // Simple pairwise separation
        for (let j = i + 1; j < critters.length; j++) {
          const o = critters[j];
          const sx = o.pos.x - c.pos.x;
          const sy = o.pos.y - c.pos.y;
          const d = Math.hypot(sx, sy);
          const minD = c.radius + o.radius + 0.08;
          if (d > 0.0001 && d < minD) {
            const push = (minD - d) * 0.5;
            const nx = sx / d;
            const ny = sy / d;
            if (c !== dragged) {
              c.pos.x -= nx * push;
              c.pos.y -= ny * push;
            }
            if (o !== dragged) {
              o.pos.x += nx * push;
              o.pos.y += ny * push;
            }
          }
        }

        // Eye tracking + blink
        const lookX = THREE.MathUtils.clamp(dx * 0.035, -0.045, 0.045);
        const lookY = THREE.MathUtils.clamp(dy * 0.035, -0.045, 0.045);
        c.leftPupil.position.x = lookX;
        c.leftPupil.position.y = lookY;
        c.rightPupil.position.x = lookX;
        c.rightPupil.position.y = lookY;

        c.blinkTimer -= dt;
        if (c.blinkTimer <= 0) {
          c.blinkDur = 0.14;
          c.blinkTimer = 2.4 + Math.random() * 3.8;
        }
        if (c.blinkDur > 0) {
          c.blinkDur -= dt;
          c.leftEye.scale.y = 0.12;
          c.rightEye.scale.y = 0.12;
        } else {
          c.leftEye.scale.y = 1;
          c.rightEye.scale.y = 1;
        }

        c.group.position.copy(c.pos);
        c.group.rotation.z = THREE.MathUtils.clamp(-c.vel.x * 0.04, -0.25, 0.25);
      }

      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(tick);

    return {
      destroy() {
        cancelAnimationFrame(rafId);
        container.removeEventListener('click', onActionClick);
        window.removeEventListener('resize', syncSize);
        window.removeEventListener('scroll', updateWordmarkCurve);
        canvas.removeEventListener('pointerdown', onPointerDown);
        canvas.removeEventListener('pointermove', onPointerMove);
        canvas.removeEventListener('pointerup', onPointerUp);
        canvas.removeEventListener('pointercancel', onPointerUp);
        resizeObserver?.disconnect();
        geometriesToDispose.forEach((g) => g.dispose());
        materialsToDispose.forEach((m) => m.dispose());
        renderer?.dispose();
        if (audioCtx?.close) {
          audioCtx.close().catch(() => {});
        }
        container.innerHTML = '';
      },
    };
  } catch (err) {
    console.warn('Fuzzy Critter Footer WebGL fallback:', err);
    return {
      destroy() {
        container.removeEventListener('click', onActionClick);
        container.innerHTML = '';
      },
    };
  }
}
