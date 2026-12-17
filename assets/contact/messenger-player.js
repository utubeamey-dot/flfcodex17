// Ultra-Crisp Real-Time GPU Character Animator (Native 2160x2160 RGBA + 9-Tap Catmull-Rom Bicubic + Contrast-Adaptive Sharpening)
// Eliminates all MP4 compression blur, H.264 4:2:0 chroma subsampling, green-screen fringes, and wing cropping
// for Pigeon, Owl, Eagle, and Dragon at native 60-120 FPS high-DPI Retina resolution.

const PAD_SCALE = 0.72; // Birds use symmetric padding. The dragon reserves space on its right.

const QUAD_VERT = `
  attribute vec2 a_pos;
  varying vec2 v_uv;
  void main() {
    v_uv = vec2((a_pos.x + 1.0) * 0.5, 1.0 - (a_pos.y + 1.0) * 0.5);
    gl_Position = vec4(a_pos, 0.0, 1.0);
  }
`;

// Shared 9-tap hardware-accelerated Catmull-Rom Bicubic sampler (GPU Gems / Castano)
// Preserves razor-sharp sub-pixel feather barbs, eye highlights, spectacles & scales during rotation/warp.
const GLSL_BICUBIC = `
  precision highp float;
  uniform sampler2D u_tex;
  uniform vec2 u_srcSize;
  uniform vec2 u_invSrcSize;

  vec4 sampleBicubic(vec2 uv) {
    if (uv.x < 0.0005 || uv.y < 0.0005 || uv.x > 0.9995 || uv.y > 0.9995) {
      return vec4(0.0);
    }
    vec2 samplePos = uv * u_srcSize;
    vec2 texPos1 = floor(samplePos - 0.5) + 0.5;
    vec2 f = samplePos - texPos1;

    vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
    vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
    vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
    vec2 w3 = f * f * (-0.5 + 0.5 * f);

    vec2 w12 = w1 + w2;
    vec2 offset12 = w2 / (w1 + w2);

    vec2 texPos0 = (texPos1 - 1.0) * u_invSrcSize;
    vec2 texPos3 = (texPos1 + 2.0) * u_invSrcSize;
    vec2 texPos12 = (texPos1 + offset12) * u_invSrcSize;

    vec4 result = vec4(0.0);
    result += texture2D(u_tex, vec2(texPos0.x,  texPos0.y))  * w0.x  * w0.y;
    result += texture2D(u_tex, vec2(texPos12.x, texPos0.y))  * w12.x * w0.y;
    result += texture2D(u_tex, vec2(texPos3.x,  texPos0.y))  * w3.x  * w0.y;

    result += texture2D(u_tex, vec2(texPos0.x,  texPos12.y)) * w0.x  * w12.y;
    result += texture2D(u_tex, vec2(texPos12.x, texPos12.y)) * w12.x * w12.y;
    result += texture2D(u_tex, vec2(texPos3.x,  texPos12.y)) * w3.x  * w12.y;

    result += texture2D(u_tex, vec2(texPos0.x,  texPos3.y))  * w0.x  * w3.y;
    result += texture2D(u_tex, vec2(texPos12.x, texPos3.y))  * w12.x * w3.y;
    result += texture2D(u_tex, vec2(texPos3.x,  texPos3.y))  * w3.x  * w3.y;

    // Clamp tiny Catmull-Rom negative lobes cleanly in premultiplied alpha space
    result = max(result, vec4(0.0));
    result.a = clamp(result.a, 0.0, 1.0);
    result.rgb = min(result.rgb, vec3(result.a));
    return result;
  }

  vec4 overPremul(vec4 topPremul, vec4 botPremul) {
    return topPremul + botPremul * (1.0 - topPremul.a);
  }

  vec2 rot2(vec2 p, float ca, float sa) {
    return vec2(p.x * ca - p.y * sa, p.x * sa + p.y * ca);
  }
`;

// Pass 2: Alpha-Aware Contrast-Adaptive Sharpening (AMD FidelityFX CAS inspired)
// Restores crisp micro-feather/scale contrast with zero ringing, zero halo, and pristine alpha edges.
const CAS_FRAG = `
  precision highp float;
  uniform sampler2D u_fbo;
  uniform vec2 u_invOutSize;
  uniform float u_sharpness;
  varying vec2 v_uv;

  void main() {
    // FBO texture has bottom-left origin in WebGL, flip Y cleanly to match display orientation
    vec2 uv = vec2(v_uv.x, 1.0 - v_uv.y);
    vec4 e = texture2D(u_fbo, uv);
    if (e.a < 0.002) {
      gl_FragColor = vec4(0.0);
      return;
    }

    vec4 b = texture2D(u_fbo, uv + vec2(0.0, -u_invOutSize.y));
    vec4 d = texture2D(u_fbo, uv + vec2(-u_invOutSize.x, 0.0));
    vec4 f = texture2D(u_fbo, uv + vec2(u_invOutSize.x, 0.0));
    vec4 h = texture2D(u_fbo, uv + vec2(0.0, u_invOutSize.y));

    // Un-premultiply safely for halo-free contrast sharpening
    vec3 ce = e.rgb / max(e.a, 0.001);
    vec3 cb = b.a > 0.05 ? b.rgb / b.a : ce;
    vec3 cd = d.a > 0.05 ? d.rgb / d.a : ce;
    vec3 cf = f.a > 0.05 ? f.rgb / f.a : ce;
    vec3 ch = h.a > 0.05 ? h.rgb / h.a : ce;

    vec3 mn = min(ce, min(min(cb, cd), min(cf, ch)));
    vec3 mx = max(ce, max(max(cb, cd), max(cf, ch)));

    // Contrast-adaptive weight: sharpens subtle feather/scale detail while preventing clipping
    vec3 amp = clamp(min(mn, 1.0 - mx) / max(mx, vec3(0.001)), 0.0, 1.0);
    amp = sqrt(amp);
    vec3 w = -amp * (0.145 * u_sharpness);

    vec3 avgN = (cb + cd + cf + ch);
    vec3 sharpRgb = clamp((ce + avgN * w) / (1.0 + 4.0 * w), 0.0, 1.0);

    // Taper sharpening slightly right on ultra-thin semi-transparent alpha edges for silky antialiasing
    float interior = smoothstep(0.15, 0.85, e.a);
    vec3 finalRgb = mix(ce, sharpRgb, 0.45 + 0.55 * interior);

    // Subtle micro-clarity boost for tack-sharp 8K presence without shifting artwork colors
    gl_FragColor = vec4(finalRgb * e.a, e.a);
  }
`;

