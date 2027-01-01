// Level layouts. Units are roughly metres; +z is "forward" at spawn. Ella Boo clears about 4 up, and glides about 5 across per 1 down.
'use strict';
class Level {
  constructor() { this.solids = []; this.props = []; this.cols = []; this.seeds = []; this.pages = []; this.lamps = []; this.foes = []; this.vents = []; this.blooms = []; this.blocks = []; this.urns = []; this.checks = []; this.hints = []; this.mills = []; this.hoops = []; this.papers = []; this.puffs = []; this.keep = []; this.seaY = 0; this.rng = rngFrom(77); this.flying = false; }
  blob(x, y, z, R, o = {}) { const s = new Solid({ kind: 'blob', x, y, z, R, wob: .09, seed: (x * 1.3 + z * .7) % 6, ...this.style, ...o }); this.solids.push(s); return s; }
  box(x, y, z, hx, hz, o = {}) { const s = new Solid({ kind: 'box', x, y, z, hx, hz, depth: 1, ...o }); this.solids.push(s); return s; }
  // ramp between two points, top surface running from a to b
  ramp(x0, y0, z0, x1, y1, z1, hw, o = {}) { const dx = x1 - x0, dz = z1 - z0; return this.box((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, hw, hyp(dx, dz) / 2, { yaw: Math.atan2(dx, dz), slope: (y1 - y0) / 2, ...o }); }
  g(x, z, max = 1e9) { let y = -1e9; for (const s of this.solids) if (!s.move && !s.riser && s.sdf(x, z) < .2) { const t = s.topAt(x, z); if (t <= max && t > y) y = t; } return y; }
  at(x, z, y) { return y ?? this.g(x, z); }
  seed(x, z, y) { const gy = this.g(x, z); this.seeds.push([x, y ?? (gy > -1e8 ? gy + .75 : 5), z]); this.keep.push([x, z]); }
  line(x0, z0, x1, z1, n) { for (let i = 0; i < n; i++) this.seed(lerp(x0, x1, i / (n - 1 || 1)), lerp(z0, z1, i / (n - 1 || 1))); }
  arc(x0, y0, z0, x1, y1, z1, n, lift = 3) { for (let i = 0; i < n; i++) { const t = i / (n - 1); this.seeds.push([lerp(x0, x1, t), lerp(y0, y1, t) + Math.sin(t * Math.PI) * lift, lerp(z0, z1, t)]); } }
  ring(x, z, r, n, y) { for (let i = 0; i < n; i++) { const a = i / n * 6.283; this.seed(x + Math.sin(a) * r, z + Math.cos(a) * r, y); } }
  put(list, x, z, o = {}) { const e = { x, z, y: this.at(x, z, o.y), ...o }; this[list].push(e); this.keep.push([x, z]); return e; }
  lamp(x, z, o) { return this.put('lamps', x, z, { r: .75, ...o }); }
  foe(type, x, z, o) { return this.put('foes', x, z, { type, ...o }); }
  prop(name, x, z, o = {}) { const y = this.at(x, z, o.y); this.props.push({ name, x, y, z, ry: o.ry ?? this.rng() * 6.28, s: o.s || 1, opt: o.opt || {} }); const r = { house: 2.6, tree: .4, swirl: .8, pine: .5, rock: .8, windmill: 2.3, ruin: .7, mushroom: .3, lamp: .2, crystal: .6, gearstand: .7 }[name]; if (r) { const s = o.s || 1, h = { house: 4.2, windmill: 7.5, rock: 1, mushroom: 1, crystal: 1.6, gearstand: 3.6, ruin: 3 }[name] || 3.2; this.cols.push(new Solid({ kind: name === 'house' ? 'box' : 'blob', x, z, y: y + h * s, R: r * s, hx: 2.05 * s, hz: 1.9 * s, yaw: o.ry ?? this.props[this.props.length - 1].ry, depth: h * s + 1, soft: r < 1, prop: true })); } this.keep.push([x, z, r > 2 ? 4 : 1.5]); }
  scatter(s, n, names, opt = {}) { let t = 0; while (n > 0 && t++ < 400) { const a = this.rng() * 6.283, r = Math.sqrt(this.rng()) * (s.R - 1.6), x = s.x + Math.sin(a) * r, z = s.z + Math.cos(a) * r, small = names[0] === 'flowers' || names[0] === 'tuft', gy = this.g(x, z); if (Math.abs(gy - s.topAt(x, z)) > .1) continue; if (this.keep.some(k => hyp(k[0] - x, k[1] - z) < (small ? .9 : 2.6) + (k[2] || 0) * .6)) continue; if (!small && this.route && this.route.some((p, i) => i && segDist(x, z, this.route[i - 1], p) < 3.6)) continue; this.prop(names[Math.floor(this.rng() * names.length)], x, z, { s: .8 + this.rng() * .5, opt }); n--; } }
  hint(x, z, r, text) { this.hints.push({ x, z, r, text, y: this.g(x, z) }); }
}
function segDist(x, z, a, b) { const dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1); return hyp(x - a[0] - dx * t, z - a[1] - dz * t); }

