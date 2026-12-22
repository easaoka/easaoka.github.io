(function () {
  const canvas = document.getElementById("cells");
  const hero = canvas.parentElement;
  const ctx = canvas.getContext("2d");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let W = 0, H = 0, cells = [], bacteria = [], particles = [], colors = {};
  let baseBacteria = 5, seeded = false, spawnTimer = 240, neutrophils = [];
  let viruses = [], episode = null, losses = 0, pause = 90;
  let mouse = { x: -9999, y: -9999 };
  let visible = true;

  function readColors() {
    const s = getComputedStyle(document.documentElement);
    for (const k of ["cyto", "membrane", "nucleus", "rbc", "slide"]) {
      colors[k] = s.getPropertyValue("--" + k).trim();
    }
  }

  function makeCell(rbc = Math.random() < 0.45) {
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
  const cycleLength = () => 900 + Math.random() * 900; // frames from birth to division, about 15 to 30 s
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
    const width = hero.clientWidth, height = hero.clientHeight;
    if (W && H && (width !== W || height !== H)) {
      for (const c of [...cells, ...viruses]) {
        c.x *= width / W;
        c.y *= height / H;
      }
    }
    W = width; H = height;
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const target = Math.max(5, Math.round((W * H) / 16000)) - losses;
    if (!seeded) {
      for (const side of [-1, 1]) cells.push({ ...makeCell(false), ...focusPoint(side), r: 29 });
    }
    if (episode) {
      const i = cells.indexOf(episode.cell);
      [cells[0], cells[i]] = [cells[i], cells[0]];
    }
    while (cells.length < target) cells.push(makeCell());
    cells.length = target;
    while (cells.filter(c => !c.rbc).length < 2) cells[cells.findIndex(c => c.rbc)] = makeCell(false);
    baseBacteria = Math.max(5, Math.round((W * H) / 50000));
    // Seed the slide once; after that the population is up to division, the cursor and the neutrophils.
    if (!seeded) for (let i = 0; i < baseBacteria; i++) bacteria.push(makeBacterium(i));
    seeded = true;
    const whites = Math.max(2, Math.round((W * H) / 200000));
    while (neutrophils.length < whites) neutrophils.push(makeNeutrophil());
    neutrophils.length = whites;
    for (const n of neutrophils) {
      n.x = Math.min(W - n.r, Math.max(n.r, n.x));
      n.y = Math.min(H - n.r, Math.max(n.r, n.y));
    }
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

  function drawCell(c, t, infected = 0) {
    blob(c, 1, t);
    ctx.fillStyle = colors.cyto; ctx.fill();
    ctx.strokeStyle = colors.membrane; ctx.lineWidth = 1.2; ctx.stroke();
    if (infected) {
      ctx.globalAlpha = infected;
      ctx.fillStyle = "rgba(126, 63, 221, 0.43)"; ctx.fill();
      ctx.strokeStyle = "#9762cb"; ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = colors.nucleus;
    ctx.beginPath();
    ctx.ellipse(c.x + c.nx * c.r, c.y + c.ny * c.r, c.r * 0.38, c.r * 0.32, c.phase, 0, Math.PI * 2);
    ctx.fill();
  }

  function draw(t) {
    ctx.clearRect(0, 0, W, H);
    for (const c of cells) {
      if (c === episode?.cell) continue;
      ctx.globalAlpha = c.depth;
      if (c.rbc) {
        // Red blood cell: a disc with a paler center.
        ctx.fillStyle = colors.rbc;
        ctx.beginPath(); ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = c.depth * 0.55;
        ctx.fillStyle = colors.slide;
        ctx.beginPath(); ctx.arc(c.x, c.y, c.r * 0.45, 0, Math.PI * 2); ctx.fill();
      } else {
        drawCell(c, t);
      }
    }
    for (const n of neutrophils) drawNeutrophil(n);
    for (const b of bacteria) drawBacterium(b);
    drawParticles();
    for (const v of viruses) drawVirus(v);
    if (episode) {
      ctx.globalAlpha = 1;
      if (episode.kind === "mitosis") drawMitosis(episode.cell, episode.age / 60);
      else {
        drawCell(episode.cell, t, episode.tint);
        if (episode.incoming) drawVirus(episode.incoming);
        if (episode.copies) for (const v of episode.copies) if (v.scale) drawVirus(v);
      }
    }
    ctx.globalAlpha = 1;
  }

  // Give small particles some slack and prefer the nearest virus over bacteria behind it.
  function microbeAt(x, y) {
    let virus = null, radius = 14;
    const check = v => {
      const d = Math.hypot(v.x - x, v.y - y);
      if (v.scale > 0.1 && d < radius) { radius = d; virus = v; }
    };
    for (const v of viruses) check(v);
    if (episode?.incoming) check(episode.incoming);
    if (episode?.copies) episode.copies.forEach(check);
    if (virus) return virus;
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

  const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));
  const smooth = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
  const sigmoid = x => 1 / (1 + Math.exp(-x));

  // Keep the active cell in the clear part of the microscope, away from the intro text.
  function focusPoint(side) {
    if (window.innerWidth <= 540) return { x: W * (0.5 + side * 0.17), y: H - 79 };
    if (window.innerWidth <= 700) return { x: W - 79, y: H * (0.57 + side * 0.14) };
    return { x: W * (0.72 + side * 0.085), y: H * (0.49 + side * 0.14) };
  }

  // After a short grace period, drift toward a nearby membrane. Neutrophils can
  // still intercept the particle right up to contact. Keep one cell for recovery.
  function trySpread(v) {
    if (episode || losses >= 3) return;
    let host = null, gap = 20, count = 0;
    for (const c of cells) {
      if (c.rbc) continue;
      count++;
      if (c.x < 34 || c.x > W - 34 || c.y < 34 || c.y > H - 34) continue;
      const distance = Math.hypot(v.x - c.x, v.y - c.y) - c.r - 7;
      if (distance < gap) { host = c; gap = distance; }
    }
    if (!host || count < 2) return;
    const angle = Math.atan2(v.y - host.y, v.x - host.x);
    // Keep particles on the outside of the membrane during the 2.5-second grace period.
    if (gap < 0) {
      v.x -= Math.cos(angle) * gap;
      v.y -= Math.sin(angle) * gap;
    }
    if (v.age < 150) return;
    if (gap > 0.7) {
      v.x -= Math.cos(angle) * 0.7;
      v.y -= Math.sin(angle) * 0.7;
      return;
    }
    viruses.splice(viruses.indexOf(v), 1);
    episode = { kind: "infection", cell: host, age: 0, r: host.r, contactAngle: angle, incoming: v };
  }

  // Replace each lost host through mitosis once the slide is clear.
  function updateEpisodes() {
    for (let i = viruses.length - 1; i >= 0; i--) {
      const v = viruses[i];
      v.age++;
      v.angle += 0.013;
      v.x = Math.max(32, Math.min(W - 32, v.x + v.vx));
      v.y = Math.max(32, Math.min(H - 32, v.y + v.vy));
      v.vx *= 0.966; v.vy *= 0.966;
      trySpread(v);
    }
    if (!episode) {
      if (--pause > 0 || viruses.length) return;
      const side = Math.random() * 2 - 1;
      const p = focusPoint(side);
      const distance = c => Math.hypot(c.x - p.x, c.y - p.y);
      const cell = cells.filter(c => !c.rbc).sort((a, b) => distance(a) - distance(b))[0];
      episode = { kind: losses ? "mitosis" : "infection", cell, side, age: 0, r: cell.r };
    }
    const e = episode, c = e.cell;
    if (e.contactAngle === undefined) {
      const p = focusPoint(e.side);
      c.x += (p.x - c.x) * 0.045;
      c.y += (p.y - c.y) * 0.045;
    }
    const age = ++e.age / 60;
    c.r = e.r + (34 - e.r) * smooth(age / 1.6);
    if (e.kind === "infection") {
      // A local transmission starts at attachment, skipping the initial approach.
      const infectionAge = age + (e.contactAngle === undefined ? 0 : 1.9);
      updateInfection(e, infectionAge);
      if (infectionAge < 8) return;
      burst({ x: c.x, y: c.y, len: c.r * 2, purple: true });
      cells.splice(cells.indexOf(c), 1);
      viruses.push(...e.copies);
      losses++;
    } else if (e.kind === "mitosis" && age >= 11) {
      const daughters = [-1, 1].map(side => ({
        ...makeCell(false), x: c.x + side * 24, y: c.y, r: 24,
        vx: side * 0.32, nx: 0, ny: 0, depth: 1
      }));
      cells.splice(cells.indexOf(c), 1, ...daughters);
      losses--;
    } else return;
    episode = null;
    pause = 210 + Math.random() * 150;
  }

  function updateInfection(e, age) {
    const c = e.cell;
    e.tint = smooth((age - 3) / 1.7);
    if (age < 3.6) {
      const entry = smooth((age - 2.7) / 0.9);
      const approach = 1 - smooth(age / 1.9);
      const d = c.r + 7 + 83 * approach - entry * 24;
      const fromLeft = e.side > 0 || (window.innerWidth > 540 && window.innerWidth <= 700);
      const a = e.contactAngle ?? ((fromLeft ? Math.PI : 0) + 0.16 * Math.sin(age * 3) * approach);
      const v = e.incoming ??= { kind: "virus", purple: true, len: 15, angle: 0 };
      v.x = c.x + Math.cos(a) * d;
      v.y = c.y + Math.sin(a) * d;
      v.angle += 0.016;
      v.scale = (e.contactAngle === undefined ? 1.18 : 1) * (1 - entry);
      v.depth = smooth(age / 0.5);
      return;
    }
    e.incoming = null;
    // Each copy keeps its identity from assembly to release, including when clicked.
    e.copies ??= Array.from({ length: 5 }, (_, i) => {
      const angle = i * Math.PI * 2 / 5 + c.phase;
      return {
        kind: "virus", purple: true, angle, age: 0, delay: i * 0.49,
        vx: Math.cos(angle) * 2.25, vy: Math.sin(angle) * 1.75,
        len: 15, width: 15, wave: 0, depth: 1
      };
    });
    for (const v of e.copies) {
      v.x = c.x + Math.cos(v.angle) * 21;
      v.y = c.y + Math.sin(v.angle) * 21;
      v.scale = smooth((age - 4.6 - v.delay) / 0.85);
    }
  }

  function drawVirus(v) {
    ctx.save();
    ctx.translate(v.x, v.y);
    ctx.rotate(v.angle);
    ctx.scale(v.scale, v.scale);
    ctx.globalAlpha = v.depth;
    ctx.strokeStyle = ctx.fillStyle = "#7240ad";
    ctx.lineWidth = 1.25;
    for (let i = 0; i < 8; i++) {
      ctx.rotate(Math.PI / 4);
      ctx.beginPath(); ctx.moveTo(4, 0); ctx.lineTo(7, 0); ctx.stroke();
      ctx.beginPath(); ctx.arc(7, 0, 1.15, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = "#c1a1ef";
    ctx.beginPath(); ctx.arc(0, 0, 4.7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#7240ad";
    ctx.beginPath(); ctx.arc(0, 0, 2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawMitosis(c, age) {
    const align = smooth((age - 2.2) / 1.4);
    const separate = smooth((age - 4.5) / 2);
    const reform = smooth((age - 6.6) / 1.6);
    const pinch = smooth((age - 8) / 3);
    const stretch = 0.4 * separate + 0.6 * pinch;
    const r = c.r - 10 * stretch, offset = 24 * stretch;
    const neck = r * (1 - pinch), k = 0.552 * r;
    ctx.save();
    ctx.translate(c.x, c.y);
    // One continuous membrane. The waist closes as the two ends round into daughters.
    ctx.beginPath();
    ctx.moveTo(0, -neck);
    for (const s of [1, -1]) {
      ctx.bezierCurveTo(0, -s * (neck + k * pinch), s * offset * (1 - 0.55 * pinch), -s * r, s * offset, -s * r);
      ctx.bezierCurveTo(s * (offset + k), -s * r, s * (offset + r), -s * k, s * (offset + r), 0);
      ctx.bezierCurveTo(s * (offset + r), s * k, s * (offset + k), s * r, s * offset, s * r);
      ctx.bezierCurveTo(s * offset * (1 - 0.55 * pinch), s * r, 0, s * (neck + k * pinch), 0, s * neck);
    }
    ctx.closePath();
    ctx.fillStyle = colors.cyto; ctx.fill();
    ctx.strokeStyle = colors.membrane; ctx.lineWidth = 1.3; ctx.stroke();
    ctx.fillStyle = colors.nucleus;
    ctx.globalAlpha = 1 - smooth((age - 0.6) / 1.55);
    ctx.beginPath();
    ctx.ellipse(c.nx * r, c.ny * r, r * 0.38, r * 0.32, c.phase, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineCap = ctx.lineJoin = "round";
    for (const s of [-1, 1]) {
      const pole = s * (r + offset - 6);
      const center = s * (17 + 7 * pinch);
      ctx.globalAlpha = reform;
      ctx.beginPath(); ctx.ellipse(center, 0, 9, 8, 0, 0, Math.PI * 2); ctx.fill();
      for (let i = -1; i <= 1; i++) {
        // Each pair of sister chromatids forms an X, then moves apart as two Vs.
        const x = (i === 0 ? -9 : 7) * (1 - align) + center * separate;
        const y = i * (9 + 3 * align - 8 * reform);
        ctx.globalAlpha = align * (1 - reform);
        ctx.strokeStyle = "#b693c3"; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(pole, 0); ctx.lineTo(x, y); ctx.stroke();
        ctx.globalAlpha = smooth((age - 0.4) / 1.1) * (1 - reform);
        ctx.strokeStyle = s < 0 ? "#7c4da3" : "#b5407b"; ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(x - s * 3.3, y - 4);
        ctx.lineTo(x, y);
        ctx.lineTo(x + s * 3.3 * (1 - 2 * smooth(separate * 4)), y + 4);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // Neutrophils engulf bacteria and released virus particles.
  function makeNeutrophil() {
    const r = 20 + Math.random() * 4;
    return {
      x: r + Math.random() * Math.max(1, W - 2 * r),
      y: r + Math.random() * Math.max(1, H - 2 * r),
      r,
      heading: Math.random() * Math.PI * 2,
      pol: 0.3, // polarisation: 0 is round and resting, 1 is stretched out and crawling
      step: Math.random() * Math.PI * 2, // the cycle of reaching forward and pulling the body up
      seed: Math.random() * Math.PI * 2,
      lobes: 3 + Math.floor(Math.random() * 2),
      granules: Array.from({ length: 36 }, () => [Math.random() * Math.PI * 2, Math.sqrt(Math.random()) * 0.78]),
      target: null, look: 0, meal: null, rest: 0
    };
  }

  // Neutrophils follow the peptides that bacteria shed (chemotaxis). They crawl by pushing out
  // a ruffled leading edge and pulling the trailing uropod up behind it, then swallow what they
  // reach (phagocytosis) and digest it.
  function updateNeutrophils() {
    for (const n of neutrophils) {
      n.step += 0.045;
      if (n.meal) digest(n);
      const busy = n.meal && n.meal.stage < 2; // holds still while swallowing
      const prey = viruses.length ? viruses : bacteria;
      if (!n.meal && (viruses.length || --n.rest <= 0)) {
        if (n.target && !prey.includes(n.target)) { n.target = null; n.look = 0; }
        if (--n.look <= 0) {
          n.look = 20;
          let best = viruses.length ? Infinity : 320;
          n.target = null;
          for (const b of prey) {
            if (b.x < 0 || b.x > W || b.y < 0 || b.y > H) continue;
            if (b.kind === "virus" && neutrophils.some(other => other.target === b)) continue;
            const d = Math.hypot(b.x - n.x, b.y - n.y);
            if (d < best) { best = d; n.target = b; }
          }
        }
      } else {
        n.target = null;
      }
      let turn = (Math.random() - 0.5) * 0.08; // wander
      if (n.target) turn = wrapAngle(Math.atan2(n.target.y - n.y, n.target.x - n.x) - n.heading);
      else if (n.x < n.r * 2 || n.x > W - n.r * 2 || n.y < n.r * 2 || n.y > H - n.r * 2) {
        turn = wrapAngle(Math.atan2(H / 2 - n.y, W / 2 - n.x) - n.heading);
      }
      const chasing = n.target?.kind === "virus";
      const turnRate = chasing ? 0.12 : 0.03;
      if (!busy) n.heading += Math.max(-turnRate, Math.min(turnRate, turn));
      n.pol += ((n.target ? 1 : busy ? 0.2 : 0.35) - n.pol) * 0.02;
      // The body surges forward while the leading edge settles, and pauses while it reaches out.
      const speed = busy ? 0 : chasing ? Math.max(1.6, Math.hypot(n.target.x - n.x, n.target.y - n.y) / 95)
        : 0.5 * n.pol * (0.35 + Math.max(0, -Math.cos(n.step)));
      n.x = Math.min(W - n.r, Math.max(n.r, n.x + Math.cos(n.heading) * speed));
      n.y = Math.min(H - n.r, Math.max(n.r, n.y + Math.sin(n.heading) * speed));
      if (n.target) {
        const b = n.target;
        if (Math.hypot(b.x - n.x, b.y - n.y) < n.r * (1 + 0.25 * n.pol) + 3) engulf(n, b);
      }
    }
    // Neutrophils crawl around each other rather than overlapping.
    for (let i = 0; i < neutrophils.length; i++) {
      for (let j = i + 1; j < neutrophils.length; j++) {
        const a = neutrophils[i], c = neutrophils[j];
        const dx = c.x - a.x, dy = c.y - a.y, d = Math.hypot(dx, dy) || 1, gap = (a.r + c.r - d) / 2;
        if (gap > 0) { a.x -= dx / d * gap; a.y -= dy / d * gap; c.x += dx / d * gap; c.y += dy / d * gap; }
      }
    }
  }

  function engulf(n, b) {
    const prey = b.kind === "virus" ? viruses : bacteria;
    prey.splice(prey.indexOf(b), 1);
    n.target = null;
    const a = wrapAngle(Math.atan2(b.y - n.y, b.x - n.x) - n.heading);
    const thick = b.kind === "pair" || b.kind === "chain" ? b.radius : b.kind === "spiral" ? 4 : b.width / 2;
    const d = Math.max(Math.hypot(b.y - n.y, b.x - n.x), n.r * 0.9 + thick);
    // From now on the bacterium is drawn in the neutrophil's own frame, so it moves with the cell.
    b.x = Math.cos(a) * d; b.y = Math.sin(a) * d; b.angle -= n.heading;
    n.meal = {
      b, stage: 0, t: 0, a, d, d0: d, thick, half: b.len / 2, depth: b.depth,
      fit: Math.min(1, (n.r * 0.45) / (b.len / 2)) // shrink long chains so they fit inside
    };
  }

  function digest(n) {
    const m = n.meal, b = m.b;
    m.t += b.kind === "virus" || viruses.length ? 4 : 1;
    if (m.stage === 0) {
      // The phagocytic cup: pseudopods reach around both sides of the bacterium, which is
      // turned to lie flat against the cell, and close over it.
      const lie = wrapAngle(m.a + Math.PI / 2 - b.angle);
      b.angle += (lie - Math.PI * Math.round(lie / Math.PI)) * 0.06;
      b.wave += 0.25; // still beating its flagella
      if (m.t >= 70) { m.stage = 1; m.t = 0; }
    } else if (m.stage === 1) {
      // The sealed cup pinches off as a phagosome and is drawn into the cell.
      const p = smooth(m.t / 90);
      m.d = m.d0 + (n.r * 0.3 - m.d0) * p;
      b.x = Math.cos(m.a) * m.d; b.y = Math.sin(m.a) * m.d;
      b.scale = 1 + (m.fit - 1) * p;
      b.wave += 0.25 * (1 - p);
      if (m.t >= 90) { m.stage = 2; m.t = 0; }
    } else {
      // Granules fuse with the phagosome and pour in enzymes; the bacterium breaks down.
      const p = m.t / 300;
      b.scale = m.fit * (1 - 0.6 * p);
      b.depth = m.depth * (1 - smooth(p));
      if (m.t >= 300) { n.meal = null; n.rest = 150; }
    }
  }

  // Distance from the centre to the cell's edge at angle a, in the cell's own frame (+x is forward).
  function neutrophilEdge(n, a) {
    const c = Math.cos(a), front = Math.max(0, c), back = Math.max(0, -c);
    const reach = 0.5 + 0.5 * Math.sin(n.step);
    let rr = n.r * (1
      + n.pol * (0.1 + 0.18 * reach) * front * front              // lamellipodium pushed out in front
      + n.pol * 0.06 * Math.sin(a * 9 + n.step * 1.7) * front ** 3 // ruffles along it
      - n.pol * 0.12 * Math.sin(a) ** 2                            // narrower while crawling
      + n.pol * 0.3 * back ** 16                                   // the uropod, a knob trailing behind
      + 0.04 * Math.sin(a * 3 + n.step * 0.3 + n.seed));           // slow wobble
    const m = n.meal;
    if (m && m.stage < 2) {
      // The arms of the cup start at the bacterium's ends and close toward its middle.
      const p = m.stage === 0 ? smooth(m.t / 70) : 1;
      const width = Math.atan2(m.half * m.b.scale + 4, m.d);
      const da = Math.abs(wrapAngle(a - m.a));
      const g = sigmoid((width - da) / (width * 0.15)) * sigmoid((da - width * (0.7 - p)) / (width * 0.12));
      const out = m.d + m.thick * m.b.scale + 3;
      if (out > rr) rr += (out - rr) * g * Math.min(1, p * 2 + 0.3);
    }
    return rr;
  }

  function drawNeutrophil(n) {
    const m = n.meal;
    ctx.save();
    ctx.translate(n.x, n.y);
    ctx.rotate(n.heading);
    ctx.beginPath();
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * Math.PI * 2, rr = neutrophilEdge(n, a);
      ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath();
    // Pale cytoplasm, the "white" of a white blood cell, with a faint lilac stain.
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = colors.slide;
    ctx.fill();
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = colors.nucleus;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = colors.membrane;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    // Fine granules packed with enzymes, crowded back from the leading edge. While a meal
    // digests, a few of them stream to the phagosome and fuse with it.
    ctx.fillStyle = colors.membrane;
    n.granules.forEach(([ga, gd], i) => {
      let x = Math.cos(ga) * gd * n.r - n.pol * 0.12 * n.r + 0.5 * Math.sin(n.step * 0.7 + i);
      let y = Math.sin(ga) * gd * n.r + 0.5 * Math.cos(n.step * 0.6 + i * 1.3);
      ctx.globalAlpha = 0.9;
      if (m && m.stage === 2 && i < 8) {
        const q = smooth(m.t / 120), t = i * Math.PI / 4;
        x += (m.b.x + Math.cos(t) * (m.half * m.b.scale + 2) - x) * q;
        y += (m.b.y + Math.sin(t) * (m.thick * m.b.scale + 2) - y) * q;
        ctx.globalAlpha = 0.9 * (1 - smooth((m.t - 120) / 80));
      }
      ctx.beginPath();
      ctx.arc(x, y, 1, 0, Math.PI * 2);
      ctx.fill();
    });
    // The nucleus: three or four lobes joined by thin strands of chromatin, curled in a C
    // toward the back of the cell. This segmented shape is how neutrophils are recognised.
    ctx.globalAlpha = 1;
    ctx.fillStyle = ctx.strokeStyle = colors.nucleus;
    const lobes = [];
    for (let i = 0; i < n.lobes; i++) {
      const ang = Math.PI + (i - (n.lobes - 1) / 2) * 0.95 + 0.08 * Math.sin(n.step * 0.2 + i + n.seed);
      lobes.push([0.05 * n.r + Math.cos(ang) * 0.38 * n.r, Math.sin(ang) * 0.38 * n.r, ang]);
    }
    ctx.beginPath();
    for (const [x, y, ang] of lobes) {
      ctx.moveTo(x + Math.cos(ang + Math.PI / 2) * n.r * 0.15, y + Math.sin(ang + Math.PI / 2) * n.r * 0.15);
      ctx.ellipse(x, y, n.r * 0.15, n.r * 0.12, ang + Math.PI / 2, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (let i = 1; i < lobes.length; i++) {
      // Each strand only spans the gap, so it doesn't darken the lobes it joins.
      const [x1, y1] = lobes[i - 1], [x2, y2] = lobes[i];
      const len = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / len, uy = (y2 - y1) / len, e = n.r * 0.13;
      ctx.moveTo(x1 + ux * e, y1 + uy * e);
      ctx.lineTo(x2 - ux * e, y2 - uy * e);
    }
    ctx.stroke();
    if (m) {
      if (m.stage > 0) {
        // The phagosome: a tight membrane bubble around the swallowed bacterium, flagella and all.
        ctx.globalAlpha = m.stage === 1 ? smooth(m.t / 40) : 1 - smooth((m.t - 220) / 80);
        ctx.beginPath();
        ctx.ellipse(m.b.x, m.b.y, m.half * m.b.scale + 2.5, m.thick * m.b.scale + 2.5, m.b.angle, 0, Math.PI * 2);
        ctx.fillStyle = colors.slide;
        ctx.fill();
        ctx.lineWidth = 0.8;
        ctx.strokeStyle = colors.membrane;
        ctx.stroke();
        if (m.stage === 2 || m.t > 30) ctx.clip();
      }
      if (m.b.kind === "virus") drawVirus(m.b);
      else drawBacterium(m.b);
    }
    ctx.restore();
  }

  function update() {
    const maxV = 0.22;
    for (const c of cells) {
      if (c === episode?.cell) continue;
      // Gentle Brownian drift
      c.vx += (Math.random() - 0.5) * 0.008;
      c.vy += (Math.random() - 0.5) * 0.008;
      // Give the changing membrane room to expand.
      if (episode) {
        const dx = c.x - episode.cell.x, dy = c.y - episode.cell.y;
        const distance = Math.hypot(dx, dy) || 1;
        const gap = c.r + 52 - distance;
        if (gap > 0) {
          c.x += dx / distance * gap * 0.04;
          c.y += dy / distance * gap * 0.04;
        }
      }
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

  // Keep the phases and the existing frame-based movement at the same pace on fast displays.
  let previous = 0, elapsed = 0;
  function loop(t) {
    if (visible) {
      elapsed += Math.min(100, t - previous);
      while (elapsed >= 1000 / 60) {
        update(); updateBacteria(); updateEpisodes(); updateNeutrophils(); updateParticles();
        elapsed -= 1000 / 60;
      }
      draw(t);
    }
    previous = t;
    requestAnimationFrame(loop);
  }

  hero.addEventListener("pointermove", e => {
    const r = canvas.getBoundingClientRect();
    mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top;
    canvas.style.cursor = microbeAt(mouse.x, mouse.y) ? "pointer" : "";
  });
  // Intercepting the incoming particle saves the host. Later clicks remove single copies.
  canvas.addEventListener("click", e => {
    const r = canvas.getBoundingClientRect();
    const b = microbeAt(e.clientX - r.left, e.clientY - r.top);
    if (!b) return;
    if (b === episode?.incoming) {
      episode.cell.r = episode.r;
      episode = null;
      pause = 240;
    } else {
      const group = b.kind !== "virus" ? bacteria : viruses.includes(b) ? viruses : episode.copies;
      group.splice(group.indexOf(b), 1);
    }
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
