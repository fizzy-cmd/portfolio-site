/* Self-contained STL viewer. Requires three.js (UMD, r128) loaded first.
   mountSTLViewer(el, sources, opts) -> { dispose() }
   sources: one STL or an ARRAY of STLs (parts of an assembly exported in shared coordinates).
            Each is a URL/path ("/assets/stl/a.stl") or a base64 string.
   opts: { colors: [css colour per source], zUp: false (SolidWorks exports are Y-up), autoRotate: true, onError(fn) } */
function mountSTLViewer(el, sources, opts) {
  opts = opts || {};
  if (!Array.isArray(sources)) sources = [sources];
  var handle = { dispose: function () { handle._dead = true; if (handle._inner) handle._inner.dispose(); } };
  function fail(e) { if (opts.onError) opts.onError(e); else console.error(e); }
  function toBytes(src) {
    if (/^(https?:)?\/|^\.{0,2}\/|\.stl(\?.*)?$/i.test(src)) {
      return fetch(src).then(function (r) {
        if (!r.ok) throw new Error('STL fetch failed ' + r.status + ': ' + src);
        return r.arrayBuffer();
      }).then(function (b) { return new Uint8Array(b); });
    }
    var bin = atob(src), n = bin.length, u = new Uint8Array(n);
    for (var i = 0; i < n; i++) u[i] = bin.charCodeAt(i);
    return Promise.resolve(u);
  }
  Promise.all(sources.map(toBytes)).then(function (list) {
    if (handle._dead) return;
    handle._inner = mountBytes(el, list, opts);
  }).catch(fail);
  return handle;
}

function parseSTL(bytes) {
  var len = bytes.length, binary = false;
  if (len > 84) {
    var dv0 = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    binary = (84 + dv0.getUint32(80, true) * 50 === len);
  }
  if (binary) {
    var dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    var n = dv.getUint32(80, true), pos = new Float32Array(n * 9), o = 0;
    for (var t = 0; t < n; t++) {
      var b = 84 + t * 50 + 12;
      for (var k = 0; k < 9; k++) pos[o++] = dv.getFloat32(b + k * 4, true);
    }
    return pos;
  }
  var text = new TextDecoder().decode(bytes);
  var re = /vertex\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)/g, m, a = [];
  while ((m = re.exec(text))) a.push(+m[1], +m[2], +m[3]);
  return new Float32Array(a);
}

function mountBytes(el, list, opts) {
  var geos = list.map(function (u) {
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(parseSTL(u), 3));
    g.computeVertexNormals(); g.computeBoundingBox();
    return g;
  });
  var box = new THREE.Box3();
  geos.forEach(function (g) { box.union(g.boundingBox); });
  var c = new THREE.Vector3(); box.getCenter(c);
  var size = new THREE.Vector3(); box.getSize(size);
  var radius = Math.max(size.x, size.y, size.z) * 0.5 || 1;

  var scene = new THREE.Scene();
  var group = new THREE.Group();
  if (opts.zUp) group.rotation.x = -Math.PI / 2;
  scene.add(group);
  var mats = [];
  geos.forEach(function (g, i) {
    g.translate(-c.x, -c.y, -c.z);
    var m = new THREE.MeshStandardMaterial({
      color: (opts.colors && opts.colors[i]) || 0xb8c0cc, metalness: 0.35, roughness: 0.5, side: THREE.DoubleSide
    });
    mats.push(m); group.add(new THREE.Mesh(g, m));
  });
  scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 0.9));
  var key = new THREE.DirectionalLight(0xffffff, 0.9); key.position.set(1, 1.5, 1); scene.add(key);
  var fill = new THREE.DirectionalLight(0xffffff, 0.35); fill.position.set(-1, -0.5, -1); scene.add(fill);

  var camera = new THREE.PerspectiveCamera(35, 1, radius * 0.01, radius * 100);
  var renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  var cv = renderer.domElement;
  el.appendChild(cv);
  cv.style.cssText = 'position:absolute;inset:0;display:block;width:100%;height:100%;touch-action:none;cursor:grab';

  var theta = 0.8, phi = 1.15, dist = radius * 4.2, auto = opts.autoRotate !== false;
  var dragging = false, lx = 0, ly = 0, pinch = 0, raf = 0, alive = true, pts = {};

  function resize() {
    var w = el.clientWidth || 600, h = el.clientHeight || 400;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  function frame() {
    if (!alive) return;
    if (auto && !dragging) theta += 0.004;
    camera.position.set(dist * Math.sin(phi) * Math.sin(theta), dist * Math.cos(phi), dist * Math.sin(phi) * Math.cos(theta));
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }
  function clampDist(d) { return Math.min(radius * 12, Math.max(radius * 1.2, d)); }
  function down(e) { pts[e.pointerId] = e; dragging = true; auto = false; lx = e.clientX; ly = e.clientY; cv.style.cursor = 'grabbing'; try { cv.setPointerCapture(e.pointerId); } catch (_) {} }
  function move(e) {
    if (!pts[e.pointerId]) return;
    pts[e.pointerId] = e;
    var ids = Object.keys(pts);
    if (ids.length === 2) {
      var a = pts[ids[0]], b = pts[ids[1]], d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      if (pinch) dist = clampDist(dist * (pinch / d));
      pinch = d; return;
    }
    theta -= (e.clientX - lx) * 0.008;
    phi = Math.min(Math.PI - 0.05, Math.max(0.05, phi - (e.clientY - ly) * 0.008));
    lx = e.clientX; ly = e.clientY;
  }
  function up(e) { delete pts[e.pointerId]; pinch = 0; if (!Object.keys(pts).length) { dragging = false; cv.style.cursor = 'grab'; } }
  function wheel(e) { e.preventDefault(); dist = clampDist(dist * (1 + e.deltaY * 0.001)); }
  cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', move);
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', wheel, { passive: false });
  window.addEventListener('resize', resize);
  resize(); frame();
  if (opts.onReady) opts.onReady();

  return {
    dispose: function () {
      alive = false; cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      geos.forEach(function (g) { g.dispose(); }); mats.forEach(function (m) { m.dispose(); });
      renderer.dispose();
      if (cv.parentNode) cv.parentNode.removeChild(cv);
    }
  };
}
