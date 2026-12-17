// Bulletproof real-time WebGL GPU chroma-key + neighborhood edge-despill renderer
// with automatic 2D Canvas fallback.
// - Eliminates lime-green feather fringes via 4-tap neighbor green-edge detection
// - Preserves interior iridescent teal-green plumage (pigeon neck gExcess <= 0.114)
// - Guarantees zero blank frames via preserveDrawingBuffer:true, detached <video>,
//   and first-frame center-torso alpha readback verification.

const VERT_SRC = `
  attribute vec2 a_pos;
  varying vec2 v_uv;
  void main() {
    v_uv = vec2((a_pos.x + 1.0) * 0.5, 1.0 - (a_pos.y + 1.0) * 0.5);
    gl_Position = vec4(a_pos, 0.0, 1.0);
  }
`;

const FRAG_SRC = `
  precision mediump float;
  uniform sampler2D u_tex;
  uniform vec2 u_texel;
  varying vec2 v_uv;

  float greenExcess(vec3 col) {
    return col.g - max(col.r, col.b);
  }

  void main() {
    vec4 c = texture2D(u_tex, v_uv);
    float rbMax = max(c.r, c.b);
    float gEx = c.g - rbMax;

    // Sample 4 tiny 1.35px neighbors to detect whether this pixel sits right on the
    // outer feather-to-greenscreen silhouette (handles H.264 4:2:0 chroma bleed cleanly).
    float n1 = greenExcess(texture2D(u_tex, v_uv + vec2( u_texel.x,  0.0)).rgb);
    float n2 = greenExcess(texture2D(u_tex, v_uv + vec2(-u_texel.x,  0.0)).rgb);
    float n3 = greenExcess(texture2D(u_tex, v_uv + vec2( 0.0,  u_texel.y)).rgb);
    float n4 = greenExcess(texture2D(u_tex, v_uv + vec2( 0.0, -u_texel.y)).rgb);
    float maxNeighborGreen = max(max(n1, n2), max(n3, n4));
    float edgeTouch = smoothstep(0.32, 0.62, maxNeighborGreen);

    // Base alpha matte: pure studio green (#00FF00) has gEx = 1.0;
    // pigeon peaks at ~0.114, owl at ~0.078, eagle at ~0.055, dragon emerald scales at ~0.129.
    // Keep interior matte safely above 0.129 while tightening strictly on outer silhouette edges.
    float lo = mix(0.175, 0.095, edgeTouch);
    float hi = mix(0.35,  0.23,  edgeTouch);
    float matte = 1.0 - smoothstep(lo, hi, gEx);

    // Aggressive neutral despill on outer feather/scale silhouette edges (kills lime-green halo)
    // while leaving interior emerald scales & iridescent plumage (edgeTouch == 0) 100% rich!
    float spill = max(
      smoothstep(0.155, 0.32, gEx),
      edgeTouch * smoothstep(0.025, 0.17, gEx)
    );
    vec3 rgb = c.rgb;
    rgb.g = mix(c.g, min(c.g, rbMax), spill);
    // Slightly neutralize any faint yellow-green rim tint on semi-transparent border pixels
    float rim = edgeTouch * (1.0 - matte * 0.5);
    rgb = mix(rgb, vec3(rgb.r * 0.96, min(rgb.g, rbMax * 0.96), rgb.b * 0.98), rim * 0.35);
    rgb = clamp(rgb, 0.0, 1.0);

    float alpha = matte < 0.03 ? 0.0 : clamp(matte, 0.0, 1.0);
    gl_FragColor = vec4(rgb * alpha, alpha);
  }
`;

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export function createChromaKeyPlayer({ src, canvas, stillImg }) {
  const video = document.createElement("video");
  video.src = src;
  video.muted = true;
  video.loop = true;
  video.playsInline = true;
  video.preload = "auto";
  video.crossOrigin = "anonymous";
  video.setAttribute("muted", "");
  video.setAttribute("playsinline", "");

  let gl = null;
  let program = null;
  let tex = null;
  let uTexelLoc = null;
  let use2D = false;
  let ctx2D = null;
  let offscreen = null;
  let offCtx = null;

  let active = false;
  let verifiedLive = false;
  let glVerifyFails = 0;

  try {
    gl =
      canvas.getContext("webgl", {
        alpha: true,
        premultipliedAlpha: true,
        preserveDrawingBuffer: true,
        antialias: true,
        powerPreference: "high-performance",
      }) ||
      canvas.getContext("experimental-webgl", {
        alpha: true,
        premultipliedAlpha: true,
        preserveDrawingBuffer: true,
        antialias: true,
      });
  } catch (_) {
    gl = null;
  }

  if (gl) {
    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    if (vs && fs) {
      program = gl.createProgram();
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        program = null;
      }
    }
    if (program) {
      gl.useProgram(program);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
        gl.STATIC_DRAW,
      );
      const loc = gl.getAttribLocation(program, "a_pos");
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

      tex = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

      const uTex = gl.getUniformLocation(program, "u_tex");
      if (uTex) gl.uniform1i(uTex, 0);
      uTexelLoc = gl.getUniformLocation(program, "u_texel");
      if (uTexelLoc) {
        gl.uniform2f(uTexelLoc, 1.35 / canvas.width, 1.35 / canvas.height);
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
    }
  }

  function init2DFallback() {
    if (use2D) return;
    use2D = true;
    gl = null;
    program = null;
    const replacement = document.createElement("canvas");
    replacement.className = canvas.className;
    replacement.width = 540;
    replacement.height = 540;
    if (canvas.parentElement) {
      canvas.replaceWith(replacement);
      canvas = replacement;
    }
    ctx2D = canvas.getContext("2d", { willReadFrequently: true });
    offscreen = document.createElement("canvas");
    offscreen.width = 540;
    offscreen.height = 540;
    offCtx = offscreen.getContext("2d", { willReadFrequently: true });
  }

  if (!program) {
    init2DFallback();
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

  function tryPlay() {
    if (!active) return;
    if (video.readyState === 0) video.load();
    if (video.paused) {
      const p = video.play();
      if (p && typeof p.catch === "function") p.catch(() => {});
    }
  }

  const unlock = () => {
    if (active && video.paused) tryPlay();
  };
  addEventListener("pointerdown", unlock, { passive: true });
  addEventListener("touchstart", unlock, { passive: true });
  addEventListener("wheel", unlock, { passive: true });

  const bodyPx = new Uint8Array(4);
  const cornerPx = new Uint8Array(4);

  function drawFrame() {
    if (video.readyState < 2 || video.videoWidth === 0) return false;

    if (!use2D && gl && program && tex) {
      if (
        canvas.width !== video.videoWidth ||
        canvas.height !== video.videoHeight
      ) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        gl.viewport(0, 0, canvas.width, canvas.height);
        if (uTexelLoc) {
          gl.uniform2f(uTexelLoc, 1.35 / canvas.width, 1.35 / canvas.height);
        }
      }
      gl.useProgram(program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      try {
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          video,
        );
      } catch (_) {
        init2DFallback();
        return false;
      }
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      if (!verifiedLive) {
        const cx = Math.round(canvas.width * 0.54);
        const cy = Math.round(canvas.height * 0.43);
        gl.readPixels(cx, cy, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, bodyPx);
        gl.readPixels(4, canvas.height - 5, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, cornerPx);
        if (bodyPx[3] >= 180 && cornerPx[3] <= 35) {
          revealLiveCanvas();
        } else {
          glVerifyFails++;
          if (glVerifyFails > 24) {
            init2DFallback();
          }
        }
      }
      return true;
    }

    if (use2D && ctx2D && offCtx) {
      const w = offscreen.width;
      const h = offscreen.height;
      offCtx.drawImage(video, 0, 0, w, h);
      const imgData = offCtx.getImageData(0, 0, w, h);
      const d = imgData.data;
      let solidCenter = 0;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i],
          g = d[i + 1],
          b = d[i + 2];
        const rbMax = r > b ? r : b;
        const gEx = (g - rbMax) / 255;
        if (gEx > 0.13) {
          const t = Math.min(1, (gEx - 0.13) / 0.19);
          const matte = 1 - t * t * (3 - 2 * t);
          d[i + 3] = matte < 0.03 ? 0 : Math.round(matte * 255);
          d[i + 1] = Math.min(g, rbMax);
        } else if (d[i + 3] > 200) {
          solidCenter++;
        }
      }
      ctx2D.clearRect(0, 0, w, h);
      ctx2D.putImageData(imgData, 0, 0);
      if (solidCenter > 1000) revealLiveCanvas();
      return true;
    }

    return false;
  }

  return {
    setActive(shouldPlay, energy = 0, scrollProgress = 0) {
      if (shouldPlay) {
        const targetRate = 0.95 + Math.min(0.85, Math.max(0, energy) * 0.8);
        if (Math.abs(video.playbackRate - targetRate) > 0.05) {
          video.playbackRate = targetRate;
        }
        if (!active) {
          active = true;
          tryPlay();
        } else if (video.paused) {
          tryPlay();
          if (
            video.paused &&
            video.readyState >= 2 &&
            Number.isFinite(video.duration) &&
            video.duration > 0.2 &&
            scrollProgress > 0.001
          ) {
            const scrubT = ((scrollProgress * 2.4) % 1) * (video.duration - 0.05);
            if (!video.seeking && Math.abs(video.currentTime - scrubT) > 0.04) {
              try {
                video.currentTime = scrubT;
              } catch (_) {}
            }
          }
        }
      } else if (active) {
        active = false;
        video.pause();
        try {
          video.currentTime = 0;
        } catch (_) {}
        restoreStill();
      }
    },
    tick() {
      if (!active) return false;
      drawFrame();
      return true;
    },
    isLive() {
      return active && verifiedLive;
    },
    getPhase() {
      if (!active || !Number.isFinite(video.duration) || video.duration <= 0.05) {
        return 0;
      }
      return (video.currentTime % video.duration) / video.duration;
    },
    resetToStill() {
      active = false;
      video.pause();
      try {
        video.currentTime = 0;
      } catch (_) {}
      restoreStill();
    },
  };
}
