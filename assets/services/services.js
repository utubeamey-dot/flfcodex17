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
  window.matchMedia('(max-width: 1024px)').matches ||
  window.matchMedia('(pointer: coarse)').matches;

/* --------------------------------------------------------------------------
   1. SMOOTH SCROLL (Lenis synced to GSAP ticker & ScrollTrigger — matches Home/About)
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

// Smooth anchor navigation across the page
document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
  anchor.addEventListener('click', (event) => {
    const id = anchor.getAttribute('href');
    if (!id || id === '#') return;
    const target = document.querySelector(id);
    if (!target) return;
    event.preventDefault();
    if (lenis) {
      lenis.scrollTo(target, { offset: -74, duration: 1.0 });
    } else {
      target.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' });
    }
  });
});

/* --------------------------------------------------------------------------
   2. SCROLL READING PROGRESS HAIRLINE
   -------------------------------------------------------------------------- */
const progressFill = document.getElementById('svc-progress-fill');
if (progressFill && !reducedMotion) {
  let ticking = false;
  const updateProgress = () => {
    ticking = false;
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const p = Math.max(0, Math.min(1, window.scrollY / maxScroll));
    progressFill.style.transform = `scaleX(${p})`;
  };
  window.addEventListener(
    'scroll',
    () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(updateProgress);
      }
    },
    { passive: true }
  );
  updateProgress();
}

/* --------------------------------------------------------------------------
   3. IDLE-DEFERRED THREE.JS AMBIENT EMBER LAYER (Hero)
   -------------------------------------------------------------------------- */
function initHeroEmbers() {
  const canvas = document.getElementById('svc-ambient-canvas');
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

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.2 : 1.7));
  const scene = new Scene();
  const camera = new PerspectiveCamera(45, 1, 0.1, 40);
  camera.position.z = 8;

  const count = isMobile ? 28 : 68;
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const scales = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 14;
    positions[i * 3 + 1] = (Math.random() - 0.5) * 8;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 4;
    seeds[i] = Math.random() * 10.0;
    scales[i] = 0.5 + Math.random() * 1.35;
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
        float cycle = fract((pos.y + 4.0) / 8.0 + uTime * (0.03 + aScale * 0.011) + aSeed * 0.1);
        pos.y = mix(-4.2, 4.2, cycle);
        pos.x += sin(uTime * 0.42 + aSeed * 3.1) * 0.4;
        pos.z += cos(uTime * 0.34 + aSeed * 2.2) * 0.22;

        float fadeIn = smoothstep(0.0, 0.16, cycle);
        float fadeOut = 1.0 - smoothstep(0.68, 1.0, cycle);
        float flicker = 0.72 + 0.28 * sin(uTime * 2.3 + aSeed * 6.28);
        vAlpha = fadeIn * fadeOut * flicker * 0.64;
        vHeat = clamp(0.35 + 0.65 * sin(aSeed + uTime * 0.68), 0.0, 1.0);

        vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
        gl_PointSize = (11.5 * aScale * uPixelRatio) * (1.0 / max(1.0, -mvPos.z));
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

if ('requestIdleCallback' in window) {
  window.requestIdleCallback(initHeroEmbers, { timeout: 900 });
} else {
  setTimeout(initHeroEmbers, 240);
}

/* --------------------------------------------------------------------------
   4. SCENE 02 — INTERACTIVE SERVICES OVERVIEW FILTER (Aligned to Work Categories)
   -------------------------------------------------------------------------- */
const filterButtons = Array.from(document.querySelectorAll('.svc-filter-btn'));
const serviceCards = Array.from(document.querySelectorAll('.svc-card'));
const filterCount = document.getElementById('svc-filter-count');

filterButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const category = btn.dataset.filter || 'all';
    filterButtons.forEach((b) => {
      const active = b === btn;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-pressed', active ? 'true' : 'false');
    });

    let visibleCount = 0;
    serviceCards.forEach((card) => {
      const match = category === 'all' || card.dataset.category === category;
      card.hidden = !match;
      if (match) visibleCount += 1;
    });

    if (filterCount) {
      filterCount.textContent =
        visibleCount === 1 ? 'Showing 1 service' : `Showing ${visibleCount} services`;
    }

    ScrollTrigger.refresh();
  });
});

