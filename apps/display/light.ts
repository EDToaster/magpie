// Render the light locally. All drawing is limited to the small central canvas.
export const still = matchMedia("(prefers-reduced-motion: reduce)");
export function createLight(canvas: HTMLCanvasElement) {
  const c = canvas.getContext("2d")!;
  const { sin, cos, PI } = Math,
    tau = PI * 2,
    samples = 152;
  let active = false,
    frame = 0,
    last = 0,
    seconds = 0,
    tint = 0,
    target = 0;
  let dissolving = false,
    spread = 0;
  const angles = Array.from({ length: samples }, (_, i) => (i * tau) / samples);
  let seed = 91821;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const dust = Array.from({ length: 600 }, () => [random() * tau, random(), random(), random()]);
  function size() {
    const w = Math.min(800, Math.ceil(canvas.offsetWidth * Math.min(2, devicePixelRatio)));
    canvas.width = canvas.height = w;
    c.setTransform(w / 600, 0, 0, w / 600, w / 2, w / 2);
    if (active) draw(seconds);
  }
  function halo(x: number, y: number, r: number, rgb: string, a: number) {
    const h = c.createRadialGradient(x, y, 0, x, y, r);
    h.addColorStop(0, "rgba(" + rgb + "," + a + ")");
    h.addColorStop(0.48, "rgba(" + rgb + "," + a * 0.32 + ")");
    h.addColorStop(1, "rgba(" + rgb + ",0)");
    c.fillStyle = h;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function draw(t: number) {
    c.clearRect(-300, -300, 600, 600);
    c.globalCompositeOperation = "lighter";
    c.save();
    c.rotate(0.16 * sin(t * 0.52) - 0.3);
    const breath = 1 + 0.045 * sin(t * 1.13);
    c.scale(breath, breath);
    const palette = [
      [114, 243, 218],
      [126, 235, 255],
      [114, 158, 255],
      [188, 144, 255],
      [255, 202, 241],
    ];
    const other = [
      [255, 224, 162],
      [255, 176, 138],
      [238, 112, 184],
      [174, 123, 255],
      [152, 182, 255],
    ];
    const colors = palette.map((row, i) =>
      row.map((ch, j) => Math.round(ch * (1 - tint) + other[i][j] * tint)).join(","),
    );
    const g = c.createLinearGradient(-115, -84, 100, 102);
    colors.forEach((col, i) => g.addColorStop(i / 4, "rgb(" + col + ")"));
    halo(-53, -62, 184, colors[0], 0.115);
    halo(50, 62, 191, colors[3], 0.14);
    halo(0, 0, 158, colors[2], 0.085);
    c.fillStyle = g;
    for (const [a, b, d, f] of dust) {
      const radius = 57 + 170 * b + 9 * sin(t * d + a * 2) + spread * (35 + 60 * f) * (1 - b);
      const angle = a + t * (0.03 + 0.035 * f);
      c.globalAlpha = Math.min(
        1,
        (0.13 + 0.75 * d * d) *
          (0.66 + 0.33 * sin(t * 1.4 + 27 * b)) *
          (1 - b * b) *
          (1 + 3 * spread),
      );
      c.beginPath();
      c.arc(radius * cos(angle), radius * sin(angle), 0.28 + 1.05 * f * f + spread * 0.55, 0, tau);
      c.fill();
    }
    // A folded membrane. Curves bunch into bright threads at its turning points.
    c.strokeStyle = g;
    const cells = angles.map((a) => {
      const w = sin(3 * a + 0.74 * t),
        v = sin(2 * a - 0.53 * t + 0.6),
        k = cos(a * 4 - 0.81 * t);
      return [
        cos(a),
        sin(a),
        125 + 15 * w + 9 * v + 3 * k,
        30 * cos(2 * a + t * 0.68) + 21 * sin(a * 3 - t * 0.49),
        18 * sin(3 * a + 0.65 * t) + 14 * cos(a + t * 0.31),
        22 * sin(2 * a + 0.65 * t),
        cos(3 * a - 0.5 * t),
      ];
    });
    for (let i = 0; i <= 136; i++) {
      const u = i / 136,
        b = tau * u,
        s = sin(b),
        l = cos(b),
        h = sin(2 * b + 0.75 * t);
      const width = sin(PI * u);
      c.globalAlpha =
        (0.184 + 0.065 * cos(b * 3 + 0.8 * t)) *
        Math.max(0, 1 - spread * (1.35 + 0.35 * sin(9 * b)));
      if (c.globalAlpha === 0) continue;
      c.lineWidth = 0.64 + 0.32 * width;
      c.beginPath();
      for (let j = 0; j < samples; j++) {
        const [x, y, r, p, q, z, k] = cells[j];
        const rad = r + q * s + p * l + z * h * 0.55 + 6 * k * l * s;
        const px = x * rad + 13 * s + 15 * y * l;
        const py = y * rad + 25 * l + 12 * x * h;
        if (!j) c.moveTo(px, py);
        else c.lineTo(px, py);
      }
      c.closePath();
      c.stroke();
    }
    c.restore();
  }
  function loop(now: number) {
    frame = 0;
    if (!active || document.hidden) return;
    if (now - last > 15 || still.matches) {
      const dt = Math.min(0.06, (now - last) / 1000);
      last = now;
      seconds += dt;
      spread = still.matches
        ? 0
        : Math.min(1, Math.max(0, spread + dt * (dissolving ? 1.85 : -3.5)));
      tint = still.matches ? target : tint + (target - tint) * (1 - Math.exp(-dt * 3.5));
      draw(seconds);
    }
    if (!still.matches) frame = requestAnimationFrame(loop);
  }
  function resume() {
    if (!frame && active) frame = requestAnimationFrame(loop);
  }
  const observer = new ResizeObserver(size);
  observer.observe(canvas);
  document.addEventListener("visibilitychange", resume);
  still.addEventListener("change", resume);
  size();
  const layer = canvas.parentElement!;
  function stop() {
    active = false;
    cancelAnimationFrame(frame);
    frame = 0;
    c.clearRect(-300, -300, 600, 600);
  }
  // Release the render loop as soon as the light is invisible, even on
  // interrupted transitions. A settled dashboard has no continuous redraw.
  const finish = (e: TransitionEvent) => {
    if (e.propertyName === "opacity" && getComputedStyle(layer).opacity === "0") stop();
  };
  layer.addEventListener("transitionend", finish);
  return {
    destroy() {
      stop();
      observer.disconnect();
      layer.removeEventListener("transitionend", finish);
      document.removeEventListener("visibilitychange", resume);
      still.removeEventListener("change", resume);
    },
    set(state: string, profile: number) {
      dissolving = state === "day";
      target = profile;
      if (state === "sense") {
        if (!active) {
          spread = 0;
          tint = target;
        }
        active = true;
        resume();
      } else if (state === "offline" || state === "rest" || getComputedStyle(layer).opacity === "0")
        stop();
    },
  };
}
