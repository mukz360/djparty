/* Music-reactive visuals for the TV screen (WebGL, plain ES5 for smart TV browsers).
   Looks: a forward fly-through that changes scene, monochrome film footage (your own clips, graded black and white with grain),
   flowing contour lines, or a slowly morphing fractal. One restrained tint, no rainbow.
   Beat clock: Rekordbox beats via the server when rkbx_link runs, else audio onsets from the
   DJ console, else free-running at the playing track's BPM.
   Photosensitivity: no strobes or hard flashes; the beat is a gentle exposure swell, capped by intensity. */
var Visuals = (function () {
  var FRAG = [
    'precision mediump float;',
    'uniform vec2 uRes, uAR;',
    'uniform float uT, uKick, uBass, uMid, uHigh, uStyle, uAmt, uMix, uHas, uRot, uFly, uSceneA, uSceneB, uBlend;',
    'uniform vec3 uTint;',
    'uniform sampler2D uA, uB;',
    'float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }',
    'float noise(vec2 p){ vec2 i=floor(p); vec2 f=fract(p); vec2 u=f*f*(3.0-2.0*f);',
    '  return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),u.x),mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),u.x),u.y); }',
    'float fbm(vec2 p){ float v=0.0; float a=0.5; for(int i=0;i<5;i++){ v+=a*noise(p); p=p*2.02+vec2(1.7,9.2); a*=0.5; } return v; }',
    'float luma(vec3 c){ return dot(c,vec3(0.299,0.587,0.114)); }',
    // cover-fit a video (aspect ar = w/h) to the screen, like CSS object-fit: cover
    'vec2 cover(vec2 st, float ar){ float s=uRes.x/uRes.y; vec2 p=st-0.5; if(ar>s) p.x*=s/ar; else p.y*=ar/s; return p+0.5; }',
    // Fly-through: the camera always travels forward. Three places: light field, ridge flyover, long corridor
    'float flight(vec2 uv, float s){',
    '  float v=0.0;',
    '  if(s<0.5){',
    '    for(int i=0;i<6;i++){ float z=fract(float(i)/6.0-uFly*0.22); vec2 p=uv*(0.6+z*15.0)+float(i)*7.31;',
    '      vec2 id=floor(p); vec2 f=fract(p)-0.5-(vec2(hash(id+1.3),hash(id+4.7))-0.5)*0.6;',
    '      v+=step(0.72,hash(id))*smoothstep(0.16,0.0,length(f))*(1.0-z)*smoothstep(0.0,0.12,z)*1.6; }',
    '  } else if(s<1.5){',
    '    float fz=fract(uFly*0.9); float base=floor(uFly*0.9);',
    '    for(int i=0;i<16;i++){ float z=float(i)+1.0-fz; float x=uv.x*z*0.55; float row=base+float(i)+1.0;',
    '      float h=fbm(vec2(x*1.3,row*0.57)); float y=0.12-(0.95-h*h*1.9*smoothstep(0.1,1.4,abs(x)))/z;',
    '      if(uv.y<y){ v=smoothstep(0.012,0.0,y-uv.y)*(1.0-float(i)/17.0)*1.2; break; } }',
    '  } else {',
    '    vec2 p=uv+0.06*vec2(sin(uFly*0.4),cos(uFly*0.31));',
    '    float d=max(abs(p.x)*0.62,abs(p.y))+0.001; float z=0.35/d;',
    '    float g=fract(z*1.6+uFly*1.2); float ring=smoothstep(0.09,0.0,abs(g-0.5));',
    '    float side=abs(p.x)*0.62>abs(p.y)?p.y/d:p.x*0.62/d;',
    '    float rail=smoothstep(0.035,0.0,abs(fract(side*2.0)-0.5));',
    '    v=(ring*0.9+rail*0.35)*smoothstep(0.0,0.45,d);',
    '  }',
    '  return v;',
    '}',
    'void main(){',
    '  vec2 st=gl_FragCoord.xy/uRes;',
    '  vec2 uv=(gl_FragCoord.xy-0.5*uRes)/uRes.y;',
    '  float v=0.0;',
    '  if(uStyle<0.5){',
    // Contour: a slowly drifting landscape drawn as survey lines, every fifth line heavier
    '    vec2 p=uv*1.5+vec2(uT*0.025,uT*0.04);',
    '    vec2 w=vec2(fbm(p*0.7+uT*0.02),fbm(p*0.7+vec2(4.1,1.7)-uT*0.017));',
    '    float h=fbm(p+1.6*w)+uBass*uAmt*0.05;',
    '    float n=h*22.0;',
    '    float d=0.5-abs(fract(n)-0.5);',
    '    float major=step(abs(mod(floor(n+0.5),5.0)),0.5);',
    '    float line=1.0-smoothstep(0.0,0.06+0.05*major,d);',
    '    v=line*(0.28+0.62*major)*(0.6+0.6*h)+h*h*0.08;',
    '  } else if(uStyle<1.5){',
    // Fractal: a Julia set whose shape drifts very slowly; fine bright edges on black
    '    float cs=cos(uRot), sn=sin(uRot);',
    '    vec2 z=mat2(cs,-sn,sn,cs)*uv*(1.3-0.04*uKick*uAmt);',
    '    vec2 c=vec2(-0.745+0.035*sin(uT*0.031),0.113+0.03*cos(uT*0.023));',
    '    float m=0.0; float r2=0.0;',
    '    for(int i=0;i<72;i++){ z=vec2(z.x*z.x-z.y*z.y,2.0*z.x*z.y)+c; r2=dot(z,z); if(r2>64.0) break; m+=1.0; }',
    '    if(m<71.5){ float sm=m-log2(max(1.0,log2(r2)))+4.0; v=pow(clamp(sm/72.0,0.0,1.0),1.6)*1.25; }',
    '  } else if(uStyle>2.5){',
    '    v=flight(uv,uSceneA);',
    '    if(uBlend>0.0) v=mix(v,flight(uv,uSceneB),uBlend);',
    '  } else {',
    // Footage: two clips cross-faded, graded to black and white with lifted contrast
    '    float a=luma(texture2D(uA,cover(st,uAR.x)).rgb);',
    '    float b=luma(texture2D(uB,cover(st,uAR.y)).rgb);',
    '    v=smoothstep(0.05,0.95,mix(a,b,uMix))*uHas;',
    '  }',
    '  v*=1.0+0.2*uKick*uAmt;',
    '  v+=(hash(gl_FragCoord.xy+fract(uT*3.7)*vec2(97.0,53.0))-0.5)*0.075;',
    '  vec2 q=st-0.5; v*=1.0-0.9*dot(q,q);',
    '  v=clamp(v,0.0,1.0);',
    '  gl_FragColor=vec4(mix(uTint*v,vec3(v),v*v*0.6),1.0);',
    '}'
  ].join('\n');
  var VERT = 'attribute vec2 p; void main(){ gl_Position=vec4(p,0.0,1.0); }';
  // Older saved styles map onto the new looks
  var STYLES = { contour: 0, fractal: 1, footage: 2, flight: 3, kaleido: 0, tunnel: 1, liquid: 0 };
  var TINTS = { mono: [0.9, 0.9, 0.88], warm: [1.0, 0.86, 0.68], cold: [0.66, 0.82, 1.0], red: [1.0, 0.33, 0.4] };
  var SCENE_BEATS = 32; // fly-through moves on every 8 bars, cross-fading over the last 4 beats
  var CLIP_BEATS = 32; // change clip every 8 bars (or on a new phrase from Rekordbox)
  var FADE_SEC = 1.6;

  var canvas, gl, prog, U = {};
  var scale = 0.5; // render below native resolution: TV GPUs are slow
  var running = false;
  var P = { bpm: 120, beatAt: null, source: 'tempo', phrase: '', level: null, visuals: { mode: 'off', style: 'contour', tint: 'mono', intensity: 0.6, clipsRev: 0 } };
  var offset = null; // server clock minus ours
  var t = 0, fly = 0, lastFrame = 0, rot = 0, lastBeatNo = -1;
  var lv = { bass: 0, mid: 0, high: 0 };
  var fpsFrames = 0, fpsSince = 0;
  var onMode = null;

  // Footage: two video slots that cross-fade
  var clips = [], clipIdx = -1, clipsRev = -1, slots = [], front = 0, mixPos = 0, mixGoal = 0, switchAsk = false;

  function compile(type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }

  function setup() {
    canvas = document.createElement('canvas');
    canvas.id = 'viz';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.insertBefore(canvas, document.body.firstChild);
    gl = canvas.getContext('webgl', { antialias: false, alpha: false, preserveDrawingBuffer: false }) || canvas.getContext('experimental-webgl');
    if (!gl) return false;
    try {
      prog = gl.createProgram();
      gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
      gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog);
      gl.useProgram(prog);
    } catch (e) {
      if (window.console) console.error('Visuals shader failed', e);
      return false;
    }
    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    ['uRes', 'uAR', 'uT', 'uKick', 'uBass', 'uMid', 'uHigh', 'uStyle', 'uAmt', 'uMix', 'uHas', 'uRot', 'uFly', 'uSceneA', 'uSceneB', 'uBlend', 'uTint', 'uA', 'uB'].forEach(function (n) { U[n] = gl.getUniformLocation(prog, n); });
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    for (var i = 0; i < 2; i++) slots.push(makeSlot(i));
    gl.uniform1i(U.uA, 0);
    gl.uniform1i(U.uB, 1);
    resize();
    window.addEventListener('resize', resize);
    return true;
  }

  // ----- footage -----
  function makeSlot(unit) {
    var tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0]));
    var v = document.createElement('video');
    v.muted = true;
    v.loop = true;
    v.setAttribute('muted', '');
    v.setAttribute('playsinline', '');
    v.preload = 'auto';
    return { unit: unit, tex: tex, video: v, ready: false, ar: 16 / 9 };
  }

  function loadClips(rev) {
    clipsRev = rev;
    var x = new XMLHttpRequest();
    x.open('GET', '/api/clips', true);
    x.onload = function () {
      try { clips = JSON.parse(x.responseText).clips || []; } catch (e) { clips = []; }
      if (clips.length && clipIdx < 0) nextClip(true);
    };
    x.send();
  }

  // Load the next clip into the hidden slot, then fade to it once it plays
  function nextClip(now) {
    if (!clips.length) return;
    clipIdx = (clipIdx + 1) % clips.length;
    var slot = slots[now ? front : 1 - front];
    var v = slot.video;
    slot.ready = false;
    v.oncanplay = function () {
      v.oncanplay = null;
      slot.ready = true;
      slot.ar = v.videoWidth && v.videoHeight ? v.videoWidth / v.videoHeight : 16 / 9;
      try { v.playbackRate = 0.85; } catch (e) {}
      var pr = v.play();
      if (pr && pr.catch) pr.catch(function () {});
      if (!now) { front = 1 - front; mixGoal = front; }
    };
    v.src = clips[clipIdx].url;
    v.load();
  }

  function uploadSlot(slot) {
    var v = slot.video;
    if (!slot.ready || v.readyState < 2) return;
    gl.activeTexture(gl.TEXTURE0 + slot.unit);
    gl.bindTexture(gl.TEXTURE_2D, slot.tex);
    try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, v); } catch (e) { slot.ready = false; }
  }

  function stopClips() {
    for (var i = 0; i < slots.length; i++) if (!slots[i].video.paused) slots[i].video.pause();
  }

  function resize() {
    if (!canvas) return;
    canvas.width = Math.max(320, Math.round(window.innerWidth * scale));
    canvas.height = Math.max(180, Math.round(window.innerHeight * scale));
    if (gl) gl.viewport(0, 0, canvas.width, canvas.height);
  }

  function serverNow() { return Date.now() + (offset || 0); }

  function frame(ts) {
    if (!running) return;
    requestAnimationFrame(frame);
    var dt = lastFrame ? Math.min(0.1, (ts - lastFrame) / 1000) : 0;
    lastFrame = ts;
    var v = P.visuals;
    var amt = Math.max(0, Math.min(1, v.intensity));
    var bpm = P.bpm || 120;
    var period = 60000 / bpm;

    // Beat phase: anchored to the last real beat when we have one, else free-running
    var now = serverNow();
    var since = P.beatAt ? now - P.beatAt : now;
    var beatNo = Math.floor(since / period);
    var phase = (since % period) / period;
    var kick = Math.exp(-phase * 5);

    var src = P.level || { bass: 0, mid: 0, high: 0 };
    var k = Math.min(1, dt * 12);
    lv.bass += (src.bass - lv.bass) * k;
    lv.mid += (src.mid - lv.mid) * k;
    lv.high += (src.high - lv.high) * k;
    if (P.level) kick = Math.max(kick * 0.7, lv.bass * 0.9);

    var style = STYLES[v.style] || 0;
    var footage = style === 2 && clips.length > 0;
    if (style === 2 && !clips.length) style = 0; // no clips yet: contour lines instead
    if (beatNo !== lastBeatNo) {
      if (footage && lastBeatNo >= 0 && (beatNo % CLIP_BEATS === 0 || switchAsk)) { switchAsk = false; nextClip(false); }
      lastBeatNo = beatNo;
    }
    if (!footage) stopClips();
    else for (var i = 0; i < 2; i++) if (slots[i].ready && slots[i].video.paused) { var pr = slots[i].video.play(); if (pr && pr.catch) pr.catch(function () {}); }

    // Cross-fade between the two clip slots
    var step = dt / FADE_SEC;
    mixPos = mixPos < mixGoal ? Math.min(mixGoal, mixPos + step) : Math.max(mixGoal, mixPos - step);
    if (footage) {
      if (mixPos < 1) uploadSlot(slots[0]);
      if (mixPos > 0) uploadSlot(slots[1]);
    }

    t += dt * (bpm / 120) * (0.5 + 0.4 * lv.bass * amt) * (0.5 + 0.5 * amt);
    rot += dt * 0.006;
    var tint = TINTS[v.tint] || TINTS.mono;
    fly += dt * (bpm / 120) * (0.6 + 0.8 * amt) * (1 + 0.5 * lv.bass * amt);
    var bars = Math.max(0, since / period) / SCENE_BEATS;
    var scene = Math.floor(bars) % 3;
    gl.uniform1f(U.uFly, fly);
    gl.uniform1f(U.uSceneA, scene);
    gl.uniform1f(U.uSceneB, (scene + 1) % 3);
    gl.uniform1f(U.uBlend, Math.max(0, (bars % 1) * SCENE_BEATS - (SCENE_BEATS - 4)) / 4);

    gl.uniform2f(U.uRes, canvas.width, canvas.height);
    gl.uniform2f(U.uAR, slots[0].ar, slots[1].ar);
    gl.uniform1f(U.uT, t);
    gl.uniform1f(U.uKick, kick);
    gl.uniform1f(U.uBass, lv.bass);
    gl.uniform1f(U.uMid, lv.mid);
    gl.uniform1f(U.uHigh, lv.high);
    gl.uniform1f(U.uStyle, style);
    gl.uniform1f(U.uAmt, amt);
    gl.uniform1f(U.uMix, mixPos);
    gl.uniform1f(U.uHas, footage && (slots[0].ready || slots[1].ready) ? 1 : 0);
    gl.uniform1f(U.uRot, rot);
    gl.uniform3f(U.uTint, tint[0], tint[1], tint[2]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // If the TV struggles, drop the resolution once or twice
    fpsFrames++;
    if (!fpsSince) fpsSince = ts;
    if (ts - fpsSince > 3000) {
      var fps = (fpsFrames * 1000) / (ts - fpsSince);
      if (fps < 28 && scale > 0.26) {
        scale = scale > 0.4 ? 0.35 : 0.25;
        resize();
      }
      fpsFrames = 0;
      fpsSince = ts;
    }
  }

  function apply() {
    var mode = P.visuals.mode;
    var on = mode === 'background' || mode === 'full';
    document.body.classList.toggle('viz-on', on);
    document.body.classList.toggle('viz-full', mode === 'full');
    if (on && !running && gl) {
      running = true;
      lastFrame = 0;
      requestAnimationFrame(frame);
    } else if (!on) { running = false; stopClips(); }
    if (onMode) onMode(on ? mode : 'off');
  }

  function update(j) {
    var o = j.now - Date.now();
    offset = offset === null ? o : Math.max(offset - 5, o); // the largest offset seen has the least network delay
    if (j.phrase && P.phrase && j.phrase !== P.phrase) switchAsk = true; // new phrase in the track: next clip on the next beat
    var rev = (j.visuals && j.visuals.clipsRev) || 0;
    if (rev !== clipsRev) loadClips(rev);
    P = j;
    apply();
  }

  // onReact(emoji) gets guests' emoji taps from the same feed, even when WebGL is missing
  function start(cb, onReact) {
    onMode = cb;
    var ok = setup();
    if (!ok && window.console) console.warn('No WebGL on this browser: visuals are off');
    if (!window.EventSource) return;
    var es = new EventSource('/pulse');
    es.onmessage = function (e) {
      if (!ok) return;
      try { update(JSON.parse(e.data)); } catch (err) {}
    };
    if (onReact) es.addEventListener('react', function (e) {
      try { onReact(JSON.parse(e.data).e); } catch (err) {}
    });
  }

  return { start: start, state: function () { return P; } };
})();
