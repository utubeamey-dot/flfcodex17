import * as THREE from '../vendor.js';
/**
 * GPU-Accelerated Photorealistic Stone Collision Spark Streak Ribbons
 * Renders velocity-aligned ballistic incandescent spark trails AND tumbling
 * irregular glowing flint fragments in a single instanced draw call.
 * Uses true HDR radiance (> 1.0) so only the hottest cores trigger selective bloom.
 */
const streakVertexShader = /* glsl */ `
  attribute vec3 aVel;       // Initial ejection velocity vector
  attribute vec4 aParams;    // x: delay, y: lifetime, z: drag, w: widthScale
  attribute vec4 aMisc;      // x: lengthScale, y: seed, z: isFragment (0=curved arc, 1=ember fragment), w: burstMode (0=scroll-burst, 1=live-micro)

  uniform vec3 uOrigin;
  uniform float uBurstTime;      // Scroll-synchronized elapsed seconds since stone impact
  uniform float uTime;           // Continuous real time for micro-crackle & turbulence
  uniform float uLiveIntensity;  // Intensity of subtle live sparks when paused right at collision
  uniform float uOpacity;
  uniform float uGravity;
  uniform float uAspect;

  varying vec2 vUv;
  varying float vTemp;
  varying float vAlpha;
  varying float vSeed;
  varying float vIsFrag;
  varying float vSpeedNorm;
  varying float vPop;

  // Evaluate curved 3D ballistic trajectory with aerodynamic drag, gravity droop & subtle air curl
  vec3 evalBallisticPos(float t, vec3 vel0, float drag, float seed) {
    float expDrag = exp(-drag * t);
    float dragInt = (1.0 - expDrag) / max(0.001, drag);
    float turbPhase = t * 10.5 + seed * 43.0;
    vec3 turb = vec3(
      sin(turbPhase) * 0.14 + cos(turbPhase * 1.9 + seed * 17.0) * 0.055,
      cos(turbPhase * 0.85 + 1.3) * 0.06,
      sin(turbPhase * 1.2 + 2.7) * 0.08
    ) * (t * t);
    // Tiny scatter right along the flint contact seam so sparks don't all emanate from a mathematical pinhole
    vec3 seamOffset = vec3(
      (fract(seed * 19.7) - 0.5) * 0.06,
      (fract(seed * 31.3) - 0.5) * 0.12,
      (fract(seed * 47.1) - 0.5) * 0.04
    );
    return uOrigin + seamOffset
      + vel0 * dragInt
      + vec3(0.0, -0.5 * uGravity * t * t, 0.0)
      + turb;
  }

  void main() {
    vUv = uv;
    vSeed = aMisc.y;
    vIsFrag = aMisc.z;

    float delay = aParams.x;
    float life = max(0.08, aParams.y);
    float drag = aParams.z;
    float widthScale = aParams.w;
    float lengthScale = aMisc.x;
    float isLive = aMisc.w;

    // Emit once at contact. Only secondary flecks use the live clock.
    float cycle = life * 1.32;
    float timeDrive = uTime * (isLive > 0.5 ? 1.24 : 1.08);
    float age = 0.0;
    float modeAlpha = 1.0;
    if (isLive < 0.5) {
      age = uBurstTime - delay;
      modeAlpha = uOpacity;
    } else {
      age = mod(timeDrive + vSeed * cycle * 7.0, cycle) - delay * 0.25;
      modeAlpha = uLiveIntensity * uOpacity;
    }

    if (age <= 0.0 || age >= life || modeAlpha < 0.005) {
      vAlpha = 0.0;
      vTemp = 0.0;
      vSpeedNorm = 0.0;
      vPop = 0.0;
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }

    float normAge = clamp(age / life, 0.0, 1.0);
    float alongT = uv.y; // 1.0 = hot leading tip, 0.0 = cooling trailing tail

    // Crisp 120fps cinema shutter exposure along the curved ballistic path (varied, delicate, never thick rain-sticks)
    float streakDur = (isLive > 0.5 ? 0.022 : 0.042) * lengthScale * mix(0.60, 1.25, 1.0 - normAge * 0.45);
    float sampleAge = vIsFrag > 0.5
      ? age
      : max(0.0, age - (1.0 - alongT) * streakDur);

    vec3 worldPos = evalBallisticPos(sampleAge, aVel, drag, vSeed);
    vec4 clipPos = projectionMatrix * modelViewMatrix * vec4(worldPos, 1.0);
    vec2 ndcPos = clipPos.xy / max(0.0001, clipPos.w);

    // Local tangent along the curved trajectory so the ribbon bends gracefully with gravity & air curl
    float dtTan = 0.006;
    vec3 pNext = evalBallisticPos(sampleAge + dtTan, aVel, drag, vSeed);
    vec3 pPrev = evalBallisticPos(max(0.0, sampleAge - dtTan), aVel, drag, vSeed);
    vec4 cNext = projectionMatrix * modelViewMatrix * vec4(pNext, 1.0);
    vec4 cPrev = projectionMatrix * modelViewMatrix * vec4(pPrev, 1.0);
    vec2 dScreen = ((cNext.xy / max(0.0001, cNext.w)) - (cPrev.xy / max(0.0001, cPrev.w))) * vec2(uAspect, 1.0);
    float dLen = length(dScreen);
    vec2 dir = dLen > 0.00008 ? dScreen / dLen : normalize(vec2(aVel.x, aVel.y) + vec2(0.001));
    vec2 perp = vec2(-dir.y, dir.x);

    vec3 instVel = aVel * exp(-drag * age) + vec3(0.0, -uGravity * age, 0.0);
    vSpeedNorm = clamp(length(instVel) * 0.25, 0.0, 1.0);

    vec4 mvPos = modelViewMatrix * vec4(worldPos, 1.0);
    float distScale = 4.65 / max(0.8, -mvPos.z);

    if (vIsFrag > 0.5) {
      // Compact velocity-stretched incandescent molten micro-ember fleck
      float fragSize = 0.0048 * widthScale * distScale * mix(1.12, 0.55, normAge);
      vec2 offsetAspect = dir * (position.y * 3.1 * fragSize) + perp * (position.x * 1.25 * fragSize);
      vec2 finalNdc = ndcPos + offsetAspect / vec2(uAspect, 1.0);
      gl_Position = vec4(finalNdc * clipPos.w, clipPos.z, clipPos.w);
    } else {
      // Razor-fine curved photographic incandescent filament tapering cleanly from molten tip to wispy ember tail
      float baseWidth = 0.00235 * widthScale * distScale;
      float widthTaper = mix(0.16, 1.12, pow(alongT, 0.85));
      vec2 offsetAspect = perp * (position.x * 2.0 * baseWidth * widthTaper);
      vec2 finalNdc = ndcPos + offsetAspect / vec2(uAspect, 1.0);
      gl_Position = vec4(finalNdc * clipPos.w, clipPos.z, clipPos.w);
    }

    // Physical blackbody cooling: brief white-gold birth -> molten orange -> glowing ember red
    float tempCurve = pow(max(0.0, 1.0 - normAge), 1.32);
    float crackle = 0.82 + 0.18 * sin(uTime * 42.0 + vSeed * 91.0 + normAge * 18.0);
    // Occasional carbon-oxidation terminal flare right before burnout (characteristic of real flint/pyrite sparks)
    float popWindow = smoothstep(0.66, 0.78, normAge) * (1.0 - smoothstep(0.78, 0.90, normAge));
    vPop = step(0.64, fract(vSeed * 13.7)) * popWindow;

    vTemp = clamp(tempCurve * crackle + vPop * 0.42, 0.0, 1.0);

    float envIn = smoothstep(0.0, 0.025, normAge);
    float envOut = 1.0 - smoothstep(0.45, 1.0, normAge);
    float shimmer = 0.74 + 0.26 * sin(vSeed * 53.0 + age * 34.0);
    vAlpha = envIn * envOut * modeAlpha * shimmer;
  }
`;
const streakFragmentShader = /* glsl */ `
  varying vec2 vUv;
  varying float vTemp;
  varying float vAlpha;
  varying float vSeed;
  varying float vIsFrag;
  varying float vSpeedNorm;
  varying float vPop;

  void main() {
    if (vAlpha < 0.008) {
      discard;
    }

    float dx = (vUv.x - 0.5) * 2.0;
    float along = vUv.y;

    float shape = 0.0;
    float coreHot = 0.0;

    if (vIsFrag > 0.5) {
      // Photorealistic glowing molten ember droplet: bright teardrop core + soft fiery halo
      vec2 p = (vUv - 0.5) * 2.0;
      float r = length(vec2(p.x * 1.25, p.y * 0.95));
      if (r > 1.0) discard;
      float emberCore = exp(-r * r * 6.5);
      float emberHalo = exp(-r * r * 2.1) * 0.52 * (1.0 - smoothstep(0.55, 1.0, r));
      shape = emberCore + emberHalo;
      coreHot = exp(-r * r * 11.0);
    } else {
      // Photographic incandescent curved filament: tight molten bead at tip + sputtering cooling tail
      float crossCore = exp(-dx * dx * 6.8);
      float crossHalo = exp(-dx * dx * 1.8) * 0.34;
      float headCap = smoothstep(1.0, 0.89, along);
      float tailFade = pow(smoothstep(0.0, 0.94, along), 1.50);

      // Subtle sputtering luminance variation along the trail like real oxidizing iron/flint sparks
      float sputter = 0.80 + 0.20 * sin(along * 19.0 + vSeed * 67.0);

      // Hot leading molten droplet right at the tip
      vec2 tipD = vec2(dx * 1.05, (along - 0.91) * 7.2);
      float tipBead = exp(-dot(tipD, tipD) * 2.3);
      // Soft radial bloom when spark pops near burnout
      float popGlow = vPop * exp(-dot(tipD * 0.52, tipD * 0.52) * 2.0) * 0.85;

      shape = (crossCore + crossHalo) * tailFade * headCap * sputter * 0.88 + tipBead * 1.12 + popGlow;
      coreHot = clamp(tipBead * 0.96 + popGlow * 0.72 + crossCore * pow(along, 2.8) * 0.44, 0.0, 1.0);
    }

    // Authentic molten blackbody palette (deep crimson -> rich fiery orange -> warm amber -> white-hot tip only!)
    float localTemp = clamp(vTemp * mix(0.28, 1.08, pow(along, 0.85)), 0.0, 1.0);

    vec3 cCrimson = vec3(0.58, 0.05, 0.004);
    vec3 cOrange  = vec3(0.98, 0.24, 0.015);
    vec3 cAmber   = vec3(1.00, 0.54, 0.08);
    vec3 cWhite   = vec3(1.00, 0.94, 0.76);

    vec3 col = mix(cCrimson, cOrange, smoothstep(0.04, 0.36, localTemp));
    col = mix(col, cAmber, smoothstep(0.36, 0.74, localTemp));
    col = mix(col, cWhite, smoothstep(0.76, 0.98, localTemp) * coreHot * 0.88);

    // Rich saturated orange-amber tails; only tiny hottest leading droplets bloom white-gold
    float hdrBoost = mix(0.92, 2.15, coreHot * localTemp) * (0.85 + 0.25 * vSpeedNorm);
    col *= hdrBoost;

    float alpha = clamp(shape * vAlpha, 0.0, 1.0);
    if (alpha < 0.008) {
      discard;
    }

    gl_FragColor = vec4(col * alpha, alpha);
  }
`;
export function createCollisionStreakMaterial() {
    return new THREE.ShaderMaterial({
        vertexShader: streakVertexShader,
        fragmentShader: streakFragmentShader,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: {
            uOrigin: { value: new THREE.Vector3(0, 21.6, 3.5) },
            uBurstTime: { value: 0 },
            uTime: { value: 0 },
            uLiveIntensity: { value: 0 },
            uOpacity: { value: 0 },
            uGravity: { value: 13.8 },
            uAspect: { value: 16 / 9 },
        },
    });
}
/**
 * Compact Molten Central Ignition Core right at the physical flint collision seam.
 * Asymmetric micro-plasma crackle + fiery orange scatter along the vertical stone contact line.
 */
const flashVertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const flashFragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uIntensity;

  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  void main() {
    if (uIntensity < 0.004) {
      discard;
    }

    // Tight, irregular flint-strike crack shimmer — ZERO static round blob, ZERO flat horizontal flare!
    vec2 p = (vUv - 0.5) * 2.0;
    // Narrow vertical flint-contact crevice shape that dances & jitters along the stone edge
    vec2 jit = vec2(
      sin(uTime * 29.0) * 0.05 + cos(uTime * 43.0) * 0.03,
      cos(uTime * 23.0) * 0.08 + sin(uTime * 37.0) * 0.04
    );
    vec2 crackP = vec2((p.x + jit.x) * 2.45, (p.y + jit.y) * 1.18);
    float r = length(crackP);
    float edgeFade =
      smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x) *
      smoothstep(0.0, 0.16, vUv.y) * smoothstep(1.0, 0.84, vUv.y);
    if (edgeFade < 0.002) discard;

    float ang = atan(crackP.y, crackP.x);

    // High-frequency asymmetric crackling micro-sparks dancing along the flint seam
    float rayN1 = noise(vec2(cos(ang) * 5.2 + uTime * 11.5, sin(ang) * 5.2 - uTime * 8.4));
    float rayN2 = noise(vec2(cos(ang * 2.0) * 9.6 - uTime * 9.2, sin(ang * 2.0) * 9.6 + uTime * 13.4));
    float spikes = pow(clamp(rayN1 * 0.55 + rayN2 * 0.45, 0.0, 1.0), 2.3);

    // Rapid intermittent flint-strike crackle pulse (constantly snapping on/off like real iron/flint sparks!)
    float snapWave = noise(vec2(uTime * 14.0, 3.7)) * 0.65 + noise(vec2(uTime * 27.5, 9.1)) * 0.35;
    float cracklePulse = mix(0.24, 1.0, smoothstep(0.28, 0.82, snapWave));

    // 1. Tiny jittering white-gold ignition pinpoint (never a large static white ball!)
    float pinCore = exp(-r * r * 185.0) * (0.45 + 0.85 * rayN2) * cracklePulse;
    // 2. Jagged fiery amber spark tendrils shooting out along the seam
    float seamTendrils = exp(-r * mix(11.0, 4.2, spikes)) * (0.28 + 0.92 * spikes) * (0.55 + 0.45 * cracklePulse);
    // 3. Soft warm orange bounce glow on the inner edges of the stones
    float mist = noise(p * 3.8 - vec2(0.0, uTime * 3.2));
    float stoneBounce = exp(-length(p) * 3.0) * (0.65 + 0.45 * mist) * edgeFade * 0.32;

    vec3 col = vec3(0.0);
    col += vec3(0.92, 0.24, 0.020) * (stoneBounce * 1.15);
    col += vec3(1.00, 0.48, 0.065) * (seamTendrils * 1.28);
    col += vec3(1.00, 0.82, 0.36)  * (seamTendrils * 0.40 + pinCore * 0.58);
    col += vec3(1.00, 0.96, 0.84)  * pinCore * 1.35;

    col *= uIntensity;
    float alpha = clamp((pinCore + seamTendrils * 0.78 + stoneBounce) * uIntensity, 0.0, 1.0);
    if (alpha < 0.005) discard;

    gl_FragColor = vec4(col, alpha);
  }