/* --------------------------------------------------------------------------
   5. SCENE 04 — AI STUDIO BEFORE / AFTER COMPARISON SLIDER
   -------------------------------------------------------------------------- */
const hybridStage = document.getElementById('svc-hybrid-stage');
const hybridRange = document.getElementById('svc-hybrid-range');
const hybridModeBtns = Array.from(document.querySelectorAll('.svc-hybrid-mode-btn'));

function setHybridSplit(percent) {
  const clamped = Math.max(4, Math.min(96, Number(percent)));
  if (hybridStage) {
    hybridStage.style.setProperty('--split', `${clamped}%`);
  }
  if (hybridRange) {
    hybridRange.value = String(clamped);
    hybridRange.setAttribute('aria-valuenow', String(Math.round(clamped)));
  }
  hybridModeBtns.forEach((btn) => {
    const target = Number(btn.dataset.split);
    const active = Math.abs(target - clamped) <= 10;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
}

if (hybridRange) {
  hybridRange.addEventListener('input', () => {
    setHybridSplit(hybridRange.value);
  });
}

hybridModeBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    const target = Number(btn.dataset.split || 52);
    if (reducedMotion) {
      setHybridSplit(target);
      return;
    }
    const obj = { val: Number(hybridRange?.value || 52) };
    gsap.to(obj, {
      val: target,
      duration: 0.65,
      ease: 'power3.out',
      onUpdate: () => setHybridSplit(obj.val),
    });
  });
});

/* --------------------------------------------------------------------------
   6. SCENE 05 — OUR PROCESS (6-Step Pinned Scroll Timeline on Desktop)
   -------------------------------------------------------------------------- */
const processSection = document.getElementById('scene-process');
const processPin = document.getElementById('svc-process-pin');
const processSteps = Array.from(document.querySelectorAll('.svc-process-step'));
const processRailFill = document.getElementById('svc-process-rail-fill');
const processActiveNum = document.getElementById('svc-process-active-num');
const processActiveCaption = document.getElementById('svc-process-active-caption');

let processTrigger = null;

function setProcessStep(index, progressOverride) {
  const safeIdx = Math.max(0, Math.min(processSteps.length - 1, index));
  processSteps.forEach((step, i) => {
    step.classList.toggle('is-active', i === safeIdx);
    step.classList.toggle('is-past', i < safeIdx);
    const btn = step.querySelector('.svc-process-step-btn');
    if (btn) btn.setAttribute('aria-current', i === safeIdx ? 'step' : 'false');
  });

  if (processActiveNum) {
    processActiveNum.textContent = String(safeIdx + 1).padStart(2, '0');
  }
  if (processActiveCaption) {
    const activeStep = processSteps[safeIdx];
    processActiveCaption.textContent = activeStep?.dataset.caption || '';
  }
  if (processRailFill) {
    const fill =
      typeof progressOverride === 'number'
        ? Math.max(0.14, Math.min(1, progressOverride))
        : (safeIdx + 1) / Math.max(1, processSteps.length);
    processRailFill.style.transform = `scaleY(${fill})`;
  }
}

processSteps.forEach((step, idx) => {
  const btn = step.querySelector('.svc-process-step-btn');
  if (!btn) return;
  btn.addEventListener('click', () => {
    setProcessStep(idx);
    if (processTrigger) {
      const targetProgress =
        processSteps.length > 1 ? idx / (processSteps.length - 1) : 0;
      const targetY =
        processTrigger.start +
        targetProgress * (processTrigger.end - processTrigger.start);
      if (lenis) {
        lenis.scrollTo(targetY, { duration: 0.75 });
      } else {
        window.scrollTo({ top: targetY, behavior: reducedMotion ? 'auto' : 'smooth' });
      }
    }
  });
});

