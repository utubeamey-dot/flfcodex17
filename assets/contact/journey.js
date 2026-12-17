import { createMessengerAnimator } from "./messenger-player.js?v=32";

const cfg = { email: "info@firelightfilms.com", whatsapp: "919867446301" },
  $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)];
const chapters = [
  {
    id: "pigeon",
    num: "01",
    role: "THE COMMUNICATOR",
    place: "THE LANTERN VILLAGE",
    heading: "Say a quick <em>hello.</em>",
    desc: "A question, an availability check, or just the beginning of a conversation. The Pigeon carries the little things that can turn into something big.",
    tags: ["General enquiries", "Availability", "WhatsApp"],
    primary: "Message on WhatsApp",
    secondary: "General enquiry",
    action: "whatsapp",
    next: "owl",
  },
  {
    id: "owl",
    num: "02",
    role: "THE THINKER",
    place: "THE WOODLAND LIBRARY",
    heading: "Ideas deserve<br>to be <em>heard.</em>",
    desc: "A half-written script, a treatment, a creative spark. The Owl is here for the stories that need a thoughtful conversation.",
    tags: ["Scripts & treatments", "Creative collaboration", "Concepts"],
    primary: "Discuss an idea",
    secondary: "Share a script",
    action: "owl",
    second: "script",
    next: "eagle",
  },
  {
    id: "eagle",
    num: "03",
    role: "THE EXECUTOR",
    place: "THE HIGH MOUNTAINS",
    heading: "Give your project<br><em>wings.</em>",
    desc: "Already working on a film with us? Share project details, production schedules, feedback and files. The Eagle keeps everything moving.",
    tags: ["Production coordination", "Assets & files", "Schedules"],
    primary: "Share project details",
    secondary: "Send files",
    action: "eagle",
    second: "files",
    next: "dragon",
  },
  {
    id: "dragon",
    num: "04",
    role: "THE EXTRAORDINARY",
    place: "THE EMBER CITADEL",
    heading: "Go beyond the<br><em>ordinary.</em>",
    desc: "From ambitious brand films and campaigns to AI-powered cinema. The Dragon is for the big production brief, the bold idea and everything that has never been done before.",
    tags: ["New productions", "Campaigns", "AI filmmaking"],
    primary: "Start a big project",
    secondary: "Request a call",
    action: "dragon",
    second: "call",
    next: "direct",
  },
];
const animatedMessengers = {
  pigeon: "/assets/contact/pigeon.webp?v=19",
  owl: "/assets/contact/owl.webp?v=19",
  eagle: "/assets/contact/eagle.webp?v=19",
  dragon: "/assets/contact/dragon.webp?v=19",
};
$("#chapters").innerHTML = chapters
  .map(
    (c) =>
      `<section class="chapter ${c.id}" id="${c.id}" data-scene="${c.id}" aria-labelledby="title-${c.id}">
<div class="world" aria-hidden="true">
<div class="layer background" style="--image:var(--a-${c.id}-world)">
</div>
${
  c.id === "dragon"
    ? `<video class="layer ambient-video" src="/assets/contact/videos/t4-flare.mp4" poster="/assets/contact/videos/t4-flare-poster.webp" muted loop playsinline preload="metadata"></video>`
    : ""
}
<div class="layer character bird-${c.id}">
<img class="${animatedMessengers[c.id] ? "chroma-still" : ""}" src="/assets/contact/${c.id}.webp?v=19" alt="" >
${
  animatedMessengers[c.id]
    ? `<canvas class="chroma-canvas bird-${c.id}" width="2160" height="2160"></canvas>`
    : ""
}
</div>
<div class="layer mist">
</div>
<div class="shade">
</div>
<div class="layer foreground" style="--image:var(--a-${c.id}-fg)">
</div>
<canvas class="particles">
</canvas>
</div>
<div class="chapter-content">
<span class="eyebrow">
<span class="line">
</span> ${c.num} · THE ${c.id.toUpperCase()} · ${c.role}</span>
<h2 id="title-${c.id}">${c.heading}</h2>
<p class="desc">${c.desc}</p>
<div class="details">${c.tags.map((t) => `<span>${t}</span>`).join("")}</div>
<div class="actions">
<button class="button primary" data-form="${c.action}">${c.primary} <span>↗</span>
</button>
<button class="button outline" data-form="${c.second || c.id}">${c.secondary} <span>↗</span>
</button>
</div>
</div>
<a class="chapter-next" href="#${c.next}">Continue the journey ↓</a>
<span class="chapter-count">${c.place} / ${c.num}</span>
</section>`,
  )
  .join("");
const reduced = matchMedia("(prefers-reduced-motion: reduce)"),
  mobile = matchMedia("(max-width:760px)");
const scenes = $$("[data-scene]");
const effects = scenes
  .filter((s) => s.querySelector("canvas.particles"))
  .map((s, i) => ({
    s,
    canvas: s.querySelector("canvas.particles"),
    ctx: s.querySelector("canvas.particles").getContext("2d"),
    x: 0,
    y: 0,
    particles: Array.from({ length: i === 4 ? 42 : 27 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 0.7 + Math.random() * 2.1,
      v: 0.015 + Math.random() * 0.05,
      phase: Math.random() * Math.PI * 2,
    })),
  }));
function makeParticleSprite(cold) {
  const sp = document.createElement("canvas");
  sp.width = 36;
  sp.height = 36;
  const sc = sp.getContext("2d");
  const g = sc.createRadialGradient(18, 18, 0, 18, 18, 18);
  if (cold) {
    g.addColorStop(0, "rgba(240, 250, 255, 0.95)");
    g.addColorStop(0.28, "rgba(217, 237, 245, 0.55)");
    g.addColorStop(1, "rgba(217, 237, 245, 0)");
  } else {
    g.addColorStop(0, "rgba(255, 234, 182, 0.95)");
    g.addColorStop(0.28, "rgba(255, 166, 75, 0.58)");
    g.addColorStop(1, "rgba(255, 140, 40, 0)");
  }
  sc.fillStyle = g;
  sc.fillRect(0, 0, 36, 36);
  return sp;
}
const warmParticleSprite = makeParticleSprite(false);
const coldParticleSprite = makeParticleSprite(true);