`;
export function createCollisionFlashMaterial() {
    return new THREE.ShaderMaterial({
        vertexShader: flashVertexShader,
        fragmentShader: flashFragmentShader,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: {
            uTime: { value: 0 },
            uIntensity: { value: 0 },
        },
    });
}
/**
 * Depth-Aware Optical Bokeh Airborne Dust Motes.
 * Particles near the focal plane stay tiny & crisp; particles closer to the cinema
 * lens expand naturally into soft circular bokeh discs illuminated by the spark.
 */
const dustVertexShader = /* glsl */ `
  attribute float aSize;
  attribute float aSeed;

  uniform float uPixelRatio;
  uniform float uFocusDist;
  uniform float uDofStrength;
  uniform float uSparkIntensity;
  uniform vec3 uSparkWorldPos;

  varying float vBokeh;
  varying float vSparkLit;
  varying float vAlpha;
  varying float vSeed;

  void main() {
    vSeed = aSeed;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vec4 mvPos = viewMatrix * worldPos;
    gl_Position = projectionMatrix * mvPos;

    float viewDist = max(0.35, -mvPos.z);

    // Circle of confusion relative to stone focal plane (4.65 units)
    float distFromFocus = abs(viewDist - uFocusDist);
    // Foreground particles closer than hands get creamy cinema bokeh
    float fgBias = viewDist < uFocusDist ? 1.55 : 0.72;
    float coc = clamp((distFromFocus / max(1.0, viewDist)) * fgBias * uDofStrength, 0.0, 1.0);
    vBokeh = coc;

    // Proximity to dynamic spark point light
    float sparkDist = distance(worldPos.xyz, uSparkWorldPos);
    vSparkLit = exp(-sparkDist * 0.42) * uSparkIntensity;

    // Fade very near camera clipping plane smoothly
    float nearFade = smoothstep(0.45, 1.45, viewDist);
    // Conserve energy as bokeh disc expands (larger disc = softer peak opacity)
    float energyConserv = mix(1.0, 0.36, coc);
    vAlpha = nearFade * energyConserv;

    float basePx = aSize * uPixelRatio * (180.0 / viewDist);
    float bokehBoost = mix(1.0, 3.6, coc);
    gl_PointSize = clamp(basePx * bokehBoost, 1.5, 44.0);
  }
