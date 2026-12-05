(function () {
  // active nav link
  var here = location.pathname.replace(/\/index(\.html)?$/, '/').replace(/\.html$/, '').replace(/\/$/, '') || '/';
  document.querySelectorAll('a.link').forEach(function (a) {
    var p = new URL(a.href).pathname.replace(/\.html$/, '').replace(/\/$/, '') || '/';
    if (p === here || (p !== '/' && here.indexOf(p) === 0)) a.setAttribute('aria-current', 'page');
  });
  // fade-in on scroll
  var io = 'IntersectionObserver' in window ? new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
  }, { threshold: 0.12 }) : null;
  document.querySelectorAll('.fade').forEach(function (el) { io ? io.observe(el) : el.classList.add('in'); });
  // lazy 3D viewers:
  // <div class="viewer" data-stl='["/assets/stl/a.stl","/assets/stl/b.stl"]' data-colors='["#ccc","#999"]'><img class="fallback" src="..."></div>
  document.querySelectorAll('.viewer[data-stl]').forEach(function (el) {
    var started = false;
    function start() {
      if (started || typeof THREE === 'undefined' || typeof mountSTLViewer === 'undefined') return;
      started = true;
      var fb = el.querySelector('.fallback'), src, colors = null;
      try {
        var raw = el.getAttribute('data-stl');
        src = raw.charAt(0) === '[' ? JSON.parse(raw) : raw;
        if (el.getAttribute('data-colors')) colors = JSON.parse(el.getAttribute('data-colors'));
        mountSTLViewer(el, src, {
          colors: colors,
          onReady: function () { if (fb) fb.style.display = 'none'; var h = el.querySelector('.hint'); if (h) h.style.display = 'block'; },
          onError: function (e) { console.error(e); el.classList.add('failed'); }
        });
      } catch (e) { console.error(e); }
    }
    if ('IntersectionObserver' in window) {
      var o = new IntersectionObserver(function (es) { if (es[0].isIntersecting) { start(); o.disconnect(); } }, { rootMargin: '200px' });
      o.observe(el);
    } else start();
  });
})();