function drawParticles(e, w, h, t, dt) {
  const dpr = Math.min(devicePixelRatio || 1, 1.5);
  if (e.x !== w || e.y !== h) {
    e.x = w;
    e.y = h;
    e.canvas.width = w * dpr;
    e.canvas.height = h * dpr;
    e.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  const c = e.ctx;
  c.clearRect(0, 0, w, h);
  const cold = e.s.dataset.scene === "eagle";
  const sprite = cold ? coldParticleSprite : warmParticleSprite;
  for (const p of e.particles) {
    p.y -= p.v * dt * (cold ? 0.35 : 1);
    p.x += Math.sin(t * 0.00055 + p.phase) * dt * 0.018;
    if (p.y < -0.03) {
      p.y = 1.03;
      p.x = Math.random();
    }
    if (p.x > 1.03) p.x = -0.03;
    if (p.x < -0.03) p.x = 1.03;
    const a =
      (0.25 + 0.65 * (0.5 + 0.5 * Math.sin(t * 0.0015 + p.phase))) *
      (cold ? 0.55 : 0.92);
    const x = p.x * w,
      y = p.y * h;
    const rad = p.r * (cold ? 2.8 : 3.6);
    c.globalAlpha = a;
    c.drawImage(sprite, x - rad, y - rad, rad * 2, rad * 2);
  }
  c.globalAlpha = 1;
}
// The scene markers keep native links, history and reverse scrolling in sync.
// One sticky viewport holds the artwork. Only the two sides of a cut are painted.
const sequence = document.createElement("div");
sequence.className = "sequence";
const stage = document.createElement("div");
stage.className = "contact-stage";
$("#welcome").before(sequence);
sequence.append(stage);
const chooser = $("#messengers");
const shots = [$("#welcome"), chooser, ...$$("#chapters .chapter")].map(
  (s, i) => {
    const id = s.id;
    const marker = document.createElement("div");
    marker.className = "camera-stop";
    sequence.append(marker);
    stage.append(s);
    // A chapter is clipped during a wipe. Its messenger must never inherit
    // that clip, the backdrop shading, or the foreground scenery's stacking order.
    const animal = s.querySelector(".character");
    const plane = animal && document.createElement("div");
    if (plane) {
      plane.className = "animal-plane";
      plane.setAttribute("aria-hidden", "true");
      stage.append(plane);
    }
    return {
      s,
      animal,
      plane,
      id,
      marker,
      world: s.querySelector(".world"),
      ambientVideo: s.querySelector(".ambient-video"),
      chroma:
        animatedMessengers[id] && s.querySelector(".chroma-canvas")
          ? createMessengerAnimator({
              species: id,
              imgSrc: animatedMessengers[id],
              canvas: s.querySelector(".chroma-canvas"),
              stillImg: s.querySelector(".chroma-still"),
            })
          : null,
      lastFlightT: 0,
      fx: effects.find((e) => e.s === s),
    };
  },
);

// Drifting feather wake shed by the flapping Pigeon, Owl, and Eagle during their takeoff flights.
const featherCanvas = document.createElement("canvas");
featherCanvas.className = "feather-wake";
featherCanvas.setAttribute("aria-hidden", "true");
stage.append(featherCanvas);
const featherCtx = featherCanvas.getContext("2d");
const feathers = [];
let lastFeatherSpawn = 0;
let featherCanvasDirty = false;

function spawnFeathers(originX, originY, count = 2, species = "pigeon") {
  if (still || !featherCtx) return;
  for (let k = 0; k < count; k++) {
    if (feathers.length > 44) feathers.shift();
    feathers.push({
      x: originX + (Math.random() - 0.5) * 90,
      y: originY + (Math.random() - 0.5) * 70,
      vx: -28 - Math.random() * 55,
      vy: 14 + Math.random() * 34,
      size:
        (species === "eagle" ? 11 : species === "owl" ? 9 : 7) +
        Math.random() * 11,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 2.4,
      swayPhase: Math.random() * Math.PI * 2,
      swaySpeed: 2.0 + Math.random() * 2.0,
      life: 0,
      maxLife: 2.3 + Math.random() * 2.0,
      species,
      warm: Math.random() > 0.35,
    });
  }
}

function drawFeathers(dt, now) {
  if (!featherCtx || still) return false;
  const dpr = Math.min(devicePixelRatio || 1, 1.5);
  const cw = Math.max(1, Math.round((width || innerWidth) * dpr));
  const ch = Math.max(1, Math.round((height || innerHeight) * dpr));
  if (featherCanvas.width !== cw || featherCanvas.height !== ch) {
    featherCanvas.width = cw;
    featherCanvas.height = ch;
    featherCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    featherCanvasDirty = true;
  }
  if (!feathers.length) {
    if (featherCanvasDirty) {
      featherCtx.clearRect(0, 0, width || innerWidth, height || innerHeight);
      featherCanvasDirty = false;
    }
    return false;
  }
  featherCtx.clearRect(0, 0, width || innerWidth, height || innerHeight);
  featherCanvasDirty = true;
  for (let idx = feathers.length - 1; idx >= 0; idx--) {
    const f = feathers[idx];
    f.life += dt;
    if (f.life >= f.maxLife) {
      feathers.splice(idx, 1);
      continue;
    }
    const p = f.life / f.maxLife;
    const sway = Math.sin(now * 0.001 * f.swaySpeed + f.swayPhase) * 26;
    f.x += (f.vx * (1 - p * 0.55) + sway) * dt;
    f.y += f.vy * (0.75 + p * 0.5) * dt;
    f.rot += f.vrot * dt;

    const alpha = Math.min(1, p * 5) * (1 - smooth((p - 0.55) / 0.45)) * 0.88;
    featherCtx.save();
    featherCtx.translate(f.x, f.y);
    featherCtx.rotate(f.rot);
    featherCtx.globalAlpha = alpha;
    // Graceful curved bird feather silhouette shaded to match Pigeon, Owl, or Eagle plumage
    const grad = featherCtx.createLinearGradient(-f.size, 0, f.size, 0);
    if (f.species === "eagle") {
      if (f.warm) {
        grad.addColorStop(0, "rgba(218, 152, 86, 0.96)");
        grad.addColorStop(0.52, "rgba(138, 76, 36, 0.94)");
        grad.addColorStop(1, "rgba(74, 42, 22, 0.78)");
      } else {
        grad.addColorStop(0, "rgba(255, 248, 236, 0.96)");
        grad.addColorStop(0.55, "rgba(232, 214, 188, 0.9)");
        grad.addColorStop(1, "rgba(168, 128, 92, 0.58)");
      }
    } else if (f.species === "owl") {
      if (f.warm) {
        grad.addColorStop(0, "rgba(236, 178, 108, 0.96)");
        grad.addColorStop(0.5, "rgba(198, 134, 72, 0.92)");
        grad.addColorStop(1, "rgba(118, 72, 38, 0.72)");
      } else {
        grad.addColorStop(0, "rgba(252, 238, 214, 0.94)");
        grad.addColorStop(0.6, "rgba(218, 174, 118, 0.86)");
        grad.addColorStop(1, "rgba(148, 98, 56, 0.58)");
      }
    } else if (f.warm) {
      grad.addColorStop(0, "rgba(255, 224, 168, 0.95)");
      grad.addColorStop(0.55, "rgba(255, 245, 228, 0.92)");
      grad.addColorStop(1, "rgba(218, 174, 118, 0.55)");
    } else {
      grad.addColorStop(0, "rgba(244, 240, 234, 0.9)");
      grad.addColorStop(1, "rgba(180, 190, 204, 0.48)");
    }
    featherCtx.fillStyle = grad;
    featherCtx.beginPath();
    featherCtx.moveTo(-f.size, 0);
    featherCtx.quadraticCurveTo(0, -f.size * 0.42, f.size, -f.size * 0.06);
    featherCtx.quadraticCurveTo(0, f.size * 0.34, -f.size, 0);
    featherCtx.fill();
    // Subtle central feather quill
    featherCtx.strokeStyle = "rgba(255, 238, 200, 0.45)";
    featherCtx.lineWidth = 0.7;
    featherCtx.beginPath();
    featherCtx.moveTo(-f.size * 0.9, 0);
    featherCtx.lineTo(f.size * 0.85, -f.size * 0.04);
    featherCtx.stroke();
    featherCtx.restore();
  }
  return feathers.length > 0;
}

const atmosphereBridge = document.createElement("div");
atmosphereBridge.className = "atmosphere-bridge";
atmosphereBridge.setAttribute("aria-hidden", "true");
stage.append(atmosphereBridge);

const wipes = document.createElement("div");
wipes.className = "crossing";
wipes.setAttribute("aria-hidden", "true");
wipes.innerHTML =
  '<div class="trunk"></div><div class="alpine"></div><div class="ridge"></div>';
stage.append(wipes);
const [trunk, alpine, ridge] = wipes.children;
const links = $$(".rail a");
const clamp = (v, min = 0, max = 1) => Math.max(min, Math.min(max, v));
const smooth = (v) => clamp(v) ** 2 * (3 - 2 * clamp(v));
const mix = (a, b, t) => a + (b - a) * t;
const searchParams = new URLSearchParams(location.search);
const forcedStill = searchParams.get("reducedMotion") === "1";
const initialProgressParam = searchParams.get("p");
const instantMode = searchParams.get("screenshot") === "1";
let appliedInitialProgress = false;
let still,
  frame = 0,
  last = 0,
  active = "",
  dirty = true,
  measure = true,
  visible = [],
  height,
  width;
let tx = 0,
  ty = 0,
  x = 0,
  y = 0;
let wheelActive = false,
  scrollTargetY = 0,
  scrollSmoothY = 0,
  lastKnownY = 0,
  writingScroll = false,
  anchorAnim = null;

// Measure the untransformed object-fit boxes once per layout, never per frame.
function box(img) {
  let left = 0,
    top = 0;
  for (let el = img; el && el !== stage; el = el.offsetParent) {
    left += el.offsetLeft;
    top += el.offsetTop;
  }
  const w = img.offsetWidth,
    h = img.offsetHeight;
  const ratio = img.naturalWidth / img.naturalHeight || 1;
  return { x: left + w / 2, y: top + h / 2, w: Math.min(w, h * ratio) };
}
const cast = $$(".hero-cast img").map((img) => {
  const copy = img.cloneNode();
  copy.className = "flying";
  copy.alt = "";
  stage.append(copy);
  const target = chooser.querySelector(
    'img[src="' + img.getAttribute("src") + '"]',
  );
  return { img, copy, target, isPigeon: img.classList.contains("pigeon") };
});
function layout() {
  measure = false;
  still = reduced.matches || forcedStill;
  sequence.classList.toggle("cinema", !still);
  for (const shot of shots) {
    const { s, marker, id } = shot;
    if (shot.animal) {
      const parent = still ? shot.world : shot.plane;
      if (shot.animal.parentElement !== parent) parent.append(shot.animal);
    }
    if ((still ? s : marker).id !== id) {
      s.removeAttribute("id");
      marker.removeAttribute("id");
      (still ? s : marker).id = id;
    }
    s.style.removeProperty("clip-path");
    s.style.removeProperty("mask-image");
    s.style.removeProperty("-webkit-mask-image");
    s.style.removeProperty("visibility");
    s.style.removeProperty("opacity");
    s.style.removeProperty("translate");
    s.style.removeProperty("z-index");
    s.inert = false;
  }
  height = still ? innerHeight : stage.clientHeight;
  width = stage.clientWidth;
  for (const [idx, shot] of shots.entries()) {
    shot.h = shot.s.offsetHeight;
    if (shot.plane) shot.plane.style.height = shot.h + "px";
    shot.overflow = Math.max(0, shot.h - height);
    const isSceneCut = idx >= 2 && idx <= 4;
    shot.run =
      height *
      (isSceneCut
        ? mobile.matches
          ? 0.66
          : 0.80
        : mobile.matches
          ? 0.50
          : 0.58);
    shot.pause =
      height *
      (shot === shots[0]
        ? mobile.matches
          ? 0.025
          : 0.03
        : mobile.matches
          ? 0.12
          : 0.15);
    shot.marker.style.height =
      shot.overflow +
      shot.pause +
      (shot === shots.at(-1) ? height : shot.run) +
      "px";
  }
  if (still) {
    atmosphereBridge.style.visibility = "hidden";
    atmosphereBridge.style.opacity = "0";
    for (const { s, world, ambientVideo, chroma } of shots) {
      s.style.removeProperty("--copy");
      s.style.removeProperty("--lift");
      if (world) {
        world.style.removeProperty("--fg-x");
      }
      if (ambientVideo) ambientVideo.pause();
      if (chroma) chroma.resetToStill();
    }
  }
  if (!still)
    for (const bird of cast) {
      bird.origin = box(bird.img);
      bird.copy.style.width = bird.origin.w + "px";
      bird.middle = box(bird.target);
      bird.end = bird.isPigeon
        ? box(shots[2].animal.querySelector("img"))
        : null;
    }
}

// The opening group uses stills. From the chooser onward, move the live
// pigeon along the same arc so its wingbeat continues into the chapter.
function fly(index, t) {
  stage.classList.toggle("regroup", index === 0);
  stage.classList.toggle("follow", index === 1);
  let pigeonFlight = null;
  for (const bird of cast) {
    const { copy, origin, middle, end, isPigeon } = bird;
    copy.hidden = index !== 0;
    if (copy.hidden && !(index === 1 && isPigeon)) continue;
    const from = index === 0 ? origin : middle,
      to = index === 0 ? middle : end;
    const p = smooth(t);
    const cx = mix(from.x, to.x, p);
    const cy =
      mix(from.y - shots[index].overflow, to.y, p) -
      Math.sin(Math.PI * p) * height * (isPigeon ? 0.09 : 0.045);
    const size = mix(from.w, to.w, p);
    const tilt = Math.sin(p * Math.PI) * (isPigeon ? -9 : 5);
    if (index === 1) {
      pigeonFlight = {
        dx: cx - end.x,
        dy: cy - end.y,
        zoom: size / Math.max(1, end.w),
        tilt,
      };
      continue;
    }
    const scale = size / Math.max(1, origin.w);
    copy.style.transform =
      "translate3d(" +
      cx +
      "px," +
      cy +
      "px,0) translate(-50%,-50%) scale(" +
      scale +
      ") rotate(" +
      tilt +
      "deg)";
  }
  return pigeonFlight;
}
function crossing(i, t) {
  const isSceneCut = !still && i >= 2 && i <= 4 && t > 0 && t < 1;

  trunk.hidden = !isSceneCut || i !== 2;
  alpine.hidden = !isSceneCut || i !== 3;
  ridge.hidden = !isSceneCut || i !== 4;

  if (!isSceneCut) {
    atmosphereBridge.style.visibility = "hidden";
    atmosphereBridge.style.opacity = "0";
    return { clip: "none", mask: "none" };
  }

  // Soft GPU-composited atmospheric depth veil bridging adjacent worlds cleanly.
  const bridgeAlpha = clamp(
    smooth(t / 0.18) * (1 - smooth((t - 0.50) / 0.24)) * 0.48,
  );
  atmosphereBridge.className =
    "atmosphere-bridge" +
    (i === 3 ? " cut-alpine" : i === 4 ? " cut-ember" : "");
  atmosphereBridge.style.visibility = bridgeAlpha > 0.005 ? "visible" : "hidden";
  atmosphereBridge.style.opacity = bridgeAlpha.toFixed(3);
  atmosphereBridge.style.setProperty(
    "--bridge-mist-x",
    ((i === 3 ? 1 : -1) * (t - 0.5) * 110).toFixed(1) + "px",
  );

  // Continuous one-way 4K foreground pass sweeps cleanly across behind an aspect-aware feathered mask.
  const wipeT = smooth((t - 0.06) / 0.72);
  const margin = height / (3 * Math.max(1, width)) + 0.06;
  const leftToRight = i === 3;
  const edge = leftToRight
    ? mix(-margin, 1 + margin, wipeT)
    : mix(1 + margin, -margin, wipeT);
  const plane = i === 2 ? trunk : i === 3 ? alpine : ridge;
  const scaleTilt = 1.03 + Math.sin(wipeT * Math.PI) * 0.04;
  plane.style.transform = `translate3d(${(edge * width).toFixed(1)}px,0,0) translateX(-50%) scale(${scaleTilt.toFixed(4)})`;

  if (wipeT <= 0.001) {
    return {
      clip: leftToRight ? "inset(0 100% 0 0)" : "inset(0 0 0 100%)",
      mask: "none",
    };
  }
  if (wipeT >= 0.999) {
    return { clip: "none", mask: "none" };
  }

  const pct = clamp(edge, -0.15, 1.15) * 100;
  const featherHalf = clamp(
    ((height * (2 / 3)) / Math.max(1, width)) * 50 * 0.18,
    4.5,
    13,
  );
  if (leftToRight) {
    const solid = clamp(pct - featherHalf, 0, 100).toFixed(2);
    const fade = clamp(pct + featherHalf, 0, 100).toFixed(2);
    return {
      clip: "none",
      mask: `linear-gradient(90deg, #000 0%, #000 ${solid}%, transparent ${fade}%, transparent 100%)`,
    };
  }
  const fade = clamp(pct - featherHalf, 0, 100).toFixed(2);
  const solid = clamp(pct + featherHalf, 0, 100).toFixed(2);
  return {
    clip: "none",
    mask: `linear-gradient(90deg, transparent 0%, transparent ${fade}%, #000 ${solid}%, #000 100%)`,
  };
}

function position() {
  const rect = sequence.getBoundingClientRect();
  const y = -rect.top;
  const directActive = $("#direct").getBoundingClientRect().top < height * 0.55;
  const fraction = clamp(
    scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight),
  );
  let i = 0,
    start = 0;
  if (!still) {
    while (
      i < shots.length - 1 &&
      y + 0.75 >= start + shots[i].overflow + shots[i].pause + shots[i].run
    ) {
      start += shots[i].overflow + shots[i].pause + shots[i].run;
      i++;
    }
  }
  const elapsed = y - start,
    current = shots[i];
  const t =
    still || i === shots.length - 1
      ? 0
      : clamp((elapsed - current.overflow - current.pause) / current.run);
  const cut = t > 0 ? i : -1;
  const inView = rect.bottom > 0;
  const reveal = crossing(cut, t);
  const pigeonFlight = fly(cut, t);
  visible = [];
  let selected = shots[i + (t > 0.5 ? 1 : 0)].id;
  for (const [j, shot] of shots.entries()) {
    const { s, world, fx, ambientVideo, chroma } = shot;
    const incoming = j === i + 1;
    const showing = still || i === j || (incoming && t > 0);
    if (ambientVideo) {
      if (!still && showing && inView) {
        if (ambientVideo.paused) ambientVideo.play().catch(() => {});
      } else if (!ambientVideo.paused) {
        ambientVideo.pause();
      }
    }
    const isSceneCut = i >= 2 && i <= 4;
    if (shot.plane) {
      const onStage = !still && showing;
      let planeOpacity = onStage ? 1 : 0;
      if (onStage && pigeonFlight && shot.id === "pigeon") {
        const { dx, dy, zoom, tilt } = pigeonFlight;
        shot.plane.style.transform = `translate3d(${dx}px,${dy}px,0)`;
        shot.plane.style.opacity = "1";
        shot.animal.style.setProperty("--zoom", zoom);
        shot.animal.style.setProperty("--tilt", tilt + "deg");
      } else if (onStage) {
        const pan = incoming ? 0 : clamp(elapsed, 0, shot.overflow);
        if (
          (shot.id === "pigeon" && !incoming && i === 2) ||
          (shot.id === "owl" && !incoming && i === 3) ||
          (shot.id === "eagle" && !incoming && i === 4)
        ) {
          // Smooth takeoff: messenger clears upward-right cleanly before incoming copy enters.
          const flightT = smooth(t / 0.44);
          const dx = flightT * width * (mobile.matches ? 0.96 : 1.08);
          const dy =
            -Math.sin(flightT * Math.PI * 0.78) *
              height *
              (mobile.matches ? 0.16 : 0.24) -
            flightT * height * 0.16 -
            pan;
          const tilt = -Math.sin(flightT * Math.PI) * 8 + flightT * 4;
          const zoom =
            1 +
            Math.sin(flightT * Math.PI * 0.65) *
              (mobile.matches ? 0.06 : 0.13) -
            flightT * 0.16;
          planeOpacity = 1 - smooth((flightT - 0.74) / 0.26);
          shot.plane.style.transform = `translate3d(${dx.toFixed(1)}px,${dy.toFixed(1)}px,0)`;
          shot.plane.style.opacity = planeOpacity.toFixed(3);
          shot.animal.style.setProperty("--zoom", zoom.toFixed(4));
          shot.animal.style.setProperty("--tilt", tilt.toFixed(2) + "deg");

          const nowTs = performance.now();
          if (
            flightT > 0.04 &&
            flightT < 0.84 &&
            Math.abs(flightT - shot.lastFlightT) > 0.008 &&
            nowTs - lastFeatherSpawn > 48
          ) {
            lastFeatherSpawn = nowTs;
            const px = width * (mobile.matches ? 0.35 : 0.26) + dx;
            const py = height * (mobile.matches ? 0.28 : 0.52) + dy;
            spawnFeathers(px, py, mobile.matches ? 1 : 2, shot.id);
          }
          shot.lastFlightT = flightT;
        } else {
          const enter = incoming
            ? 1 -
              smooth(
                (t - (isSceneCut ? 0.48 : 0.36)) / (isSceneCut ? 0.36 : 0.48),
              )
            : 0;
          const leave = incoming
            ? 0
            : smooth(
                (t - (isSceneCut ? 0.03 : 0.08)) / (isSceneCut ? 0.26 : 0.40),
              );
          const flight = enter + leave;
          const dx = (leave - enter) * width * (mobile.matches ? 0.05 : 0.1);
          const dy =
            (enter - leave) * height * (mobile.matches ? 0.025 : 0.05) - pan;
          planeOpacity = 1 - smooth((flight - 0.28) / 0.72);
          shot.plane.style.transform = `translate3d(${dx.toFixed(1)}px,${dy.toFixed(1)}px,0)`;
          shot.plane.style.opacity = planeOpacity.toFixed(3);
          shot.animal.style.setProperty(
            "--zoom",
            (1 + leave * (mobile.matches ? 0.025 : 0.08) - enter * 0.16).toFixed(4),
          );
          shot.animal.style.setProperty("--tilt", "0deg");
        }
      }
      const planeVisible = onStage && planeOpacity > 0.02;
      shot.plane.style.visibility = planeVisible ? "visible" : "hidden";
      if (chroma) {
        const wingEnergy = incoming ? 1 - t : t > 0 ? 0.25 + t * 1.15 : 0.06;
        chroma.setActive(planeVisible && inView, wingEnergy, t);
      }
    }
    if (still) {
      const r = s.getBoundingClientRect();
      if (r.top < height * 0.5) selected = shot.id;
      if (r.bottom <= 0 || r.top >= height) continue;
    } else {
      s.style.visibility = showing ? "visible" : "hidden";
      s.style.zIndex = incoming ? "4" : "1";
      s.inert = shot.id !== selected || (t > 0.24 && t < 0.70);
      if (!showing) continue;
      s.style.translate =
        "0 " + (incoming ? 0 : -clamp(elapsed, 0, shot.overflow)) + "px";
      s.style.clipPath = incoming ? reveal.clip : "none";
      s.style.maskImage = incoming ? reveal.mask : "none";
      s.style.webkitMaskImage = incoming ? reveal.mask : "none";
      s.style.opacity = incoming && i < 2 ? smooth(t) : 1;
      const copy = incoming
        ? smooth((t - (isSceneCut ? 0.50 : 0.44)) / (isSceneCut ? 0.34 : 0.36))
        : 1 - smooth(t / (isSceneCut ? 0.20 : 0.26));
      s.style.setProperty("--copy", copy);
      s.style.setProperty(
        "--lift",
        (incoming ? 1 : -1) * (1 - copy) * height * 0.05 + "px",
      );
    }
    if (!world) continue;
    const progress = still
      ? 0
      : incoming
        ? t - 1
        : clamp(elapsed / Math.max(1, shot.overflow + shot.pause)) * 0.32 +
          t * 0.68;
    world.style.setProperty(
      "--dy",
      (progress * height * (mobile.matches ? 0.22 : 0.34)).toFixed(1) + "px",
    );
    world.style.setProperty("--push", progress.toFixed(4));
    world.style.setProperty(
      "--drift",
      (progress * (j === 4 ? 1 : -1) * (mobile.matches ? 2.5 : 5)).toFixed(2) + "vw",
    );
    if (!still && !mobile.matches) {
      world.style.setProperty(
        "--fg-x",
        (-progress * width * 0.055).toFixed(1) + "px",
      );
    } else {
      world.style.setProperty("--fg-x", "0px");
    }
    if (fx && !still && inView) visible.push(shot);
  }
  if (directActive) selected = "direct";
  if (active !== selected) {
    active = selected;
    for (const link of links) {
      const on =
        link.dataset.nav === (active === "messengers" ? "welcome" : active);
      link.classList.toggle("active", on);
      if (on) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    }
  }
  $("#progress").style.transform = "scaleX(" + fraction + ")";
}
function render(now) {
  frame = 0;
  if (document.hidden) return;
  const dt = Math.min((now - last) / 1000, 0.06);
  last = now;
  if (measure) {
    layout();
    if (!appliedInitialProgress && initialProgressParam !== null) {
      appliedInitialProgress = true;
      const pVal = Number(initialProgressParam);
      if (Number.isFinite(pVal)) {
        const maxScroll = Math.max(
          0,
          document.documentElement.scrollHeight - innerHeight,
        );
        scrollTo(0, clamp(pVal) * maxScroll);
      }
    }
    scrollSmoothY = scrollY;
    scrollTargetY = scrollY;
    lastKnownY = scrollY;
  }

  let scrollStepping = false;
  if (anchorAnim) {
    const u = clamp((now - anchorAnim.startTs) / anchorAnim.dur);
    const eased = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
    const nextY = mix(anchorAnim.from, anchorAnim.to, eased);
    writingScroll = true;
    scrollTo(0, nextY);
    writingScroll = false;
    lastKnownY = scrollY;
    scrollSmoothY = scrollY;
    scrollTargetY = scrollY;
    dirty = true;
    if (u >= 1) anchorAnim = null;
    else scrollStepping = true;
  } else if (wheelActive && !still && !mobile.matches) {
    const diff = scrollTargetY - scrollSmoothY;
    if (Math.abs(diff) > 0.4) {
      scrollSmoothY += diff * (1 - Math.exp(-dt * 20));
      writingScroll = true;
      scrollTo(0, scrollSmoothY);
      writingScroll = false;
      lastKnownY = scrollY;
      dirty = true;
      scrollStepping = true;
    } else {
      writingScroll = true;
      scrollTo(0, scrollTargetY);
      writingScroll = false;
      lastKnownY = scrollY;
      scrollSmoothY = scrollTargetY;
      wheelActive = false;
      dirty = true;
    }
  }

  const pointerMoving =
    dirty || Math.abs(tx - x) > 0.02 || Math.abs(ty - y) > 0.02;
  if (dirty) {
    dirty = false;
    position();
  }
  const ease = 1 - Math.exp(-dt * 8);
  x += (tx - x) * ease;
  y += (ty - y) * ease;
  let chromaActive = false;
  for (const { world, plane, fx, chroma, h } of visible) {
    if (pointerMoving && plane) {
      plane.style.setProperty("--dx", x.toFixed(1) + "px");
      plane.style.setProperty("--pointer-y", y.toFixed(1) + "px");
    }
    if (pointerMoving) world.style.setProperty("--dx", x.toFixed(1) + "px");
    if (pointerMoving)
      world.style.setProperty("--pointer-y", y.toFixed(1) + "px");
    if (chroma && chroma.tick(now)) chromaActive = true;
    if (fx.ctx) drawParticles(fx, width, h, now, dt);
  }
  const feathersActive = drawFeathers(dt, now);
  if (
    visible.length ||
    chromaActive ||
    feathersActive ||
    scrollStepping
  )
    frame = requestAnimationFrame(render);
}
function schedule() {
  if (!writingScroll && Math.abs(scrollY - lastKnownY) > 1.5) {
    wheelActive = false;
    anchorAnim = null;
    scrollSmoothY = scrollY;
    scrollTargetY = scrollY;
    lastKnownY = scrollY;
  }
  dirty = true;
  if (!frame) frame = requestAnimationFrame(render);
}
function resize() {
  measure = true;
  schedule();
}
addEventListener("scroll", schedule, { passive: true });
addEventListener("resize", resize);
addEventListener("pageshow", resize);
addEventListener(
  "wheel",
  (e) => {
    if (
      still ||
      mobile.matches ||
      instantMode ||
      e.ctrlKey ||
      e.deltaMode === 2 ||
      (dialog && dialog.open) ||
      Math.abs(e.deltaX) > Math.abs(e.deltaY)
    )
      return;
    const maxScroll = Math.max(
      0,
      document.documentElement.scrollHeight - innerHeight,
    );
    if (maxScroll <= 0) return;
    e.preventDefault();
    anchorAnim = null;
    if (!wheelActive) {
      scrollSmoothY = scrollY;
      scrollTargetY = scrollY;
    }
    const rawPx = e.deltaMode === 1 ? e.deltaY * 36 : e.deltaY;
    const boost = Math.abs(rawPx) >= 40 ? 1.45 : 1.22;
    scrollTargetY = clamp(
      scrollTargetY + rawPx * boost,
      0,
      maxScroll,
    );
    wheelActive = true;
    dirty = true;
    if (!frame) frame = requestAnimationFrame(render);
  },
  { passive: false },
);
document.addEventListener("click", (e) => {
  const link = e.target.closest('a[href^="#"]');
  if (!link) return;
  const targetId = link.getAttribute("href").slice(1);
  if (!targetId) return;
  const targetEl = document.getElementById(targetId);
  if (!targetEl) return;
  e.preventDefault();
  wheelActive = false;
  const maxScroll = Math.max(
    0,
    document.documentElement.scrollHeight - innerHeight,
  );
  const top = clamp(
    targetEl.getBoundingClientRect().top + scrollY,
    0,
    maxScroll,
  );
  if (still || instantMode) {
    scrollTo(0, top);
    return;
  }
  anchorAnim = {
    from: scrollY,
    to: top,
    startTs: performance.now(),
    dur: 440,
  };
  if (!frame) frame = requestAnimationFrame(render);
});
addEventListener(
  "pointermove",
  (e) => {
    if (e.pointerType !== "mouse" || mobile.matches || still) return;
    tx = ((e.clientX / innerWidth) * 2 - 1) * 18;
    ty = ((e.clientY / innerHeight) * 2 - 1) * 10;
    if (!frame && visible.length) frame = requestAnimationFrame(render);
  },
  { passive: true },
);
document.addEventListener("visibilitychange", schedule);
reduced.addEventListener("change", resize);
const observer = new ResizeObserver(resize);
for (const { s } of shots) observer.observe(s);
for (const img of stage.querySelectorAll("img"))
  img.decode().then(resize, resize);