// ============================================================================
// 1. PIGEON FRAGMENT SHADER (8.0s Seamless Friendly Communicator Cycle)
// ============================================================================
const PIGEON_FRAG = `
  ${GLSL_BICUBIC}
  uniform float u_beatPhase;
  uniform float u_loopPhase;
  uniform float u_beatStrength;
  uniform float u_upVel;
  uniform float u_downVel;
  uniform vec2  u_hover;       // (hoverSwayNorm, hoverLiftNorm)
  uniform vec2  u_bodyRot;     // (cosB, sinB)
  uniform vec2  u_headShift;   // (headShiftX, headShiftY)
  uniform vec2  u_headRot;     // (cosH, sinH)
  uniform vec2  u_jawRot;      // (cosJ, sinJ)
  uniform float u_cooAmount;
  uniform float u_blink;
  uniform float u_breathScale;
  uniform float u_scrollBobY;
  uniform vec2  u_scrollRot;   // (cosS, sinS)
  uniform vec2  u_tasselRot;   // (cosT, sinT)
  uniform float u_tailAng;
  varying vec2 v_uv;

  float softWingWave(float ph) {
    return cos(ph - 0.18 * sin(ph));
  }

  float maskPigeonLW(vec2 p) {
    float lSeamX = 0.505 - max(0.0, p.y - 0.5) * 0.62 - max(0.0, 0.44 - p.y) * 0.14;
    float lGapY = p.x < 0.36 ? 0.625 + p.x * 0.11 : 0.665 - (p.x - 0.36) * 0.52;
    return (1.0 - smoothstep(lSeamX - 0.034, lSeamX + 0.014, p.x)) *
           (1.0 - smoothstep(lGapY - 0.02, lGapY + 0.015, p.y));
  }

  float pigeonHeadRightX(float ny) {
    if (ny < 0.352) return 0.750;
    if (ny < 0.362) return mix(0.750, 0.754, (ny - 0.352) / 0.010);
    if (ny < 0.376) return mix(0.754, 0.765, (ny - 0.362) / 0.014);
    if (ny < 0.392) return mix(0.765, 0.772, (ny - 0.376) / 0.016);
    if (ny < 0.404) return 0.772;
    if (ny < 0.411) return mix(0.772, 0.766, (ny - 0.404) / 0.007);
    if (ny < 0.417) return mix(0.766, 0.756, (ny - 0.411) / 0.006);
    if (ny < 0.434) return mix(0.756, 0.748, (ny - 0.417) / 0.017);
    if (ny < 0.454) return mix(0.748, 0.737, (ny - 0.434) / 0.020);
    if (ny < 0.520) return mix(0.737, 0.739, (ny - 0.454) / 0.066);
    return 0.739 + max(0.0, ny - 0.520) * 0.20;
  }

  float maskPigeonRW(vec2 p) {
    float rSeamX = pigeonHeadRightX(p.y);
    // Only tuck strictly behind the lower iridescent neck (never into beak/cheek!)
    float rwLeftPad = smoothstep(0.465, 0.495, p.y) * 0.008;
    return smoothstep(rSeamX - rwLeftPad - 0.0015, rSeamX - rwLeftPad + 0.003, p.x) *
           (1.0 - smoothstep(0.565, 0.625, p.y));
  }

  float maskPigeonTail(vec2 p) {
    float lw = maskPigeonLW(p);
    return (1.0 - smoothstep(0.355, 0.415, p.x)) *
           smoothstep(0.625, 0.665, p.y) *
           (1.0 - lw);
  }

  float maskPigeonBody(vec2 p) {
    float lSeamX = 0.505 - max(0.0, p.y - 0.5) * 0.62 - max(0.0, 0.44 - p.y) * 0.14;
    float lGapY = p.x < 0.36 ? 0.625 + p.x * 0.11 : 0.665 - (p.x - 0.36) * 0.52;
    float lOverlap = smoothstep(0.42, 0.48, p.y) * 0.04;
    float lBodyCut = (1.0 - smoothstep(lSeamX - 0.022 - lOverlap, lSeamX + 0.008 - lOverlap, p.x)) *
                     (1.0 - smoothstep(lGapY - 0.02, lGapY + 0.015, p.y));

    float rSeamX = pigeonHeadRightX(p.y);
    float rBodyCut = smoothstep(rSeamX - 0.0025, rSeamX + 0.0018, p.x) *
                     (1.0 - smoothstep(0.565, 0.625, p.y));
    float tBodyCut = (1.0 - smoothstep(0.305, 0.355, p.x)) * smoothstep(0.63, 0.67, p.y);
    return clamp((1.0 - lBodyCut) * (1.0 - rBodyCut) * (1.0 - tBodyCut), 0.0, 1.0);
  }

  void main() {
    vec2 base = (v_uv - 0.5) / ${PAD_SCALE.toFixed(4)} + 0.5 - u_hover;
    vec2 chestC = vec2(0.612, 0.565);
    vec2 l = rot2(base - chestC, u_bodyRot.x, u_bodyRot.y) + chestC;

    vec4 acc = vec4(0.0);

    // LAYER 1 (BACK): Right Wing + seamless behind-beak feather continuation
    if (l.x > 0.66 && l.x < 1.15 && l.y > -0.09 && l.y < 0.75) {
      vec2 rPiv = vec2(0.735, 0.505);
      vec2 d = l - rPiv;
      float u = clamp(length(d) / 0.35, 0.0, 1.15);
      float skinW = smoothstep(0.15, 0.48, u);
      float wristW = smoothstep(0.32, 0.86, u);
      float localDown = (1.0 - softWingWave(u_beatPhase - 0.52 * u)) * 0.5 * u_beatStrength;
      float wristTrail = u_upVel * 0.13 * wristW;
      float tipFlutter = sin(u_beatPhase * 2.0 + atan(d.y, d.x + 1e-5) * 9.0 + u_loopPhase * 2.0)
                         * 0.015 * wristW * (0.35 + 0.65 * u_downVel);
      float ang = skinW * (localDown * (0.46 + 0.26 * wristW) + wristTrail) + tipFlutter;
      float tuck = 1.0 + u_upVel * 0.065 * wristW + sin(localDown * 3.14159265) * 0.07 * u;
      float ca = cos(-ang), sa = sin(-ang);
      vec2 rw = vec2((d.x * ca - d.y * sa) * tuck, d.x * sa + d.y * ca) + rPiv;
      float rSeamX = pigeonHeadRightX(rw.y);
      float extZone = smoothstep(0.394, 0.412, rw.y);
      float leftEdge = mix(rSeamX - 0.0015, rSeamX - 0.066, extZone);
      float m = smoothstep(leftEdge, leftEdge + mix(0.0045, 0.022, extZone), rw.x) *
                (1.0 - smoothstep(0.565, 0.625, rw.y));
      if (m > 0.002) {
        vec2 sampleUV = rw;
        float ao = 1.0;
        float safeX = rSeamX + 0.008;
        if (rw.x < safeX && extZone > 0.01) {
          float into = safeX - rw.x;
          float delta = into * 1.25;
          float sy = rw.y - delta * 0.24;
          float sx = rw.x + delta;
          float minSx = pigeonHeadRightX(sy) + 0.012;
          if (sx < minSx) sx = minSx + (minSx - sx) * 0.45;
          sampleUV = vec2(sx, sy);
          ao = 1.0 - smoothstep(0.0, 0.036, into) * 0.16;
        }
        vec4 s = sampleBicubic(sampleUV) * m;
        if (s.a > 0.002) {
          vec3 rgb = s.rgb / s.a;
          float shade = (0.97 + localDown * 0.055 - u_upVel * 0.02 * wristW) * ao;
          rgb = clamp(rgb * vec3(shade, shade, (0.98 + localDown * 0.025) * ao), 0.0, 1.0);
          acc = vec4(rgb * s.a, s.a);
        }
      }
    }

    // LAYER 2A (MID-BACK): Fanned Tail Feathers
    if (l.x > -0.08 && l.x < 0.44 && l.y > 0.59 && l.y < 1.06) {
      vec2 tPiv = vec2(0.365, 0.735);
      vec2 d = l - tPiv;
      float u = clamp(length(d) / 0.30, 0.0, 1.0);
      float skinW = smoothstep(0.04, 0.22, u);
      float flutter = sin(u_beatPhase * 2.0 + u * 6.0) * 0.012 * u;
      float ang = -u_tailAng * skinW * (0.4 + 0.6 * u) + flutter;
      vec2 tw = rot2(d, cos(-ang), sin(-ang)) + tPiv;
      float m = maskPigeonTail(tw);
      if (m > 0.002) {
        vec4 s = sampleBicubic(tw) * m;
        if (s.a > 0.002) acc = overPremul(s, acc);
      }
    }

    // LAYER 2B (MID): Body + Chest Breathing + Head Tilt + Blink + Soft Coo + Scroll & Tassel
    if (l.x > 0.24 && l.x < 0.85 && l.y > 0.16 && l.y < 1.06) {
      vec2 sp = l;
      // A. Subtle chest breathing expansion
      if (l.y > 0.45 && l.y < 0.78 && l.x > 0.44 && l.x < 0.76) {
        vec2 bc = (l - chestC) / vec2(0.15, 0.145);
        float d2 = dot(bc, bc);
        if (d2 < 1.0) {
          float bw = (1.0 - d2) * (1.0 - d2);
          float invScale = 1.0 / (1.0 + (u_breathScale - 1.0) * bw);
          sp = chestC + (l - chestC) * invScale;
        }
      }
      // B. Expressive head tilts left & right
      if (sp.y < 0.54 && sp.x > 0.49) {
        float hw = (1.0 - smoothstep(0.415, 0.535, sp.y)) * smoothstep(0.49, 0.56, sp.x);
        if (hw > 0.001) {
          vec2 hPiv = vec2(0.625, 0.482);
          vec2 hp = rot2(sp - u_headShift * hw - hPiv, u_headRot.x, u_headRot.y) + hPiv;
          sp = mix(sp, hp, hw);
        }
      }
      // C. Tiny beak movement (soft cooing lower mandible)
      if (u_cooAmount > 0.005 && sp.y > 0.388 && sp.y < 0.468 && sp.x > 0.662 && sp.x < 0.768) {
        float jw = smoothstep(0.388, 0.408, sp.y) *
                   (1.0 - smoothstep(0.448, 0.468, sp.y)) *
                   smoothstep(0.662, 0.688, sp.x);
        if (jw > 0.001) {
          vec2 jPiv = vec2(0.668, 0.398);
          vec2 jp = rot2(sp - jPiv, u_jawRot.x, u_jawRot.y) + jPiv;
          sp = mix(sp, jp, jw);
        }
      }
      // D. Delicate parchment scroll bob & micro-tilt
      if (sp.y > 0.755) {
        float sw = smoothstep(0.755, 0.805, sp.y);
        vec2 sC = vec2(0.545, 0.825);
        vec2 sRel = sp - vec2(0.0, u_scrollBobY * sw) - sC;
        vec2 sr = rot2(sRel, u_scrollRot.x, u_scrollRot.y) + sC;
        sp = mix(sp, sr, sw);
      }
      // E. Physically coupled hanging tassel swing + breeze flutter
      if (sp.y > 0.882 && sp.x > 0.49 && sp.x < 0.64) {
        float tw = smoothstep(0.882, 0.906, sp.y);
        vec2 tPiv = vec2(0.568, 0.888);
        vec2 td = sp - tPiv;
        float tipFlutter = sin(u_beatPhase * 2.0 + td.y * 65.0) * 0.0016 * tw;
        vec2 tr = rot2(td, u_tasselRot.x, u_tasselRot.y) + tPiv + vec2(tipFlutter, 0.0);
        sp = mix(sp, tr, tw);
      }
      // F. Natural blinking eyelids on BOTH eyes
      float eyeCover = 0.0;
      float eyeCrease = 0.0;
      if (u_blink > 0.02) {
        vec2 e1 = (sp - vec2(0.6431, 0.3583)) / vec2(0.0255, 0.0245);
        float d1 = dot(e1, e1);
        if (d1 < 1.0) {
          float feat = 1.0 - smoothstep(0.58, 1.0, d1);
          float lidLine = -1.0 + u_blink * 1.62;
          float botLine = 1.0 - u_blink * 0.42;
          float upL = 1.0 - smoothstep(lidLine - 0.16, lidLine + 0.09, e1.y);
          float loL = smoothstep(botLine - 0.14, botLine + 0.12, e1.y);
          eyeCover = clamp(max(upL, loL) * feat, 0.0, 1.0);
          float cr1 = (e1.y - lidLine) * 5.0;
          eyeCrease = exp(-(cr1 * cr1)) * feat;
        } else {
          vec2 e2 = (sp - vec2(0.7417, 0.3444)) / vec2(0.0125, 0.0215);
          float d2 = dot(e2, e2);
          if (d2 < 1.0) {
            float feat = 1.0 - smoothstep(0.55, 1.0, d2);
            float lidLine = -1.0 + u_blink * 1.62;
            float upL = 1.0 - smoothstep(lidLine - 0.16, lidLine + 0.09, e2.y);
            eyeCover = clamp(upL * feat, 0.0, 1.0);
            float cr2 = (e2.y - lidLine) * 5.0;
            eyeCrease = exp(-(cr2 * cr2)) * feat;
          }
        }
      }

      float m = maskPigeonBody(sp);
      if (m > 0.002) {
        vec4 s = sampleBicubic(sp) * m;
        if (s.a > 0.002) {
          vec3 rgb = s.rgb / s.a;
          if (eyeCover > 0.01) {
            vec3 lidCol = vec3(104.0 - eyeCrease * 68.0, 118.0 - eyeCrease * 74.0, 140.0 - eyeCrease * 82.0) / 255.0;
            rgb = mix(rgb, lidCol, eyeCover);
          }
          acc = overPremul(vec4(rgb * s.a, s.a), acc);
        }
      }
    }

    // LAYER 3 (FRONT): Detailed Slate-Blue & Warm Rim-Lit Left Wing + secondary feather physics
    if (l.x > -0.14 && l.x < 0.56 && l.y > -0.10 && l.y < 0.90) {
      vec2 lPiv = vec2(0.488, 0.512);
      vec2 d = l - lPiv;
      float u = clamp(length(d) / 0.56, 0.0, 1.15);
      float skinW = smoothstep(0.03, 0.22, u);
      float wristW = smoothstep(0.32, 0.88, u);
      float localDown = (1.0 - softWingWave(u_beatPhase - 0.56 * u)) * 0.5 * u_beatStrength;
      float wristTrail = u_upVel * 0.14 * wristW;
      float featherFlutter = sin(u_beatPhase * 2.0 + atan(d.y, d.x + 1e-5) * 11.0 + u_loopPhase * 2.0)
                             * 0.014 * wristW * (0.35 + 0.65 * u_downVel);
      float ang = skinW * (localDown * (0.46 + 0.26 * wristW) + wristTrail) + featherFlutter;
      float tuck = 1.0 + u_upVel * 0.07 * wristW + sin(localDown * 3.14159265) * 0.065 * u;
      float bendY = skinW * sin(localDown * 3.14159265) * 0.0111 * wristW;
      float ca = cos(ang), sa = sin(ang);
      vec2 db = vec2(d.x, d.y - bendY);
      vec2 lw = vec2((db.x * ca - db.y * sa) * tuck, db.x * sa + db.y * ca) + lPiv;
      float m = maskPigeonLW(lw);
      if (m > 0.002) {
        vec4 s = sampleBicubic(lw) * m;
        if (s.a > 0.002) {
          vec3 rgb = s.rgb / s.a;
          vec3 shade = vec3(
            0.975 + localDown * 0.06 * u - u_upVel * 0.025 * wristW,
            0.985 + localDown * 0.045 * u - u_upVel * 0.02 * wristW,
            0.985 + localDown * 0.025 * u
          );
          rgb = clamp(rgb * shade, 0.0, 1.0);
          acc = overPremul(vec4(rgb * s.a, s.a), acc);
        }
      }
    }

    gl_FragColor = acc;
  }
`;

