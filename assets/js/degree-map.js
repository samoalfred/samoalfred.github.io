/* Academic journey map for the CV page.
   Draws a dotted map of the Atlantic with arcs between the stops listed in
   _data/degree_map.yml. If the map libraries cannot load, the numbered list
   under the map still shows every degree. */
(function () {
  var root = document.getElementById('degree-map');
  if (!root) return;

  var stops = JSON.parse(root.getAttribute('data-stops') || '[]');
  var holder = root.querySelector('.degree-map__canvas');
  var steps = [].slice.call(root.querySelectorAll('.degree-map__step'));
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var CDN = 'https://cdn.jsdelivr.net/npm/';
  var LIBS = [
    'd3-array@3.2.4/dist/d3-array.min.js',
    'd3-geo@3.1.1/dist/d3-geo.min.js',
    'topojson-client@3.1.0/dist/topojson-client.min.js'
  ];
  var SVGNS = 'http://www.w3.org/2000/svg';
  var land, mode, played = false, timers = [];

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = CDN + src;
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  LIBS.reduce(function (p, src) { return p.then(function () { return loadScript(src); }); }, Promise.resolve())
    .then(function () { return fetch(CDN + 'world-atlas@2.0.2/land-110m.json'); })
    .then(function (r) { return r.json(); })
    .then(function (topo) {
      land = topojson.feature(topo, topo.objects.land);
      root.classList.add('is-ready');   // show the frame first so it has a width
      draw();
      watchForView();
      window.addEventListener('resize', onResize);
    })
    .catch(function () { /* keep the list only */ });

  function el(name, attrs, parent) {
    var n = document.createElementNS(SVGNS, name);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }

  function draw() {
    timers.forEach(clearTimeout);
    timers = [];
    mode = (holder.clientWidth || 800) < 560 ? 'compact' : 'wide';
    var wide = mode === 'wide';
    var W = wide ? 640 : 560;

    // Atlantic window: from the US Midwest to West Africa.
    var extent = { type: 'MultiPoint', coordinates: [[-92, 1], [15, 1], [-92, 57], [15, 57], [-38, 60]] };
    var proj = d3.geoNaturalEarth1().rotate([38, 0]).fitWidth(W, extent);
    var H = Math.ceil(d3.geoPath(proj).bounds(extent)[1][1]);

    // Land as a hex grid of dots, sampled from an offscreen canvas.
    var cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    var ctx = cv.getContext('2d');
    ctx.beginPath();
    d3.geoPath(proj, ctx)(land);
    ctx.fill();
    var px = ctx.getImageData(0, 0, W, H).data;
    var step = wide ? 7 : 8.5, r = wide ? 1.55 : 2.1, dots = '', row = 0;
    for (var y = step / 2; y < H; y += step * 0.87, row++) {
      for (var x = (row % 2 ? step : step / 2); x < W; x += step) {
        if (px[((y | 0) * W + (x | 0)) * 4 + 3] > 120) {
          dots += 'M' + (x - r).toFixed(1) + ' ' + y.toFixed(1) +
            'a' + r + ' ' + r + ' 0 1 0 ' + 2 * r + ' 0a' + r + ' ' + r + ' 0 1 0 ' + -2 * r + ' 0';
        }
      }
    }

    var svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H, 'aria-hidden': 'true', focusable: 'false' });
    el('path', { d: dots, class: 'dm-dots' }, svg);

    var pts = stops.map(function (s) { return proj([s.lon, s.lat]); });

    // Arcs: arc i leads into stop i.
    var arcs = el('g', { class: 'dm-arcs' }, svg);
    for (var i = 1; i < pts.length; i++) {
      var a = pts[i - 1], b = pts[i];
      var dx = b[0] - a[0], dy = b[1] - a[1], len = Math.sqrt(dx * dx + dy * dy);
      var nx = dy / len, ny = -dx / len;
      if (ny > 0) { nx = -nx; ny = -ny; }          // bow upward
      var bend = Math.max(len * 0.22, wide ? 16 : 20);
      var c = [(a[0] + b[0]) / 2 + nx * bend, (a[1] + b[1]) / 2 + ny * bend];
      var d = 'M' + a[0] + ' ' + a[1] + 'Q' + c[0] + ' ' + c[1] + ' ' + b[0] + ' ' + b[1];
      var color = stops[i].color;
      var g = el('g', { class: 'dm-arc', 'data-i': i }, arcs);
      el('path', { d: d, class: 'dm-arc__glow', stroke: color }, g);
      el('path', { d: d, class: 'dm-arc__line', stroke: color }, g);
    }

    // Stops.
    var badgeR = wide ? 9.5 : 12;
    var stopLayer = el('g', { class: 'dm-stops' }, svg);
    stops.forEach(function (s, i) {
      var p = pts[i];
      var g = el('g', { class: 'dm-stop' + (s.current ? ' is-current' : ''), 'data-i': i, transform: 'translate(' + p[0] + ' ' + p[1] + ')' }, stopLayer);
      var pop = el('g', { class: 'dm-pop' }, g);
      if (s.current) {
        el('circle', { r: badgeR, class: 'dm-pulse', stroke: s.color }, pop);
        el('circle', { r: badgeR * 0.72, class: 'dm-ring', stroke: s.color }, pop);
        el('circle', { r: badgeR * 0.3, fill: s.color }, pop);
      } else {
        el('circle', { r: badgeR, fill: s.color, class: 'dm-badge' }, pop);
        var t = el('text', { class: 'dm-num', 'text-anchor': 'middle', dy: '0.35em', 'font-size': wide ? 11 : 13 }, pop);
        t.textContent = i + 1;
      }
      if (wide) {
        var off = badgeR + 7, lx = 0, ly = 0, anchor = 'start';
        if (s.label === 'left') { lx = -off; anchor = 'end'; }
        else if (s.label === 'below') { ly = off + 8; anchor = 'middle'; }
        else if (s.label === 'above') { ly = -off - 12; anchor = 'middle'; }
        else { lx = off; }
        var lab = el('text', { class: 'dm-label', x: lx, y: ly, 'text-anchor': anchor }, pop);
        var t1 = el('tspan', { class: 'dm-label__deg', dy: s.label === 'below' || s.label === 'above' ? '0' : '-0.15em' }, lab);
        t1.textContent = s.short;
        var t2 = el('tspan', { class: 'dm-label__city', x: lx, dy: '1.15em' }, lab);
        t2.textContent = s.city;
      }
    });

    holder.innerHTML = '';
    holder.appendChild(svg);

    // Prepare the draw-on animation.
    [].slice.call(svg.querySelectorAll('.dm-arc__line')).forEach(function (p) {
      var L = p.getTotalLength();
      p.style.strokeDasharray = L + ' ' + L;
      p.style.strokeDashoffset = played || reduceMotion ? 0 : L;
    });
    if (!played && !reduceMotion) {
      [].slice.call(svg.querySelectorAll('.dm-stop')).forEach(function (n, i) {
        if (i > 0) n.classList.add('is-hidden');
      });
      [].slice.call(svg.querySelectorAll('.dm-arc__glow')).forEach(function (n) { n.style.opacity = 0; });
    }

    // Hover / focus linking between map and list.
    [].slice.call(svg.querySelectorAll('.dm-stop')).forEach(function (n) {
      var i = +n.getAttribute('data-i');
      n.addEventListener('mouseenter', function () { focusStop(i); });
      n.addEventListener('mouseleave', clearFocus);
    });
  }

  function play() {
    if (played) return;
    played = true;
    var svg = holder.querySelector('svg');
    if (!svg || reduceMotion) return;
    var lines = svg.querySelectorAll('.dm-arc__line');
    var glows = svg.querySelectorAll('.dm-arc__glow');
    var nodes = svg.querySelectorAll('.dm-stop');
    var gap = 950;
    for (var k = 0; k < lines.length; k++) {
      (function (k) {
        timers.push(setTimeout(function () {
          lines[k].style.strokeDashoffset = 0;
          glows[k].style.opacity = '';
        }, 300 + k * gap));
        timers.push(setTimeout(function () {
          nodes[k + 1].classList.remove('is-hidden');
        }, 300 + k * gap + 820));
      })(k);
    }
  }

  function watchForView() {
    if (reduceMotion || !('IntersectionObserver' in window)) { played = true; return; }
    var io = new IntersectionObserver(function (entries) {
      if (entries[0].isIntersecting) { play(); io.disconnect(); }
    }, { threshold: 0.35 });
    io.observe(holder);
  }

  function onResize() {
    var next = (holder.clientWidth || 800) < 560 ? 'compact' : 'wide';
    if (next === mode) return;
    played = true;            // a redraw shows the finished map
    draw();
  }

  function focusStop(i) {
    root.classList.add('is-focus');
    [].slice.call(root.querySelectorAll('[data-i]')).forEach(function (n) {
      n.classList.toggle('is-on', +n.getAttribute('data-i') === i);
    });
  }
  function clearFocus() {
    root.classList.remove('is-focus');
    [].slice.call(root.querySelectorAll('.is-on')).forEach(function (n) { n.classList.remove('is-on'); });
  }

  steps.forEach(function (li) {
    var i = +li.getAttribute('data-i');
    li.addEventListener('mouseenter', function () { focusStop(i); });
    li.addEventListener('mouseleave', clearFocus);
    li.addEventListener('focus', function () { focusStop(i); });
    li.addEventListener('blur', clearFocus);
  });
})();
