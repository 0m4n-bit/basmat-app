/* مولّد رموز QR محلي (بلا مكتبات خارجية) – بايت UTF-8، تصحيح أخطاء M، الإصدارات 1–10 */
(function (root) {
  'use strict';
  // [عدد كلمات التصحيح لكل كتلة, [عدد الكتل, كلمات البيانات], [عدد الكتل, كلمات البيانات]]
  var M = [null,
    [10, [1, 16]], [16, [1, 28]], [26, [1, 44]], [18, [2, 32]], [24, [2, 43]],
    [16, [4, 27]], [18, [4, 31]], [22, [2, 38], [2, 39]], [22, [3, 36], [2, 37]], [26, [4, 43], [1, 44]]];
  var ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

  function utf8(s) { var out = [], b = unescape(encodeURIComponent(String(s))); for (var i = 0; i < b.length; i++) out.push(b.charCodeAt(i)); return out; }
  function dataCap(v) { var t = M[v], n = t[1][0] * t[1][1]; if (t[2]) n += t[2][0] * t[2][1]; return n; }

  // ---------- Reed–Solomon ----------
  var EXP = [], LOG = [];
  (function () { var x = 1; for (var i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11D; } for (i = 255; i < 512; i++) EXP[i] = EXP[i - 255]; })();
  function mul(a, b) { return a && b ? EXP[LOG[a] + LOG[b]] : 0; }
  function rsGen(n) { var g = [1]; for (var i = 0; i < n; i++) { var ng = []; for (var j = 0; j <= g.length; j++) ng[j] = (j < g.length ? g[j] : 0) ^ (j > 0 ? mul(g[j - 1], EXP[i]) : 0); g = ng; } return g; }
  function rsRem(data, n) {
    var g = rsGen(n), r = data.concat(new Array(n).fill(0));
    for (var i = 0; i < data.length; i++) { var c = r[i]; if (c) for (var j = 1; j < g.length; j++) r[i + j] ^= mul(g[j], c); }
    return r.slice(data.length);
  }

  function encode(text) {
    var bytes = utf8(text), v;
    for (v = 1; v <= 10; v++) { var cb = v < 10 ? 8 : 16; if (4 + cb + bytes.length * 8 <= dataCap(v) * 8) break; }
    if (v > 10) throw new Error('QR: النص طويل');
    var cap = dataCap(v) * 8, bits = [];
    var put = function (val, len) { for (var i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
    put(4, 4); put(bytes.length, v < 10 ? 8 : 16); bytes.forEach(function (b) { put(b, 8); });
    put(0, Math.min(4, cap - bits.length)); while (bits.length % 8) bits.push(0);
    var cw = []; for (var i = 0; i < bits.length; i += 8) { var x = 0; for (var k = 0; k < 8; k++) x = (x << 1) | bits[i + k]; cw.push(x); }
    for (var pad = 0xEC; cw.length < cap / 8; pad ^= 0xEC ^ 0x11) cw.push(pad);
    // الكتل والتشابك
    var t = M[v], ecn = t[0], blocks = [], pos = 0;
    [t[1], t[2]].forEach(function (gr) { if (!gr) return; for (var b = 0; b < gr[0]; b++) { var d = cw.slice(pos, pos + gr[1]); pos += gr[1]; blocks.push({ d: d, e: rsRem(d, ecn) }); } });
    var all = [], maxD = Math.max.apply(null, blocks.map(function (b) { return b.d.length; }));
    for (i = 0; i < maxD; i++) blocks.forEach(function (b) { if (i < b.d.length) all.push(b.d[i]); });
    for (i = 0; i < ecn; i++) blocks.forEach(function (b) { all.push(b.e[i]); });

    var size = v * 4 + 17, mod = [], fn = [];
    for (var y = 0; y < size; y++) { mod.push(new Array(size).fill(false)); fn.push(new Array(size).fill(false)); }
    var set = function (x, y, d) { mod[y][x] = d; fn[y][x] = true; };
    var finder = function (cx, cy) {
      for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) {
        var xx = cx + dx, yy = cy + dy; if (xx < 0 || yy < 0 || xx >= size || yy >= size) continue;
        var d = Math.max(Math.abs(dx), Math.abs(dy)); set(xx, yy, d !== 2 && d !== 4);
      }
    };
    for (i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
    var al = ALIGN[v];
    al.forEach(function (ay, ai) { al.forEach(function (ax, aj) {
      if ((ai === 0 && aj === 0) || (ai === 0 && aj === al.length - 1) || (ai === al.length - 1 && aj === 0)) return;
      for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }); });
    var drawFormat = function (mask) {
      var data = (0 << 3) | mask, rem = data; // M = 00
      for (var j = 0; j < 10; j++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      var fb = ((data << 10) | rem) ^ 0x5412, bit = function (n) { return ((fb >>> n) & 1) === 1; };
      for (j = 0; j <= 5; j++) set(8, j, bit(j));
      set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
      for (j = 9; j < 15; j++) set(14 - j, 8, bit(j));
      for (j = 0; j < 8; j++) set(size - 1 - j, 8, bit(j));
      for (j = 8; j < 15; j++) set(8, size - 15 + j, bit(j));
      set(8, size - 8, true);
    };
    drawFormat(0);
    if (v >= 7) {
      var rem = v; for (i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
      var vb = (v << 12) | rem;
      for (i = 0; i < 18; i++) { var bt = ((vb >>> i) & 1) === 1, a = size - 11 + i % 3, b2 = Math.floor(i / 3); set(a, b2, bt); set(b2, a, bt); }
    }
    // وضع البيانات
    var bi = 0;
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < size; vert++) for (var j = 0; j < 2; j++) {
        var xx = right - j, up = ((right + 1) & 2) === 0, yy = up ? size - 1 - vert : vert;
        if (!fn[yy][xx] && bi < all.length * 8) { mod[yy][xx] = ((all[bi >>> 3] >>> (7 - (bi & 7))) & 1) === 1; bi++; }
      }
    }
    var MASKS = [
      function (x, y) { return (x + y) % 2 === 0; }, function (x, y) { return y % 2 === 0; }, function (x) { return x % 3 === 0; }, function (x, y) { return (x + y) % 3 === 0; },
      function (x, y) { return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; }, function (x, y) { return x * y % 2 + x * y % 3 === 0; },
      function (x, y) { return (x * y % 2 + x * y % 3) % 2 === 0; }, function (x, y) { return ((x + y) % 2 + x * y % 3) % 2 === 0; }];
    var applyMask = function (m) { for (var y = 0; y < size; y++) for (var x = 0; x < size; x++) if (!fn[y][x] && MASKS[m](x, y)) mod[y][x] = !mod[y][x]; };
    var penalty = function () {
      var p = 0, x, y, run, dark = 0;
      for (y = 0; y < size; y++) for (var dir = 0; dir < 2; dir++) {
        run = 1;
        for (x = 1; x < size; x++) {
          var a1 = dir ? mod[x][y] : mod[y][x], a0 = dir ? mod[x - 1][y] : mod[y][x - 1];
          if (a1 === a0) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else run = 1;
        }
        var line = ''; for (x = 0; x < size; x++) line += (dir ? mod[x][y] : mod[y][x]) ? '1' : '0';
        var re = /(?=10111010000|00001011101)/g; while (re.exec(line)) { p += 40; re.lastIndex++; }
      }
      for (y = 0; y < size - 1; y++) for (x = 0; x < size - 1; x++) { var c = mod[y][x]; if (c === mod[y][x + 1] && c === mod[y + 1][x] && c === mod[y + 1][x + 1]) p += 3; }
      for (y = 0; y < size; y++) for (x = 0; x < size; x++) if (mod[y][x]) dark++;
      p += Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
      return p;
    };
    var best = 0, bestP = Infinity;
    for (var m = 0; m < 8; m++) { applyMask(m); drawFormat(m); var pp = penalty(); if (pp < bestP) { bestP = pp; best = m; } applyMask(m); }
    applyMask(best); drawFormat(best);
    return { size: size, version: v, mask: best, get: function (x, y) { return mod[y][x]; } };
  }

  /** يرسم الرمز على canvas بهامش 4 وحدات */
  function toCanvas(canvas, text, px) {
    var q = encode(text), n = q.size + 8, s = Math.max(1, Math.floor((px || 240) / n)), w = n * s;
    canvas.width = w; canvas.height = w;
    var g = canvas.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, w); g.fillStyle = '#0B1F26';
    for (var y = 0; y < q.size; y++) for (var x = 0; x < q.size; x++) if (q.get(x, y)) g.fillRect((x + 4) * s, (y + 4) * s, s, s);
    return q;
  }
  function toSVG(text) {
    var q = encode(text), n = q.size + 8, d = '';
    for (var y = 0; y < q.size; y++) for (var x = 0; x < q.size; x++) if (q.get(x, y)) d += 'M' + (x + 4) + ' ' + (y + 4) + 'h1v1h-1z';
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + n + ' ' + n + '" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="' + d + '" fill="#0B1F26"/></svg>';
  }
  var api = { encode: encode, toCanvas: toCanvas, toSVG: toSVG };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BasmatQR = api;
})(this);
