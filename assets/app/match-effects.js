// A short-lived WebGL2 quad over the match. No second Three.js scene.
function flameQuad(box) {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { alpha: true, depth: false, antialias: false });
  if (!gl) return;
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, `#version 300 es
      out vec2 uv;
      void main(){
        uv = vec2(gl_VertexID & 1, gl_VertexID >> 1);
        gl_Position = vec4(uv*2.-1.,0.,1.);
      }`],
    [gl.FRAGMENT_SHADER, "#version 300 es\nprecision highp float;\nin vec2 uv;\nuniform float time;\nout vec4 color;\n\nfloat hash(vec2 p) {\n    vec3 q = fract(p.xyx * vec3(.1031,.1030,.0973));\n    q += dot(q, q.yzx + 33.33);\n    return fract((q.x + q.y) * q.z);\n}\nfloat noise(vec2 p) {\n    vec2 i = floor(p), f = fract(p);\n    f = f*f*(3.-2.*f);\n    return mix(mix(hash(i), hash(i+vec2(1,0)), f.x),\n               mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);\n}\nvoid main() {\n    float y = uv.y;\n    float x = (uv.x-.5)*1.75;\n    float drift = noise(vec2(time*1.75, y*3.-time*3.6))-.5;\n    x += y*(.32*drift + .054*sin(y*9.-time*5.));\n    vec2 flow = vec2(x*6., y*7.-time*6.);\n    float turbulent = .62*noise(flow)+.27*noise(2.1*flow)+.11*noise(4.3*flow);\n    float h = y / (.84 + .06*sin(time*8.) + .09*drift);\n    float radius = max(.0,1.-h)*(.095+.138*smoothstep(.0,.17,y));\n    float edge = abs(x) - radius - (turbulent-.51)*(.055+.21*y);\n    float fire = (1.-smoothstep(-.02,.034,edge))*(1.-smoothstep(.78,1.,h));\n    float fuel = (1.-smoothstep(-.135,.015,edge))*(1.-smoothstep(.31,.84,h));\n    float blue = (1.-smoothstep(.04,.22,y))*(1.-smoothstep(.018,.113,abs(x)));\n    vec3 flame = mix(vec3(1.,.35,.024),vec3(1.,.75,.21),smoothstep(.0,.72,h)+.27*turbulent);\n    flame = mix(flame,vec3(1.,.96,.73),fuel);\n    flame = mix(flame,vec3(.29,.64,1.),blue);\n    float halo = exp(-9.*abs(x)-3.3*y)*.74;\n    float alpha = clamp(fire+halo,0.,1.)*smoothstep(0.,.048,y)*(1.-smoothstep(.88,1.,y));\n    color = vec4(mix(vec3(1.,.37,.03),flame,fire)*alpha,alpha);\n}"]
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return;
  }
  gl.useProgram(program);
  const time = gl.getUniformLocation(program, 'time');
  canvas.className = 'flf-flame';
  canvas.setAttribute('aria-hidden', 'true');
  box.querySelector('.flf-flame').replaceWith(canvas);
  canvas.width = Math.ceil(canvas.clientWidth * Math.min(devicePixelRatio, 1.5));
  canvas.height = Math.round(canvas.width * 1.5);
  gl.viewport(0, 0, canvas.width, canvas.height);
  return {
    render(t) {
      gl.uniform1f(time, t);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    dispose() {
      gl.deleteProgram(program);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  };
}

export function upgrade(box) {
  const sparks = document.createElement('canvas');
  sparks.className = 'flf-sparks';
  sparks.setAttribute('aria-hidden','true');
  box.append(sparks);
  const ctx = sparks.getContext('2d');
  const flame = flameQuad(box);
  const particles = [];
  const mobile = matchMedia('(pointer:coarse),(max-width:600px)').matches;
  const cap = mobile ? 20 : 38;
  let w, h, budget = 0;
  function resize() {
    const ratio = Math.min(devicePixelRatio, 1.5);
    w = sparks.clientWidth;
    h = sparks.clientHeight;
    sparks.width = Math.round(w * ratio);
    sparks.height = Math.round(h * ratio);
    ctx.scale(ratio, ratio);
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
  }
  resize();
  window.addEventListener('resize', resize);
  function emit(p, burst) {
    const a = burst ? Math.random()*5.9-4.5 : 2.34 + Math.random()*1.32;
    const v = (burst ? 115 : 78) + Math.random()*(burst ? 260 : 150);
    particles.push({
      x: w*(.312+.376*p), y: h*(burst ? .436 : .497),
      vx: Math.cos(a)*v, vy: Math.sin(a)*v,
      life: .13+Math.random()*(burst ? .6 : .33), age: 0, size: .65 + Math.random()*1.12
    });
  }
  return {
    tick(p, delta, dt, lit) {
      budget += delta*(mobile ? 52 : 95);
      while (budget >= 1 && particles.length < cap) { emit(p,false); budget--; }
      budget = Math.min(budget,1);
      ctx.clearRect(0,0,w,h);
      for (let i=particles.length-1;i>=0;i--) {
        const s = particles[i];
        s.age += dt;
        if (s.age > s.life) { particles.splice(i,1); continue; }
        s.vy += 440*dt;
        s.x += s.vx*dt;
        s.y += s.vy*dt;
        const energy = 1 - s.age/s.life;
        ctx.globalAlpha = Math.sqrt(energy);
        ctx.strokeStyle = energy>.73 ? '#ffefbe' : energy>.4 ? '#ffae35' : '#fa5406';
        ctx.lineWidth = s.size;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x-s.vx*.041*energy, s.y-s.vy*.041*energy);
        ctx.stroke();
      }
      if (lit>=0) flame?.render(lit);
    },
    burst() { while (particles.length<cap) emit(1,true); },
    dispose() { window.removeEventListener('resize',resize); flame?.dispose(); }
  };
}