// ============================================================================
// 2. OWL FRAGMENT SHADER (6.0s Silent Majestic Owl + Wise Head Tilt & Blink)
// ============================================================================
const OWL_FRAG = `
  ${GLSL_BICUBIC}
  uniform float u_beatPhase;
  uniform float u_loopPhase;
  uniform float u_beatStrength;
  uniform float u_upVel;
  uniform float u_downVel;
  uniform vec2  u_hover;
  uniform vec2  u_bodyRot;
  uniform vec2  u_headRot;
  uniform float u_blink;
  uniform float u_breathScale;
  uniform float u_scrollBobY;
  uniform vec2  u_scrollRot;
  uniform float u_tailAng;
  varying vec2 v_uv;

  float owlWingWave(float ph) {
    return cos(ph - 0.25 * sin(ph));
  }

  float maskOwlLW(vec2 p) {
    float lSeamX = 0.440 - max(0.0, p.y - 0.48) * 0.45 - max(0.0, 0.40 - p.y) * 0.12;
    float lGapY = p.x < 0.33 ? 0.642 + p.x * 0.04 : 0.655 - (p.x - 0.33) * 0.62;
    return (1.0 - smoothstep(lSeamX - 0.032, lSeamX + 0.012, p.x)) *
           (1.0 - smoothstep(lGapY - 0.02, lGapY + 0.015, p.y));
  }

  float owlHeadRightX(float ny) {
    if (ny < 0.385) return 0.722;
    if (ny < 0.425) return mix(0.722, 0.742, (ny - 0.385) / 0.040);
    if (ny < 0.465) return mix(0.742, 0.758, (ny - 0.425) / 0.040);
    if (ny < 0.515) return mix(0.758, 0.761, (ny - 0.465) / 0.050);
    if (ny < 0.555) return mix(0.761, 0.746, (ny - 0.515) / 0.040);
    return 0.746 - max(0.0, ny - 0.555) * 0.25;
  }

  float maskOwlRW(vec2 p) {
    float rSeamX = owlHeadRightX(p.y);
    return smoothstep(rSeamX - 0.002, rSeamX + 0.004, p.x) *
           (1.0 - smoothstep(0.56, 0.61, p.y));
  }

  float maskOwlTail(vec2 p) {
    float lw = maskOwlLW(p);
    return (1.0 - smoothstep(0.345, 0.405, p.x)) *
           smoothstep(0.64, 0.68, p.y) *
           (1.0 - lw);
  }

  float maskOwlBody(vec2 p) {
    float lSeamX = 0.440 - max(0.0, p.y - 0.48) * 0.45 - max(0.0, 0.40 - p.y) * 0.12;
    float lGapY = p.x < 0.33 ? 0.642 + p.x * 0.04 : 0.655 - (p.x - 0.33) * 0.62;
    float lOverlap = smoothstep(0.42, 0.47, p.y) * 0.038;
    float lBodyCut = (1.0 - smoothstep(lSeamX - 0.022 - lOverlap, lSeamX + 0.006 - lOverlap, p.x)) *
                     (1.0 - smoothstep(lGapY - 0.02, lGapY + 0.015, p.y));
    float rSeamX = owlHeadRightX(p.y);
    float rBodyCut = smoothstep(rSeamX - 0.003, rSeamX + 0.002, p.x) *
                     (1.0 - smoothstep(0.56, 0.61, p.y));
    float tBodyCut = (1.0 - smoothstep(0.305, 0.355, p.x)) * smoothstep(0.645, 0.685, p.y);
    return clamp((1.0 - lBodyCut) * (1.0 - rBodyCut) * (1.0 - tBodyCut), 0.0, 1.0);
  }

  void main() {
    vec2 base = (v_uv - 0.5) / ${PAD_SCALE.toFixed(4)} + 0.5 - u_hover;
    vec2 bodyC = vec2(0.56, 0.56);
    vec2 l = rot2(base - bodyC, u_bodyRot.x, u_bodyRot.y) + bodyC;

    vec4 acc = vec4(0.0);

    // LAYER 1 (BACK): Right Wing + seamless behind-cheek feather continuation
    if (l.x > 0.64 && l.x < 1.15 && l.y > 0.05 && l.y < 0.85) {
      vec2 rPiv = vec2(0.742, 0.502);
      vec2 d = l - rPiv;
      float u = clamp(length(d) / 0.34, 0.0, 1.12);
      float skinW = smoothstep(0.14, 0.46, u);
      float wristW = smoothstep(0.30, 0.85, u);
      float localDown = (1.0 - owlWingWave(u_beatPhase - 0.54 * u)) * 0.5 * u_beatStrength;
      float tipFlutter = sin(u_beatPhase * 2.0 + atan(d.y, d.x + 1e-5) * 8.0 + u_loopPhase * 2.0) * 0.012 * wristW;
      float ang = skinW * (localDown * (0.52 + 0.28 * u * u) + u_upVel * 0.12 * wristW) + tipFlutter;
      float foreshorten = 1.0 / (1.0 - 0.13 * sin(localDown * 3.14159265) * u);
      float ca = cos(-ang), sa = sin(-ang);
      vec2 rw = vec2((d.x * ca - d.y * sa) * foreshorten, d.x * sa + d.y * ca) + rPiv;
      float rSeamX = owlHeadRightX(rw.y);
      float extZone = smoothstep(0.410, 0.432, rw.y);
      float leftEdge = mix(rSeamX - 0.002, rSeamX - 0.052, extZone);
      float m = smoothstep(leftEdge, leftEdge + mix(0.006, 0.020, extZone), rw.x) *
                (1.0 - smoothstep(0.56, 0.61, rw.y));
      if (m > 0.002) {
        vec2 sampleUV = rw;
        float ao = 1.0;
        float safeX = rSeamX + 0.008;
        if (rw.x < safeX && extZone > 0.01) {
          float into = safeX - rw.x;
          float delta = into * 1.20;
          float sy = rw.y - delta * 0.30;
          float sx = rw.x + delta;
          float minSx = owlHeadRightX(sy) + 0.012;
          if (sx < minSx) sx = minSx + (minSx - sx) * 0.45;
          sampleUV = vec2(sx, sy);
          ao = 1.0 - smoothstep(0.0, 0.036, into) * 0.16;
        }
        vec4 s = sampleBicubic(sampleUV) * m;
        if (s.a > 0.002) {
          vec3 rgb = s.rgb / s.a;
          rgb = clamp(rgb * vec3((1.0 + localDown * 0.05) * ao, (1.0 + localDown * 0.04) * ao, ao), 0.0, 1.0);
          acc = vec4(rgb * s.a, s.a);
        }
      }
    }

    // LAYER 2A (MID-BACK): Barred Tail Fan
    if (l.x > -0.08 && l.x < 0.44 && l.y > 0.58 && l.y < 1.06) {
      vec2 tPiv = vec2(0.365, 0.720);
      vec2 d = l - tPiv;
      float u = clamp(length(d) / 0.30, 0.0, 1.0);
      float skinW = smoothstep(0.04, 0.22, u);
      float ang = -u_tailAng * skinW * (0.35 + 0.65 * u);
      vec2 tw = rot2(d, cos(-ang), sin(-ang)) + tPiv;
      float m = maskOwlTail(tw);
      if (m > 0.002) {
        vec4 s = sampleBicubic(tw) * m;
        if (s.a > 0.002) acc = overPremul(s, acc);
      }
    }

    // LAYER 2B (MID): Core Body + Wise Head + Spectacles + Blinking Golden Eyes + Sealed Letter
    if (l.x > 0.22 && l.x < 0.84 && l.y > 0.26 && l.y < 1.06) {
      vec2 sp = l;
      // Subtle chest breathing
      if (l.y > 0.54 && l.y < 0.80 && l.x > 0.40 && l.x < 0.68) {
        vec2 bc = (l - vec2(0.54, 0.65)) / vec2(0.14, 0.13);
        float d2 = dot(bc, bc);
        if (d2 < 1.0) {
          float bw = (1.0 - d2) * (1.0 - d2);
          sp = vec2(0.54, 0.65) + (l - vec2(0.54, 0.65)) / (1.0 + (u_breathScale - 1.0) * bw);
        }
      }
      // Wise stabilized head tilt (rotates spectacles cleanly with head!)
      if (sp.y < 0.63 && sp.x > 0.43 && sp.x < 0.80) {
        float hw = (1.0 - smoothstep(0.50, 0.62, sp.y)) * smoothstep(0.43, 0.49, sp.x);
        if (hw > 0.001) {
          vec2 hC = vec2(0.61, 0.50);
          vec2 hp = rot2(sp - hC, u_headRot.x, u_headRot.y) + hC;
          sp = mix(sp, hp, hw);
        }
      }
      // Gentle sealed letter & wax-seal sway in talons
      if (sp.y > 0.72 && sp.x > 0.36 && sp.x < 0.80) {
        float sw = smoothstep(0.72, 0.78, sp.y);
        vec2 sC = vec2(0.56, 0.84);
        vec2 sr = rot2(sp - vec2(0.0, u_scrollBobY * sw) - sC, u_scrollRot.x, u_scrollRot.y) + sC;
        sp = mix(sp, sr, sw);
      }

      // Natural barn-owl eyelid blink on BOTH golden eyes (cleanly inside spectacles!)
      float eyeCover = 0.0;
      float eyeCrease = 0.0;
      if (u_blink > 0.02) {
        vec2 e1 = (sp - vec2(0.598, 0.475)) / vec2(0.032, 0.033);
        float d1 = dot(e1, e1);
        if (d1 < 1.0) {
          float feat = 1.0 - smoothstep(0.56, 1.0, d1);
          float lidLine = -1.0 + u_blink * 1.62;
          float botLine = 1.0 - u_blink * 0.42;
          float upL = 1.0 - smoothstep(lidLine - 0.15, lidLine + 0.09, e1.y);
          float loL = smoothstep(botLine - 0.14, botLine + 0.12, e1.y);
          eyeCover = clamp(max(upL, loL) * feat, 0.0, 1.0);
          float cr1 = (e1.y - lidLine) * 5.0;
          eyeCrease = exp(-(cr1 * cr1)) * feat;
        } else {
          vec2 e2 = (sp - vec2(0.703, 0.470)) / vec2(0.025, 0.034);
          float d2 = dot(e2, e2);
          if (d2 < 1.0) {
            float feat = 1.0 - smoothstep(0.56, 1.0, d2);
            float lidLine = -1.0 + u_blink * 1.62;
            float botLine = 1.0 - u_blink * 0.42;
            float upL = 1.0 - smoothstep(lidLine - 0.15, lidLine + 0.09, e2.y);
            float loL = smoothstep(botLine - 0.14, botLine + 0.12, e2.y);
            eyeCover = clamp(max(upL, loL) * feat, 0.0, 1.0);
            float cr2 = (e2.y - lidLine) * 5.0;
            eyeCrease = exp(-(cr2 * cr2)) * feat;
          }
        }
      }

      float m = maskOwlBody(sp);
      if (m > 0.002) {
        vec4 s = sampleBicubic(sp) * m;
        if (s.a > 0.002) {
          vec3 rgb = s.rgb / s.a;
          if (eyeCover > 0.01) {
            // Preserve the thin bright brass wire spectacle rim if it crosses the eye edge
            float isBrassRim = smoothstep(0.45, 0.72, rgb.r) * smoothstep(0.32, 0.58, rgb.g) * (1.0 - smoothstep(0.38, 0.58, rgb.b)) * 0.35;
            vec3 lidCol = vec3(222.0 - eyeCrease * 126.0, 198.0 - eyeCrease * 122.0, 168.0 - eyeCrease * 112.0) / 255.0;
            rgb = mix(rgb, lidCol, eyeCover * (1.0 - isBrassRim));
          }
          acc = overPremul(vec4(rgb * s.a, s.a), acc);
        }
      }
    }

    // LAYER 3 (FRONT): Huge Golden-Barred Foreground Left Wing (100% Uncropped!)
    if (l.x > -0.18 && l.x < 0.54 && l.y > -0.14 && l.y < 0.94) {
      vec2 lPiv = vec2(0.432, 0.495);
      vec2 d = l - lPiv;
      float u = clamp(length(d) / 0.58, 0.0, 1.15);
      float skinW = smoothstep(0.03, 0.22, u);
      float wristW = smoothstep(0.32, 0.88, u);
      float localDown = (1.0 - owlWingWave(u_beatPhase - 0.60 * u)) * 0.5 * u_beatStrength;
      float featherFlutter = sin(u_beatPhase * 2.0 + atan(d.y, d.x + 1e-5) * 10.0 + u_loopPhase * 2.0) * 0.012 * wristW;
      float ang = skinW * (localDown * (0.56 + 0.28 * u * u) + u_upVel * 0.13 * wristW) + featherFlutter;
      float foreshortenX = 1.0 / (1.0 - 0.15 * localDown * u);
      float bendY = skinW * sin(localDown * 3.14159265) * 0.014 * u * u;
      float ca = cos(ang), sa = sin(ang);
      vec2 db = vec2(d.x, d.y - bendY);
      vec2 lw = vec2((db.x * ca - db.y * sa) * foreshortenX, db.x * sa + db.y * ca) + lPiv;
      float m = maskOwlLW(lw);
      if (m > 0.002) {
        vec4 s = sampleBicubic(lw) * m;
        if (s.a > 0.002) {
          vec3 rgb = s.rgb / s.a;
          vec3 shade = vec3(
            1.0 + localDown * 0.065 * u - (1.0 - localDown) * 0.02,
            1.0 + localDown * 0.045 * u,
            1.0 + localDown * 0.02 * u
          );
          rgb = clamp(rgb * shade, 0.0, 1.0);
          acc = overPremul(vec4(rgb * s.a, s.a), acc);
        }
      }
    }

    gl_FragColor = acc;
  }
`;