document.fonts.ready.then(resize);
render(performance.now());

const dialog = $("#contactDialog"),
  form = $("#contactForm"),
  fields = $("#formFields");
let currentForm = "",
  returnFocus = null,
  toastTimer;
const field = (
  name,
  label,
  type = "text",
  required = false,
  placeholder = "",
) => ({ name, label, type, required, placeholder });
const base = [
  field("Name", "Your name", "text", true),
  field("Email", "Email address", "email", true),
  field("Company", "Company / organisation"),
];
const message = field("Message", "Tell us a little more", "textarea", true);
const link = field(
  "Share link",
  "Share link (Drive, Dropbox or similar)",
  "url",
  false,
  "https://",
);
const typeOptions = {
  name: "Project type",
  label: "Project type",
  type: "select",
  options: [
    "Not decided yet",
    "TVC / commercial",
    "Digital ad film",
    "Brand film",
    "Social content",
    "Documentary",
    "Feature / series",
    "Animation / VFX",
    "AI film",
    "Full campaign",
    "Other",
  ],
};
const budget = {
  name: "Budget",
  label: "Indicative budget",
  type: "select",
  options: [
    "Not decided yet",
    "Under ₹5 lakh",
    "₹5–15 lakh",
    "₹15–50 lakh",
    "₹50 lakh+",
  ],
};
const configs = {
  pigeon: {
    art: "pigeon",
    title: "Say a quick hello.",
    intro: "Tell us what you need. Keep it short and simple.",
    fields: [...base, message],
  },
  owl: {
    art: "owl",
    title: "Let’s explore your idea.",
    intro: "A story doesn’t have to be finished before it can be shared.",
    fields: [
      ...base,
      field("Working title", "Working title"),
      typeOptions,
      field("Idea", "What are you imagining?", "textarea", true),
      link,
    ],
  },
  script: {
    art: "owl",
    title: "Share a script.",
    intro:
      "Tell us about your script, treatment or creative material. Add a share link if you have one.",
    fields: [
      ...base,
      field("Working title", "Working title", "text", true),
      typeOptions,
      link,
      field(
        "Feedback",
        "What kind of collaboration or feedback do you need?",
        "textarea",
        true,
      ),
    ],
  },
  eagle: {
    art: "eagle",
    title: "Keep the project moving.",
    intro: "For existing projects and production coordination.",
    fields: [
      ...base,
      field("Project", "Project name / reference", "text", true),
      field("Deadline", "Deadline", "date"),
      message,
      link,
    ],
  },
  files: {
    art: "eagle",
    title: "Deliver your files.",
    intro:
      "Add a cloud share link with the correct permissions. Files are not uploaded through this website.",
    fields: [
      ...base,
      field("Project", "Project reference", "text", true),
      { ...link, required: true },
      field("Notes", "File details or instructions", "textarea"),
    ],
  },
  dragon: {
    art: "dragon",
    title: "Tell us what you’re dreaming of.",
    intro:
      "Share your production brief. The more context we have, the better we can understand the project.",
    fields: [
      ...base,
      typeOptions,
      budget,
      field("Timeline", "Target delivery date", "date"),
      field("Brief", "Your brief / objective", "textarea", true),
      link,
    ],
  },
  call: {
    art: "dragon",
    title: "Request a call.",
    intro:
      "Tell us your project and preferred time. This is a request, not a confirmed booking.",
    fields: [
      ...base,
      field("Phone", "Phone number", "tel"),
      field("Preferred time", "Preferred date / time (include time zone)"),
      message,
    ],
  },
  visit: {
    art: "pigeon",
    title: "Visit the studio.",
    intro:
      "Request an appointment in Mumbai. The team can confirm the address and availability by email.",
    fields: [
      ...base,
      field("Preferred date", "Preferred date", "date"),
      message,
    ],
  },
};
function renderField(f) {
  let lab = document.createElement("label");
  lab.className = "field";
  lab.textContent = f.label + (f.required ? " *" : "");
  let el = document.createElement(
    f.type === "select"
      ? "select"
      : f.type === "textarea"
        ? "textarea"
        : "input",
  );
  if (f.type !== "select" && f.type !== "textarea") el.type = f.type;
  el.name = f.name;
  el.required = !!f.required;
  if (f.placeholder) el.placeholder = f.placeholder;
  if (f.name === "Name") el.autocomplete = "name";
  if (f.name === "Email") el.autocomplete = "email";
  if (f.name === "Company") el.autocomplete = "organization";
  if (f.options)
    for (const o of f.options) {
      let option = document.createElement("option");
      option.value = o;
      option.textContent = o;
      el.append(option);
    }
  lab.append(el);
  return lab;
}
function openForm(key, trigger) {
  if (key === "whatsapp") {
    if (/^\d{8,15}$/.test(cfg.whatsapp)) {
      window.open(
        `https://wa.me/${cfg.whatsapp}?text=${encodeURIComponent("Hi Fire Light Films, I have a quick enquiry.")}`,
        "_blank",
        "noopener,noreferrer",
      );
      return;
    }
    key = "pigeon";
    toast("WhatsApp number is not configured. Use the email enquiry instead.");
  }
  const c = configs[key];
  if (!c) return;
  currentForm = key;
  returnFocus = trigger || document.activeElement;
  $("#dialogTag").textContent = `THE ${c.art.toUpperCase()} · CONTACT`;
  $("#dialogArt").src = "/assets/contact/" + c.art + ".webp?v=19";
  $("#dialogTitle").textContent = c.title;
  $("#dialogIntro").textContent = c.intro;
  form.reset();
  fields.replaceChildren(...c.fields.map(renderField));
  $("#formStatus").textContent = "";
  dialog.showModal();
  document.body.style.overflow = "hidden";
  dialog.scrollTop = 0;
  dialog.querySelector(".close").focus();
}
function draft() {
  const fd = new FormData(form),
    lines = [];
  for (const [k, v] of fd.entries())
    if (v)
      lines.push(
        `${k === "NDA" ? "NDA requested" : k}: ${k === "NDA" ? "Yes" : v}`,
      );
  return {
    subject: `Fire Light Films | ${configs[currentForm].title.replace(/\.$/, "")}`,
    body: lines.join("\n\n"),
  };
}
async function copy(s) {
  try {
    await navigator.clipboard.writeText(s);
    return true;
  } catch (e) {
    const el = document.createElement("textarea");
    el.value = s;
    el.style.position = "fixed";
    el.style.opacity = "0";
    (dialog.open ? dialog : document.body).append(el);
    el.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch (_) {}
    el.remove();
    return ok;
  }
}
function toast(text) {
  $("#toast").textContent = text;
  $("#toast").classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("#toast").classList.remove("show"), 4200);
}
document.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-form]");
  if (btn) openForm(btn.dataset.form, btn);
});
dialog.querySelector(".close").addEventListener("click", () => dialog.close());
dialog.addEventListener("click", (e) => {
  if (e.target === dialog) {
    const b = dialog.getBoundingClientRect();
    if (
      e.clientX < b.left ||
      e.clientX > b.right ||
      e.clientY < b.top ||
      e.clientY > b.bottom
    )
      dialog.close();
  }
});
dialog.addEventListener("close", () => {
  document.body.style.overflow = "";
  returnFocus?.focus({ preventScroll: true });
});
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!form.reportValidity()) return;
  const submitBtn = form.querySelector('button[type="submit"]');
  const statusEl = $("#formStatus");
  const fd = new FormData(form);
  const fieldsObj = {};
  let ndaRequested = false;
  for (const [k, v] of fd.entries()) {
    if (k === "NDA") {
      ndaRequested = true;
    } else if (typeof v === "string" && v.trim()) {
      fieldsObj[k] = v.trim();
    }
  }
  const activeCfg = configs[currentForm];
  const payload = {
    source: "/contact/",
    formType: currentForm || "contact",
    formTitle: activeCfg ? activeCfg.title.replace(/\.$/, "") : "Contact enquiry",
    name: fieldsObj["Name"] || "",
    email: fieldsObj["Email"] || "",
    company: fieldsObj["Company"] || "",
    message:
      fieldsObj["Message"] ||
      fieldsObj["Brief"] ||
      fieldsObj["Idea"] ||
      fieldsObj["Feedback"] ||
      fieldsObj["Notes"] ||
      "",
    nda: ndaRequested,
    fields: fieldsObj,
  };

  if (submitBtn) submitBtn.disabled = true;
  statusEl.textContent = "Sending your message...";
  try {
    const res = await fetch("/api/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      statusEl.textContent =
        data.error || "Could not send your message. Please try again.";
      return;
    }
    form.reset();
    statusEl.textContent =
      "Message received. Our producers will reply within one business day.";
    toast("Your message has been sent to Fire Light Films.");
  } catch {
    statusEl.textContent =
      "Network error while sending. You can copy the message or try again.";
  } finally {
    if (submitBtn) submitBtn.disabled = false;
  }
});
$("#copyBrief").addEventListener("click", async () => {
  if (!form.reportValidity()) return;
  const d = draft();
  $("#formStatus").textContent = (await copy(`${d.subject}\n\n${d.body}`))
    ? "Message copied. Paste it into your email app."
    : "Copy unavailable. Use Open email draft.";
});
$("#copyEmail").addEventListener("click", async () =>
  toast(
    (await copy(cfg.email))
      ? "Email address copied."
      : "Copy unavailable. Select the email address manually.",
  ),
);
$$("[data-email]").forEach((a) => {
  a.href = `mailto:${cfg.email}`;
  a.textContent = cfg.email;
});