`;
const dustFragmentShader = /* glsl */ `
  uniform float uOpacity;
  uniform float uTime;

  varying float vBokeh;
  varying float vSparkLit;
  varying float vAlpha;
  varying float vSeed;

  void main() {
    vec2 p = (gl_PointCoord - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0) discard;

    // Sharp pinpoint dust near focal plane -> soft optical circular bokeh disc with subtle ring edge when out of focus
    float sharpDot = exp(-r * r * 6.0);
    float bokehDisc = smoothstep(1.0, 0.52, r) * (0.76 + 0.24 * smoothstep(0.35, 0.82, r));
    float profile = mix(sharpDot, bokehDisc, vBokeh);

    // Subtle organic shimmer as dust tumbles through dim cave light
    float glint = 0.72 + 0.28 * sin(uTime * 1.4 + vSeed * 41.0);

    vec3 ambientDust = vec3(0.68, 0.54, 0.42);
    vec3 sparkWarmDust = vec3(1.00, 0.62, 0.22);
    vec3 col = mix(ambientDust, sparkWarmDust, clamp(vSparkLit * 1.35, 0.0, 1.0));
    col *= (0.65 + vSparkLit * 1.15) * glint;

    float alpha = clamp(profile * vAlpha * uOpacity * (0.65 + vSparkLit * 0.9), 0.0, 0.75);
    if (alpha < 0.006) discard;

    gl_FragColor = vec4(col, alpha);
  }
