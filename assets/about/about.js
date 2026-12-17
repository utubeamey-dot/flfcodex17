import {
  Lenis,
  gsap,
  ScrollTrigger,
  WebGLRenderer,
  Scene,
  PerspectiveCamera,
  BufferGeometry,
  BufferAttribute,
  ShaderMaterial,
  Points,
  AdditiveBlending,
  Color,
} from '/assets/app/vendor.js';

gsap.registerPlugin(ScrollTrigger);

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const isMobile =
  window.matchMedia('(max-width: 960px)').matches ||
  window.matchMedia('(pointer: coarse)').matches;

/* --------------------------------------------------------------------------
   1. SMOOTH SCROLL (Lenis synced to GSAP ticker & ScrollTrigger — matches Home)
   -------------------------------------------------------------------------- */
let lenis = null;
if (!reducedMotion && !isMobile) {
  lenis = new Lenis({
    lerp: 0.14,
    smoothWheel: true,
    syncTouch: false,
    wheelMultiplier: 1,
  });

  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((time) => {
    lenis.raf(time * 1000);
  });
  gsap.ticker.lagSmoothing(0);
}

// Smooth internal anchor links via Lenis when active
document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
  anchor.addEventListener('click', (event) => {
    const id = anchor.getAttribute('href');
    if (!id || id === '#') return;
    const target = document.querySelector(id);
    if (!target) return;
    event.preventDefault();
    if (lenis) {
      lenis.scrollTo(target, { offset: -72, duration: 1.0 });
    } else {
      target.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' });
    }
  });
});

/* --------------------------------------------------------------------------
   2. READING PROGRESS BAR
   -------------------------------------------------------------------------- */
const progressFill = document.getElementById('about-progress-fill');
if (progressFill) {
  let progressTick = false;
  const updateProgress = () => {
    progressTick = false;
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const p = Math.max(0, Math.min(1, window.scrollY / maxScroll));
    progressFill.style.transform = `scaleX(${p})`;
  };
  window.addEventListener(
    'scroll',
    () => {
      if (!progressTick) {
        progressTick = true;
        requestAnimationFrame(updateProgress);
      }
    },
    { passive: true }
  );
  updateProgress();
}

/* --------------------------------------------------------------------------
   3. LAZY-INITIALIZED THREE.JS AMBIENT EMBER & FOG LAYER (Hero)
   -------------------------------------------------------------------------- */
