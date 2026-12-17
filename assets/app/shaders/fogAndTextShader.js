import * as THREE from '../vendor.js';
const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const fogFragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uSpeed;
  uniform float uFireIntensity;
  uniform float uFlicker;
  uniform vec3 uCoolColor;
  uniform vec3 uWarmColor;
  uniform vec2 uLightUv;
  uniform float uLightRadius;
  uniform float uNoiseScale;

  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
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

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
    for (int i = 0; i < 5; i++) {
      v += a * noise(p);
      p = rot * p * 2.04 + vec2(4.3, 1.7);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    // Organic billowing turbulence drifting lazily across cave interior
    vec2 flow1 = vUv * vec2(2.8, 1.9) * uNoiseScale + vec2(uTime * uSpeed, -uTime * abs(uSpeed) * 0.24);
    float warp = fbm(flow1 * 0.85);
    vec2 flow2 = vUv * vec2(4.6, 3.1) * uNoiseScale + vec2(-uTime * uSpeed * 0.62 + warp * 0.48, uTime * abs(uSpeed) * 0.16);

    float m1 = fbm(flow1 + warp * 0.36);
    float m2 = fbm(flow2);
    float mist = smoothstep(0.22, 0.78, m1 * 0.60 + m2 * 0.40);

    // Soft irregular vertical & horizontal envelopes (zero rectangular cutoff)
    float vEnv = smoothstep(0.02, 0.30, vUv.y) * (1.0 - smoothstep(0.48, 0.97, vUv.y));
    float hEnv = smoothstep(0.0, 0.14, vUv.x) * (1.0 - smoothstep(0.86, 1.0, vUv.x));

    // Natural Mie-like warm amber scattering around spark / campfire center
    vec2 deltaL = (vUv - uLightUv) * vec2(1.28, 1.0);
    float distCenter = length(deltaL);
    float centerGlow = exp(-distCenter * uLightRadius) * uFireIntensity * uFlicker;
    vec3 fireScatter = vec3(1.0, 0.44, 0.08);

    // When uLightRadius > 3.5 (localized Scene 01 collision mist), smoothly confine mist around the impact zone
    float localizedMask = uLightRadius > 3.5
      ? smoothstep(0.68, 0.12, distCenter)
      : 1.0;

    vec3 col = mix(uCoolColor, uWarmColor, clamp(m1 * 0.55 + centerGlow * 0.78, 0.0, 1.0));
    col = mix(col, fireScatter, clamp(centerGlow * 0.58, 0.0, 0.72));

    float alpha = mist * vEnv * hEnv * localizedMask * uOpacity * (0.78 + centerGlow * 0.35);
    if (alpha < 0.004) {
      discard;
    }

    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.72));
  }