// ============================================================================
// 3. EAGLE FRAGMENT SHADER (6.0s Powerful Mountain Eagle + Blink + Screech)
// ============================================================================
const EAGLE_FRAG = `
  ${GLSL_BICUBIC}
  uniform float u_beatPhase;
  uniform float u_loopPhase;
  uniform float u_beatStrength;
  uniform float u_upVel;
  uniform float u_downVel;
  uniform vec2  u_hover;
  uniform vec2  u_bodyRot;
  uniform float u_headShiftX;
  uniform vec2  u_headRot;
  uniform vec2  u_jawRot;
  uniform float u_blink;
  uniform float u_breathScale;
  uniform float u_tailAng;
  varying vec2 v_uv;

  float eagleWave(float ph) {
    return cos(ph) + 0.16 * sin(2.0 * ph);
  }

  float maskEagleLW(vec2 p) {
    float lSeamX = 0.482 - max(0.0, p.y - 0.49) * 0.65 - max(0.0, 0.4 - p.y) * 0.14;
    float lGapY = p.x < 0.34 ? 0.552 + p.x * 0.04 : 0.566 - (p.x - 0.34) * 0.25;
    return (1.0 - smoothstep(lSeamX - 0.036, lSeamX + 0.016, p.x)) *
           (1.0 - smoothstep(lGapY - 0.018, lGapY + 0.015, p.y));
  }

  float eagleBeakEdgeX(float ny) {
    if (ny < 0.354) return 0.748;
    if (ny < 0.364) return mix(0.748, 0.758, (ny - 0.354) / 0.010);
    if (ny < 0.378) return mix(0.758, 0.769, (ny - 0.364) / 0.014);
    if (ny < 0.396) return mix(0.769, 0.774, (ny - 0.378) / 0.018);
    if (ny < 0.410) return mix(0.774, 0.773, (ny - 0.396) / 0.014);
    if (ny < 0.422) return mix(0.773, 0.766, (ny - 0.410) / 0.012);
    if (ny < 0.431) return mix(0.766, 0.760, (ny - 0.422) / 0.009);
    if (ny < 0.435) return mix(0.760, 0.746, (ny - 0.431) / 0.004);
    if (ny < 0.449) return mix(0.746, 0.744, (ny - 0.435) / 0.014);
    if (ny < 0.460) return mix(0.744, 0.715, (ny - 0.449) / 0.011);
    if (ny < 0.478) return mix(0.715, 0.701, (ny - 0.460) / 0.018);
    if (ny < 0.515) return mix(0.701, 0.694, (ny - 0.478) / 0.037);
    return 0.694 - max(0.0, ny - 0.515) * 0.14;
  }

  float maskEagleRW(vec2 p) {
    float beakEdgeX = eagleBeakEdgeX(p.y);
    // Only tuck strictly behind lower white neck feathers (never invade yellow beak!)
    float rwLeftPad = smoothstep(0.468, 0.498, p.y) * 0.008;
    return smoothstep(beakEdgeX - rwLeftPad - 0.0015, beakEdgeX - rwLeftPad + 0.003, p.x) *
           (1.0 - smoothstep(0.555, 0.605, p.y));
  }

  float maskEagleTail(vec2 p) {
    float lw = maskEagleLW(p);
    float tailRightX = p.y < 0.69 ? 0.348 : 0.342;
    return (1.0 - smoothstep(tailRightX - 0.018, tailRightX + 0.008, p.x)) *
           smoothstep(0.535, 0.572, p.y) *
           (1.0 - lw);
  }

  float maskEagleBody(vec2 p) {
    float lSeamX = 0.482 - max(0.0, p.y - 0.49) * 0.65 - max(0.0, 0.4 - p.y) * 0.14;
    float lGapY = p.x < 0.34 ? 0.552 + p.x * 0.04 : 0.566 - (p.x - 0.34) * 0.25;
    float lOverlap = smoothstep(0.41, 0.47, p.y) * 0.044;
    float lBodyCut = (1.0 - smoothstep(lSeamX - 0.022 - lOverlap, lSeamX + 0.008 - lOverlap, p.x)) *
                     (1.0 - smoothstep(lGapY - 0.018, lGapY + 0.015, p.y));
    float beakEdgeX = eagleBeakEdgeX(p.y);
    float rBodyCut = smoothstep(beakEdgeX - 0.0025, beakEdgeX + 0.0018, p.x) *
                     (1.0 - smoothstep(0.555, 0.605, p.y));
    float tailRightX = p.y < 0.69 ? 0.348 : 0.342;
    float tBodyCut = (1.0 - smoothstep(tailRightX - 0.016, tailRightX + 0.004, p.x)) *
                     smoothstep(0.542, 0.578, p.y);
    return clamp((1.0 - lBodyCut) * (1.0 - rBodyCut) * (1.0 - tBodyCut), 0.0, 1.0);
  }

  void main() {
    vec2 base = (v_uv - 0.5) / ${PAD_SCALE.toFixed(4)} + 0.5 - u_hover;
    vec2 bodyC = vec2(0.54, 0.54);
    vec2 l = rot2(base - bodyC, u_bodyRot.x, u_bodyRot.y) + bodyC;

    vec4 acc = vec4(0.0);

    // LAYER 1 (BACK): Right Wing + seamless behind-beak/chin feather continuation
    if (l.x > 0.62 && l.x < 1.18 && l.y > -0.10 && l.y < 0.78) {
      vec2 rPiv = vec2(0.712, 0.488);
      vec2 d = l - rPiv;
      float u = clamp(length(d) / 0.36, 0.0, 1.15);
      float skinW = smoothstep(0.15, 0.48, u);
      float wristW = smoothstep(0.32, 0.85, u);
      float localDown = (1.0 - eagleWave(u_beatPhase - 0.56 * u)) * 0.5 * u_beatStrength;
      float wristTrail = u_upVel * 0.15 * wristW;
      float flutter = sin(u_beatPhase * 2.0 + atan(d.y, d.x + 1e-5) * 9.0 + u_loopPhase * 2.0) * 0.012 * wristW;
      float ang = skinW * (localDown * (0.50 + 0.30 * wristW) + wristTrail) + flutter;
      float tuck = 1.0 + u_upVel * 0.075 * wristW + sin(localDown * 3.14159265) * 0.08 * u;
      float ca = cos(-ang), sa = sin(-ang);
      vec2 rw = vec2((d.x * ca - d.y * sa) * tuck, d.x * sa + d.y * ca) + rPiv;
      float beakEdgeX = eagleBeakEdgeX(rw.y);
      float m = smoothstep(beakEdgeX - 0.070, beakEdgeX - 0.048, rw.x) *
                (1.0 - smoothstep(0.555, 0.605, rw.y));
      if (m > 0.002) {
        vec2 sampleUV = rw;
        float ao = 1.0;
        float safeX = beakEdgeX + 0.012;
        if (rw.x < safeX) {
          float into = safeX - rw.x;
          float delta = into * 1.40;
          float sy = rw.y - delta * 0.56;
          float sx = rw.x + delta;
          float minSx = eagleBeakEdgeX(sy) + 0.016;
          if (sx < minSx) sx = minSx + (minSx - sx) * 0.45;
          sampleUV = vec2(sx, sy);
          ao = 1.0 - smoothstep(0.0, 0.038, into) * 0.18;
        }
        vec4 s = sampleBicubic(sampleUV) * m;
        if (s.a > 0.002) {
          vec3 rgb = s.rgb / s.a;
          float shade = (0.96 + localDown * 0.07 - u_upVel * 0.03 * wristW) * ao;
          rgb = clamp(rgb * vec3(shade, shade, (0.97 + localDown * 0.03) * ao), 0.0, 1.0);
          acc = vec4(rgb * s.a, s.a);
        }
      }
    }

    // LAYER 2A (MID-BACK): White Tail Fan
    if (l.x > -0.10 && l.x < 0.42 && l.y > 0.48 && l.y < 1.06) {
      vec2 tPiv = vec2(0.345, 0.625);
      vec2 d = l - tPiv;
      float u = clamp(length(d) / 0.30, 0.0, 1.0);
      float skinW = smoothstep(0.04, 0.22, u);
      float ang = -u_tailAng * skinW * (0.4 + 0.6 * u);
      vec2 tw = rot2(d, cos(-ang), sin(-ang)) + tPiv;
      float m = maskEagleTail(tw);
      if (m > 0.002) {
        vec4 s = sampleBicubic(tw) * m;
        if (s.a > 0.002) acc = overPremul(s, acc);
      }
    }

    // LAYER 2B (MID): Core Body + Animated Eagle Face (Proud Head Scan, Blink & Beak Screech)
    if (l.x > 0.22 && l.x < 0.85 && l.y > 0.22 && l.y < 1.04) {
      vec2 sp = l;
      // Subtle chest breathing
      if (l.y > 0.48 && l.y < 0.74 && l.x > 0.40 && l.x < 0.66) {
        vec2 bc = (l - vec2(0.53, 0.60)) / vec2(0.14, 0.13);
        float d2 = dot(bc, bc);
        if (d2 < 1.0) {
          float bw = (1.0 - d2) * (1.0 - d2);
          sp = vec2(0.53, 0.60) + (l - vec2(0.53, 0.60)) / (1.0 + (u_breathScale - 1.0) * bw);
        }
      }
      // Head rotation & forward thrust
      if (sp.y < 0.56 && sp.x > 0.48) {
        float hw = (1.0 - smoothstep(0.42, 0.56, sp.y)) * smoothstep(0.47, 0.53, sp.x);
        if (hw > 0.001) {
          vec2 hC = vec2(0.61, 0.45);
          vec2 hp = rot2(sp - vec2(u_headShiftX * hw, 0.0) - hC, u_headRot.x, u_headRot.y) + hC;
          sp = mix(sp, hp, hw);
        }
      }
      // Lower hooked beak screech articulation (smooth chin fade avoids yellow rim pinch)
      if (sp.y > 0.398 && sp.y < 0.488 && sp.x > 0.665 && sp.x < 0.775) {
        float jw = smoothstep(0.398, 0.418, sp.y) *
                   (1.0 - smoothstep(0.458, 0.488, sp.y)) *
                   smoothstep(0.665, 0.690, sp.x);
        if (jw > 0.001) {
          vec2 jPiv = vec2(0.688, 0.408);
          vec2 jp = rot2(sp - jPiv, u_jawRot.x, u_jawRot.y) + jPiv;
          sp = mix(sp, jp, jw);
        }
      }
      // Crisp feathered eagle eyelid blink
      float eyeCover = 0.0;
      float eyeCrease = 0.0;
      if (u_blink > 0.02) {
        vec2 ed = (sp - vec2(0.664, 0.369)) / vec2(0.0175, 0.0125);
        float d2 = dot(ed, ed);
        if (d2 < 1.0) {
          float feat = 1.0 - smoothstep(0.62, 1.0, d2);
          float lidLine = -1.0 + u_blink * 1.55;
          float botLine = 1.0 - u_blink * 0.45;
          float upL = 1.0 - smoothstep(lidLine - 0.16, lidLine + 0.08, ed.y);
          float loL = smoothstep(botLine - 0.14, botLine + 0.12, ed.y);
          eyeCover = clamp(max(upL, loL) * feat, 0.0, 1.0);
          float cre = (ed.y - lidLine) * 5.2;
          eyeCrease = exp(-(cre * cre)) * feat;
        }
      }

      float m = maskEagleBody(sp);
      if (m > 0.002) {
        vec4 s = sampleBicubic(sp) * m;
        if (s.a > 0.002) {
          vec3 rgb = s.rgb / s.a;
          if (eyeCover > 0.01) {
            vec3 lidCol = vec3(204.0 - eyeCrease * 112.0, 190.0 - eyeCrease * 108.0, 170.0 - eyeCrease * 98.0) / 255.0;
            rgb = mix(rgb, lidCol, eyeCover);
          }
          acc = overPremul(vec4(rgb * s.a, s.a), acc);
        }
      }
    }

    // LAYER 3 (FRONT): Massive Golden-Brown Left Wing (Zero Cropping!)
    if (l.x > -0.18 && l.x < 0.56 && l.y > -0.12 && l.y < 0.96) {
      vec2 lPiv = vec2(0.455, 0.45);
      vec2 d = l - lPiv;
      float u = clamp(length(d) / 0.58, 0.0, 1.15);
      float skinW = smoothstep(0.03, 0.22, u);
      float wristW = smoothstep(0.32, 0.88, u);
      float localDown = (1.0 - eagleWave(u_beatPhase - 0.60 * u)) * 0.5 * u_beatStrength;
      float wristTrail = u_upVel * 0.17 * wristW;
      float flutter = sin(u_beatPhase * 2.0 + atan(d.y, d.x + 1e-5) * 10.0 + u_loopPhase * 2.0) * 0.013 * wristW;
      float ang = skinW * (localDown * (0.58 + 0.34 * wristW) + wristTrail) + flutter;
      float tuck = 1.0 + u_upVel * 0.09 * wristW + sin(localDown * 3.14159265) * 0.08 * u;
      float bendY = skinW * sin(localDown * 3.14159265) * 0.0153 * wristW;
      float ca = cos(ang), sa = sin(ang);
      vec2 db = vec2(d.x, d.y - bendY);
      vec2 lw = vec2((db.x * ca - db.y * sa) * tuck, db.x * sa + db.y * ca) + lPiv;
      float m = maskEagleLW(lw);
      if (m > 0.002) {
        vec4 s = sampleBicubic(lw) * m;
        if (s.a > 0.002) {
          vec3 rgb = s.rgb / s.a;
          vec3 shade = vec3(
            0.97 + localDown * 0.075 * u - u_upVel * 0.035 * wristW,
            0.98 + localDown * 0.055 * u - u_upVel * 0.03 * wristW,
            0.98 + localDown * 0.03 * u
          );
          rgb = clamp(rgb * shade, 0.0, 1.0);
          acc = overPremul(vec4(rgb * s.a, s.a), acc);
        }
      }
    }

    gl_FragColor = acc;
  }
`;

