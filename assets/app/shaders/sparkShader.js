import * as THREE from '../vendor.js';
const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
/**
 * Cinematic Living Molten Ember & Flame-Seed Shader (Zero Flat Flare)
 * Renders a single organic, writhing incandescent spark ember with double-domain-warped
 * liquid-fire wisps licking upward off its crown, breathing surface convection, and
 * soft volumetric smoky cave-air atmospheric glow — continuously alive even when paused.
 */
const fragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uIntensity;
  uniform float uStreak;
  uniform float uSeed;

  varying vec2 vUv;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return mix(
      mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
      mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    float norm = 0.0;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      v += a * vnoise(p);
      norm += a;
      p = rot * p * 2.04 + vec2(11.7, 19.3);
      a *= 0.5;
    }
    return v / norm;
  }

  void main() {
    if (uOpacity < 0.005) {
      discard;
    }

    // Core sits at lower third (0.5, 0.24) on a tall portrait-friendly plane (1.05 : 1.35)
    // leaving ample vertical room for the curling flame crown & rising liquid-fire wake
    vec2 center = vec2(0.5, 0.24);
    vec2 rawD = vUv - center;
    vec2 d = vec2(rawD.x * 1.05, rawD.y * 1.28);

    // Soft zero-boundary edge feather so the quad border is 100% invisible
    float quadEnv =
      smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x) *
      smoothstep(0.0, 0.10, vUv.y) * smoothstep(1.0, 0.88, vUv.y);

    // Continuous aerodynamic sway & rising thermal curl (always alive with uTime!)
    float riseNorm = clamp(d.y / 0.88, 0.0, 1.0);
    float sway =
      sin(uTime * 5.6 - d.y * 9.5 + uSeed) * 0.024 * smoothstep(0.0, 0.36, max(0.0, d.y)) +
      cos(uTime * 8.9 - d.y * 16.0 + uSeed * 2.3) * 0.010 * smoothstep(0.06, 0.55, max(0.0, d.y));
    vec2 ds = vec2(d.x + sway, d.y);

    // 1. Sculpted molten ember teardrop nucleus (compact, jewel-hot ember seed — NOT a puffy white ball!)
    float dropStretch = mix(1.18, 1.72, uStreak);
    vec2 coreP = vec2(ds.x * 3.15, ds.y * (ds.y < 0.0 ? 3.85 : 2.65 / dropStretch));
    float ang = atan(coreP.y, coreP.x);
    float facet = fbm(vec2(cos(ang) * 2.4 + uTime * 2.8, sin(ang) * 2.4 - uTime * 4.2 + uSeed));
    float breath = 0.90 + 0.10 * sin(uTime * 12.2 + uSeed);
    float rCore = length(coreP) * (0.82 + facet * 0.36) * breath;

    // Razor-crisp white-gold incandescent heart + textured liquid-molten orange-gold ember shell
    float whiteCore = exp(-rCore * rCore * 220.0);
    float surfaceConvection = fbm(coreP * 11.5 - vec2(0.0, uTime * 6.8));
    float emberBody = exp(-rCore * 12.5) * (0.62 + 0.56 * surfaceConvection);

    // 2. Double-domain-warped living flame tongue & curling fire-wisps licking off the ember crown
    float w1 = fbm(vec2(ds.x * 7.8, ds.y * 5.2 - uTime * 5.4 + uSeed)) - 0.5;
    float w2 = fbm(vec2(ds.x * 14.5 + w1 * 1.5, ds.y * 8.8 - uTime * 8.2)) - 0.5;
    vec2 flameP = vec2(ds.x + w1 * 0.058 * (0.35 + riseNorm) + w2 * 0.026, ds.y);

    // Flame height grows gracefully from a lively dancing candle-flicker (hover) into a sweeping comet flame (descent)
    float flameLen = mix(0.28, 0.80, uStreak);
    float fNorm = clamp(flameP.y / max(0.12, flameLen), 0.0, 1.0);
    float flameHalfW = mix(0.052, 0.003, pow(fNorm, 0.58)) * mix(0.86, 1.04, uStreak);
    float tongueNoise = fbm(vec2(flameP.x * 18.0, flameP.y * 8.0 - uTime * 9.0 + uSeed));

    float mainFlame =
      exp(-abs(flameP.x) / max(0.003, flameHalfW)) *
      smoothstep(-0.03, 0.04, flameP.y) *
      (1.0 - smoothstep(0.16, 1.0, fNorm)) *
      (0.36 + 0.98 * tongueNoise) *
      quadEnv;

    // Secondary curling outer wisp that peels off the side of the flame plume
    float wispSide = sin(uTime * 4.6 + ds.y * 12.0) * 0.038 * fNorm;
    float wispNoise = fbm(vec2((ds.x - wispSide) * 22.0, ds.y * 10.5 - uTime * 10.2 + 5.2));
    float outerWisp =
      exp(-abs(ds.x - wispSide) / max(0.004, flameHalfW * 1.38)) *
      smoothstep(0.03, 0.14, ds.y) *
      (1.0 - smoothstep(0.24, 0.92, fNorm)) *
      smoothstep(0.42, 0.78, wispNoise) *
      0.80 * quadEnv;

    // 3. Soft radial volumetric smoky cave-air atmospheric glow (100% organic, ZERO flat horizontal flare!)
    float rScatter = length(vec2(d.x * 1.18, (d.y - 0.04) * 1.02));
    float smokeTex = fbm(vec2(d.x * 3.4 + uTime * 0.40, d.y * 3.4 - uTime * 0.75));
    float innerHalo = exp(-rScatter * 5.8) * (0.68 + 0.44 * smokeTex) * 0.34 * quadEnv;
    float outerMist = exp(-rScatter * 2.5) * (0.65 + 0.48 * smokeTex) * 0.13 * quadEnv;

    // Rich cinema blackbody fire palette: deep crimson-ember -> saturated fire orange -> molten gold -> tight champagne-white heart
    vec3 col = vec3(0.0);
    col += vec3(0.90, 0.20, 0.018) * (outerMist * 1.15 + innerHalo * 0.95 + outerWisp * 0.92);
    col += vec3(1.00, 0.44, 0.045) * (emberBody * 1.05 + mainFlame * 1.02 + outerWisp * 0.52);
    col += vec3(1.00, 0.76, 0.24)  * (emberBody * 0.55 + mainFlame * pow(1.0 - fNorm, 1.45) * 0.80);
    col += vec3(1.00, 0.95, 0.80)  * (whiteCore * 1.55 + mainFlame * pow(1.0 - fNorm, 3.6) * 0.30);

    float flicker = 0.86 + 0.14 * sin(uTime * 18.5 + uSeed) * cos(uTime * 11.7 + uSeed * 1.7);
    col *= uIntensity * flicker;

    float alpha = clamp(
      (whiteCore + emberBody * 0.88 + mainFlame * 0.92 + outerWisp * 0.76 + innerHalo * 0.55 + outerMist * 0.30) * uOpacity,
      0.0,
      1.0
    );
    if (alpha < 0.005) {
      discard;
    }

    gl_FragColor = vec4(col, alpha);
  }
`;
export function createVolumetricSparkMaterial() {
    return new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: {
            uTime: { value: 0 },
            uOpacity: { value: 0 },
            uIntensity: { value: 1.18 },
            uStreak: { value: 0.0 },
            uSeed: { value: 1.37 },
        },
    });
}