function initHeroEmbers() {
  const canvas = document.getElementById('about-ambient-canvas');
  const hero = document.getElementById('scene-hero');
  if (!canvas || !hero || reducedMotion || !window.WebGL2RenderingContext) return;

  let renderer;
  try {
    renderer = new WebGLRenderer({
      canvas,
      alpha: true,
      antialias: false,
      powerPreference: 'low-power',
    });
  } catch {
    return;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.25 : 1.75));
  const scene = new Scene();
  const camera = new PerspectiveCamera(45, 1, 0.1, 40);
  camera.position.z = 8;

  const count = isMobile ? 32 : 76;
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const scales = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 14;
    positions[i * 3 + 1] = (Math.random() - 0.5) * 8;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 4;
    seeds[i] = Math.random() * 10.0;
    scales[i] = 0.5 + Math.random() * 1.4;
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('aSeed', new BufferAttribute(seeds, 1));
  geometry.setAttribute('aScale', new BufferAttribute(scales, 1));

  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: renderer.getPixelRatio() },
      uColorHot: { value: new Color('#ffd48a') },
      uColorEmber: { value: new Color('#ff7518') },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uPixelRatio;
      attribute float aSeed;
      attribute float aScale;
      varying float vAlpha;
      varying float vHeat;

      void main() {
        vec3 pos = position;
        float cycle = fract((pos.y + 4.0) / 8.0 + uTime * (0.032 + aScale * 0.012) + aSeed * 0.1);
        pos.y = mix(-4.2, 4.2, cycle);
        pos.x += sin(uTime * 0.45 + aSeed * 3.1) * 0.42;
        pos.z += cos(uTime * 0.35 + aSeed * 2.2) * 0.25;

        float fadeIn = smoothstep(0.0, 0.16, cycle);
        float fadeOut = 1.0 - smoothstep(0.68, 1.0, cycle);
        float flicker = 0.72 + 0.28 * sin(uTime * 2.4 + aSeed * 6.28);
        vAlpha = fadeIn * fadeOut * flicker * 0.68;
        vHeat = clamp(0.35 + 0.65 * sin(aSeed + uTime * 0.7), 0.0, 1.0);

        vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
        gl_PointSize = (12.0 * aScale * uPixelRatio) * (1.0 / max(1.0, -mvPos.z));
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColorHot;
      uniform vec3 uColorEmber;
      varying float vAlpha;
      varying float vHeat;

      void main() {
        float dist = length(gl_PointCoord - vec2(0.5));
        if (dist > 0.5) discard;
        float glow = smoothstep(0.5, 0.04, dist);
        vec3 col = mix(uColorEmber, uColorHot, pow(glow, 1.8) * vHeat);
        gl_FragColor = vec4(col, glow * vAlpha);
      }
    `,
  });

  const points = new Points(geometry, material);
  scene.add(points);

  const resize = () => {
    const rect = hero.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  resize();
  window.addEventListener('resize', resize, { passive: true });

  let visible = true;
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(
      (entries) => {
        visible = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.02 }
    );
    io.observe(hero);
  }

  let rafId = 0;
  const start = performance.now();
  const loop = (now) => {
    rafId = requestAnimationFrame(loop);
    if (!visible || document.hidden) return;
    material.uniforms.uTime.value = (now - start) * 0.001;
    renderer.render(scene, camera);
  };
  rafId = requestAnimationFrame(loop);

  window.addEventListener(
    'pagehide',
    () => {
      cancelAnimationFrame(rafId);
      geometry.dispose();
      material.dispose();
      renderer.dispose();
    },
    { once: true }
  );
}

// Defer WebGL ambient canvas until idle so LCP hero image decodes first
if ('requestIdleCallback' in window) {
  window.requestIdleCallback(initHeroEmbers, { timeout: 900 });
} else {
  setTimeout(initHeroEmbers, 240);
}

/* --------------------------------------------------------------------------
   4. SCENE 03 — INTERACTIVE CORE VALUE CARDS
   -------------------------------------------------------------------------- */
const valueCards = Array.from(document.querySelectorAll('.value-card'));
valueCards.forEach((card) => {
  card.addEventListener('click', () => {
    const already = card.classList.contains('is-selected');
    valueCards.forEach((c) => {
      c.classList.remove('is-selected');
      c.setAttribute('aria-pressed', 'false');
    });
    if (!already) {
      card.classList.add('is-selected');
      card.setAttribute('aria-pressed', 'true');
    }
  });
});

/* --------------------------------------------------------------------------
   5. SCENE 04 — WHERE FILMMAKING MEETS AI (Interactive Before/After Slider)
   -------------------------------------------------------------------------- */
const hybridStage = document.getElementById('hybrid-stage');
const hybridRange = document.getElementById('hybrid-range');
const modeButtons = Array.from(document.querySelectorAll('.hybrid-mode-btn'));

function setHybridSplit(percent) {
  const clamped = Math.max(4, Math.min(96, Number(percent)));
  if (hybridStage) {
    hybridStage.style.setProperty('--split', `${clamped}%`);
  }
  if (hybridRange && Number(hybridRange.value) !== clamped) {
    hybridRange.value = String(clamped);
  }
  modeButtons.forEach((btn) => {
    const target = Number(btn.dataset.split);
    const active = Math.abs(target - clamped) <= 10;
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
}

if (hybridRange) {
  hybridRange.addEventListener('input', (e) => {
    setHybridSplit(e.target.value);
  });
  setHybridSplit(50);
}

modeButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const target = Number(btn.dataset.split || 50);
    if (reducedMotion) {
      setHybridSplit(target);
      return;
    }
    const obj = { val: Number(hybridRange?.value || 50) };
    gsap.to(obj, {
      val: target,
      duration: 0.55,
      ease: 'power3.out',
      onUpdate: () => setHybridSplit(Math.round(obj.val)),
    });
  });
});

/* --------------------------------------------------------------------------
   6. SCENE 05 — HOW WE WORK (Pinned Scroll Timeline + Interactive Step Nav)
   -------------------------------------------------------------------------- */
const processSteps = Array.from(document.querySelectorAll('.process-step'));
const processBtns = Array.from(document.querySelectorAll('.process-step-btn'));
const processFill = document.getElementById('process-meter-fill');
const processActiveLabel = document.getElementById('process-active-label');

function setActiveStep(index) {
  const safe = Math.max(0, Math.min(processSteps.length - 1, index));
  processSteps.forEach((step, i) => {
    step.classList.toggle('is-active', i === safe);
  });
  processBtns.forEach((btn, i) => {
    btn.classList.toggle('is-active', i === safe);
    btn.setAttribute('aria-current', i === safe ? 'step' : 'false');
  });
  if (processFill) {
    const ratio = (safe + 1) / Math.max(1, processSteps.length);
    processFill.style.transform = `scaleX(${ratio})`;
  }
  if (processActiveLabel) {
    processActiveLabel.textContent = `0${safe + 1} / 0${processSteps.length}`;
  }
}

setActiveStep(0);

let processTrigger = null;

function jumpToProcessStep(i) {
  setActiveStep(i);
  if (processTrigger && !reducedMotion) {
    const ratio = (i + 0.35) / Math.max(1, processSteps.length);
    const targetY = processTrigger.start + ratio * (processTrigger.end - processTrigger.start);
    if (lenis) {
      lenis.scrollTo(targetY, { duration: 0.65 });
    } else {
      window.scrollTo({ top: targetY, behavior: 'smooth' });
    }
    return;
  }
  const stepEl = processSteps[i];
  if (stepEl && (isMobile || reducedMotion)) {
    stepEl.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' });
  }
}

processBtns.forEach((btn, i) => {
  btn.addEventListener('click', () => jumpToProcessStep(i));
});

processSteps.forEach((step, i) => {
  step.addEventListener('click', () => jumpToProcessStep(i));
});

/* --------------------------------------------------------------------------
   7. GSAP SCROLLTRIGGER CHOREOGRAPHY (Respects reduced motion & mobile)
   -------------------------------------------------------------------------- */
if (!reducedMotion) {
  // Hero subtle parallax zoom on desktop
  const heroImg = document.querySelector('.about-hero-media img');
  if (heroImg && !isMobile) {
    gsap.to(heroImg, {
      yPercent: 10,
      scale: 1.09,
      ease: 'none',
      scrollTrigger: {
        trigger: '#scene-hero',
        start: 'top top',
        end: 'bottom top',
        scrub: true,
      },
    });
  }

  // Editorial scroll-triggered reveals
  document.querySelectorAll('[data-reveal]').forEach((el) => {
    gsap.from(el, {
      y: isMobile ? 16 : 28,
      opacity: 0,
      duration: isMobile ? 0.55 : 0.85,
      ease: 'power3.out',
      clearProps: 'transform,opacity',
      scrollTrigger: {
        trigger: el,
        start: 'top 86%',
        once: true,
      },
    });
  });

  // Staggered cards (values, selected work, team teaser)
  document.querySelectorAll('[data-stagger-group]').forEach((group) => {
    const items = group.querySelectorAll('[data-stagger-item]');
    if (!items.length) return;
    gsap.from(items, {
      y: isMobile ? 14 : 24,
      opacity: 0,
      duration: isMobile ? 0.5 : 0.72,
      stagger: 0.08,
      ease: 'power3.out',
      clearProps: 'transform,opacity',
      scrollTrigger: {
        trigger: group,
        start: 'top 84%',
        once: true,
      },
    });
  });

  // Scene 04 subtle scroll-driven wipe preview on desktop (until user interacts)
  let userDraggedHybrid = false;
  if (hybridRange) {
    hybridRange.addEventListener('pointerdown', () => {
      userDraggedHybrid = true;
    });
    modeButtons.forEach((b) =>
      b.addEventListener('click', () => {
        userDraggedHybrid = true;
      })
    );
  }
  if (hybridStage && !isMobile) {
    ScrollTrigger.create({
      trigger: hybridStage,
      start: 'top 78%',
      end: 'bottom 28%',
      scrub: true,
      onUpdate: (self) => {
        if (userDraggedHybrid) return;
        // Smoothly glide from 64% (more live craft) to 36% (more AI reveal)
        const val = Math.round(64 - self.progress * 28);
        setHybridSplit(val);
      },
    });
  }

  // Scene 05 Pinned Scroll Timeline (desktop only; mobile uses clean vertical flow)
  const mm = gsap.matchMedia();
  mm.add('(min-width: 1025px)', () => {
    const pinWrap = document.getElementById('process-pin-wrap');
    if (!pinWrap || !processSteps.length) return;

    processTrigger = ScrollTrigger.create({
      trigger: pinWrap,
      start: 'top top+=72',
      end: () => `+=${processSteps.length * 360}`,
      pin: true,
      scrub: 0.4,
      anticipatePin: 1,
      onUpdate: (self) => {
        const idx = Math.min(
          processSteps.length - 1,
          Math.floor(self.progress * processSteps.length)
        );
        setActiveStep(idx);
        if (processFill) {
          const scaled = 0.08 + self.progress * 0.92;
          processFill.style.transform = `scaleX(${Math.min(1, scaled)})`;
        }
      },
    });

    return () => {
      processTrigger = null;
    };
  });

  // Scene 06 Animated Counters (real PDF numbers only)
  const counters = document.querySelectorAll('[data-counter]');
  counters.forEach((el) => {
    const target = Number(el.dataset.counter || 0);
    const suffix = el.dataset.suffix || '';
    const state = { val: 0 };
    ScrollTrigger.create({
      trigger: el,
      start: 'top 86%',
      once: true,
      onEnter: () => {
        gsap.to(state, {
          val: target,
          duration: 1.35,
          ease: 'power2.out',
          onUpdate: () => {
            el.textContent = `${Math.round(state.val)}${suffix}`;
          },
        });
      },
    });
  });
}