`;
export function createBokehDustMaterial(pixelRatio) {
    return new THREE.ShaderMaterial({
        vertexShader: dustVertexShader,
        fragmentShader: dustFragmentShader,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
            uPixelRatio: { value: pixelRatio },
            uFocusDist: { value: 4.65 },
            uDofStrength: { value: 1.0 },
            uSparkIntensity: { value: 0.0 },
            uSparkWorldPos: { value: new THREE.Vector3(0, 21.6, 3.5) },
            uOpacity: { value: 0.34 },
            uTime: { value: 0.0 },
        },
    });
}
/**
 * Cinematic GPU-Animated Falling Spark Wake & Drifting Micro-Ember Filaments.
 * Replaces round point-sprite dots with razor-fine velocity-stretched incandescent
 * golden-amber spark streaks and swirling cooling embers peeling off the hero spark.
 */
const fallingTrailVertexShader = /* glsl */ `
  attribute vec4 aTrailData; // x: phase01, y: spreadX, z: widthScale, w: kind (0=fine streak, 1=curling ember fleck)
  attribute vec3 aTrailSeed; // x: seedA, y: seedB, z: spreadZ

  uniform vec3 uSparkPos;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uWakeLength;
  uniform float uAspect;

  varying vec2 vUv;
  varying float vLife;
  varying float vAlpha;
  varying float vSeed;
  varying float vKind;

  vec3 evalWakePos(float life, float spreadX, float spreadZ, float seedA, float seedB, float kind) {
    float rise = pow(life, 1.12) * (1.20 + uWakeLength * 2.95);
    float curlFreq = 4.6 + seedA * 4.2;
    float driftAmp = mix(0.05, 0.68, pow(life, 1.18)) * (kind > 0.5 ? 1.65 : 1.05);
    float windX =
      sin(uTime * 2.8 + life * curlFreq + seedA * 18.0) * driftAmp +
      cos(uTime * 1.7 - life * 6.5 + seedB * 11.0) * driftAmp * 0.35 +
      spreadX * pow(life, 0.82) * (kind > 0.5 ? 1.45 : 0.85);
    float windZ = cos(uTime * 2.1 + life * 3.8 + seedB * 14.0) * 0.18 * life + spreadZ * life;
    return uSparkPos + vec3(windX, rise, windZ);
  }

  void main() {
    vUv = uv;
    vSeed = aTrailSeed.x;
    vKind = aTrailData.w;

    if (uOpacity < 0.005) {
      vAlpha = 0.0;
      vLife = 1.0;
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }

    float speed = mix(0.55, 1.05, aTrailSeed.y);
    float life = fract(aTrailData.x + uTime * speed * 0.42);
    vLife = life;

    float alongT = uv.y; // 1.0 = leading (hotter, closer to spark), 0.0 = trailing tail (higher up)
    float segLen = vKind > 0.5
      ? mix(0.018, 0.036, aTrailSeed.y) * (1.0 - life * 0.45)
      : mix(0.045, 0.115, aTrailSeed.y) * (1.0 - life * 0.35);

    // Sample curved path from leading head (life) back to trailing tail (life + segLen)
    float sampleLife = clamp(life + (1.0 - alongT) * segLen, 0.0, 1.0);
    vec3 worldPos = evalWakePos(sampleLife, aTrailData.y, aTrailSeed.z, aTrailSeed.x, aTrailSeed.y, vKind);

    vec4 clipPos = projectionMatrix * modelViewMatrix * vec4(worldPos, 1.0);
    vec2 ndcPos = clipPos.xy / max(0.0001, clipPos.w);

    float dt = 0.008;
    vec3 pNext = evalWakePos(min(1.0, sampleLife + dt), aTrailData.y, aTrailSeed.z, aTrailSeed.x, aTrailSeed.y, vKind);
    vec3 pPrev = evalWakePos(max(0.0, sampleLife - dt), aTrailData.y, aTrailSeed.z, aTrailSeed.x, aTrailSeed.y, vKind);
    vec4 cNext = projectionMatrix * modelViewMatrix * vec4(pNext, 1.0);
    vec4 cPrev = projectionMatrix * modelViewMatrix * vec4(pPrev, 1.0);
    vec2 dScreen = ((cNext.xy / max(0.0001, cNext.w)) - (cPrev.xy / max(0.0001, cPrev.w))) * vec2(uAspect, 1.0);
    float dLen = length(dScreen);
    vec2 dir = dLen > 0.00008 ? dScreen / dLen : vec2(0.0, 1.0);
    vec2 perp = vec2(-dir.y, dir.x);

    vec4 mvPos = modelViewMatrix * vec4(worldPos, 1.0);
    float distScale = 4.6 / max(0.9, -mvPos.z);

    float baseW = (vKind > 0.5 ? 0.0032 : 0.0021) * aTrailData.z * distScale;
    float taper = vKind > 0.5
      ? sin(alongT * 3.14159)
      : mix(0.12, 1.08, pow(alongT, 0.78));
    vec2 offsetAspect = perp * (position.x * 2.0 * baseW * taper);
    vec2 finalNdc = ndcPos + offsetAspect / vec2(uAspect, 1.0);
    gl_Position = vec4(finalNdc * clipPos.w, clipPos.z, clipPos.w);

    float envIn = smoothstep(0.0, 0.06, life);
    float envOut = 1.0 - smoothstep(0.38, 1.0, life);
    float twinkle = 0.65 + 0.35 * sin(uTime * (12.0 + aTrailSeed.x * 16.0) + aTrailSeed.y * 41.0);
    vAlpha = envIn * envOut * uOpacity * twinkle;
  }
