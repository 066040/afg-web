/*
  DRIVE — the car on the hero's blueprint grid.

  The visitor drives: the car steers toward the pointer (or the last tap) with
  a kinematic bicycle model, and waits where it stopped. It never moves on its
  own. The line behind it is coloured like race telemetry: throttle, coast, brake.
*/

export type DriveState = {
  mode: "idle" | "drive" | "parked";
  kmh: number;
  g: number;
  steer: number; // degrees, + is right
};

type Pt = { x: number; y: number };

const GRID = 48; // must match .grid-bg
const LEN = 50;
const WID = 22;
const BASE = 30; // wheelbase
const KMH = (4.4 / LEN) * 3.6; // px/s → km/h, for a 4.4 m car
const G = 9.81 / (4.4 / LEN); // 1 g in px/s²
const MAX_STEER = 0.62;
const R_MIN = BASE / Math.tan(MAX_STEER);
const V_MAX = 430;
const A_LAT = 2.6 * G;
const A_THROTTLE = 2.2 * G;
const A_BRAKE = 4 * G;
const TRACE_S = 5;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export function startDrive(
  host: HTMLElement,
  canvas: HTMLCanvasElement,
  opts: { ready: () => boolean; onState: (s: DriveState) => void },
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return { stop() {}, setParked() {} };

  let w = 0;
  let h = 0;
  let placed = false;

  const car = { x: 0, y: 0, a: 0, v: 0, steer: 0 };
  let accel = 0;
  let reversing = false;
  let parked = false;
  let beam = 0; // headlight flash, 1 → 0
  let pointer: Pt | null = null;
  let trace: (Pt & { t: number; k: number })[] = [];

  let raf = 0;
  let last = 0;
  let clock = 0;
  let hudAt = 0;
  let visible = true;

  const resize = () => {
    const r = host.getBoundingClientRect();
    if (r.width === w && r.height === h) return;
    w = r.width;
    h = r.height;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!placed) {
      Object.assign(car, w < 900 ? { x: w * 0.8, y: 130, a: -2.4 } : { x: w * 0.45, y: 84, a: 0.06 });
      placed = true;
    }
    car.x = clamp(car.x, 20, w - 20);
    car.y = clamp(car.y, 20, h - 20);
    draw();
  };

  const step = (dt: number): DriveState["mode"] => {
    // No pointer: brake to a stop, straight ahead.
    const target = pointer ?? { x: car.x + Math.cos(car.a), y: car.y + Math.sin(car.a) };
    const follow = !!pointer;

    const dx = target.x - car.x;
    const dy = target.y - car.y;
    const dist = Math.hypot(dx, dy);
    const alpha = wrap(Math.atan2(dy, dx) - car.a);

    // Target inside the turning circle: back up and line up, as a driver would.
    if (reversing) reversing = Math.abs(alpha) > 0.6 && dist < R_MIN * 5;
    else reversing = follow && Math.abs(alpha) > 1.1 && dist < R_MIN * 2.6;

    let want = Math.atan2(2 * BASE * Math.sin(alpha), Math.max(dist, 30));
    if (Math.abs(alpha) > Math.PI / 2) want = Math.sign(alpha) * MAX_STEER;
    let goal = Math.min(V_MAX, Math.sqrt((A_LAT * BASE) / Math.max(Math.abs(Math.tan(car.steer)), 1e-3)));
    if (follow) goal = Math.min(goal, Math.sqrt(2 * A_BRAKE * 0.4 * Math.max(0, dist - 64)));
    if (reversing) {
      want = -Math.sign(alpha) * MAX_STEER;
      goal = -90;
    }
    if (parked || !follow || dist < 66) {
      goal = 0;
      reversing = false;
    }

    car.steer += clamp(clamp(want, -MAX_STEER, MAX_STEER) - car.steer, -4.5 * dt, 4.5 * dt);
    const slowing = Math.abs(goal) < Math.abs(car.v) || goal * car.v < 0;
    const rate = slowing ? A_BRAKE : A_THROTTLE;
    const before = car.v;
    car.v += clamp((goal - car.v) * 6 * dt, -rate * dt, rate * dt);
    if (goal === 0 && Math.abs(car.v) < 2) car.v = 0;
    accel += ((car.v - before) / dt - accel) * Math.min(1, dt * 10);

    car.a = wrap(car.a + (car.v / BASE) * Math.tan(car.steer) * dt);
    car.x += Math.cos(car.a) * car.v * dt;
    car.y += Math.sin(car.a) * car.v * dt;

    const end = trace[trace.length - 1];
    if (!end || Math.hypot(end.x - car.x, end.y - car.y) > 5)
      trace.push({ x: car.x, y: car.y, t: clock, k: accel * Math.sign(car.v || 1) });
    beam = Math.max(0, beam - dt * 1.6);
    return parked ? "parked" : car.v !== 0 || dist >= 66 ? "drive" : "idle";
  };

  const draw = () => {
    ctx.clearRect(0, 0, w, h);

    // Telemetry line
    trace = trace.filter((p) => clock - p.t < TRACE_S);
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    for (let i = 1; i < trace.length; i++) {
      const [p, q] = [trace[i - 1], trace[i]];
      const fade = (1 - (clock - q.t) / TRACE_S) * 0.75;
      const rgb = q.k > 45 ? "94,224,138" : q.k < -45 ? "255,84,64" : "255,138,31";
      ctx.strokeStyle = `rgba(${rgb},${fade})`;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(q.x, q.y);
      ctx.stroke();
    }

    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.a);

    // Headlights light up the grid
    const reach = 250 + beam * 170;
    ctx.save();
    ctx.beginPath();
    for (const s of [-1, 1]) {
      const y = s * 7.5;
      const mid = s * 0.07;
      ctx.moveTo(LEN / 2, y);
      ctx.arc(LEN / 2, y, reach, mid - 0.27, mid + 0.27);
      ctx.closePath();
    }
    ctx.clip();
    const glow = ctx.createRadialGradient(LEN / 2, 0, 0, LEN / 2, 0, reach);
    glow.addColorStop(0, `rgba(255,236,205,${0.3 + beam * 0.25})`);
    glow.addColorStop(0.45, `rgba(255,226,185,${0.09 + beam * 0.12})`);
    glow.addColorStop(1, "rgba(255,226,185,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, -reach, reach + LEN, reach * 2);
    ctx.rotate(-car.a);
    ctx.translate(-car.x, -car.y);
    const lit = (rgb: string, a: number) => {
      const g = ctx.createRadialGradient(car.x, car.y, LEN / 2, car.x, car.y, reach);
      g.addColorStop(0, `rgba(${rgb},${a})`);
      g.addColorStop(1, `rgba(${rgb},0)`);
      return g;
    };
    ctx.beginPath();
    for (let x = Math.ceil((car.x - reach - LEN) / GRID) * GRID; x < car.x + reach + LEN; x += GRID) {
      ctx.moveTo(x + 0.5, car.y - reach - LEN);
      ctx.lineTo(x + 0.5, car.y + reach + LEN);
    }
    for (let y = Math.ceil((car.y - reach - LEN) / GRID) * GRID; y < car.y + reach + LEN; y += GRID) {
      ctx.moveTo(car.x - reach - LEN, y + 0.5);
      ctx.lineTo(car.x + reach + LEN, y + 0.5);
    }
    ctx.lineWidth = 1;
    ctx.strokeStyle = lit("255,236,205", 0.3);
    ctx.stroke();
    ctx.restore();

    // Tail lights
    const braking = parked || accel * Math.sign(car.v || 1) < -45 || car.v === 0;
    const back = car.v < -4;
    const tail = ctx.createRadialGradient(-LEN / 2, 0, 0, -LEN / 2, 0, braking || back ? 34 : 18);
    tail.addColorStop(0, back ? "rgba(255,255,255,.4)" : `rgba(255,60,40,${braking ? 0.55 : 0.28})`);
    tail.addColorStop(1, "rgba(255,60,40,0)");
    ctx.fillStyle = tail;
    ctx.fillRect(-LEN / 2 - 34, -34, 34, 68);

    // Wheels
    ctx.fillStyle = "#c9c6c0";
    for (const [x, y, front] of [[BASE / 2, -1, 1], [BASE / 2, 1, 1], [-BASE / 2, -1, 0], [-BASE / 2, 1, 0]]) {
      ctx.save();
      ctx.translate(x, y * (WID / 2 - 0.5));
      if (front) ctx.rotate(car.steer);
      ctx.fillRect(-4.5, -1.8, 9, 3.6);
      ctx.restore();
    }

    // Body, drawn like the rest of the site: panel fill, ink outline
    const L = LEN / 2;
    const W = WID / 2;
    ctx.beginPath();
    ctx.moveTo(-L + 3, -W + 1);
    ctx.quadraticCurveTo(-L / 2, -W - 0.8, 0, -W + 0.8);
    ctx.quadraticCurveTo(L - 6, -W, L - 2, -W + 4.5);
    ctx.quadraticCurveTo(L + 1.5, 0, L - 2, W - 4.5);
    ctx.quadraticCurveTo(L - 6, W, 0, W - 0.8);
    ctx.quadraticCurveTo(-L / 2, W + 0.8, -L + 3, W - 1);
    ctx.quadraticCurveTo(-L - 1, 0, -L + 3, -W + 1);
    ctx.closePath();
    ctx.fillStyle = "#1a1e23";
    ctx.fill();
    ctx.strokeStyle = "#ece9e3";
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Glass and roof
    ctx.fillStyle = "#08090b";
    ctx.strokeStyle = "rgba(236,233,227,.55)";
    ctx.lineWidth = 0.9;
    for (const g of [[8, 6.2, 1, 7.6], [-11, 7.4, -17, 5.8]]) {
      ctx.beginPath();
      ctx.moveTo(g[0], -g[1]);
      ctx.quadraticCurveTo(g[0] + 3, 0, g[0], g[1]);
      ctx.lineTo(g[2], g[3]);
      ctx.quadraticCurveTo(g[2] + 2, 0, g[2], -g[3]);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = "#ff8a1f";
    ctx.fillRect(-9.5, -0.9, 10.5, 1.8);

    // Lamps
    ctx.fillStyle = "#fff3dc";
    ctx.fillRect(L - 5, -W + 3.4, 3.4, 2.6);
    ctx.fillRect(L - 5, W - 6, 3.4, 2.6);
    ctx.fillStyle = back ? "#ffffff" : braking ? "#ff4a30" : "#a5301f";
    ctx.fillRect(-L + 1.6, -W + 2.6, 2, 5);
    ctx.fillRect(-L + 1.6, W - 7.6, 2, 5);
    ctx.restore();
  };

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (dt <= 0 || !opts.ready()) return;
    // Standing still with nowhere to go: nothing to animate, so save the battery.
    const away = !parked && pointer && Math.hypot(pointer.x - car.x, pointer.y - car.y) >= 66;
    if (!away && car.v === 0 && !trace.length && beam === 0) return;
    clock += dt;
    let mode: DriveState["mode"] = "idle";
    for (let i = 0; i < 2; i++) mode = step(dt / 2);
    draw();
    if (now - hudAt > 110) {
      hudAt = now;
      const lat = ((car.v * car.v) / BASE) * Math.abs(Math.tan(car.steer));
      opts.onState({
        mode,
        kmh: Math.round(Math.abs(car.v) * KMH),
        g: Math.hypot(lat, accel) / G,
        steer: Math.round((car.steer * 180) / Math.PI),
      });
    }
  };

  const run = () => {
    cancelAnimationFrame(raf);
    if (!visible || document.hidden) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  };

  const onPoint = (e: PointerEvent) => {
    if (e.type === "pointermove" && e.pointerType === "touch") return; // that is a scroll
    const r = host.getBoundingClientRect();
    pointer = { x: e.clientX - r.left, y: e.clientY - r.top };
    if (e.type === "pointerdown") beam = 1;
  };
  const onLeave = (e: PointerEvent) => {
    if (e.pointerType === "touch") return; // lifting the finger keeps the target
    pointer = null;
  };

  const ro = new ResizeObserver(resize);
  const io = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    run();
  });
  resize();
  ro.observe(host);
  io.observe(host);
  host.addEventListener("pointermove", onPoint);
  host.addEventListener("pointerdown", onPoint);
  host.addEventListener("pointerleave", onLeave);
  document.addEventListener("visibilitychange", run);

  return {
    setParked(p: boolean) {
      parked = p;
    },
    stop() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      host.removeEventListener("pointermove", onPoint);
      host.removeEventListener("pointerdown", onPoint);
      host.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("visibilitychange", run);
    },
  };
}
