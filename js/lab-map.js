(() => {
  "use strict";
  const PACE = { localSteps: 4, firstLightMin: 5, firstLightMax: 7, clearSteps: 2, lightMs: 8000 };
  const { chapters, terms, images } = JSON.parse(document.querySelector("#map-data").textContent);
  const field = document.querySelector("#field");
  const atlas = document.querySelector("#atlas");
  const inside = document.querySelector("#inside");
  const current = document.querySelector("#current");
  const backdrop = document.querySelector("#backdrop");
  const leave = document.querySelector("#leave");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const unique = list => [...new Set(list)];
  const hue = index => (32 + index * 43) % 360;
  const sceneNames = unique(Object.values(terms).flatMap(term => term.scenes));
  const between = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
  const pick = list => list[between(0, list.length - 1)];
  const globes = [];
  let visit = null;
  let busy = false;
  let lightTimer;

  function node(tag, className, label) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (label) el.textContent = label;
    return el;
  }

  function paint(el, scene) {
    el.style.setProperty("--ink", hue(sceneNames.indexOf(scene)));
    el.style.backgroundImage = images[scene] ? 'url("' + images[scene] + '")' : "";
    el.classList.toggle("has-image", Boolean(images[scene]));
  }

  function sceneButton(scene, classes) {
    const el = node("button", "scene " + classes);
    el.type = "button";
    el.dataset.scene = scene;
    paint(el, scene);
    el.append(node("span", "", scene));
    return el;
  }

  // Rotate positions on the sphere. Project the cards upright, independent of its axis.
  function project(globe) {
    const cy = Math.cos(globe.yaw), sy = Math.sin(globe.yaw);
    const cp = Math.cos(globe.pitch), sp = Math.sin(globe.pitch);
    for (const p of globe.points) {
      const side = p.x * cy + p.z * sy;
      const depth = p.z * cy - p.x * sy;
      const up = p.y * cp - depth * sp;
      const z = p.y * sp + depth * cp;
      const scale = .63 + .35 * z;
      const front = z > .06;
      const color = globe.touched.has(p.scene) ? .68 : .27;
      const style = p.el.style;
      style.left = (50 + 40 * side) + "%";
      style.top = (50 - 40 * up) + "%";
      style.zIndex = String(Math.round(100 + z * 90));
      style.transform = 'translate(-50%, -50%) scale(' + scale + ')';
      style.opacity = front ? String(.74 + .26 * z) : String(.13 + .13 * (z + 1));
      style.filter = 'saturate(' + (front ? color : .07) + ') brightness(' + (.81 + .16 * z) + ')';
      style.pointerEvents = front ? "auto" : "none";
      p.el.tabIndex = front ? 0 : -1;
      p.el.setAttribute("aria-hidden", String(!front));
    }
  }

  function face(globe, point) {
    globe.yaw = -Math.atan2(point.x, point.z);
    globe.pitch = Math.asin(point.y);
    project(globe);
  }

  function rotateWithPointer(globe) {
    const el = globe.el;
    let drag = null;
    let moved = false;
    el.addEventListener("pointerdown", e => {
      if (e.button !== 0 || !e.isPrimary) return;
      moved = false;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: globe.yaw, pitch: globe.pitch };
    });
    el.addEventListener("pointermove", e => {
      if (drag?.id !== e.pointerId) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!moved && Math.hypot(dx, dy) < 5) return;
      moved = true;
      el.setPointerCapture(e.pointerId);
      const rate = Math.PI * 1.6 / el.clientWidth;
      globe.yaw = drag.yaw + dx * rate;
      globe.pitch = drag.pitch + dy * rate;
      project(globe);
    });
    const release = () => { drag = null; };
    el.addEventListener("pointerup", release);
    el.addEventListener("pointercancel", release);
    el.addEventListener("pointerleave", () => { if (!moved) release(); });
    el.addEventListener("click", e => {
      const point = globe.points.find(p => p.el === e.target.closest("button"));
      if (point && (!moved || !e.detail) && !busy) enter(globe, point);
    });
    el.addEventListener("keydown", e => {
      const delta = { ArrowRight: [.5, 0], ArrowLeft: [-.5, 0], ArrowUp: [0, -.5], ArrowDown: [0, .5] }[e.key];
      if (!delta) return;
      e.preventDefault();
      globe.yaw += delta[0];
      globe.pitch += delta[1];
      project(globe);
      el.focus({ preventScroll: true });
    });
  }

  for (const [i, chapter] of chapters.entries()) {
    const group = node("section", "island");
    const el = node("div", "sphere");
    const title = node("h2", "", chapter.title);
    title.id = "chapter-" + i;
    el.setAttribute("role", "group");
    el.setAttribute("aria-labelledby", title.id);
    el.setAttribute("aria-description", "ドラッグか矢印キーで回転");
    el.tabIndex = 0;
    group.style.setProperty("--hue", hue(i));
    group.append(el, title);
    field.append(group);
    const scenes = unique(chapter.terms.flatMap(key => terms[key].scenes));
    const points = scenes.map((scene, j) => {
      const y = 1 - 2 * (j + .5) / scenes.length;
      const r = Math.sqrt(1 - y * y);
      const angle = j * Math.PI * (3 - Math.sqrt(5));
      const tile = sceneButton(scene, "surface-scene");
      el.append(tile);
      return { scene, el: tile, x: r * Math.sin(angle), y, z: r * Math.cos(angle) };
    });
    const globe = { i, chapter, group, el, points, scenes, touched: new Set(), yaw: 0, pitch: 0 };
    globes.push(globe);
    face(globe, points[0]);
    rotateWithPointer(globe);
  }

  // Link nearby chapters at a scene that can actually take the visitor across.
  const threads = node("canvas");
  threads.id = "threads";
  threads.setAttribute("aria-hidden", "true");
  field.prepend(threads);
  function neighbors(globe) {
    const x = globe.group.offsetLeft, y = globe.group.offsetTop;
    return globes.filter(other => other !== globe && globe.scenes.some(s => other.scenes.includes(s)))
      .sort((a, b) => Math.hypot(a.group.offsetLeft - x, a.group.offsetTop - y)
                      - Math.hypot(b.group.offsetLeft - x, b.group.offsetTop - y));
  }
  function drawThreads() {
    const w = field.clientWidth, h = field.clientHeight;
    if (!w || !h) return;
    threads.width = w;
    threads.height = h;
    const ctx = threads.getContext("2d");
    ctx.strokeStyle = "#ffffff43";
    ctx.setLineDash([2, 5]);
    ctx.beginPath();
    for (const globe of globes) {
      const x = globe.group.offsetLeft + globe.group.offsetWidth / 2;
      const y = globe.group.offsetTop + globe.el.offsetHeight / 2;
      for (const other of neighbors(globe).slice(0, 2)) {
        ctx.moveTo(x, y);
        ctx.lineTo(other.group.offsetLeft + other.group.offsetWidth / 2, other.group.offsetTop + other.el.offsetHeight / 2);
      }
    }
    ctx.stroke();
  }
  new ResizeObserver(drawThreads).observe(field);

  function clearLight() {
    clearTimeout(lightTimer);
    if (visit?.light) {
      const { el, original } = visit.light;
      if (original) el.replaceWith(original);
      else el.remove();
      visit.light = null;
    }
  }

  function startVisit(globe, scene) {
    clearLight();
    globe.touched.add(scene);
    const min = Math.max(PACE.localSteps + 1, PACE.firstLightMin);
    visit = { globe, scene, step: 0, nextLight: between(min, Math.max(min, PACE.firstLightMax)), light: null };
    document.querySelector("#chapter-title").textContent = globe.chapter.title;
    paint(backdrop, scene);
  }

  // The same full-frame surface travels in both directions, from the actual touched rectangle.
  async function zoom(source, scene, outward = false) {
    const rect = source.getBoundingClientRect();
    const flight = node("div", "scene flight");
    flight.setAttribute("aria-hidden", "true");
    paint(flight, scene);
    flight.append(node("span", "", scene));
    document.body.append(flight);
    const small = {
      left: rect.left + "px", top: rect.top + "px", width: rect.width + "px", height: rect.height + "px",
      fontSize: getComputedStyle(source).fontSize,
      filter: getComputedStyle(source).filter === "none" ? "saturate(.28)" : getComputedStyle(source).filter
    };
    const full = { left: "0px", top: "0px", width: flight.offsetWidth + "px", height: flight.offsetHeight + "px",
                   fontSize: getComputedStyle(flight).fontSize, filter: "saturate(1)" };
    try {
      await flight.animate(outward ? [full, small] : [small, full], {
        duration: motion.matches ? 0 : 680, easing: "cubic-bezier(.32,.02,.18,1)", fill: "both"
      }).finished;
    } finally {
      flight.remove();
    }
  }

  async function enter(globe, point) {
    busy = true;
    startVisit(globe, point.scene);
    document.body.classList.add("within");
    atlas.inert = true;
    await zoom(point.el, point.scene);
    inside.hidden = false;
    sounds("kanzuru", terms.kanzuru.word);
    busy = false;
  }

  function advance() {
    if (visit.light) {
      visit.nextLight = nextLightAfterPause();
      clearLight();
    }
    visit.step++;
  }

  function nextLightAfterPause() {
    return visit.step + PACE.clearSteps + 1 + between(0, Math.max(0, PACE.firstLightMax - PACE.firstLightMin));
  }

  function offerLight() {
    if (visit.step < visit.nextLight) return;
    const globe = visit.globe;
    const choices = [...current.querySelectorAll("button[data-scene]")];
    const shown = unique([...choices.map(el => el.dataset.scene), visit.scene]);
    const nearby = neighbors(globe).filter(other => shown.some(s => other.scenes.includes(s)));
    if (!nearby.length) return;
    const other = pick(nearby.slice(0, 2));
    const scene = shown.find(s => other.scenes.includes(s));
    const original = choices.find(el => el.dataset.scene === scene);
    const left = other.group.offsetLeft < globe.group.offsetLeft ||
      (other.group.offsetLeft === globe.group.offsetLeft && other.i < globe.i);
    const el = sceneButton(scene, original ? "choice lit" : "lit glimmer " + (left ? "left" : "right"));
    el.style.setProperty("--neighbor-hue", hue(other.i));
    el.style.setProperty("--angle", left ? "90deg" : "270deg");
    el.style.setProperty("--light-duration", PACE.lightMs + "ms");
    el.setAttribute("aria-label", scene + "から「" + other.chapter.title + "」へ");
    el.addEventListener("click", async () => {
      if (busy || !visit.light) return;
      busy = true;
      clearTimeout(lightTimer);
      globe.touched.add(scene);
      await zoom(el, scene);
      startVisit(other, scene);
      const key = pick(other.chapter.terms.filter(key => terms[key].scenes.includes(scene)));
      render(scene, [wordChoice(key)]);
      busy = false;
    });
    if (original) original.replaceWith(el);
    else inside.append(el);
    visit.light = { el, original };
    lightTimer = setTimeout(() => {
      visit.nextLight = nextLightAfterPause();
      const restoreFocus = document.activeElement === el;
      clearLight();
      if (restoreFocus) (original || current.querySelector("button")).focus({ preventScroll: true });
    }, PACE.lightMs);
  }

  function render(title, buttons) {
    const heading = node("h3", "", title);
    heading.tabIndex = -1;
    const row = node("div", "choices");
    row.append(...buttons);
    current.replaceChildren(heading, row);
    heading.focus({ preventScroll: true });
    offerLight();
  }

  function choice(label, kind, next) {
    const button = kind === "scene" ? sceneButton(label, "choice") : node("button", "choice " + kind, label);
    button.addEventListener("click", () => {
      if (busy) return;
      advance();
      next();
    });
    return button;
  }

  function wordChoice(key) {
    const term = terms[key];
    const el = choice(term.word, "word", () => {
      const available = term.scenes.filter(s => visit.globe.scenes.includes(s));
      const scenes = available.length ? available : [visit.scene];
      render(term.word, scenes.map(scene => choice(scene, "scene", () => {
        visit.scene = scene;
        visit.globe.touched.add(scene);
        paint(backdrop, scene);
        const local = visit.globe.chapter.terms.filter(k => terms[k].scenes.includes(scene));
        sounds(pick(local), scene);
      })));
    });
    el.prepend(node("small", "", term.reading));
    return el;
  }

  function sounds(key, title) {
    const local = visit.globe.chapter.terms;
    const sources = unique([key, ...local.filter(k => terms[k].scenes.includes(visit.scene))]);
    const options = terms[key].sounds.map((sound, i) => {
      const other = sources[i % sources.length];
      return { key: other, sound: i === 0 ? sound : terms[other].sounds[i % terms[other].sounds.length] };
    });
    const buttons = options.map((option, i) => {
      const button = choice(option.sound, "sound", () => {
        const linked = local.filter(k => terms[k].sounds.includes(option.sound));
        const related = terms[option.key].related.filter(k => local.includes(k));
        const words = unique([key, option.key, ...linked, ...related, ...sources, ...local]);
        // Keep the selected sound's source first after the opening word.
        if (visit.step > 1) {
          words.splice(words.indexOf(option.key), 1);
          words.unshift(option.key);
        }
        render(option.sound, words.slice(0, 3).map(wordChoice));
      });
      button.style.setProperty("--from", (options.length / 2 - i - .5) * 100 + "%");
      return button;
    });
    render(title, buttons);
  }

  async function exitVisit() {
    if (!visit || busy) return;
    busy = true;
    clearLight();
    const { globe, scene } = visit;
    const point = globe.points.find(p => p.scene === scene);
    field.querySelector(".front")?.classList.remove("front");
    globe.group.classList.add("front");
    face(globe, point);
    globe.group.scrollIntoView({ block: "center", behavior: "instant" });
    const returning = zoom(point.el, scene, true);
    inside.hidden = true;
    await returning;
    document.body.classList.remove("within");
    atlas.inert = false;
    point.el.focus({ preventScroll: true });
    visit = null;
    busy = false;
  }

  leave.addEventListener("click", exitVisit);
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && visit) exitVisit();
  });
  let wheelPull = 0, wheelTime = 0;
  inside.addEventListener("wheel", e => {
    e.preventDefault();
    if (busy) return;
    const now = performance.now();
    if (now - wheelTime > 220) wheelPull = 0;
    wheelTime = now;
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1;
    wheelPull = Math.max(0, wheelPull + e.deltaY * unit);
    if (wheelPull >= (e.ctrlKey ? 12 : 48)) {
      wheelPull = 0;
      exitVisit();
    }
  }, { passive: false });

  let pinchStart = 0;
  const span = touches => Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);
  inside.addEventListener("touchstart", e => {
    if (e.touches.length === 2) pinchStart = span(e.touches);
  }, { passive: true });
  inside.addEventListener("touchmove", e => {
    if (e.touches.length === 2 && pinchStart && span(e.touches) < pinchStart * .78) {
      e.preventDefault();
      pinchStart = 0;
      exitVisit();
    }
  }, { passive: false });
  const resetPinch = () => { pinchStart = 0; };
  inside.addEventListener("touchend", resetPinch);
  inside.addEventListener("touchcancel", resetPinch);
})();