const LEVELS = [
  { id: 'shore', name: 'Marigold Shore', after: 'Far out at sea, Everitto saw the light come on. He was not pleased.', sub: 'Light three lamps, then the lighthouse', song: 'shore', color: '#ff8a5c',
    sky: { top: 0x2f8fd8, mid: 0x9fe0ea, low: 0xffe3b0, sun: 0xfff3c0, sunAt: [.5, .42, .75], clouds: 0xffffff }, light: { sun: [1.0, .88, .62], ambT: [.56, .6, .66], ambB: [.46, .36, .42], dir: [.5, .75, -.35], fog: 0xd6ecdf, near: 70, far: 210 }, sea: { c: 0x35bfc4, tex: 'water' },
    build(L) {
      L.style = { top: 'grass', side: 'rock', tcol: 0x8fca5c, scol: 0xe9a878, bcol: 0x9c6478, depth: 8, taper: .3 };
      const c = [0xffa24f, 0xe0574c], c2 = [0xff8fa6, 0xc24a86];
      const A = L.blob(0, 3, 0, 18, { hill: 1.1 }), B = L.blob(4, 4, 44, 19, { hill: .9 }), M = L.blob(-36, 12, 54, 12.5, { hill: .6, depth: 15, taper: .22 }), D1 = L.blob(30, 5, 34, 5), D2 = L.blob(41, 7, 45, 7.5, { hill: .4 }), E = L.blob(4, 5, 101, 18, { hill: .8 }), H = L.blob(4, 11, 111, 9, { depth: 7, taper: .05, lip: .5 });
      L.ramp(4, 5.1, 88, 4, 11, 103, 2.6, { top: 'flag', side: 'brick', tcol: 0xffe9cc, scol: 0xe2a88a, depth: 6.5 });
      const sky = L.blob(34, 27, 84, 5, { depth: 6, taper: .8 }), sk2 = L.blob(-20, 20, 24, 3.6, { depth: 5, taper: .8 });
      L.keep.push([0, -15.5, 7], [2, -8, 3]); L.spawn = [0, -10, 0]; L.route = [[0, -10], [0, 16], [3, 30], [-5, 43], [14, 52], [-10, 52], [-26, 53], [-38, 56], [4, 60], [4, 86], [4, 102], [4, 108]];
      L.lamp(-5, 43); L.lamp(15, 53); L.lamp(-40, 57); L.tower = { x: 4, z: 114, y: 11 };
      const br = L.box(4, 4.6, 73.5, 2.6, 11.5, { top: 'flag', side: 'brick', tcol: 0xffe9cc, scol: 0xe2a88a, depth: 1.6, riser: 9 }); br.need = [0, 1, 2];
      L.vents.push({ x: -11, z: 53, y: L.g(-11, 53), top: 21, r: 2.1 });
      L.blooms.push({ x: -33, z: 48, y: L.g(-33, 48) }, { x: 12, z: 96, y: L.g(12, 96) }, { x: 10, z: -4, y: L.g(10, -4) });
      L.pages.push([43, L.g(43, 47) + 1.3, 47], [34, 28.5, 84], [-20, 21.4, 24]);
      L.put('blocks', 39, 41, { kind: 'thorns', w: 6, h: 3.2, ry: Math.atan2(11, 11) });
      L.put('checks', 4, 29); L.put('checks', -28, 53); L.put('checks', 9, 86);
      L.foe('sog', 6, 36); L.foe('sog', 9, 48); L.foe('sog', -3, 52); L.foe('spit', 18, 42); L.foe('crab', -38, 50); L.foe('sog', -32, 58); L.foe('sog', 42, 48); L.foe('sog', 1, 92); L.foe('crab', 8, 104); L.foe('spit', -8, 98); L.foe('cloud', 14, 104);
      for (const [x, z] of [[-9, -6], [-10, -5], [14, 38], [-2, 33], [-43, 52], [44, 42], [-7, 108], [-34, 62]]) L.put('urns', x, z);
      L.prop('house', -9, 2, { ry: 1.9, opt: { roof: 0x3f8fc0 } }); L.prop('house', 10, 6, { ry: -2, opt: { roof: 0xe2604f } }); L.prop('house', -10.5, 35, { ry: 2, opt: { roof: 0x4a9fa0 } }); L.prop('house', 17, 47, { ry: -1.5, opt: { roof: 0xe08a3a } }); L.prop('house', 5, 52, { ry: 3.2, opt: { roof: 0x3f78b5 } }); L.prop('windmill', -43, 60, { ry: 2.2 }); L.mills.push({ x: -43 + Math.sin(2.2) * 2.3, y: L.g(-43, 60, 13) + 5.2, z: 60 + Math.cos(2.2) * 2.3, ry: 2.2, s: 1 });
      for (const [x, z] of [[3, -6], [-3, 8], [0, 32], [10, 41], [-2, 86], [9, 92]]) L.prop('lamp', x, z);
      L.prop('arch', 4, 62, { ry: 0 }); L.prop('kite', 6, -12, {}); L.prop('kite', -30, 46, { opt: { c: [0x58c8d8, 0xfff0a0] } });
      L.line(0, -5, 0, 12, 7); L.arc(0, 5, 17, 3, 6, 27, 6, 3.4); L.ring(4, 44, 6, 10); L.line(-5, 50, -9, 52, 3); L.arc(-11, 6, 53, -11, 18, 53, 6, 0); L.arc(-13, 18.5, 53, -25, 14, 53, 6, .5); L.ring(-36, 54, 5.5, 10); L.line(21, 40, 29, 35, 4); L.ring(41, 45, 3, 6); L.line(4, 64, 4, 84, 9); L.line(4, 88, 4, 102, 7); L.ring(4, 111, 6, 8); L.arc(-30, 15, 46, -21, 22, 27, 7, 4); L.arc(14, 8, 94, 32, 28, 85, 8, 4); L.ring(34, 84, 2.6, 6);
      L.hint(0, -10, 6, 'Every lighthouse in the isles has gone dark. Follow the lantern seeds, and use {move} to run.'); L.hint(0, 12, 5, '{jump} to jump. Press again in the air to flap, then keep holding to glide across the gap.'); L.hint(3, 30, 5, 'Soglings hate fire. Hold {fire} to breathe flame, or {roll} to bowl them over.'); L.hint(-5, 42, 4.5, 'Breathe on all three lamps to wake the bridge.'); L.hint(-9, 51, 4, 'Jump into the warm wind and hold {jump} to ride it up. Then glide to the cliff.'); L.hint(-33, 49, 4.5, 'A sky bloom! Touch it to fly. Steer with {move}, hold {jump} to go faster.'); L.hint(37, 39, 5, 'Brambles burn.'); L.hint(4, 104, 6, 'Lidcrabs shrug off fire. {roll} into them first, then flame.');
      L.scatter(A, 9, ['tree', 'swirl'], { c }); L.scatter(B, 7, ['tree', 'tree', 'swirl'], { c: c2 }); L.scatter(M, 4, ['tree', 'rock'], { c }); L.scatter(D2, 2, ['tree'], { c: c2 }); L.scatter(E, 6, ['tree', 'swirl', 'rock'], { c }); L.scatter(sky, 1, ['tree'], { c: c2 });
      for (const [s, n] of [[A, 12], [B, 13], [M, 7], [D2, 4], [E, 10], [H, 4]]) { L.scatter(s, n, ['flowers']); L.scatter(s, n, ['tuft']); }
    } },
  { id: 'run1', flight: true, name: 'Ribbon Run', tale: ['Everitto has sent his grumble clouds over the bay to shut the sky.', 'If Ella Boo cannot cross, she cannot reach him. Time to fly.'], sub: 'Timed flight over the bay', song: 'sky', color: '#46b7d8', time: 35,
    sky: { top: 0x2a7fe0, mid: 0x7fd0f6, low: 0xfff0c8, sun: 0xffffff, sunAt: [-.5, .6, .6], clouds: 0xffffff }, light: { sun: [1, .92, .72], ambT: [.58, .64, .74], ambB: [.42, .4, .5], dir: [-.4, .8, .3], fog: 0xcdeef2, near: 100, far: 260 }, sea: { c: 0x2fb0d0, tex: 'water' },
    build(L) { L.style = { top: 'grass', side: 'rock', tcol: 0xa6dc60, scol: 0xf0b088, bcol: 0x9c6478, depth: 14, taper: .35 }; flightCourse(L, t => [Math.sin(t) * 78, 17 + Math.sin(t * 3) * 7, 78 - Math.cos(t) * 78 + Math.sin(t * 2) * 16], { c: [0xffa24f, 0xe0574c] }, 'tree'); } },
  { id: 'snow', name: 'Hush Hollow', tale: ['Everitto froze the lamps of Hush Hollow himself, and left his lidcrabs to guard them.', 'Ella Boo takes a deep, warm breath. Ice has never met a dragon like her.'], after: 'Two lighthouses lit. Everitto pulls more of the Damp around himself.', sub: 'Light three lamps under the northern glow', song: 'snow', color: '#6aa6f0',
    sky: { top: 0x1b2466, mid: 0x5b5fc0, low: 0xffb9c8, sun: 0xfff0d8, sunAt: [-.6, .28, .7], clouds: 0xe8c8f0, aurora: 1, stars: 1 }, light: { sun: [.54, .47, .6], ambT: [.45, .52, .76], ambB: [.36, .34, .6], dir: [-.55, .65, -.3], fog: 0xa79ad8, near: 55, far: 190 }, sea: { c: 0x3a62b0, tex: 'water' },
    build(L) {
      L.style = { top: 'snow', side: 'rock', tcol: 0xbccae8, scol: 0x9fb2e0, bcol: 0x4a4a90, depth: 9, taper: .28 };
      const A = L.blob(0, 3, 0, 15, { hill: .8 }), B = L.blob(0, 3, 34, 16, { top: 'ice', tcol: 0xbfe8ff, side: 'ice', scol: 0xa8d8ff, slip: 1, lip: .2 }), C = L.blob(0, 4, 72, 20, { hill: .7 }), T1 = L.blob(6, 7.5, 78, 12, { depth: 4.5, taper: .05 }), T2 = L.blob(3, 11, 82, 8, { depth: 5, taper: .05 }), T3 = L.blob(4, 14.5, 85, 4.5, { depth: 5, taper: .05, wob: .03 });
      const D = L.blob(-42, 9, 50, 13, { hill: .6, depth: 13 }), E = L.blob(-40, 4, 112, 14, { hill: .6 }), F = L.blob(0, 6.5, 117, 17, { hill: .6 }), P = L.blob(25, 4.5, 30, 5), sky = L.blob(38, 24, 62, 4.5, { depth: 6, taper: .8 });
      L.ramp(-42, 8.9, 61, -40, 4.6, 100, 3, { top: 'ice', side: 'ice', tcol: 0xbfe8ff, scol: 0x9fd0ff, depth: 1.5, slip: 1 });
      L.spawn = [0, -9, 0]; L.route = [[0, -9], [0, 13], [7, 33], [0, 55], [-3, 68], [6, 70], [4, 78], [4, 84], [-11, 36], [-31, 48], [-45, 53], [-42, 60], [-40, 100], [-30, 113], [0, 113]];
      L.lamp(8, 37, { ice: true }); L.lamp(4, 86); L.lamp(-46, 53); L.tower = { x: 0, z: 124, y: L.g(0, 124) };
      L.vents.push({ x: -11, z: 38, y: 3, top: 19, r: 2.1 });
      L.blooms.push({ x: 7, z: 76, y: L.g(7, 73) }, { x: -44, z: 114, y: L.g(-44, 114) }); L.blooms[0].z = 73; L.blooms[0].y = L.g(7, 73);
      L.pages.push([26, L.g(26, 31) + 1.3, 31], [38, 25.5, 62], [-45, L.g(-45, 119) + 1.3, 119]);
      L.put('blocks', 26, 31, { kind: 'ice', w: 3.2, h: 3.2, ry: .4 }); L.put('blocks', -44, 116.5, { kind: 'thorns', w: 7, h: 3, ry: .2 });
      L.put('checks', 0, 12); L.put('checks', -4, 57); L.put('checks', -34, 49); L.put('checks', -6, 107);
      L.foe('sog', -5, 30); L.foe('sog', 3, 42); L.foe('sog', 6, 27); L.foe('crab', -8, 66); L.foe('sog', 11, 64); L.foe('crab', 13, 79); L.foe('cloud', 3, 79); L.foe('spit', 28, 28); L.foe('sog', -42, 44); L.foe('crab', -38, 53); L.foe('spit', -50, 48); L.foe('sog', -36, 108); L.foe('cloud', -42, 108); L.foe('crab', 4, 113); L.foe('sog', -8, 114); L.foe('spit', 10, 118); L.foe('cloud', 0, 110);
      for (const [x, z] of [[-9, 3], [9, -3], [-12, 76], [14, 66], [-48, 44], [-33, 116], [10, 110]]) L.put('urns', x, z);
      L.prop('house', -8, -4, { ry: 1.2, opt: { roof: 0xf2f6ff, wc: 0xffd9b8 } }); L.prop('house', 8, 5, { ry: -2, opt: { roof: 0xf2f6ff, wc: 0xffc8c8 } }); L.prop('house', -47, 44, { ry: .8, opt: { roof: 0xf2f6ff, wc: 0xffd9b8 } }); L.prop('house', -37, 58, { ry: 3.6, opt: { roof: 0xf2f6ff, wc: 0xc8e8ff } });
      for (const [x, z] of [[3, -6], [-3, 8], [3, 56], [-36, 46], [-5, 111], [5, 111]]) L.prop('lamp', x, z);
      L.line(0, -4, 0, 12, 6); L.ring(0, 34, 9, 12); L.arc(0, 5, 47, 0, 5.5, 55, 4, 2); L.line(-4, 62, 2, 69, 4); L.ring(6, 78, 9.5, 9); L.ring(4, 85, 2.9, 6); L.arc(-11, 6, 38, -11, 17, 38, 5, 0); L.arc(-14, 17, 39, -29, 12, 47, 6, .4); L.ring(-42, 50, 6, 9); L.line(-41.8, 64, -40.2, 97, 12); L.ring(-40, 112, 6, 8); L.arc(-25, 6, 114, -17, 8, 115, 5, 2.6); L.ring(0, 117, 8, 10); L.arc(10, 10, 72, 36, 25, 63, 8, 5); L.line(18, 32, 24, 30, 3);
      L.hint(0, 10, 5, 'The ice is slippery. Roll across it with {roll} if you like going fast.'); L.hint(7, 34, 5, 'This lamp is frozen solid. Your breath can fix that.'); L.hint(0, 56, 5, 'Climb the peak. Jump, flap, and land.'); L.hint(-10, 37, 4, 'Ride the warm wind up, then glide west.'); L.hint(-42, 59, 4, 'Roll down the ice slide!');
      L.scatter(A, 9, ['pine'], {}); L.scatter(C, 12, ['pine', 'pine', 'crystal'], {}); L.scatter(D, 5, ['pine'], {}); L.scatter(E, 8, ['pine', 'crystal'], {}); L.scatter(F, 9, ['pine', 'crystal'], {}); L.scatter(P, 2, ['crystal'], {}); L.scatter(B, 4, ['crystal'], {}); L.scatter(sky, 1, ['crystal'], {});
      for (const [s, n] of [[A, 5], [C, 6], [D, 5], [F, 5]]) L.scatter(s, n, ['mushroom'], { mc: 0x58b8f0 });
    } },
  { id: 'run2', flight: true, name: 'Comet Run', tale: ['Everitto is running for the clouds, and dusk is falling behind him.', 'Ella Boo follows, faster than she has ever flown.'], sub: 'Timed flight through the dusk', song: 'sky', color: '#b05ab8', time: 34,
    sky: { top: 0x2a1a5e, mid: 0xc04a8e, low: 0xffb36a, sun: 0xffe0a0, sunAt: [.3, .16, .9], clouds: 0xff9ab0, stars: 1 }, light: { sun: [1, .66, .5], ambT: [.56, .46, .7], ambB: [.46, .3, .46], dir: [.3, .5, .6], fog: 0xe08a90, near: 90, far: 250 }, sea: { c: 0xe79aa8, tex: 'cloud' },
    build(L) { L.style = { top: 'grass', side: 'rock', tcol: 0x7cc88a, scol: 0xc98aa8, bcol: 0x5c3a78, depth: 16, taper: .7 }; flightCourse(L, t => [Math.sin(t) * 62 + Math.sin(t * 3) * 20, 26 + Math.sin(t * 2) * 13, 74 - Math.cos(t) * 74], { c: [0xffc05a, 0xe0507a] }, 'swirl'); } },
  { id: 'gear', name: 'Cogwind Heights', tale: ['The last dark lighthouse stands in Cogwind Heights, high above the clouds.', 'Light it, and Everitto will have no shadows left but his own.'], after: 'The last lighthouse is lit, and its beam has found Everitto\'s hiding place.', sub: 'Light three lamps above the clouds', song: 'gear', color: '#f0a83a',
    sky: { top: 0x3f62c8, mid: 0xf7a8a0, low: 0xffe2a0, sun: 0xfff6d0, sunAt: [.2, .3, .9], clouds: 0xffe8e0 }, light: { sun: [1, .78, .52], ambT: [.62, .54, .68], ambB: [.5, .36, .46], dir: [.45, .65, -.45], fog: 0xffd0b0, near: 75, far: 220 }, sea: { c: 0xffeadc, tex: 'cloud', y: -16 },
    build(L) {
      L.style = { top: 'grass', side: 'brick', tcol: 0x8ed07a, scol: 0xe8a07c, bcol: 0x7a4a80, depth: 11, taper: .6 };
      const A = L.blob(0, 6, 0, 13, { hill: .6 }), B = L.blob(4, 9, 62, 17, { hill: .7 }), C = L.blob(35, 20, 77, 12.5, { hill: .5 }), D = L.blob(-43, 11, 70, 12, { hill: .5 }), E = L.blob(-8, 22, 117, 17, { hill: .7 }), p1 = L.blob(-24, 20, 18, 4, { depth: 6, taper: .8 }), p2 = L.blob(48, 23.4, 87, 2.8), p3 = L.blob(-68, 17, 84, 4);
      const gear = (x, y, z, R, v) => L.blob(x, y, z, R, { wob: 0, depth: .9, move: 'spin', spin: v, gear: true });
      gear(0, 7, 23, 6, .5); gear(12, 9, 37.5, 5.6, -.6);
      L.box(-17.5, 9.4, 66, 2.6, 2.6, { top: 'wood', side: 'metal', tcol: 0xffd9a0, scol: 0xe0a050, depth: .8, move: 'path', to: [-26.5, 10.6, 68], per: 7 });
      for (const [x, y, z] of [[21, 20.8, 88.5], [13.5, 21.6, 95.5], [5.5, 22.3, 102]]) L.box(x, y, z, 1.9, 1.9, { top: 'wood', side: 'wood', tcol: 0xffe0b0, scol: 0xc08a60, depth: .6, yaw: .8, crumble: true });
      L.spawn = [0, -7, 0]; L.route = [[0, -7], [0, 22], [12, 37], [5, 52], [-5, 66], [10, 70], [27, 74], [36, 79], [21, 88.5], [13.5, 95.5], [5.5, 102], [-4, 108], [-8, 114]];
      L.lamp(-4, 67); L.lamp(37, 81); L.lamp(-46, 72); L.tower = { x: -10, z: 124, y: L.g(-10, 124) };
      L.vents.push({ x: 11, z: 70, y: L.g(11, 70), top: 29, r: 2.2 }, { x: -45, z: 77, y: L.g(-45, 77), top: 35, r: 2.2 });
      L.blooms.push({ x: -6, z: 4, y: L.g(-6, 4) }, { x: 31, z: 71, y: L.g(31, 71) }, { x: 2, z: 120, y: L.g(2, 120) });
      L.pages.push([-24, 21.5, 18], [48, 24.9, 87], [-68, 18.6, 84]);
      L.put('checks', 4, 49); L.put('checks', 27, 75); L.put('checks', -35, 69); L.put('checks', -2, 107);
      L.foe('sog', 9, 58); L.foe('crab', -2, 58); L.foe('spit', 14, 64); L.foe('cloud', 2, 72); L.foe('crab', 34, 74); L.foe('sog', 40, 76); L.foe('cloud', 36, 84); L.foe('crab', -40, 67); L.foe('crab', -48, 66); L.foe('spit', -50, 74); L.foe('sog', -40, 76); L.foe('crab', -12, 112); L.foe('sog', -4, 114); L.foe('spit', -18, 116); L.foe('spit', 4, 112); L.foe('cloud', -10, 108); L.foe('sog', -14, 120);
      for (const [x, z] of [[7, 3], [8, 2], [16, 58], [3, 76], [43, 72], [-52, 70], [-20, 122], [4, 125]]) L.put('urns', x, z);
      L.prop('windmill', 6.5, -6, { ry: -.9, s: .9 }); L.mills.push({ x: 6.5 + Math.sin(-.9) * 2.05, y: L.g(6.5, -6, 7.5) + 4.7, z: -6 + Math.cos(-.9) * 2.05, ry: -.9, s: .9 }); L.prop('windmill', -7.5, 74.5, { ry: 3.6, s: .9 }); L.mills.push({ x: -7.5 + Math.sin(3.6) * 2.05, y: L.g(-7.5, 74.5, 10) + 4.7, z: 74.5 + Math.cos(3.6) * 2.05, ry: 3.6, s: .9 });
      L.prop('house', -6, 54, { ry: .9, opt: { roof: 0x4a7fd0 } }); L.prop('house', 42, 70, { ry: -.9, opt: { roof: 0xd0607a } }); L.prop('house', -37, 62, { ry: -.6, opt: { roof: 0x4a9fa0 } });
      for (const [x, z] of [[-8, 60], [41, 84], [-50, 62], [-20, 110], [5, 118]]) L.prop('gearstand', x, z, { s: .9 });
      for (const [x, z] of [[-3, 7], [3, 7], [1, 50], [29, 80], [-37, 73], [-5, 105]]) L.prop('lamp', x, z);
      L.line(0, -3, 0, 10, 5); L.ring(0, 23, 3.5, 6, 7.8); L.ring(12, 37.5, 3.3, 6, 9.8); L.ring(4, 62, 8, 12); L.arc(11, 12, 70, 11, 26, 70, 6, 0); L.arc(14, 26, 71, 25, 22.5, 74, 5, .6); L.ring(35, 77, 6, 9); L.arc(28, 22, 84, 5.5, 23.6, 102, 9, 1.4); L.arc(-14, 11, 65, -30, 13, 69, 6, 1.6); L.ring(-43, 70, 6, 9); L.arc(-45, 14, 77, -45, 32, 77, 6, 0); L.arc(-42, 32, 80, -20, 27, 107, 8, .5); L.arc(-48, 31, 78, -65, 20, 83, 6, 1); L.ring(-8, 117, 9, 12); L.arc(-8, 9, 5, -22, 21, 17, 6, 3);
      L.hint(0, 6, 5, 'Cogs carry you round. Hop, flap and glide between them.'); L.hint(4, 50, 5, 'One lamp is here, one is up the warm wind to the east, one is west past the ferry.'); L.hint(29, 82, 5, 'These planks crumble. Keep moving!');
      L.scatter(A, 5, ['swirl', 'tree'], { c: [0xffc45a, 0xe07a4a] }); L.scatter(B, 7, ['tree', 'swirl'], { c: [0xffc45a, 0xe07a4a] }); L.scatter(C, 4, ['tree'], { c: [0xff9aa0, 0xc8508a] }); L.scatter(D, 4, ['swirl', 'tree'], { c: [0xff9aa0, 0xc8508a] }); L.scatter(E, 7, ['tree', 'swirl'], { c: [0xffc45a, 0xe07a4a] }); L.scatter(p1, 1, ['tree'], { c: [0xff9aa0, 0xc8508a] });
      for (const [s, n] of [[A, 7], [B, 10], [C, 6], [D, 6], [E, 9]]) { L.scatter(s, n, ['flowers'], { fc: [0xffffff, 0xffa060, 0xa0d8ff] }); L.scatter(s, n, ['tuft']); }
    } },
  { id: 'boss', name: 'Everitto\'s Belfry', sub: 'Dry out the Drowned Bell and defeat him', tale: ['Every isle is shining again, and there is nowhere left for Everitto to hide.', 'He is waiting in his drowned belfry, soaked to the rim, where no fire can touch him.', 'Ella Boo lands on the cold stones and lifts her lantern. "This is for the isles, Everitto."'], song: 'boss', color: '#8a5ad0', boss: true,
    sky: { top: 0x151c48, mid: 0x3f4f98, low: 0x7fc0b0, sun: 0xd8f0ff, sunAt: [0, .35, .9], clouds: 0x6a70b0, stars: 1 }, light: { sun: [.6, .66, .8], ambT: [.52, .56, .78], ambB: [.34, .34, .52], dir: [-.4, .8, -.3], fog: 0x5a78a0, near: 50, far: 170 }, sea: { c: 0x2f5a88, tex: 'water' },
    build(L) {
      L.style = { top: 'flag', side: 'brick', tcol: 0xb3a7a6, scol: 0x9a92ac, bcol: 0x3a3a70, depth: 9, taper: .2 };
      const A = L.blob(0, 3, 0, 24, { wob: 0 }); L.blob(0, 5, 42, 9, { top: 'grass', tcol: 0x6fae7a });
      L.spawn = [0, -17, 0]; L.tower = { x: 0, z: 43, y: 5, s: 1.5 }; L.route = [];
      for (const [x, z] of [[-14, -11], [14, -11], [14, 11], [-14, 11]]) L.lamp(x, z);
      for (let i = 0; i < 12; i++) { const a = (i + .5) / 12 * 6.283; L.prop('ruin', Math.sin(a) * 22, Math.cos(a) * 22, {}); }
      for (const [x, z] of [[-18, 0], [18, 0], [0, 19]]) L.put('urns', x, z); L.boss = { x: 0, z: 6, y: 3 };
      L.hint(0, -17, 7, 'Everitto is soaked through, so fire slides off. Light all four lamps to dry him out.');
    } }
];
function flightCourse(L, path, opt, tree) {
  L.flying = true; L.path = path; const n = 24, pt = i => path(i / n * Math.PI * 2);
  for (let i = 1; i <= n; i++) { const p = pt(i), q = pt(i + .1), ry = Math.atan2(q[0] - p[0], q[2] - p[2]), e = { x: p[0], y: p[1], z: p[2], ry }; (i % 3 === 1 ? L.hoops : i % 3 === 2 ? L.papers : L.puffs).push(e); }
  const s = pt(0), q = pt(.1); L.spawn = [s[0], s[2], Math.atan2(q[0] - s[0], q[2] - s[2]), s[1]]; L.route = [];
  for (let i = 0; i < 11; i++) { const p = pt(i * 2.18 + .5), side = i % 2 ? 1 : -1, x = p[0] + side * (14 + L.rng() * 8), z = p[2] + (L.rng() - .5) * 20, R = 6 + L.rng() * 6, y = Math.max(3, p[1] - 9 + L.rng() * 5); if (Array.from({ length: 48 }, (_, k) => pt(k / 2)).some(c => hyp(c[0] - x, c[2] - z) < R + 5 && c[1] < y + 7)) continue; const b = L.blob(x, y, z, R, { hill: 1 }); L.scatter(b, 4, [tree, 'rock'], opt); }
  const mid = L.blob(0, 8, 76, 15, { hill: 2 }); L.prop('windmill', 0, 76, { s: 1.5, ry: 2.6 }); L.scatter(mid, 8, [tree, 'house'], opt);
}