`;
const fallingTrailFragmentShader = /* glsl */ `
  varying vec2 vUv;
  varying float vLife;
  varying float vAlpha;
  varying float vSeed;
  varying float vKind;

  void main() {
    if (vAlpha < 0.006) {
      discard;
    }

    float dx = (vUv.x - 0.5) * 2.0;
    float along = vUv.y;

    float core = exp(-dx * dx * 7.2);
    float halo = exp(-dx * dx * 1.9) * 0.34;
    float endSoft = smoothstep(0.0, 0.16, along) * smoothstep(1.0, 0.84, along);
    float tailCurve = vKind > 0.5 ? sin(along * 3.14159) : pow(smoothstep(0.0, 0.92, along), 1.45);
    float headBead = exp(-dot(vec2(dx * 1.1, (along - 0.86) * 5.2), vec2(dx * 1.1, (along - 0.86) * 5.2)) * 2.5);

    float shape = (core + halo) * tailCurve * endSoft * 0.86 + headBead * (vKind > 0.5 ? 0.55 : 0.95);

    // Authentic blackbody cooling: champagne white-gold near hero spark -> warm amber -> glowing deep orange ember
    float heat = clamp((1.0 - vLife * 0.88) * mix(0.45, 1.08, along), 0.0, 1.0);
    vec3 cEmber = vec3(0.76, 0.16, 0.015);
    vec3 cAmber = vec3(1.00, 0.54, 0.09);
    vec3 cGold  = vec3(1.00, 0.86, 0.48);
    vec3 cWhite = vec3(1.00, 0.97, 0.86);

    vec3 col = mix(cEmber, cAmber, smoothstep(0.08, 0.48, heat));
    col = mix(col, cGold, smoothstep(0.48, 0.82, heat));
    col = mix(col, cWhite, smoothstep(0.82, 1.0, heat) * headBead * 0.85);
    col *= mix(0.85, 1.75, heat * headBead);

    float alpha = clamp(shape * vAlpha, 0.0, 1.0);
    if (alpha < 0.006) {
      discard;
    }

    gl_FragColor = vec4(col * alpha, alpha);
  }
`;
export function createFallingTrailMaterial() {
    return new THREE.ShaderMaterial({
        vertexShader: fallingTrailVertexShader,
        fragmentShader: fallingTrailFragmentShader,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: {
            uSparkPos: { value: new THREE.Vector3(0, 21.6, 3.5) },
            uTime: { value: 0 },
            uOpacity: { value: 0 },
            uWakeLength: { value: 1.0 },
            uAspect: { value: 16 / 9 },
        },
    });
}