`;
const depthTextFragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uOpacity;
  uniform float uBlurMix;
  uniform float uLuminanceScale;

  varying vec2 vUv;

  void main() {
    vec4 tex = texture2D(uMap, vUv);
    if (uBlurMix > 0.01) {
      float r = uBlurMix * 0.0032;
      vec4 b = texture2D(uMap, clamp(vUv + vec2(r, 0.0), 0.001, 0.999))
             + texture2D(uMap, clamp(vUv - vec2(r, 0.0), 0.001, 0.999))
             + texture2D(uMap, clamp(vUv + vec2(0.0, r), 0.001, 0.999))
             + texture2D(uMap, clamp(vUv - vec2(0.0, r), 0.001, 0.999));
      tex = mix(tex, b * 0.25, 0.65);
    }
    float alpha = tex.a * uOpacity;
    if (alpha < 0.008) {
      discard;
    }
    // Keep linear text radiance strictly below selective bloom threshold (1.05)
    // so letters stay razor-crisp warm-white with zero artificial glow halo
    gl_FragColor = vec4(tex.rgb * uLuminanceScale, alpha);
  }
`;
export function createVolumetricFogMaterial(options) {
    const [lx, ly] = options?.lightUv ?? [0.5, 0.25];
    return new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader: fogFragmentShader,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        uniforms: {
            uTime: { value: 0 },
            uOpacity: { value: 0 },
            uSpeed: { value: options?.speed ?? 0.025 },
            uFireIntensity: { value: 0 },
            uFlicker: { value: 1.0 },
            uCoolColor: { value: new THREE.Color(options?.coolColor ?? 0x3b1f14) },
            uWarmColor: { value: new THREE.Color(options?.warmColor ?? 0xa65a36) },
            uLightUv: { value: new THREE.Vector2(lx, ly) },
            uLightRadius: { value: options?.lightRadius ?? 2.2 },
            uNoiseScale: { value: options?.noiseScale ?? 1.0 },
        },
    });
}
const caveVolumetricFogFragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uDensity;
  uniform float uMovement;
  uniform float uFireIllum;
  uniform float uFireIntensity;
  uniform float uFlicker;
  uniform float uSpeed;
  uniform float uNoiseScale;
  uniform float uPlaneAspect;
  uniform float uLayerRole;
  uniform float uMobileQuality;
  uniform vec2 uSeed;
  uniform vec2 uLightUv;
  uniform float uLightRadius;
  uniform vec2 uClearCenter;
  uniform vec2 uClearRadius;
  uniform float uClearStrength;

  varying vec2 vUv;

  // Precision-safe hash (never degrades or resets even after hours of continuous motion)
  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  // Smooth quintic value noise (zero grid creases)
  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    float a = hash12(i);
    float b = hash12(i + vec2(1.0, 0.0));
    float c = hash12(i + vec2(0.0, 1.0));
    float d = hash12(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  const mat2 FBM_ROT = mat2(0.80, -0.60, 0.60, 0.80);

  // Normalized 3-octave FBM for domain warping, pockets, and directional scattering
  float fbm3(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    float norm = 0.0;
    for (int i = 0; i < 3; i++) {
      v += a * vnoise(p);
      norm += a;
      p = FBM_ROT * p * 2.03 + vec2(17.1, 31.7);
      a *= 0.5;
    }
    return v / norm;
  }

  // Normalized 4-to-5 octave FBM for sculpted volumetric clouds (adapts cleanly for mobile GPU)
  float fbmCloud(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    float norm = 0.0;
    for (int i = 0; i < 5; i++) {
      if (i == 4 && uMobileQuality > 0.5) {
        break;
      }
      v += a * vnoise(p);
      norm += a;
      p = FBM_ROT * p * 2.02 + vec2(13.7, 29.3);
      a *= 0.5;
    }
    return v / norm;
  }

  void main() {
    if (uOpacity < 0.004) {
      discard;
    }

    // Continuous seamless time scaled by movement intensity (92% default)
    float t = uTime * (0.28 + 0.72 * uMovement);
    float flowX = t * uSpeed;

    // Aspect-corrected isotropic cloud coordinates so clouds stay organic on desktop & mobile
    vec2 p = vec2((vUv.x - 0.5) * uPlaneAspect, vUv.y - 0.5) * uNoiseScale + uSeed;

    // Double domain warping: creates continuous rolling, swirling, expanding, contracting, dissolving clouds
    vec2 q = vec2(
      fbm3(p * 0.78 + vec2(flowX * 0.56, -t * 0.095)),
      fbm3(p * 0.78 + vec2(flowX * 0.32 + 5.2, t * 0.125 + 1.3))
    ) - 0.5;

    // Subtle upward thermal convection lift right above the campfire in midground & foreground
    vec2 deltaLight = (vUv - uLightUv) * vec2(uPlaneAspect, 1.0);
    float distFire = length(deltaLight);
    float thermalLift = exp(-distFire * 1.65) * uFireIntensity * 0.22 * step(0.5, uLayerRole);

    vec2 r = vec2(
      fbm3(p * 1.16 + q * 1.95 + vec2(flowX * 0.90 + 1.7, -t * 0.14 + 9.2)),
      fbm3(p * 1.16 + q * 1.95 + vec2(flowX * 0.48 + 8.3, t * 0.17 + 2.8))
    ) - 0.5;

    vec2 pCloud = p + vec2(flowX, -t * 0.06 - thermalLift * t * 0.07) + r * 1.68 + q * 0.74;

    // Primary volumetric body + sculpted rolling billow ridges (cumulus-like curling fronts)
    float baseFbm = fbmCloud(pCloud);
    float ridgeNoise = fbm3(pCloud * 1.48 + vec2(flowX * 0.28, t * 0.105));
    float billow = pow(clamp(1.0 - abs(ridgeNoise * 2.0 - 1.0), 0.0, 1.0), 1.45);

    // Drifting dissolution & regeneration pockets (dense rolling banks separated by clear gaps)
    float pocketField = fbm3(p * 0.52 + q * 0.55 + vec2(flowX * 0.38 + 11.4, -t * 0.10 + 3.7));
    float pockets = mix(0.24, 1.48, smoothstep(0.18, 0.78, pocketField));

    float rawDensity = (baseFbm * 0.58 + billow * 0.42) * pockets;

    // Calibrated to uDensity = 0.77: thick rolling volumetric banks with sculpted clear pockets
    float lo = mix(0.51, 0.30, uDensity);
    float hi = mix(0.90, 0.67, uDensity);
    float cloud = smoothstep(lo, hi, rawDensity);
    float fineWisps = smoothstep(0.44, 0.82, baseFbm) * 0.25 * smoothstep(0.16, 0.64, pocketField);
    float density = clamp(cloud * 0.90 + fineWisps, 0.0, 1.0);

    // Organic noise-warped depth envelopes per layer (zero straight seams or rectangular edges)
    float wy = vUv.y + q.y * 0.18 + r.y * 0.09;
    float wx = vUv.x + q.x * 0.09;
    float vMask = 1.0;
    float hMask = 1.0;

    if (uLayerRole < 0.5) {
      // Background: dense atmospheric fog behind the caveman and cave chamber
      vMask = smoothstep(0.03, 0.22, wy) * (1.0 - smoothstep(0.60, 0.90, wy));
      hMask = smoothstep(0.01, 0.14, wx) * (1.0 - smoothstep(0.86, 0.99, wx));
    } else if (uLayerRole < 1.5) {
      // Midground: flowing fog surrounding the caveman and fire
      vMask = smoothstep(0.04, 0.24, wy) * (1.0 - smoothstep(0.54, 0.86, wy));
      hMask = smoothstep(0.01, 0.14, wx) * (1.0 - smoothstep(0.86, 0.99, wx));
    } else {
      // Foreground: thick rolling fog moving across the cave floor
      vMask = smoothstep(0.01, 0.16, wy) * (1.0 - smoothstep(0.46, 0.84, wy));
      hMask = smoothstep(0.01, 0.11, wx) * (1.0 - smoothstep(0.89, 0.99, wx));
    }

    // Gentle visibility relief so the caveman's face, flames, and headline stay clear
    float clearMod = 1.0;
    if (uClearStrength > 0.001) {
      vec2 clearDelta = (vUv - uClearCenter) / max(uClearRadius, vec2(0.01));
      float clearDist = length(clearDelta + q * 0.28);
      clearMod = mix(1.0 - uClearStrength, 1.0, smoothstep(0.38, 1.30, clearDist));
    }

    // Volumetric self-shadowing & directional firelight scattering (55% fire illumination)
    vec2 lightDir = normalize((uLightUv - vUv) * vec2(uPlaneAspect, 1.0) + vec2(0.0001));
    float dTowardFire = fbm3(pCloud + lightDir * 0.26);
    // Cloud fronts facing the campfire glow brightly; thicker interiors & shadowed backs drop into charcoal
    float frontLit = clamp((baseFbm - dTowardFire) * 3.8 + 0.48, 0.0, 1.0);
    float selfShadow = mix(1.0, 0.56, cloud * (1.0 - frontLit));

    float firePower = uFireIllum * uFireIntensity * uFlicker;
    float nearGlow = exp(-distFire * uLightRadius * 1.90) * firePower;
    float midGlow = exp(-distFire * uLightRadius * 0.98) * firePower;
    float wideGlow = exp(-distFire * uLightRadius * 0.48) * firePower;

    // Warm amber, burnt orange, subtle gold near fire -> smoky charcoal grey in cave shadow (zero purple/pink)
    vec3 charcoalDeep = vec3(0.068, 0.065, 0.064);
    vec3 charcoalSmoke = vec3(0.185, 0.174, 0.166);
    vec3 smokyUmber = vec3(0.34, 0.195, 0.105);
    vec3 burntOrange = vec3(0.76, 0.29, 0.072);
    vec3 warmAmber = vec3(0.94, 0.52, 0.15);
    vec3 subtleGold = vec3(1.04, 0.76, 0.34);

    // Chiaroscuro cloud shading: dark charcoal cores -> lit smoky crests -> burnt orange -> warm amber -> golden rim
    vec3 col = mix(charcoalDeep, charcoalSmoke, clamp(frontLit * 0.60 + billow * 0.40, 0.0, 1.0));
    col = mix(col, smokyUmber, clamp(wideGlow * (0.42 + 0.58 * frontLit), 0.0, 0.82));
    col = mix(col, burntOrange, clamp(midGlow * (0.38 + 0.72 * frontLit), 0.0, 0.86));
    col = mix(col, warmAmber, clamp(nearGlow * (0.34 + 0.76 * frontLit), 0.0, 0.84));
    col *= selfShadow;

    // Forward Mie-like golden edge scattering on wisps and rolling crests facing the fire
    float edgeTranslucency = 0.50 + 0.50 * (1.0 - cloud * 0.70);
    col += subtleGold * nearGlow * frontLit * edgeTranslucency * 0.46;

    float alpha = density * vMask * hMask * clearMod * uOpacity * (0.88 + nearGlow * 0.22);
    if (alpha < 0.004) {
      discard;
    }

    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.85));
  }
