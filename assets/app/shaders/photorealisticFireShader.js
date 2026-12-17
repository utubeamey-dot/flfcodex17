import * as THREE from '../vendor.js';
const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const fireFragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uIntensity;
  uniform float uFlicker;

  varying vec2 vUv;

  // Precision-safe hash for infinite seamless live flame animation
  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  // Smooth quintic value noise (zero blockiness in bright flame curls)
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

  const mat2 ROT = mat2(0.84, -0.54, 0.54, 0.84);

  float fbm4(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    float norm = 0.0;
    for (int i = 0; i < 4; i++) {
      v += a * vnoise(p);
      norm += a;
      p = ROT * p * 2.06 + vec2(13.7, 29.1);
      a *= 0.5;
    }
    return v / norm;
  }

  float fbm3(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    float norm = 0.0;
    for (int i = 0; i < 3; i++) {
      v += a * vnoise(p);
      norm += a;
      p = ROT * p * 2.04 + vec2(7.3, 19.4);
      a *= 0.5;
    }
    return v / norm;
  }

  // Computes an organic, continuously curling flame tongue with zero static parts
  float flameTongue(vec2 uv, float centerX, float baseW, float maxH, float speed, float scale, float seed, float breeze) {
    float h = clamp((uv.y - 0.05) / maxH, 0.0, 1.25);
    if (h <= 0.0 || h >= 1.18) {
      return 0.0;
    }

    float t = uTime * speed;
    // Dynamic rising sway + gentle cave air draft bending upper tips organically
    float wave1 = sin(h * 5.8 - t * 1.65 + seed) * 0.068 * pow(h, 0.85);
    float wave2 = cos(h * 10.2 - t * 2.45 + seed * 1.7) * 0.032 * h;
    float draftLean = breeze * h * h;

    float x = (uv.x - centerX + wave1 + wave2 + draftLean) / max(0.03, baseW * mix(1.05, 0.28, pow(clamp(h, 0.0, 1.0), 0.78)));

    // Double domain-warped upward convection turbulence so internal flame structures constantly curl & split
    vec2 pBase = vec2(x * scale * 0.55 + seed, h * scale * 0.92 - t * 1.15);
    vec2 warp = vec2(
      fbm3(pBase * 0.95 + vec2(2.1, -t * 0.42)) - 0.5,
      fbm3(pBase * 0.95 + vec2(8.4, -t * 0.68)) - 0.5
    );
    float turb = fbm4(pBase + warp * 1.45);
    float detail = fbm3(pBase * 1.85 + warp * 1.9 + vec2(0.0, -t * 0.55));

    // Organic jagged flame silhouette with licking forks
    float radial = abs(x + (turb - 0.5) * 1.05 + (detail - 0.5) * 0.42);
    float profile = 1.0 - smoothstep(0.18, 1.15, radial);

    // Smooth entry out of the logs & ragged tapering flame tips
    float baseIn = smoothstep(0.0, 0.16, h + (turb - 0.5) * 0.09);
    float tipOut = 1.0 - smoothstep(0.28, 1.05, h + (turb - 0.5) * 0.44 + (detail - 0.5) * 0.22);

    float body = profile * baseIn * tipOut * (0.48 + 0.92 * turb + 0.35 * detail);
    return clamp(body, 0.0, 1.45);
  }

  void main() {
    // Organic multi-frequency cave draft (matches the right-to-left cave fog flow)
    float breeze =
      0.042 +
      0.036 * sin(uTime * 1.85) +
      0.024 * cos(uTime * 3.15 + 1.1) +
      0.015 * sin(uTime * 5.4 + 2.3);

    // 5 independent, overlapping, continuously licking flame tongues
    float mainCore = flameTongue(vUv, 0.50, 0.25, 0.84, 2.55, 3.2, 1.4, breeze * 1.05);
    float leftTongue = flameTongue(vUv, 0.415, 0.175, 0.64, 3.15, 3.9, 13.7, breeze * 1.25 - 0.03);
    float rightTongue = flameTongue(vUv, 0.585, 0.170, 0.62, 3.45, 4.1, 27.2, breeze * 0.85 + 0.03);
    float crownLick = flameTongue(vUv, 0.505, 0.155, 0.94, 4.25, 4.8, 41.9, breeze * 1.45);
    float innerHeart = flameTongue(vUv, 0.50, 0.18, 0.46, 3.70, 4.4, 58.3, breeze * 0.55);

    // Combine tongues naturally so flames visibly split, swirl, curl, and lick upward
    float combined =
      mainCore * 0.54 +
      leftTongue * 0.38 +
      rightTongue * 0.36 +
      crownLick * 0.34 +
      innerHeart * 0.44;

    // Live swirling base coal heat right where the wood logs meet (100% time-animated, zero straight edge)
    float baseSwirl = fbm3(vec2(vUv.x * 7.5 + sin(uTime * 2.4) * 0.35, vUv.y * 6.0 - uTime * 3.2));
    float edgeEnv =
      smoothstep(0.03, 0.19, vUv.y + (baseSwirl - 0.5) * 0.06) *
      smoothstep(0.02, 0.16, vUv.x) *
      smoothstep(0.98, 0.84, vUv.x) *
      (1.0 - smoothstep(0.88, 0.99, vUv.y));

    float baseMask = exp(-length((vUv - vec2(0.50, 0.17)) * vec2(3.6, 5.4))) * edgeEnv;
    float baseHeat = baseMask * (0.24 + 0.96 * baseSwirl) * (0.86 + 0.14 * sin(uTime * 9.2 + vUv.x * 14.0));

    // Carve lively internal convection contrast so the core never blows out to a flat white blob
    float internalCurl = fbm3(vec2((vUv.x - 0.5 + breeze * 0.5) * 6.5, vUv.y * 5.5 - uTime * 4.4));
    float curlMod = mix(0.76, 1.18, smoothstep(0.24, 0.80, internalCurl));

    float heat = (combined * curlMod + baseHeat * 0.46) * uIntensity * uFlicker * edgeEnv;

    // Photorealistic blackbody campfire palette with crisp internal ribbons & licking detail
    vec3 cCrimson = vec3(0.78, 0.10, 0.00);   // Deep incandescent crimson edge
    vec3 cEmber   = vec3(1.00, 0.27, 0.00);   // Blazing orange-red
    vec3 cOrange  = vec3(1.00, 0.45, 0.02);   // Vivid campfire orange
    vec3 cGold    = vec3(1.00, 0.72, 0.14);   // Molten amber-gold curls
    vec3 cCore    = vec3(1.00, 0.93, 0.66);   // Crisp hot cream-gold inner licks

    vec3 col = vec3(0.0);
    col = mix(col, cCrimson, smoothstep(0.04, 0.20, heat));
    col = mix(col, cEmber,   smoothstep(0.16, 0.40, heat));
    col = mix(col, cOrange,  smoothstep(0.36, 0.72, heat));
    col = mix(col, cGold,    smoothstep(0.66, 1.12, heat));
    col = mix(col, cCore,    smoothstep(1.04, 1.62, heat));

    // Detached rising fiery wisps & tiny curling embers pinching off the top of the flame
    float wispNoise = fbm3(vec2((vUv.x - 0.5 + breeze * 0.8) * 9.5, vUv.y * 7.5 - uTime * 5.2));
    float wispBand = smoothstep(0.46, 0.80, vUv.y) * (1.0 - smoothstep(0.80, 0.98, vUv.y));
    float wispX = 1.0 - smoothstep(0.04, 0.24, abs(vUv.x - 0.5 + breeze * 0.65));
    float wisps = smoothstep(0.56, 0.84, wispNoise) * wispBand * wispX * edgeEnv;
    col += mix(cEmber, cGold, smoothstep(0.62, 0.84, wispNoise)) * wisps * 0.95 * uIntensity;

    // Live breathing warm heat halo following the dancing flame center (strictly feathered inside quad!)
    vec2 auraCenter = vec2(0.50 - breeze * 0.35, 0.31 + sin(uTime * 6.4) * 0.015);
    float aura = exp(-length((vUv - auraCenter) * vec2(4.0, 3.2))) * 0.18 * uIntensity * uFlicker * edgeEnv;
    col += cEmber * aura;

    float alpha = clamp((smoothstep(0.04, 0.40, heat) + wisps * 0.55 + aura * 0.42) * uOpacity, 0.0, 1.0);
    if (alpha < 0.006) {
      discard;
    }

    gl_FragColor = vec4(col, alpha);
  }
