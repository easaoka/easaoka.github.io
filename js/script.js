(function () {
  const canvas = document.getElementById("cells");
  const hero = canvas.parentElement;
  const ctx = canvas.getContext("2d");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let W = 0, H = 0, cells = [], bacteria = [], particles = [], colors = {};
  let baseBacteria = 5, seeded = false, spawnTimer = 240;
  let mouse = { x: -9999, y: -9999 };
  let visible = true;

  function readColors() {
    const s = getComputedStyle(document.documentElement);
    for (const k of ["cyto", "membrane", "nucleus", "rbc", "slide"]) {
      colors[k] = s.getPropertyValue("--" + k).trim();
    }
  }

  function makeCell() {
    const rbc = Math.random() < 0.45;
    return {
      x: Math.random() * W,
      y: Math.random() * H,
      r: rbc ? 11 + Math.random() * 4 : 20 + Math.random() * 12,
      vx: (Math.random() - 0.5) * 0.15,
      vy: (Math.random() - 0.5) * 0.15,
      rbc,
      phase: Math.random() * Math.PI * 2,
      lobes: 2 + Math.floor(Math.random() * 3),
      nx: (Math.random() - 0.5) * 0.35,
      ny: (Math.random() - 0.5) * 0.35,
      depth: 0.55 + Math.random() * 0.45 // further cells look fainter
    };
  }

  // Bacteria in the textbook shapes: plump rods with short flagella, rods covered in fine
  // hairs (pili), round cocci in pairs and short chains, and corkscrew spirilla.
  const kinds = ["rod", "pair", "pili", "chain", "rod", "spiral"];
  const cycleLength = () => 1500 + Math.random() * 1500; // frames from birth to division, about 25 to 50 s
  function makeBacterium(i) {
    const kind = kinds[i % kinds.length];
    const coccus = kind === "pair" || kind === "chain";
    const cycle = cycleLength();
    const b = {
      kind,
      x: Math.random() * W,
      y: Math.random() * H,
      angle: Math.random() * Math.PI * 2,
      len0: kind === "spiral" ? 20 + Math.random() * 6 : 13 + Math.random() * 4, // length at birth
      width: kind === "spiral" ? 3 : 9 + Math.random() * 2,
      count: kind === "pair" ? 2 : 3 + Math.floor(Math.random() * 3),
      radius: 5.5 + Math.random() * 1.5,
      cycle,
      age: Math.random() * cycle,
      scale: 1,
      speed: 0,
      // Cocci have no flagella, so they only drift and turn slowly.
      cruise: coccus ? 0.08 + Math.random() * 0.06 : kind === "pili" ? 0.2 + Math.random() * 0.15 : 0.4 + Math.random() * 0.3,
      spin: coccus ? 0.02 : 0.12,
      turn: 0,
      spread: 0.15,
      wave: Math.random() * Math.PI * 2,
      timer: Math.random() * 200,
      tumbling: false,
      purple: Math.random() < 0.5, // Gram-positive bacteria stain purple, Gram-negative pink
      depth: 0.6 + Math.random() * 0.4
    };
    grow(b);
    return b;
  }

  // A new bacterium swimming in from a random edge, so the infection never quite clears.
  function arrive() {
    const b = makeBacterium(Math.floor(Math.random() * kinds.length));
    if (Math.random() < 0.5) b.x = Math.random() < 0.5 ? -20 : W + 20;
    else b.y = Math.random() < 0.5 ? -20 : H + 20;
    b.angle = Math.atan2(H / 2 - b.y, W / 2 - b.x) + (Math.random() - 0.5);
    return b;
  }

  // Binary fission. A rod or spirillum grows to twice its birth length, copies its DNA and
  // pinches in two at a septum. A coccus splits beside itself: pairs become two pairs, and
  // chains grow a cell at a time until they snap in half.
  function grow(b) {
    b.g = Math.min(1, b.age / b.cycle);
    if (b.kind === "pair" || b.kind === "chain") {
      b.split = Math.max(0, (b.g - 0.6) / 0.4);
      const s = b.radius * 1.8;
      b.len = (b.kind === "pair" ? 1 + 2 * b.split : b.count - 1 + b.split) * s + 2 * b.radius;
    } else {
      b.split = Math.max(0, (b.g - 0.7) / 0.3);
      b.len = b.len0 * (1 + b.g);
    }
  }

  function divide(b) {
    const cos = Math.cos(b.angle), sin = Math.sin(b.angle), s = b.radius * 1.8;
    const child = (offset, changes) => {
      const c = Object.assign({}, b, {
        x: b.x + cos * offset, y: b.y + sin * offset,
        age: 0, cycle: cycleLength(), timer: Math.random() * 150
      }, changes);
      grow(c);
      return c;
    };
    if (b.kind === "pair") return [child(-s, {}), child(s, { angle: b.angle + Math.PI })];
    if (b.kind === "chain") {
      const n = b.count + 1;
      if (n <= 6) return [child(0, { count: n })];
      const left = Math.floor(n / 2);
      return [
        child(((left - 1) / 2 - (n - 1) / 2) * s, { count: left }),
        child((left + (n - left - 1) / 2 - (n - 1) / 2) * s, { count: n - left })
      ];
    }
    // The daughters swim off in opposite directions.
    return [child(-b.len / 4, {}), child(b.len / 4, { angle: b.angle + Math.PI })];
  }

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    W = hero.clientWidth; H = hero.clientHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const target = Math.round((W * H) / 16000);
    while (cells.length < target) cells.push(makeCell());
    cells.length = target;
    baseBacteria = Math.max(5, Math.round((W * H) / 50000));
    // Seed the slide once; after that the population is up to division, the cursor and the neutrophils.
    if (!seeded) for (let i = 0; i < baseBacteria; i++) bacteria.push(makeBacterium(i));
    seeded = true;
    draw(0);
  }

  // A slightly irregular, slowly breathing outline.
  function blob(c, scale, t) {
    const steps = 28;
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const wobble = 1 + 0.05 * Math.sin(a * c.lobes + c.phase + t * 0.0004);
      const rr = c.r * scale * wobble;
      const px = c.x + Math.cos(a) * rr, py = c.y + Math.sin(a) * rr;
      i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function draw(t) {
    ctx.clearRect(0, 0, W, H);
    for (const c of cells) {
      ctx.globalAlpha = c.depth;
      if (c.rbc) {
        // Red blood cell: a disc with a paler center.
        ctx.fillStyle = colors.rbc;
        ctx.beginPath(); ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = c.depth * 0.55;
        ctx.fillStyle = colors.slide;
        ctx.beginPath(); ctx.arc(c.x, c.y, c.r * 0.45, 0, Math.PI * 2); ctx.fill();
      } else {
        // Nucleated cell: soft cytoplasm, a thin membrane and an off-center nucleus.
        blob(c, 1, t);
        ctx.fillStyle = colors.cyto; ctx.fill();
        ctx.strokeStyle = colors.membrane; ctx.lineWidth = 1.2; ctx.stroke();
        ctx.fillStyle = colors.nucleus;
        ctx.beginPath();
        ctx.ellipse(c.x + c.nx * c.r, c.y + c.ny * c.r, c.r * 0.38, c.r * 0.32, c.phase, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    for (const b of bacteria) drawBacterium(b);
    drawParticles();
    ctx.globalAlpha = 1;
  }

  // The bacterium under a point, if any, with some slack so the small ones are easy to hit.
  function bacteriumAt(x, y) {
    let hit = null, best = 10;
    for (const b of bacteria) {
      const dx = x - b.x, dy = y - b.y;
      const along = dx * Math.cos(b.angle) + dy * Math.sin(b.angle);
      const across = dy * Math.cos(b.angle) - dx * Math.sin(b.angle);
      const d = Math.hypot(Math.max(0, Math.abs(along) - b.len / 2), across);
      if (d < best) { best = d; hit = b; }
    }
    return hit;
  }

  // Lysis: the cell wall tears open and the contents spill out.
  function burst(b) {
    const edge = b.purple ? colors.nucleus : colors.membrane;
    const fill = b.purple ? colors.nucleus : colors.cyto;
    particles.push({ ring: true, x: b.x, y: b.y, size: b.len / 2, life: 0, max: 24, color: edge });
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * Math.PI * 2, v = 0.8 + Math.random() * 2.2;
      particles.push({
        x: b.x + Math.cos(a) * b.len * 0.25, y: b.y + Math.sin(a) * b.len * 0.25,
        vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        turn: a, spin: (Math.random() - 0.5) * 0.3,
        shard: i % 2 === 0, // curled scraps of cell wall, and droplets of cytoplasm
        size: 1.2 + Math.random() * 2,
        life: 0, max: 40 + Math.random() * 30,
        color: i % 2 === 0 ? edge : fill
      });
    }
  }

  function updateParticles() {
    for (const p of particles) {
      p.life++;
      if (p.ring) continue;
      p.x += p.vx; p.y += p.vy;
      p.vx *= 0.93; p.vy *= 0.93;
      p.turn += p.spin;
    }
    particles = particles.filter(p => p.life < p.max);
  }

  function drawParticles() {
    for (const p of particles) {
      ctx.globalAlpha = 1 - p.life / p.max;
      ctx.strokeStyle = ctx.fillStyle = p.color;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      if (p.ring) {
        ctx.arc(p.x, p.y, p.size + p.life * 1.2, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.shard) {
        ctx.arc(p.x, p.y, p.size * 2, p.turn, p.turn + 1.3);
        ctx.stroke();
      } else {
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // A beating flagellum: a wave that travels away from the cell and pushes it forward.
  function flagellum(x, y, dir, length, amp, phase, k = 0.45) {
    const cos = Math.cos(dir), sin = Math.sin(dir);
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 1.5; s <= length; s += 1.5) {
      const side = amp * Math.min(1, s / 6) * Math.sin(s * k - phase);
      ctx.lineTo(x + cos * s - sin * side, y + sin * s + cos * side);
    }
    ctx.stroke();
  }

  // A point on a rod's outline (straight sides and round ends), with the outward direction there.
  function rodEdge(half, r, t) {
    const side = 2 * (half - r), cap = Math.PI * r;
    let d = t * 2 * (side + cap);
    if (d < side) return [-(half - r) + d, -r, -Math.PI / 2];
    d -= side;
    if (d < cap) { const a = -Math.PI / 2 + d / r; return [half - r + r * Math.cos(a), r * Math.sin(a), a]; }
    d -= cap;
    if (d < side) return [half - r - d, r, Math.PI / 2];
    const a = Math.PI / 2 + (d - side) / r;
    return [-(half - r) + r * Math.cos(a), r * Math.sin(a), a];
  }

  function drawBacterium(b) {
    const edge = b.purple ? colors.nucleus : colors.membrane;
    const fill = b.purple ? colors.nucleus : colors.cyto;
    const fillAlpha = b.depth * (b.purple ? 0.55 : 1);
    const half = b.len / 2, r = b.width / 2;
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.angle + 0.06 * Math.sin(b.wave * 0.5)); // the body rocks as it swims
    ctx.scale(b.scale, b.scale);
    ctx.globalAlpha = b.depth;
    ctx.strokeStyle = edge;
    ctx.lineCap = "round";
    ctx.lineWidth = 0.9;
    if (b.kind === "spiral") {
      // Turning the helix looks like a wave running back along the body.
      const k = (Math.PI * 4) / b.len0, amp = 3.5; // the helix gains turns as it grows
      const end = x => amp * Math.sin(k * x + b.wave);
      for (const s of [-1, 1]) {
        for (const tilt of [-0.3, 0.3]) {
          flagellum(s * half, end(s * half), (s < 0 ? Math.PI : 0) + tilt, b.len * 0.45, 1.5, b.wave + tilt);
        }
      }
      ctx.lineWidth = b.width;
      ctx.beginPath();
      for (let x = -half; x <= half; x += 1.5) ctx.lineTo(x, end(x));
      ctx.stroke();
    } else if (b.kind === "pair" || b.kind === "chain") {
      // Cocci: round cells that stay stuck together after dividing. Chains flex gently.
      // A dividing cell is drawn as two overlapping circles sliding apart; they share one
      // path, so the overlap fills once and its outlines show as the new wall between them.
      const s = b.radius * 1.8, w = b.split;
      let spots;
      if (b.kind === "pair") {
        spots = [-0.5 - w, -0.5, 0.5, 0.5 + w].map(i => [i * s, 0]);
      } else {
        const mid = (b.count - 1 + w) / 2;
        const at = i => [(i - mid) * s, b.radius * 0.5 * Math.sin(i * 1.2 + b.wave * 0.08)];
        spots = Array.from({ length: b.count }, (_, i) => at(i));
        if (w > 0) spots.push(at(b.count - 1 + w));
      }
      ctx.beginPath();
      for (const [x, y] of spots) {
        ctx.moveTo(x + b.radius, y);
        ctx.arc(x, y, b.radius, 0, Math.PI * 2);
      }
      ctx.globalAlpha = fillAlpha;
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.globalAlpha = b.depth;
      ctx.lineWidth = 1;
      ctx.stroke();
    } else {
      // Short flagella or fine pili all around a plump rod. Drawn first, so the body
      // covers their roots. Flagella sweep back while swimming and splay out to tumble.
      const hairs = b.kind === "pili" ? 22 : 11;
      const sweep = Math.max(0, 0.35 - 0.3 * b.spread);
      for (let i = 0; i < hairs; i++) {
        const [x, y, out] = rodEdge(half, r, (i + 0.5) / hairs);
        if (b.kind === "pili") {
          const l = 3.5 + Math.sin(b.wave * 0.3 + i * 2.1);
          ctx.lineWidth = 0.6;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + Math.cos(out) * l, y + Math.sin(out) * l);
          ctx.stroke();
        } else {
          const back = Math.atan2(Math.sin(Math.PI - out), Math.cos(Math.PI - out));
          ctx.lineWidth = 0.7;
          flagellum(x, y, out + back * sweep, b.len * 0.55, 1.4, b.wave + i * 1.7, 0.95);
        }
      }
      // The cell wall. While dividing, two half-length cells overlap less and less, so a
      // septum grows inward from the wall and pinches the rod in two.
      const capsule = (cx, h) => {
        ctx.moveTo(cx + h - r, -r);
        ctx.arc(cx + h - r, 0, r, -Math.PI / 2, Math.PI / 2);
        ctx.arc(cx - h + r, 0, r, Math.PI / 2, Math.PI * 1.5);
        ctx.closePath();
      };
      ctx.beginPath();
      if (b.split > 0) {
        const h = (b.len + 2 * r * (1 - b.split)) / 4;
        capsule(-half + h, h);
        capsule(half - h, h);
      } else {
        capsule(0, half);
      }
      ctx.globalAlpha = fillAlpha;
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.globalAlpha = b.depth;
      ctx.lineWidth = 1;
      ctx.stroke();
      // The nucleoid: bacteria have no nucleus, just a denser tangle of DNA. Partway through
      // growth the chromosome is copied and the two copies move toward opposite ends.
      const apart = Math.min(1, Math.max(0, (b.g - 0.45) / 0.3));
      const dx = apart * b.len / 4, rx = half * (0.45 - 0.23 * apart);
      ctx.globalAlpha = b.depth * 0.5;
      ctx.fillStyle = edge;
      ctx.beginPath();
      for (const x of [-dx, dx]) {
        ctx.moveTo(x + rx, 0);
        ctx.ellipse(x, 0, rx, r * 0.4, 0, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    ctx.restore();
  }

  function update() {
    const maxV = 0.22;
    for (const c of cells) {
      // Gentle Brownian drift
      c.vx += (Math.random() - 0.5) * 0.008;
      c.vy += (Math.random() - 0.5) * 0.008;
      // Soft push away from the cursor
      const dx = c.x - mouse.x, dy = c.y - mouse.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < 120 * 120 && d2 > 1) {
        const d = Math.sqrt(d2), f = (1 - d / 120) * 0.04;
        c.vx += (dx / d) * f; c.vy += (dy / d) * f;
      }
      c.vx *= 0.985; c.vy *= 0.985;
      const sp = Math.hypot(c.vx, c.vy);
      if (sp > maxV * 3) { c.vx *= (maxV * 3) / sp; c.vy *= (maxV * 3) / sp; }
      c.x += c.vx * c.depth; c.y += c.vy * c.depth;
      c.phase += 0.0006;
      // Wrap around the edges
      const m = c.r * 1.2;
      if (c.x < -m) c.x = W + m; else if (c.x > W + m) c.x = -m;
      if (c.y < -m) c.y = H + m; else if (c.y > H + m) c.y = -m;
    }
  }

  // Run and tumble: swim straight for a few seconds, stop and spin to a new heading, repeat.
  function updateBacteria() {
    // Growth slows as the slide gets crowded and stops at twice the starting population
    // (logistic growth: nutrients run short).
    const crowding = Math.max(0, 1 - bacteria.length / (baseBacteria * 2));
    const next = [];
    for (const b of bacteria) {
      b.age = Math.min(b.cycle, b.age + crowding);
      grow(b);
      if (b.age >= b.cycle) next.push(...divide(b));
      else next.push(b);
      if (--b.timer <= 0) {
        b.tumbling = !b.tumbling;
        b.timer = b.tumbling ? 20 + Math.random() * 25 : 120 + Math.random() * 200;
        b.turn = (Math.random() - 0.5) * b.spin;
      }
      // Swim away from the cursor.
      const dx = b.x - mouse.x, dy = b.y - mouse.y;
      if (dx * dx + dy * dy < 110 * 110) {
        const away = Math.atan2(dy, dx) - b.angle;
        b.angle += Math.atan2(Math.sin(away), Math.cos(away)) * 0.08;
        b.tumbling = false;
      }
      b.speed += ((b.tumbling ? 0.05 : b.cruise) - b.speed) * 0.05;
      b.spread += ((b.tumbling ? 1.1 : 0.15) - b.spread) * 0.1; // flagella splay apart to tumble
      b.angle += b.tumbling ? b.turn : (Math.random() - 0.5) * 0.03;
      b.x += Math.cos(b.angle) * b.speed * b.depth;
      b.y += Math.sin(b.angle) * b.speed * b.depth;
      b.wave += 0.2 + b.speed * 0.4;
      const m = b.len * 1.8;
      if (b.x < -m) b.x = W + m; else if (b.x > W + m) b.x = -m;
      if (b.y < -m) b.y = H + m; else if (b.y > H + m) b.y = -m;
    }
    bacteria = next;
    if (bacteria.length < Math.ceil(baseBacteria / 2) && --spawnTimer <= 0) {
      bacteria.push(arrive());
      spawnTimer = 240;
    }
  }

  function loop(t) {
    if (visible) { update(); updateBacteria(); updateParticles(); draw(t); }
    requestAnimationFrame(loop);
  }

  hero.addEventListener("pointermove", e => {
    const r = canvas.getBoundingClientRect();
    mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top;
    canvas.style.cursor = bacteriumAt(mouse.x, mouse.y) ? "pointer" : "";
  });
  // Click or tap a bacterium to burst it.
  canvas.addEventListener("click", e => {
    const r = canvas.getBoundingClientRect();
    const b = bacteriumAt(e.clientX - r.left, e.clientY - r.top);
    if (!b) return;
    bacteria.splice(bacteria.indexOf(b), 1);
    canvas.style.cursor = "";
    if (reduceMotion) draw(0); else burst(b);
  });
  hero.addEventListener("pointerleave", () => { mouse.x = mouse.y = -9999; });

  new IntersectionObserver(entries => { visible = entries[0].isIntersecting; }).observe(hero);
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { readColors(); draw(0); });
  window.addEventListener("resize", resize);

  readColors();
  resize();
  if (!reduceMotion) requestAnimationFrame(loop);
})();
