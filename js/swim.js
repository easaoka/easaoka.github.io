// Project light through overlapping waves onto a repeating tile of the pool floor.
function poolLight() {
  const tile = document.createElement("canvas");
  const size = 256;
  tile.width = tile.height = size;
  const ctx = tile.getContext("2d");
  const rays = new Uint16Array(size * size);
  const step = 2 * Math.PI / (size * 2);
  for (let j = 0; j < size * 2; j++) {
    for (let i = 0; i < size * 2; i++) {
      const x = i * step, y = j * step;
      const u = x + .13 * Math.sin(3*y + x) + .08 * Math.cos(4*x - 3*y);
      const v = y + .15 * Math.cos(3*x - y) + .06 * Math.sin(4*y + x);
      const a = Math.floor(i/2 + 11*Math.cos(4*u + 2*v) + 4*Math.sin(7*u - 5*v) + size) % size;
      const b = Math.floor(j/2 + 10*Math.sin(4*v - 2*u) + 5*Math.cos(6*v + 5*u) + size) % size;
      rays[b * size + a]++;
    }
  }
  const pixels = ctx.createImageData(size, size);
  rays.forEach((count, i) => pixels.data.set([255,255,255,Math.min(180, count*8)], 4*i));
  ctx.putImageData(pixels, 0, 0);
  document.querySelector(".results").style.setProperty("--water-light", "url(" + tile.toDataURL() + ")");
}
const svgNS = "http://www.w3.org/2000/svg";

function floatEquipment(pool) {
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const types = ["board", "fin", "goggles", "buoy", "paddle", "fin"];
  const items = [];
  let width, height, pointer, frame, lastTime, visible;

  function paint(item) {
    item.node.setAttribute("transform", `translate(${item.x} ${item.y}) rotate(${item.angle})`);
  }

  function layout() {
    width = pool.clientWidth;
    height = pool.clientHeight;
    const count = Math.max(7, Math.round(width * height / 10000));
    const scale = height < 160 ? .83 : 1;
    pool.querySelectorAll("use").forEach(node => node.remove());
    items.length = 0;
    for (let i = 0; i < count; i++) {
      const node = document.createElementNS(svgNS, "use");
      const type = types[i % types.length];
      const size = scale * (24 + 24 * ((i * .618 + .93) % 1) + (type === "goggles" ? 9 : 0));
      node.setAttribute("href", "#" + type);
      for (const key of ["width", "height"]) node.setAttribute(key, size);
      for (const key of ["x", "y"]) node.setAttribute(key, -size / 2);
      node.setAttribute("opacity", .55 + .4 * size / 54);
      const item = { node, r: size/2, angle: Math.random()*130 - 65, vx: 0, vy: 0, phase: i*2.4 };
      // Choose the least crowded of several locations, including on narrow screens.
      let best = -Infinity;
      for (let n = 0; n < 24; n++) {
        const x = item.r + Math.random() * (width - size);
        const y = item.r + Math.random() * (height - size);
        const gap = Math.min(...items.map(b => Math.hypot(x-b.x, y-b.y) - b.r));
        if (gap > best) { best = gap; item.x = x; item.y = y; }
      }
      items.push(item);
      paint(item);
      pool.append(node);
    }
  }

  function drift(time) {
    const dt = Math.min((time - lastTime) / 1000, .05);
    lastTime = time;
    for (const a of items) {
      const phase = time * .00055 + a.phase;
      let ax = 8 * Math.cos(phase), ay = 7 * Math.sin(phase * 1.3);
      function repel(b, range, strength) {
        const dx = a.x - b.x, dy = a.y - b.y;
        const distance = Math.hypot(dx, dy);
        if (distance >= range || distance === 0) return;
        const force = strength * (1 - distance / range) / distance;
        ax += dx * force;
        ay += dy * force;
      }
      if (pointer) repel(pointer, 92, 220);
      for (const b of items) if (a !== b) repel(b, a.r + b.r + 14, 90);
      a.vx += (ax - 1.65 * a.vx) * dt;
      a.vy += (ay - 1.65 * a.vy) * dt;
      a.x += a.vx * dt;
      a.y += a.vy * dt;
      if (a.x < a.r || a.x > width-a.r) a.vx *= -.7;
      if (a.y < a.r || a.y > height-a.r) a.vy *= -.7;
      a.x = Math.max(a.r, Math.min(width-a.r, a.x));
      a.y = Math.max(a.r, Math.min(height-a.r, a.y));
      a.angle += (5 * Math.cos(phase) + a.vx * .55) * dt;
      paint(a);
    }
    frame = requestAnimationFrame(drift);
  }

  const section = pool.parentElement;
  function track(e) {
    const rect = pool.getBoundingClientRect();
    pointer = {x: e.clientX - rect.left, y: e.clientY - rect.top};
  }
  section.addEventListener("pointermove", track);
  section.addEventListener("pointerdown", track);
  for (const event of ["pointerleave", "pointercancel", "pointerup"]) {
    section.addEventListener(event, () => pointer = null);
  }
  function syncMotion() {
    cancelAnimationFrame(frame);
    lastTime = performance.now();
    if (visible && !motion.matches) frame = requestAnimationFrame(drift);
  }
  new ResizeObserver(layout).observe(pool);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncMotion();
  }).observe(pool);
  motion.addEventListener("change", syncMotion);
}
const equipment = document.querySelector(".equipment");
if (equipment) {
  poolLight();
  floatEquipment(equipment);
}

// Illustrative project figures. No patient images or recordings are used.
const culture = document.querySelector("#culture");
const growth = document.querySelector(".growth");

if (culture) for (let row = 0; row < 5; row++) {
  for (let col = 0; col < 8; col++) {
    const i = row * 8 + col;
    const cell = document.createElementNS(svgNS, "use");
    const x = col * 54 + (row % 2) * 27 + 4 * Math.sin(i);
    const y = row * 48 + 4 * Math.cos(3 * i);
    cell.setAttribute("href", "#sample");
    cell.setAttribute("transform", `translate(${x} ${y}) rotate(${i * 67}) scale(${.93 + .11 * Math.sin(i * 5)})`);
    culture.append(cell);
  }
}

// A compact, irregular cross-section with a distinct core and growing edge.
if (growth) for (let i = 0; i < 650; i++) {
  const angle = i * 2.39996;
  const radius = 2.94 * Math.sqrt(i);
  const edge = 1 + .085 * Math.sin(5 * angle) + .04 * Math.cos(8 * angle);
  const dot = document.createElementNS(svgNS, "circle");
  dot.setAttribute("cx", 180 + 1.17 * radius * edge * Math.cos(angle) + Math.sin(i));
  dot.setAttribute("cy", 94 + radius * edge * Math.sin(angle) + Math.cos(i * 3));
  dot.setAttribute("r", 2.6 + .54 * Math.sin(7 * i));
  const distance = radius + 6 * Math.sin(i);
  dot.setAttribute("fill", distance < 30 ? "#284565" : distance < 57 ? "#408692" : "#75b8b6");
  growth.append(dot);
}