`;
const charcoalFragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uSpread;
  uniform float uFlicker;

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
    for (int i = 0; i < 4; i++) {
      v += a * vnoise(p);
      norm += a;
      p = p * 2.12 + vec2(3.1, 5.7);
      a *= 0.5;
    }
    return v / norm;
  }

  void main() {
    vec2 p = (vUv - vec2(0.5, 0.48)) * vec2(1.0, 1.95);
    float r = length(p);
    float radius = mix(0.10, 0.48, uSpread);

    // Continuously breathing & rippling incandescent ember veins inside the charred logs
    float draftWave = fbm(vUv * 5.5 + vec2(uTime * 0.55, -uTime * 0.35));
    float cracks = abs(fbm(vUv * 15.0 + vec2(draftWave * 0.45, -uTime * 0.65)) - 0.5) * 2.0;
    float vein = 1.0 - smoothstep(0.04, 0.24, cracks);
    float coalMask = fbm(vUv * 10.0 + vec2(uTime * 0.28 + 2.1, -uTime * 0.42 + 4.7));
    float falloff = 1.0 - smoothstep(radius * 0.22, radius, r);

    float breathe = 0.72 + 0.28 * sin(uTime * 4.8 + draftWave * 7.0);
    float heat = falloff * (vein * 0.85 + smoothstep(0.38, 0.82, coalMask) * 0.62) * breathe * uFlicker;

    vec3 col = vec3(0.0);
    col += vec3(1.00, 0.24, 0.00) * smoothstep(0.05, 0.34, heat);
    col += vec3(1.00, 0.48, 0.04) * smoothstep(0.28, 0.64, heat);
    col += vec3(1.00, 0.86, 0.46) * smoothstep(0.60, 0.96, heat);

    float alpha = clamp(heat * uOpacity * 1.18, 0.0, 1.0);
    if (alpha < 0.01) {
      discard;
    }

    gl_FragColor = vec4(col, alpha);
  }
`;
export function createPhotorealisticFireMaterial() {
    return new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader: fireFragmentShader,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
            uTime: { value: 0 },
            uOpacity: { value: 0 },
            uIntensity: { value: 1.0 },
            uFlicker: { value: 1.0 },
        },
    });
}
export function createCharredWoodEmberMaterial() {
    return new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader: charcoalFragmentShader,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
            uTime: { value: 0 },
            uOpacity: { value: 0 },
            uSpread: { value: 0 },
            uFlicker: { value: 1.0 },
        },
    });
}
