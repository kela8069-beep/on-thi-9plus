// Recomputes every answer of de-tu-soan/toan-01.json numerically, without using its worked solutions.
// Each choice returns the value to match among the options; each true/false returns four booleans.
const near = (a, b, e = 1e-3) => Math.abs(a - b) < e;
const area = (f, a, b, n = 20000) => { const h = (b - a) / n; let s = 0; for (let i = 0; i < n; i++) s += f(a + (i + 0.5) * h); return s * h; };
const argmin = (f, a, b, n = 200000) => { let best = a; for (let i = 0; i <= n; i++) { const x = a + ((b - a) * i) / n; if (f(x) < f(best)) best = x; } return best; };
const dot = (u, v) => u.reduce((s, x, i) => s + x * v[i], 0);
const len = (u) => Math.sqrt(dot(u, u));
const sub = (u, v) => u.map((x, i) => x - v[i]);
const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
const slope = (f, x) => (f(x + 1e-6) - f(x - 1e-6)) / 2e-6;

export function answers() {
  const out = {};
  const fp = (x) => x * (x - 3);
  const falling = [[-50, 0], [0, 3], [3, 50], [-3, 0]].map(([a, b]) => { for (let i = 1; i < 100; i++) if (fp(a + ((b - a) * i) / 100) >= 0) return false; return true; });
  out[1] = 'ABCD'[falling.indexOf(true)];
  out[2] = near((4e9 - 1) / (2e9 + 5), 2) ? 'A' : '?';
  const prim = [(x) => -Math.sin(x) + x ** 3, (x) => Math.sin(x) + 6 * x, (x) => Math.sin(x) + x ** 3, (x) => -Math.sin(x) + 6 * x];
  out[3] = 'ABCD'[prim.findIndex((F) => [0.3, 1, 2.2].every((x) => near(slope(F, x), Math.cos(x) + 3 * x * x)))];
  out[4] = 'ABCD'[[7, 8, 10, 13].findIndex((v) => near(v, area(() => 2 * 2.5 + 1.5, 0, 2)))];
  out[5] = 'ABCD'[[1, 5, -1, 0].indexOf(dot([1, -2, 2], [3, 0, -1]))];
  const planes = [[2, 3, -1, -3], [1, -1, 2, 3], [2, 3, -1, 5], [2, 3, -1, 3]];
  out[6] = 'ABCD'[planes.findIndex(([a, b, c, d]) => a - b + 2 * c + d === 0 && len(cross([a, b, c], [2, 3, -1])) === 0)];
  const g = (x, y, z) => x * x + y * y + z * z - 2 * x + 4 * y - 6 * z - 2;
  out[7] = 'ABCD'[[16, 4, 2 * Math.sqrt(3), Math.sqrt(14)].findIndex((R) => near(g(1 + R, -2, 3), 0) && near(g(1, -2 + R, 3), 0))];
  out[8] = 'ABCD'[[10, 40, 50, 12].indexOf(50 - 0)];
  out[9] = 'ABCD'[[7, 9, 10, 8].findIndex((x) => near(Math.log2(x - 1), 3))];
  let u = 3; for (let n = 2; n <= 5; n++) u *= 2;
  out[10] = 'ABCD'[[96, 24, 30, 48].indexOf(u)];
  const SC = sub([1, 1, 0], [0, 0, Math.SQRT2]);
  out[11] = 'ABCD'[[45, 30, 60, 90].findIndex((d) => near((Math.asin(Math.abs(SC[2]) / len(SC)) * 180) / Math.PI, d))];
  out[12] = 'ABCD'[[0.2, 0.45, 0.35, 0.75].findIndex((v) => near(v, 0.4 * 0.5 + 0.6 * 0.25))];

  const f = (x) => x * x - 8 * Math.log(x);
  const roots = (m) => { let n = 0; const N = 4000; let prev = f(1) - m; if (Math.abs(prev) < 1e-9) n++; for (let i = 1; i <= N; i++) { const v = f(1 + ((Math.E - 1) * i) / N) - m; if ((prev > 0) !== (v > 0) && Math.abs(prev) > 1e-9) n++; prev = v; } return n; };
  const lo = 4 - 8 * Math.log(2);
  const hi = Math.E ** 2 - 8;
  let rule = true;
  for (let m = -3; m < 2; m += 0.0137) if ((roots(m) === 2) !== (m > lo && m <= hi)) rule = false;
  const atEnd = near(f(Math.E), hi) && f(1) > hi;     // m = f(e): x = e plus one root left of 2
  out[13] = [[0.5, 1, 3].every((x) => near(slope(f, x), 2 * x - 8 / x)), slope(f, 1) > 0 && slope(f, 1.9) > 0, near(f(argmin(f, 1, Math.E)), lo), rule && atEnd];

  const v = (t) => 20 - 4 * t;
  const stop = area(v, 0, 5);
  out[14] = [v(5) === 0, [1, 3].every((t) => near(area(v, 0, t), 20 * t - 4 * t * t)), near(stop, 50), near(72 - (20 + stop), 5)];

  const n = [2, -1, 2];
  const A = [4, 0, 2];
  const inP = (p) => near(dot(n, p) - 3, 0);
  const foot = A.map((a, i) => a - ((dot(n, A) - 3) / dot(n, n)) * n[i]);
  const d = len(sub(A, foot));
  out[15] = [len(cross([2, 1, 2], n)) === 0, inP(foot) && near(d, 3), near((A[0] + 4) / 2, A[1] / -1) && near(A[1] / -1, (A[2] + 2) / 2), near(Math.sqrt(25 - d * d), 4)];

  const plus = 0.02 * 0.95 + 0.98 * 0.04;
  const twice = (0.02 * 0.95 ** 2) / (0.02 * 0.95 ** 2 + 0.98 * 0.04 ** 2);
  out[16] = [near(1 - 0.95, 0.05), near(plus, 0.0582, 1e-9), (0.02 * 0.95) / plus > 0.5, twice > 0.95];

  const [B, C, D, S] = [[8, 0, 0], [8, 8, 0], [0, 8, 0], [0, 0, 6]];
  const m = cross(sub(C, S), sub(D, S));
  out[17] = Math.abs(dot(m, sub(B, S))) / len(m);
  let all = 0; let girl = 0;
  for (let i = 0; i < 9; i++) for (let j = i + 1; j < 9; j++) for (let k = j + 1; k < 9; k++) { all++; if (k >= 5) girl++; }
  out[18] = Math.round((girl / all) * 100) / 100;
  const cost = (x) => 20 * x * x + 10 * 4 * x * (27 / (x * x));
  out[19] = cost(argmin(cost, 0.5, 12));
  const wall = (x) => 6 * (1 - (x / 4) ** 2);
  out[20] = (area(wall, -4, 4) - 4 * wall(2)) * 1.5;
  let path = Infinity;
  for (let x = 0; x <= 5; x += 0.01) for (let y = 0; y <= 6; y += 0.01) path = Math.min(path, Math.hypot(x - 1, y - 1, 4) + Math.hypot(x - 4, y - 5, 8));
  out[21] = path;
  out[22] = argmin((x) => -(Math.atan(3.2 / x) - Math.atan(1.8 / x)), 0.1, 10);
  return out;
}

export function compare(pack) {
  const got = answers();
  return pack.questions.map((q) => {
    const mine = got[q.id];
    const ok = q.part === 'truefalse' ? q.statements.every((s, i) => s.answer === mine[i])
      : q.part === 'choice' ? q.answer === mine : near(Number(q.answer.replace(',', '.')), mine, 2e-3);
    return { id: q.id, ok, mine };
  });
}