`;
export function createCaveVolumetricFogMaterial(options = {}) {
    const [lx, ly] = options.lightUv ?? [0.5, 0.42];
    const [sx, sy] = options.seed ?? [0.0, 0.0];
    const [cx, cy, rx, ry] = options.clearZone ?? [0.5, 0.75, 0.25, 0.25];
    return new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader: caveVolumetricFogFragmentShader,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        uniforms: {
            uTime: { value: 0 },
            uOpacity: { value: 0 },
            uDensity: { value: options.density ?? 0.77 },
            uMovement: { value: options.movement ?? 0.92 },
            uFireIllum: { value: options.fireIllum ?? 0.55 },
            uFireIntensity: { value: 0 },
            uFlicker: { value: 1.0 },
            uSpeed: { value: options.speed ?? 0.26 },
            uNoiseScale: { value: options.noiseScale ?? 2.0 },
            uPlaneAspect: { value: options.planeAspect ?? 2.2 },
            uLayerRole: { value: options.layerRole ?? 0.0 },
            uMobileQuality: { value: options.isMobile ? 1.0 : 0.0 },
            uSeed: { value: new THREE.Vector2(sx, sy) },
            uLightUv: { value: new THREE.Vector2(lx, ly) },
            uLightRadius: { value: options.lightRadius ?? 1.85 },
            uClearCenter: { value: new THREE.Vector2(cx, cy) },
            uClearRadius: { value: new THREE.Vector2(rx, ry) },
            uClearStrength: { value: options.clearStrength ?? 0.0 },
        },
    });
}