if (processSection && processPin && processSteps.length > 0) {
  setProcessStep(0, 0.16);

  if (!reducedMotion && !isMobile) {
    processTrigger = ScrollTrigger.create({
      trigger: processPin,
      start: 'top top+=72',
      end: '+=2400',
      pin: true,
      scrub: 0.4,
      anticipatePin: 1,
      onUpdate: (self) => {
        const idx = Math.min(
          processSteps.length - 1,
          Math.floor(self.progress * processSteps.length)
        );
        setProcessStep(idx, 0.14 + self.progress * 0.86);
      },
    });
  }
}

/* --------------------------------------------------------------------------
   7. SCENE 07 — ACCESSIBLE FAQ ACCORDION
   -------------------------------------------------------------------------- */
const faqTriggers = Array.from(document.querySelectorAll('.svc-faq-trigger'));
faqTriggers.forEach((trigger) => {
  trigger.addEventListener('click', () => {
    const expanded = trigger.getAttribute('aria-expanded') === 'true';
    const panelId = trigger.getAttribute('aria-controls');
    const panel = panelId ? document.getElementById(panelId) : null;

    // Close other items for clean single-focus reading
    faqTriggers.forEach((other) => {
      if (other !== trigger) {
        other.setAttribute('aria-expanded', 'false');
        const otherId = other.getAttribute('aria-controls');
        const otherPanel = otherId ? document.getElementById(otherId) : null;
        if (otherPanel) otherPanel.hidden = true;
      }
    });

    trigger.setAttribute('aria-expanded', expanded ? 'false' : 'true');
    if (panel) panel.hidden = expanded;

    ScrollTrigger.refresh();
  });
});

/* --------------------------------------------------------------------------
   8. PRE-SELECT SERVICE DISCIPLINE WHEN JUMPING TO ENQUIRY FORM
   -------------------------------------------------------------------------- */
const disciplineSelect = document.getElementById('svc-enquiry-discipline');
document.querySelectorAll('[data-prefill-service]').forEach((link) => {
  link.addEventListener('click', () => {
    const svc = link.getAttribute('data-prefill-service');
    if (disciplineSelect && svc) {
      disciplineSelect.value = svc;
    }
  });
});

/* --------------------------------------------------------------------------
   9. CINEMATIC GSAP SCROLL REVEALS & PARALLAX (Simplified on mobile / off on reduced motion)
   -------------------------------------------------------------------------- */
if (!reducedMotion) {
  // Subtle hero opening entrance
  const heroTitle = document.querySelector('.svc-hero-title');
  const heroLead = document.querySelector('.svc-hero-lead');
  const heroActions = document.querySelector('.svc-hero .svc-actions');
  const heroRail = document.querySelector('.svc-hero-rail');

  gsap.from([heroTitle, heroLead, heroActions, heroRail].filter(Boolean), {
    y: 26,
    opacity: 0,
    duration: 0.9,
    stagger: 0.1,
    ease: 'power3.out',
    clearProps: 'transform,opacity',
  });

  // Subtle parallax on hero plate (desktop only)
  if (!isMobile) {
    const heroImg = document.querySelector('.svc-hero-media img');
    if (heroImg) {
      gsap.to(heroImg, {
        yPercent: 10,
        ease: 'none',
        scrollTrigger: {
          trigger: '#scene-hero',
          start: 'top top',
          end: 'bottom top',
          scrub: true,
        },
      });
    }

    // Gentle parallax drift inside Deep-Dive visual plates
    document.querySelectorAll('.svc-deep-media img').forEach((img) => {
      gsap.fromTo(
        img,
        { yPercent: -4 },
        {
          yPercent: 4,
          ease: 'none',
          scrollTrigger: {
            trigger: img.closest('.svc-deep-row'),
            start: 'top bottom',
            end: 'bottom top',
            scrub: true,
          },
        }
      );
    });
  }

  // Editorial reveal blocks
  document.querySelectorAll('.svc-reveal').forEach((el) => {
    gsap.from(el, {
      y: isMobile ? 16 : 26,
      opacity: 0,
      duration: isMobile ? 0.55 : 0.78,
      ease: 'power3.out',
      clearProps: 'transform,opacity',
      scrollTrigger: {
        trigger: el,
        start: 'top 88%',
        once: true,
      },
    });
  });
}