// ============================================================================
// 4. DRAGON FRAGMENT SHADER (7.0s Fire-Breathing Dragon + Volumetric HDR Fire)
// ============================================================================
const DRAGON_FRAG = `
  ${GLSL_BICUBIC}
  uniform float u_norm;
  uniform float u_beatPhase;
  uniform float u_beatStrength;
  uniform float u_upVel;
  uniform vec2  u_hover;
  uniform vec2  u_bodyRot;
  uniform vec2  u_headShift;
  uniform vec2  u_headRot;
  uniform vec2  u_jawRot;
  uniform float u_jawAngle;
  uniform float u_jawOpen;
  uniform float u_firePower;
  uniform float u_fireLength;
  uniform float u_emberGlow;
  uniform float u_blink;
  uniform float u_tailSwing;
  uniform vec2  u_mouthBase;
  varying vec2 v_uv;

  float dragonWave(float ph) {
    return cos(ph) + 0.19 * sin(2.0 * ph);
  }

  float dragonSeamX(float ny) {
    if (ny < 0.244) return 0.465;
    if (ny < 0.256) return mix(0.465, 0.558, smoothstep(0.244, 0.256, ny));
    if (ny < 0.354) return mix(0.558, 0.592, smoothstep(0.256, 0.354, ny));
    return 0.592 - smoothstep(0.354, 0.472, ny) * 0.138;
  }

  float maskDragonLW(vec2 p) {
    float lSeamX = dragonSeamX(p.y);
    float wL = mix(0.008, 0.028, smoothstep(0.350, 0.405, p.y));
    float wR = mix(0.006, 0.012, smoothstep(0.350, 0.405, p.y));
    return (1.0 - smoothstep(lSeamX - wL, lSeamX + wR, p.x)) *
           (1.0 - smoothstep(0.455, 0.492, p.y));
  }

  float dragonTailCutX(float ny) {
    if (ny < 0.56) return 0.368;
    if (ny < 0.775) return 0.368 - smoothstep(0.56, 0.67, ny) * 0.052;
    return 0.65;
  }

  float maskDragonTail(vec2 p) {
    float lw = maskDragonLW(p);
    float tailCutX = dragonTailCutX(p.y);
    float tlUpper = (1.0 - smoothstep(tailCutX - 0.02, tailCutX + 0.01, p.x)) *
                    smoothstep(0.475, 0.515, p.y) * (1.0 - lw);
    float tlLower = smoothstep(0.775, 0.792, p.y) * (1.0 - smoothstep(0.58, 0.63, p.x));
    return clamp(max(tlUpper, tlLower), 0.0, 1.0);
  }

  float maskDragonBody(vec2 p) {
    float lSeamX = dragonSeamX(p.y);
    float lOverlap = smoothstep(0.362, 0.435, p.y) * 0.032;
    float wL = mix(0.006, 0.020, smoothstep(0.350, 0.405, p.y));
    float wR = mix(0.006, 0.008, smoothstep(0.350, 0.405, p.y));
    float lBodyCut = (1.0 - smoothstep(lSeamX - wL - lOverlap, lSeamX + wR - lOverlap, p.x)) *
                     (1.0 - smoothstep(0.455, 0.492, p.y));
    float tailCutX = dragonTailCutX(p.y);
    float tBodyCut = clamp(max(
      (1.0 - smoothstep(tailCutX - 0.018, tailCutX + 0.006, p.x)) * smoothstep(0.482, 0.525, p.y),
      smoothstep(0.776, 0.794, p.y) * (1.0 - smoothstep(0.58, 0.63, p.x))
    ), 0.0, 1.0);
    return clamp((1.0 - lBodyCut) * (1.0 - tBodyCut), 0.0, 1.0);
  }

  // Gradient-free lattice noise. Drift the larger eddies downstream and
  // let the small ones shear faster along the edges of the jet.
  float gasHash(vec2 p) {
    vec3 h = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973));
    h += dot(h, h.yzx + 33.33);
    return fract((h.x + h.y) * h.z);
  }

  float gasNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f*f*(3.0-2.0*f);
    return mix(mix(gasHash(i), gasHash(i + vec2(1,0)), f.x),
               mix(gasHash(i + vec2(0,1)), gasHash(i + vec2(1,1)), f.x), f.y);
  }

  float eddies(vec2 p) {
    mat2 turn = mat2(1.62,1.18,-1.18,1.62);
    float n = 0.53 * gasNoise(p);
    p = turn*p + 17.8;
    n += 0.27 * gasNoise(p);
    p = turn*p - 9.2;
    n += 0.14 * gasNoise(p);
    return n + 0.06 * gasNoise(turn*p);
  }

  vec4 breatheFire(vec2 offset) {
    float time = u_norm * 7.0;
    // Local coordinates follow the head, including its tilt on recoil.
    vec2 q = rot2(offset, u_headRot.x, u_headRot.y);
    float x = q.x / 0.414;
    float flow = time * 3.45;
    float power = u_firePower;
    float travel = max(0.0, x);
    float lift = travel*travel * (0.096 + 0.044*(1.0-power));
    float y = q.y + lift;
    float pulse = 0.5 + 0.5*sin(9.0*x - 16.0*time);
    float curl = (gasNoise(vec2(x*3.6-flow, time*1.15)) - 0.5);
    y += travel*(0.066*curl + 0.009*sin(12.5*x - time*10.0));
    float width = (0.010 + 0.091 * smoothstep(-0.08,0.91,travel))
                  * (0.66 + 0.34*power) * (0.96 + 0.08*pulse);
    float t = y / width;
    float inlet = smoothstep(-0.06,0.035,x);
    float front = u_fireLength * (0.96 + 0.042*pulse);
    float strength = power * inlet;
    vec3 light = vec3(0.0);
    float alpha = 0.0;
    if (abs(t) < 2.3 && x > -0.06 && x < front+0.28) {
      // Stretch the hot gas near the mouth. Downstream the roll-up
      // displaces both the contour and the internal temperature field.
      vec2 p = vec2(x*4.5 - flow*1.6, y*21.0 + 0.25*sin(time*4.0));
      vec2 warp = vec2(gasNoise(p + 5.1), gasNoise(p.yx - 6.2)) - 0.5;
      float density = eddies(p*1.4 + warp*(0.8+0.65*travel)) - 0.5;
      float filament = eddies(vec2(x*9.3-flow*3.2, y*76.0) + warp*1.6 + density*0.75) - 0.5;
      float fringe = eddies(vec2(x*27.0-flow*8.6,y*136.0)+warp*2.0) - 0.5;
      float roll = smoothstep(0.0,0.63,travel);
      float edge = abs(t + warp.y * roll * 0.86) + (0.42 + roll) * (density + filament*0.93 + fringe*0.39);
      float tip = front - x - (0.13 + 0.59*roll) * (density + 0.76*filament + 0.26*fringe);
      float fuel = (1.0-smoothstep(0.32,1.21,edge)) * smoothstep(-0.08,0.39,tip);
      float heat = clamp(1.12 - 0.57*edge - 0.79*travel - 0.44*filament - 0.18*fringe
                         + 0.14*pulse - (1.0-power)*0.32, 0.0, 1.0);
      vec3 color = mix(vec3(0.68,0.052,0.009), vec3(1.,0.32,0.018), smoothstep(0.,0.38,heat));
      color = mix(color, vec3(1.,0.78,0.17), smoothstep(0.26,0.76,heat));
      color = mix(color, vec3(1.,0.985,0.84), smoothstep(0.65,1.,heat));
      alpha = smoothstep(0.004,0.74,fuel) * strength;
      light = color * alpha;
    }
    // Localized radiance in the surrounding air, fading through the tail.
    float halo = exp(-abs(y)/(0.032 + 0.060*travel)) * smoothstep(-0.18,0.12,x)
                 * (1.0-smoothstep(0.2,front+0.26,x)) * power;
    light += vec3(0.60,0.187,0.012) * halo * (1.0-alpha);
    alpha += (1.0-alpha) * 0.19 * halo;

    // Thin, ballistic cinders stretch in the direction of travel. Each
    // particle cools and peels away as it loses forward momentum.
    for (int i=0; i<13; ++i) {
      float id = float(i);
      float seed = fract(id * 0.61803 + 0.15);
      float age = fract(time*(1.32+seed*0.9)+id*0.397);
      float sx = 0.08 + age*(1.42 - 0.36*age);
      float spread = (fract(id*0.3812+0.21)-0.5)*0.32;
      float sy = spread*age - 0.132*age*age;
      vec2 d = vec2((x-sx)*0.414,q.y-sy);
      d.y -= d.x * (spread - 0.264*age) / (0.59-0.30*age);
      vec2 r = d/vec2(0.007+seed*0.011,0.0018+seed*0.0023);
      float spark = max(0.0,1.0-dot(r,r)) * smoothstep(0.1,0.42,age)
                    * (1.0-smoothstep(0.64,1.0,age)) * smoothstep(sx-0.28,sx,front);
      light += vec3(1.0,0.84-0.53*age,0.24) * spark * power;
      alpha = max(alpha, spark * power);
    }
    float fade = 1.0 - smoothstep(1.30,1.405,offset.x + u_mouthBase.x);
    float after = smoothstep(0.59,0.71,u_norm) * (1.0-smoothstep(0.71,0.845,u_norm));
    if (after > 0.0 && x > 0.0) {
      float drift = (u_norm-0.61)*0.78;
      float ash = eddies(vec2(6.0*x-flow, 29.0*(y+drift))+curl*1.65);
      float haze = (1.0-smoothstep(0.0,0.11,abs(y+drift+0.13*(ash-0.5)))) *
                   smoothstep(0.02,0.44,x) * (1.0-smoothstep(0.72,1.19,x));
      float smoke = haze * smoothstep(0.27,0.78,ash) * after * 0.42 * (1.0-alpha);
      light += vec3(0.57,0.43,0.34)*smoke;
      alpha += smoke;
    }
    return vec4(min(light, vec3(1.0)),alpha) * fade;
  }

  void main() {
    // Reserve more of this canvas for the exhale than for the trailing wing.
    vec2 base = (v_uv - 0.5) / 0.625 + vec2(0.64, 0.5) - u_hover;
    vec2 bodyC = vec2(0.62, 0.48);
    vec2 l = rot2(base - bodyC, u_bodyRot.x, u_bodyRot.y) + bodyC;

    vec4 acc = vec4(0.0);

    // LAYER 1 (MID-BACK): Organic S-Curve Whipping Scaly Tail
    if (l.x > -0.10 && l.x < 0.66 && l.y > 0.45 && l.y < 1.12) {
      vec2 tPiv = vec2(0.365, 0.555);
      vec2 d = l - tPiv;
      float u = clamp(length(d) / 0.50, 0.0, 1.1);
      float skinW = smoothstep(0.05, 0.24, u);
      float waveAng = skinW * (u_tailSwing * (0.45 + 0.55 * u) + sin(u_beatPhase - 2.3 * u) * 0.095 * u * u);
      vec2 tw = rot2(d, cos(-waveAng), sin(-waveAng)) + tPiv;
      float m = maskDragonTail(tw);
      if (m > 0.002) {
        vec4 s = sampleBicubic(tw) * m;
        if (s.a > 0.002) acc = s;
      }
    }

    // LAYER 2 (MID): Unified Dragon Body + Head + Horns + Blinking Glowing Eyes + Roaring Jaw
    if (l.x > 0.26 && l.x < 1.07 && l.y > -0.12 && l.y < 0.85) {
      vec2 sp = l;
      bool inHead = false;
      float inOpenMouthCavity = 0.0;
      float eyeLidCover = 0.0;
      float eyeLidCrease = 0.0;
      float eyeIrisGlow = 0.0;

      if (l.y < 0.43 && l.x > 0.54) {
        float hw = (1.0 - smoothstep(0.29, 0.43, l.y)) * smoothstep(0.54, 0.66, l.x);
        if (hw > 0.001) {
          inHead = true;
          vec2 hC = vec2(0.755, 0.255);
          vec2 hp = rot2(l - u_headShift * hw - hC, u_headRot.x, u_headRot.y) + hC;
          sp = mix(l, hp, hw);
        }
      }

      if (u_jawOpen > 0.01 && sp.x > 0.79 && sp.x < 0.99 && sp.y > 0.235 && sp.y < 0.38) {
        float jawPivX = 0.812;
        float jawPivY = 0.258;
        float mouthLineY = 0.258 + (sp.x - 0.812) * 0.03;
        float jawGapY = mouthLineY + max(0.0, sp.x - jawPivX) * tan(u_jawAngle);
        if (sp.y > mouthLineY - 0.0014 && sp.y < jawGapY + 0.0014 && sp.x < 0.945) {
          float xFade = smoothstep(0.812, 0.845, sp.x) * (1.0 - smoothstep(0.915, 0.948, sp.x));
          float yFade = smoothstep(mouthLineY - 0.0014, mouthLineY + 0.0042, sp.y) *
                        (1.0 - smoothstep(jawGapY - 0.0035, jawGapY + 0.0021, sp.y));
          inOpenMouthCavity = clamp(xFade * yFade * smoothstep(0.05, 0.22, u_jawOpen), 0.0, 1.0);
        } else if (sp.y >= jawGapY - 0.0021) {
          float jw = smoothstep(0.795, 0.822, sp.x) * (1.0 - smoothstep(0.355, 0.382, sp.y));
          if (jw > 0.001) {
            vec2 jPiv = vec2(jawPivX, jawPivY);
            vec2 jp = rot2(sp - jPiv, u_jawRot.x, u_jawRot.y) + jPiv;
            sp = mix(sp, jp, jw);
          }
        }
      }

      if (inHead) {
        // Near eye
        vec2 e1 = (sp - vec2(0.836, 0.194)) / vec2(0.024, 0.022);
        float d1 = dot(e1, e1);
        if (d1 < 1.0) {
          float feat = 1.0 - smoothstep(0.55, 1.0, d1);
          if (u_blink > 0.02) {
            float lidLine = -1.0 + u_blink * 1.62;
            float botLine = 1.0 - u_blink * 0.42;
            float upL = 1.0 - smoothstep(lidLine - 0.16, lidLine + 0.08, e1.y);
            float loL = smoothstep(botLine - 0.14, botLine + 0.12, e1.y);
            eyeLidCover = max(eyeLidCover, clamp(max(upL, loL) * feat, 0.0, 1.0));
            float cr1 = (e1.y - lidLine) * 5.0;
            eyeLidCrease = max(eyeLidCrease, exp(-(cr1 * cr1)) * feat);
          }
          if (u_emberGlow > 0.02) {
            eyeIrisGlow = max(eyeIrisGlow, feat * (1.0 - eyeLidCover) * u_emberGlow);
          }
        }
        // Far eye
        vec2 e2 = (sp - vec2(0.920, 0.184)) / vec2(0.015, 0.017);
        float d2 = dot(e2, e2);
        if (d2 < 1.0) {
          float feat = 1.0 - smoothstep(0.55, 1.0, d2);
          if (u_blink > 0.02) {
            float lidLine = -1.0 + u_blink * 1.62;
            float botLine = 1.0 - u_blink * 0.42;
            float upL = 1.0 - smoothstep(lidLine - 0.16, lidLine + 0.08, e2.y);
            float loL = smoothstep(botLine - 0.14, botLine + 0.12, e2.y);
            eyeLidCover = max(eyeLidCover, clamp(max(upL, loL) * feat, 0.0, 1.0));
            float cr2 = (e2.y - lidLine) * 5.0;
            eyeLidCrease = max(eyeLidCrease, exp(-(cr2 * cr2)) * feat);
          }
          if (u_emberGlow > 0.02) {
            eyeIrisGlow = max(eyeIrisGlow, feat * (1.0 - eyeLidCover) * u_emberGlow);
          }
        }
      }

      float m = maskDragonBody(sp);
      vec4 s = m > 0.002 ? sampleBicubic(sp) * m : vec4(0.0);
      float ma = max(s.a, inOpenMouthCavity * 0.96);
      if (ma > 0.002) {
        vec3 rgb = s.a > 0.002 ? s.rgb / s.a : vec3(0.0);
        if (inOpenMouthCavity > 0.02) {
          // Glowing furnace-hot inner dragon throat!
          vec3 furnace = vec3(
            clamp(0.46 + u_emberGlow * 0.54, 0.0, 1.0),
            clamp(0.11 + u_emberGlow * 0.52, 0.0, 1.0),
            clamp(0.03 + u_emberGlow * 0.22, 0.0, 1.0)
          );
          rgb = mix(rgb, furnace, inOpenMouthCavity);
        }
        if (eyeLidCover > 0.01) {
          vec3 lidCol = vec3(
            clamp(44.0 + u_emberGlow * 20.0 - eyeLidCrease * 28.0, 0.0, 255.0),
            clamp(88.0 + u_emberGlow * 8.0 - eyeLidCrease * 48.0, 0.0, 255.0),
            clamp(64.0 - eyeLidCrease * 38.0, 0.0, 255.0)
          ) / 255.0;
          rgb = mix(rgb, lidCol, eyeLidCover);
        }
        if (eyeIrisGlow > 0.01) {
          float lum = (rgb.r + rgb.g + rgb.b) / 3.0;
          if (lum > 0.24) {
            rgb = clamp(rgb + vec3(0.42, 0.24, 0.05) * eyeIrisGlow, 0.0, 1.0);
          }
        }
        if (u_emberGlow > 0.02) {
          vec2 ray = (sp - vec2(0.896,0.283)) / vec2(0.236,0.21);
          float bounce = exp(-dot(ray,ray)*1.5) * u_emberGlow;
          float glint = dot(rgb,vec3(0.30,0.59,0.11));
          rgb += (1.0-rgb) * vec3(0.94,0.43,0.08) * bounce * (0.62+0.58*glint);
        }
        acc = overPremul(vec4(rgb * ma, ma), acc);
      }
    }

    // LAYER 3 (FRONT): Massive Amber-Gold Left Wing
    if (l.x > -0.18 && l.x < 0.64 && l.y > -0.14 && l.y < 0.72) {
      vec2 lPiv = vec2(0.572, 0.395);
      vec2 d = l - lPiv;
      float u = clamp(length(d) / 0.60, 0.0, 1.18);
      float skinW = smoothstep(0.05, 0.26, u);
      float wristW = smoothstep(0.32, 0.88, u);
      float localDown = (1.0 - dragonWave(u_beatPhase - 0.58 * u)) * 0.5 * u_beatStrength;
      float wristTrail = u_upVel * 0.17 * wristW;
      float ang = skinW * (localDown * (0.56 + 0.32 * wristW) + wristTrail);
      float tuck = 1.0 + u_upVel * 0.08 * wristW + sin(localDown * 3.14159265) * 0.08 * u;
      float bendY = skinW * sin(localDown * 3.14159265) * 0.0167 * wristW;
      float ca = cos(ang), sa = sin(ang);
      vec2 db = vec2(d.x, d.y - bendY);
      vec2 lw = vec2((db.x * ca - db.y * sa) * tuck, db.x * sa + db.y * ca) + lPiv;
      float m = maskDragonLW(lw);
      if (m > 0.002) {
        vec4 s = sampleBicubic(lw) * m;
        if (s.a > 0.002) {
          vec3 rgb = s.rgb / s.a;
          float shade = 0.96 + localDown * 0.08 * u - u_upVel * 0.03 * wristW + u_emberGlow * 0.05;
          rgb = clamp(rgb * vec3(shade + u_emberGlow * 0.04, shade, 0.97 + localDown * 0.02 * u), 0.0, 1.0);
          acc = overPremul(vec4(rgb * s.a, s.a), acc);
        }
      }
    }

    vec2 offset = l - u_mouthBase;
    if (u_norm > 0.255 && u_norm < 0.845 && offset.x > -0.10 && offset.x < 0.55 &&
        offset.y > -0.42 && offset.y < 0.23) {
      acc = overPremul(breatheFire(offset), acc);
    }
    gl_FragColor = acc;
  }
`;

const FRAG_BY_SPECIES = {
  pigeon: PIGEON_FRAG,
  owl: OWL_FRAG,
  eagle: EAGLE_FRAG,
  dragon: DRAGON_FRAG,
};

const LOOP_SECONDS = {
  pigeon: 8.0,
  owl: 6.0,
  eagle: 6.0,
  dragon: 7.0,
};

function clamp(v, lo = 0, hi = 1) {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

function loopPulse(u, u0, halfWidth) {
  let d = Math.abs(u - u0);
  if (d > 0.5) d = 1 - d;
  if (d >= halfWidth) return 0;
  return 0.5 * (1 + Math.cos((d / halfWidth) * Math.PI));
}

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.warn("Messenger shader compile error:", gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function linkProgram(gl, vertSrc, fragSrc) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vertSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
  if (!vs || !fs) return null;
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    console.warn("Messenger program link error:", gl.getProgramInfoLog(prog));
    return null;
  }
  return prog;
}

export function createMessengerAnimator({ species, imgSrc, canvas, stillImg }) {
  const fragSrc = FRAG_BY_SPECIES[species];
  const loopDuration = LOOP_SECONDS[species] || 7.0;

  let gl = null;
  let mainProg = null;
  let casProg = null;
  let srcTex = null;
  let fbo = null;
  let fboTex = null;
  let fboSize = 0;
  let maxTexSize = 2048;

  let texReady = false;
  let srcW = 2160;
  let srcH = 2160;
  let active = false;
  let verifiedLive = false;
  let animTime = 0;
  let lastTickTs = 0;
  let tempoScale = 1.0;

  const uLoc = {};
  const casLoc = {};

  const ctxOpts = {
    alpha: true,
    premultipliedAlpha: true,
    preserveDrawingBuffer: true,
    antialias: true,
    powerPreference: "high-performance",
  };
  try {
    gl =
      canvas.getContext("webgl2", ctxOpts) ||
      canvas.getContext("webgl", ctxOpts) ||
      canvas.getContext("experimental-webgl", ctxOpts);
  } catch (_) {
    gl = null;
  }

  if (gl && fragSrc) {
    maxTexSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 2048;
    mainProg = linkProgram(gl, QUAD_VERT, fragSrc);
    casProg = linkProgram(gl, QUAD_VERT, CAS_FRAG);

    if (mainProg) {
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
        gl.STATIC_DRAW,
      );

      for (const prog of [mainProg, casProg].filter(Boolean)) {
        const aPos = gl.getAttribLocation(prog, "a_pos");
        if (aPos >= 0) {
          gl.enableVertexAttribArray(aPos);
          gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
        }
      }

      const uniformNames = [
        "u_tex",
        "u_srcSize",
        "u_invSrcSize",
        "u_norm",
        "u_beatPhase",
        "u_loopPhase",
        "u_beatStrength",
        "u_upVel",
        "u_downVel",
        "u_hover",
        "u_bodyRot",
        "u_headShift",
        "u_headShiftX",
        "u_headRot",
        "u_jawRot",
        "u_jawAngle",
        "u_jawOpen",
        "u_cooAmount",
        "u_blink",
        "u_breathScale",
        "u_scrollBobY",
        "u_scrollRot",
        "u_tasselRot",
        "u_tailAng",
        "u_tailSwing",
        "u_firePower",
        "u_fireLength",
        "u_emberGlow",
        "u_mouthBase",
      ];
      for (const name of uniformNames) {
        uLoc[name] = gl.getUniformLocation(mainProg, name);
      }

      if (casProg) {
        casLoc.u_fbo = gl.getUniformLocation(casProg, "u_fbo");
        casLoc.u_invOutSize = gl.getUniformLocation(casProg, "u_invOutSize");
        casLoc.u_sharpness = gl.getUniformLocation(casProg, "u_sharpness");
      }

      srcTex = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, srcTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.clearColor(0, 0, 0, 0);
    }
  }

  let cachedCssDim = 0;
  if (typeof window !== "undefined") {
    window.addEventListener(
      "resize",
      () => {
        cachedCssDim = 0;
      },
      { passive: true },
    );
  }

  function ensureBackingSize() {
    if (!gl || !mainProg) return;
    if (!cachedCssDim) {
      const w = canvas.clientWidth || 0;
      const h = canvas.clientHeight || 0;
      if (w > 0 || h > 0) cachedCssDim = Math.max(w, h, 360);
    }
    const cssDim = cachedCssDim || 560;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const floor = cssDim >= 420 ? 1152 : 768;
    // Supersample cleanly at native/HiDPI resolution, clamped up to 2880px for 4K displays
    const cap = Math.min(maxTexSize, 2880);
    const target = Math.min(cap, Math.max(floor, Math.round(cssDim * Math.max(dpr, 1.35))));

    if (canvas.width !== target || canvas.height !== target) {
      canvas.width = target;
      canvas.height = target;
    }

    if (casProg && fboSize !== target) {
      if (!fbo) fbo = gl.createFramebuffer();
      if (!fboTex) fboTex = gl.createTexture();
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, fboTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        target,
        target,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        null,
      );
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        fboTex,
        0,
      );
      const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (status !== gl.FRAMEBUFFER_COMPLETE) {
        casProg = null;
        fbo = null;
        fboTex = null;
      } else {
        fboSize = target;
      }
    }
  }

  function uploadSourceImage(img) {
    if (!gl || !srcTex || !img || !img.naturalWidth) return;
    srcW = img.naturalWidth;
    srcH = img.naturalHeight;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, srcTex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    texReady = true;
    if (active) {
      drawFrame();
      revealLiveCanvas();
    }
  }

  // Load full native 2160x2160 RGBA artwork (shares browser cache with stillImg -> near-instant!)
  if (gl && mainProg) {
    if (stillImg && stillImg.complete && stillImg.naturalWidth > 0) {
      uploadSourceImage(stillImg);
    } else {
      const loader = new Image();
      loader.crossOrigin = "anonymous";
      loader.decoding = "async";
      loader.onload = () => uploadSourceImage(loader);
      loader.src = imgSrc;
    }
  }

  function revealLiveCanvas() {
    if (verifiedLive) return;
    verifiedLive = true;
    canvas.classList.add("is-live");
    if (stillImg) stillImg.classList.add("is-replaced");
  }

  function restoreStill() {
    if (!verifiedLive) return;
    verifiedLive = false;
    canvas.classList.remove("is-live");
    if (stillImg) stillImg.classList.remove("is-replaced");
  }

  function setUniforms(norm) {
    const loopPhase = norm * Math.PI * 2;
    gl.uniform1i(uLoc.u_tex, 0);
    gl.uniform2f(uLoc.u_srcSize, srcW, srcH);
    gl.uniform2f(uLoc.u_invSrcSize, 1 / srcW, 1 / srcH);

    if (species === "pigeon") {
      // 6 gentle welcoming beats per 8.0s seamless loop
      const beatPhase = ((norm * 6.0) % 1) * Math.PI * 2;
      const beatStrength = 0.92 + 0.08 * Math.sin(loopPhase * 2);
      const upVel = clamp(-Math.sin(beatPhase), 0, 1);
      const downVel = clamp(Math.sin(beatPhase), 0, 1);

      const hoverLift = (-Math.cos(beatPhase - 0.55) * 14.5 - Math.sin(loopPhase) * 6.5) / 1440;
      const hoverSway = (Math.sin(loopPhase) * 5.0) / 1440;
      const bodyRoll = Math.sin(beatPhase - 0.35) * 0.022 + Math.sin(loopPhase) * 0.015;

      const tiltLeft = loopPulse(norm, 0.27, 0.19);
      const tiltRight = loopPulse(norm, 0.71, 0.19);
      const headAng = -tiltLeft * 0.095 + tiltRight * 0.088 + Math.sin(beatPhase - 0.5) * 0.018;
      const headShiftX = ((tiltRight - tiltLeft) * 6.5) / 1440;
      const headShiftY = (-Math.abs(tiltLeft - tiltRight) * 3.0) / 1440;

      const blink = clamp(
        Math.max(
          Math.pow(loopPulse(norm, 0.283, 0.025), 1.35),
          Math.pow(loopPulse(norm, 0.758, 0.024), 1.35),
        ),
        0,
        1,
      );

      const coo1 = loopPulse(norm, 0.21, 0.032) * 0.7 + loopPulse(norm, 0.265, 0.036) * 1.0;
      const coo2 = loopPulse(norm, 0.675, 0.036) * 1.0 + loopPulse(norm, 0.735, 0.032) * 0.75;
      const cooAmount = clamp(Math.max(coo1, coo2), 0, 1);
      const breathScale = 1.0 + Math.sin(loopPhase * 2) * 0.016 + cooAmount * 0.014;

      const jawAng = -cooAmount * 0.072;
      const scrollBobY = (Math.cos(beatPhase - 1.15) * 5.2 + Math.sin(loopPhase - 0.6) * 2.5) / 1440;
      const scrollTilt = Math.sin(beatPhase - 1.05) * 0.028 + Math.sin(loopPhase - 0.4) * 0.018;
      const tasselSwing =
        Math.sin(beatPhase - 1.45) * 0.135 +
        Math.sin(loopPhase * 2 - 0.5) * 0.075 +
        (tiltRight - tiltLeft) * 0.04;
      const tailAng = Math.sin(beatPhase - 0.75) * 0.075 + Math.sin(loopPhase) * 0.035;

      gl.uniform1f(uLoc.u_beatPhase, beatPhase);
      gl.uniform1f(uLoc.u_loopPhase, loopPhase);
      gl.uniform1f(uLoc.u_beatStrength, beatStrength);
      gl.uniform1f(uLoc.u_upVel, upVel);
      gl.uniform1f(uLoc.u_downVel, downVel);
      gl.uniform2f(uLoc.u_hover, hoverSway, hoverLift);
      gl.uniform2f(uLoc.u_bodyRot, Math.cos(-bodyRoll), Math.sin(-bodyRoll));
      gl.uniform2f(uLoc.u_headShift, headShiftX, headShiftY);
      gl.uniform2f(uLoc.u_headRot, Math.cos(-headAng), Math.sin(-headAng));
      gl.uniform2f(uLoc.u_jawRot, Math.cos(-jawAng), Math.sin(-jawAng));
      gl.uniform1f(uLoc.u_cooAmount, cooAmount);
      gl.uniform1f(uLoc.u_blink, blink);
      gl.uniform1f(uLoc.u_breathScale, breathScale);
      gl.uniform1f(uLoc.u_scrollBobY, scrollBobY);
      gl.uniform2f(uLoc.u_scrollRot, Math.cos(-scrollTilt), Math.sin(-scrollTilt));
      gl.uniform2f(uLoc.u_tasselRot, Math.cos(-tasselSwing), Math.sin(-tasselSwing));
      gl.uniform1f(uLoc.u_tailAng, tailAng);
    } else if (species === "owl") {
      // 4 deep, silent, majestic owl wingbeats per 6.0s seamless loop
      const beatPhase = ((norm * 4.0) % 1) * Math.PI * 2;
      const beatStrength = 0.94 + 0.07 * Math.sin(loopPhase);
      const rawDown = (1 - Math.cos(beatPhase - 0.25 * Math.sin(beatPhase))) * 0.5 * beatStrength;
      const upVel = clamp(-Math.sin(beatPhase), 0, 1);
      const downVel = clamp(Math.sin(beatPhase), 0, 1);

      const liftCurve = (1 - Math.cos(beatPhase - 0.55)) * 0.5 - (1 - Math.cos(-0.55)) * 0.5;
      const bodyDy = (-liftCurve * 14.0 - Math.sin(loopPhase) * 4.5) / 960;
      const bodyDx = (rawDown * 12.0 + Math.sin(beatPhase) * 2.5) / 960;
      const bodyPitch = -Math.sin(beatPhase) * 0.022;

      const tiltL = loopPulse(norm, 0.30, 0.20);
      const tiltR = loopPulse(norm, 0.74, 0.20);
      const headAng = Math.sin(beatPhase) * 0.022 - tiltL * 0.075 + tiltR * 0.068;

      const blink = clamp(
        Math.max(
          Math.pow(loopPulse(norm, 0.24, 0.028), 1.35),
          Math.pow(loopPulse(norm, 0.69, 0.028), 1.35),
        ),
        0,
        1,
      );
      const breathScale = 1.0 + Math.sin(loopPhase * 2) * 0.015;
      const scrollBobY = (Math.cos(beatPhase - 1.1) * 4.5) / 960;
      const scrollTilt = Math.sin(beatPhase - 1.0) * 0.024 + Math.sin(loopPhase) * 0.012;
      const tailAng = rawDown * 0.13 + Math.sin(beatPhase - 0.6) * 0.03;

      gl.uniform1f(uLoc.u_beatPhase, beatPhase);
      gl.uniform1f(uLoc.u_loopPhase, loopPhase);
      gl.uniform1f(uLoc.u_beatStrength, beatStrength);
      gl.uniform1f(uLoc.u_upVel, upVel);
      gl.uniform1f(uLoc.u_downVel, downVel);
      gl.uniform2f(uLoc.u_hover, bodyDx, bodyDy);
      gl.uniform2f(uLoc.u_bodyRot, Math.cos(-bodyPitch), Math.sin(-bodyPitch));
      gl.uniform2f(uLoc.u_headRot, Math.cos(-headAng), Math.sin(-headAng));
      gl.uniform1f(uLoc.u_blink, blink);
      gl.uniform1f(uLoc.u_breathScale, breathScale);
      gl.uniform1f(uLoc.u_scrollBobY, scrollBobY);
      gl.uniform2f(uLoc.u_scrollRot, Math.cos(-scrollTilt), Math.sin(-scrollTilt));
      gl.uniform1f(uLoc.u_tailAng, tailAng);
    } else if (species === "eagle") {
      // 4 powerful mountain-eagle wingbeats per 6.0s seamless loop
      const beatPhase = ((norm * 4.0) % 1) * Math.PI * 2;
      const beatStrength = 0.94 + 0.08 * Math.sin(loopPhase);
      const vel = -Math.sin(beatPhase) + 0.32 * Math.cos(2 * beatPhase);
      const upVel = clamp(-vel, 0, 1.3);
      const downVel = clamp(vel, 0, 1.3);

      const bodyBobY = (Math.sin(beatPhase - 0.55) * 14.0 * beatStrength) / 1440;
      const bodyBobX = (Math.cos(beatPhase) * 3.5) / 1440;
      const bodyPitch = Math.sin(beatPhase - 0.35) * 0.028 * beatStrength;
      const tailAng = Math.sin(beatPhase - 0.95) * 0.125;

      const headPitch = -0.025 * Math.sin(beatPhase - 0.4) + 0.026 * Math.sin(loopPhase);
      const headShiftX = (Math.sin(loopPhase) * 5.5) / 1440;
      const blink = clamp(
        Math.max(
          Math.pow(loopPulse(norm, 0.22, 0.024), 1.4),
          Math.pow(loopPulse(norm, 0.78, 0.024), 1.4),
        ),
        0,
        1,
      );
      const screech = clamp(
        loopPulse(norm, 0.46, 0.11) * 0.056 + (0.5 - 0.5 * Math.sin(beatPhase)) * 0.016,
        0,
        0.068,
      );
      const breathScale = 1.0 + Math.sin(loopPhase * 2) * 0.015;

      gl.uniform1f(uLoc.u_beatPhase, beatPhase);
      gl.uniform1f(uLoc.u_loopPhase, loopPhase);
      gl.uniform1f(uLoc.u_beatStrength, beatStrength);
      gl.uniform1f(uLoc.u_upVel, upVel);
      gl.uniform1f(uLoc.u_downVel, downVel);
      gl.uniform2f(uLoc.u_hover, bodyBobX, bodyBobY);
      gl.uniform2f(uLoc.u_bodyRot, Math.cos(-bodyPitch), Math.sin(-bodyPitch));
      gl.uniform1f(uLoc.u_headShiftX, headShiftX);
      gl.uniform2f(uLoc.u_headRot, Math.cos(-headPitch), Math.sin(-headPitch));
      gl.uniform2f(uLoc.u_jawRot, Math.cos(-screech), Math.sin(-screech));
      gl.uniform1f(uLoc.u_blink, blink);
      gl.uniform1f(uLoc.u_breathScale, breathScale);
      gl.uniform1f(uLoc.u_tailAng, tailAng);
    } else if (species === "dragon") {
      // 4 heavy dragon wingbeats + 1 dramatic fire-breath cycle per 7.0s seamless loop
      const beatPhase = ((norm * 4.0) % 1) * Math.PI * 2;
      const beatStrength = 0.94 + 0.09 * Math.sin(loopPhase - 0.8);
      const vel = -Math.sin(beatPhase) + 0.38 * Math.cos(2 * beatPhase);
      const upVel = clamp(-vel, 0, 1.35);

      // Draw breath, snap into ignition, sustain, then run out of air.
      const inhale = Math.exp(-Math.pow((norm - 0.216) / 0.059, 2));
      const recoil = Math.exp(-Math.pow((norm - 0.291) / 0.028, 2));
      const pressure = smoothstep(0.255, 0.302, norm) * (1 - smoothstep(0.589, 0.728, norm));
      const firePower = pressure * (0.95 + 0.032 * Math.sin(loopPhase*17) + 0.018 * Math.sin(loopPhase*29));
      const fireLength = smoothstep(0.257, 0.338, norm) * (1 - smoothstep(0.622, 0.746, norm));
      const jawOpen = smoothstep(0.189, 0.28, norm) * (1 - smoothstep(0.69, 0.788, norm));
      const emberGlow = Math.min(1, inhale * 0.44 + firePower * 0.97 + recoil * 0.12);
      const blink = clamp(
        Math.max(
          Math.pow(loopPulse(norm, 0.09, 0.025), 1.4),
          Math.pow(loopPulse(norm, 0.86, 0.025), 1.4),
        ),
        0,
        1,
      );

      const bodyBobY = (Math.sin(beatPhase - 0.5) * 15.0 * beatStrength) / 1440;
      const bodyBobX = (Math.cos(beatPhase) * 4.0 - inhale * 10.0 + firePower * 6.0) / 1440;
      const bodyPitch =
        Math.sin(beatPhase - 0.35) * 0.024 - inhale * 0.025 + firePower * 0.015;
      const headShiftX = (-inhale * 23 + pressure * 13 - recoil * 12 + Math.sin(beatPhase) * 3) / 1440;
      const headShiftY = (inhale * 9 - pressure * 10 - recoil * 6) / 1440;
      const headPitch = inhale * 0.044 - pressure * 0.115 - recoil * 0.045 - Math.sin(beatPhase - 0.4) * 0.02;
      const jawAngle = jawOpen * (0.28 + recoil * 0.04 + Math.sin(beatPhase) * 0.012);
      const tailSwing =
        Math.sin(beatPhase - 1.1) * 0.11 + firePower * 0.06 * Math.sin(norm * Math.PI * 8);

      // Forward transform the gap between the jaws using the same pivot
      // as the head sampler, so fire never slides across the upper lip.
      const jawX = 0.871 - 0.755;
      const jawY = 0.262 + jawOpen * 0.025 - 0.255;
      const mouthBaseX = 0.755 + headShiftX + jawX * Math.cos(headPitch) - jawY * Math.sin(headPitch);
      const mouthBaseY = 0.255 + headShiftY + jawX * Math.sin(headPitch) + jawY * Math.cos(headPitch);
      gl.uniform1f(uLoc.u_norm, norm);
      gl.uniform1f(uLoc.u_beatPhase, beatPhase);
      gl.uniform1f(uLoc.u_beatStrength, beatStrength);
      gl.uniform1f(uLoc.u_upVel, upVel);
      gl.uniform2f(uLoc.u_hover, bodyBobX, bodyBobY);
      gl.uniform2f(uLoc.u_bodyRot, Math.cos(-bodyPitch), Math.sin(-bodyPitch));
      gl.uniform2f(uLoc.u_headShift, headShiftX, headShiftY);
      gl.uniform2f(uLoc.u_headRot, Math.cos(-headPitch), Math.sin(-headPitch));
      gl.uniform2f(uLoc.u_jawRot, Math.cos(-jawAngle), Math.sin(-jawAngle));
      gl.uniform1f(uLoc.u_jawAngle, jawAngle);
      gl.uniform1f(uLoc.u_jawOpen, jawOpen);
      gl.uniform1f(uLoc.u_firePower, firePower);
      gl.uniform1f(uLoc.u_fireLength, fireLength);
      gl.uniform1f(uLoc.u_emberGlow, emberGlow);
      gl.uniform1f(uLoc.u_blink, blink);
      gl.uniform1f(uLoc.u_tailSwing, tailSwing);
      gl.uniform2f(uLoc.u_mouthBase, mouthBaseX, mouthBaseY);
    }
  }

  function drawFrame() {
    if (!gl || !mainProg || !texReady) return false;
    ensureBackingSize();

    const norm = ((animTime % loopDuration) + loopDuration) % loopDuration / loopDuration;

    // Pass 1: Render 4-layer articulated character with 9-tap Catmull-Rom Bicubic sampling
    if (casProg && fbo && fboTex) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(mainProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, srcTex);
    setUniforms(norm);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    // Pass 2: Alpha-aware Contrast-Adaptive Sharpening (CAS) for 8K-grade crispness
    if (casProg && fbo && fboTex) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(casProg);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, fboTex);
      gl.uniform1i(casLoc.u_fbo, 1);
      gl.uniform2f(casLoc.u_invOutSize, 1 / canvas.width, 1 / canvas.height);
      gl.uniform1f(casLoc.u_sharpness, 0.92);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    if (!verifiedLive) revealLiveCanvas();
    return true;
  }

  return {
    setActive(shouldPlay, energy = 0) {
      if (shouldPlay) {
        tempoScale = 0.98 + Math.min(0.65, Math.max(0, energy) * 0.55);
        if (!active) {
          active = true;
          lastTickTs = performance.now();
          if (texReady) drawFrame();
        }
      } else if (active) {
        active = false;
        animTime = 0;
        lastTickTs = 0;
        restoreStill();
      }
    },
    tick(now = performance.now()) {
      if (!active) return false;
      if (lastTickTs > 0) {
        const dt = Math.min(0.05, Math.max(0, (now - lastTickTs) / 1000));
        animTime = (animTime + dt * tempoScale) % loopDuration;
      }
      lastTickTs = now;
      return drawFrame();
    },
    isLive() {
      return active && verifiedLive;
    },
    getPhase() {
      if (!active) return 0;
      return ((animTime % loopDuration) + loopDuration) % loopDuration / loopDuration;
    },
    resetToStill() {
      active = false;
      animTime = 0;
      lastTickTs = 0;
      restoreStill();
    },
  };
}
