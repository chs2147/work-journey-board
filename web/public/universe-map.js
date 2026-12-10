/* global AbortController, cancelAnimationFrame, document, matchMedia, requestAnimationFrame, ResizeObserver, window */

import { layoutGalaxy, layoutFocus, neighborhood } from "/assets/universe-data.js";

const kindColor = {
  category: "#84b7f8",
  entry: "#d4b0fb",
  cabinet: "#8cd5b5",
  note: "#edbd87",
  card: "#f09caf",
};

function mapNodes(rows, graph, key, mode, limit) {
  const alias = new Map(rows.flatMap((row) => (row.members ?? [row]).map((node) => [node.key, row.key])));
  const nodes = new Map(rows.map((row) => [row.key, row]));
  const selected = nodes.get(alias.get(key) ?? key) ?? graph.nodes.get(key) ?? rows[0];
  const neighbors = (node) =>
    (node.members ?? [node]).flatMap((member) => [
      ...(graph.links.get(member.key) ?? []).map(({ node: other }) => other),
      ...(graph.children.get(member.key) ?? []),
    ]);
  const canonical = (node) => nodes.get(alias.get(node.key) ?? node.key) ?? node;
  const candidates = new Map();
  const seed = mode === "focus" && selected ? neighbors(selected).map(canonical) : [];
  const ordered = selected ? [selected, ...seed, ...rows] : rows;
  for (const node of ordered) {
    if (candidates.size >= limit) break;
    candidates.set(node.key, node);
  }
  const edges = new Map();
  for (const node of candidates.values()) {
    for (const other of neighbors(node)) {
      const target = canonical(other);
      if (target.key === node.key || !candidates.has(target.key)) continue;
      const endpoints = [node.key, target.key].sort();
      const source = node.kind === "tag" || target.kind === "tag" ? "tag" : "contains";
      edges.set(endpoints.join(":"), {
        from: node.kind === "tag" ? target.key : node.key,
        to: node.kind === "tag" ? node.key : target.key,
        source,
      });
    }
  }
  const projection = {
    nodes: [...candidates.values()].map((node) => ({
      ...node,
      categoryId: node.category,
      id: node.key,
      ws: node.spaceId ?? "current",
    })),
    edges: [...edges.values()],
  };
  const focus = mode === "focus" && selected && neighborhood(projection, selected.key);
  const visible = focus ? focus.nodes : projection.nodes;
  const layout = focus ? layoutFocus(focus, 800, 640) : layoutGalaxy(projection, 800, 640);
  const indexes = new Map(visible.map((node, index) => [node.key, index]));
  return {
    visible,
    selected: selected?.key,
    layout,
    edges: (focus ? focus.edges : projection.edges).flatMap(({ from, to }) => {
      const a = indexes.get(from);
      const b = indexes.get(to);
      return a === undefined || b === undefined ? [] : [[a, b]];
    }),
  };
}

export function mountUniverseMap(host, preferences, chooseNode, fallback) {
  const plane = document.createElement("canvas");
  const space = document.createElement("canvas");
  const labels = document.createElement("div");
  labels.className = "universe-map-labels";
  plane.setAttribute("aria-hidden", "true");
  space.setAttribute("aria-hidden", "true");
  host.append(plane, space, labels);
  const ctx = plane.getContext("2d");
  const compact = matchMedia("(max-width: 599px)");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const camera = { yaw: 0.35, pitch: 0.15, zoom: 1, x: 0, y: 0 };
  const pointers = new Map();
  const lifecycle = new AbortController();
  const listeners = { signal: lifecycle.signal };
  let model;
  let positions = [];
  let buttons = [];
  let selected = -1;
  let webgl;
  let frame;
  let generation = 0;
  let lastTime;
  let source;
  let input;

  function draw() {
    const { clientWidth: width, clientHeight: height } = host;
    if (!width || !height || !model) return;
    let points;
    if (preferences.dimension === "3d" && webgl) {
      points = webgl.draw(width, height, camera, selected);
    } else {
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      if (plane.width !== Math.round(width * scale) || plane.height !== Math.round(height * scale)) {
        plane.width = Math.round(width * scale);
        plane.height = Math.round(height * scale);
      }
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const spreadX = Math.max(40, (width - 100) / 4.1) * camera.zoom;
      const spreadY = Math.max(40, (height - 70) / 3.5) * camera.zoom;
      points = positions.map(({ x, y }) => [
        width / 2 + x * spreadX + camera.x,
        height / 2 - y * spreadY + camera.y,
      ]);
      for (const [a, b] of model.edges) {
        ctx.strokeStyle = a === selected || b === selected ? "#a9c3f0bd" : "#94a8d471";
        ctx.beginPath();
        ctx.moveTo(...points[a]);
        ctx.lineTo(...points[b]);
        ctx.stroke();
      }
    }
    for (const [index, [x, y]] of points.entries()) {
      const button = buttons[index];
      button.style.left = x + "px";
      button.style.top = y + "px";
      // Keep edge nodes out of the keyboard tab sequence when panned off the map.
      button.tabIndex = x < 0 || x > width || y < 0 || y > height ? -1 : 0;
    }
  }

  function animate(time) {
    const delta = Math.min(48, time - (lastTime ?? time));
    lastTime = time;
    if (preferences.motion === "orbit") camera.yaw += delta * 0.00035;
    else camera.yaw = 0.35 + Math.sin(time / 5700) * 0.37;
    draw();
    frame = requestAnimationFrame(animate);
  }

  function refresh() {
    cancelAnimationFrame(frame);
    lastTime = undefined;
    const active =
      host.isConnected &&
      !host.hidden &&
      !document.hidden &&
      !document.querySelector("dialog:modal") &&
      !reduced.matches &&
      !pointers.size &&
      webgl &&
      preferences.rotate;
    if (active) frame = requestAnimationFrame(animate);
    else draw();
  }

  function use2d() {
    webgl?.dispose();
    webgl = undefined;
    plane.hidden = false;
    space.hidden = true;
    host.dataset.dimension = "2d";
  }

  async function buildScene() {
    const current = ++generation;
    use2d();
    refresh();
    if (preferences.dimension !== "3d" || !model?.visible.length) return;
    try {
      const { createUniverseScene } = await import("/assets/universe-scene.js");
      if (current !== generation || preferences.dimension !== "3d") return;
      webgl = createUniverseScene(space, positions, model.edges, () => {
        use2d();
        fallback();
      });
      plane.hidden = true;
      space.hidden = false;
      host.dataset.dimension = "3d";
      refresh();
    } catch {
      if (current === generation) fallback();
    }
  }

  function update(rows, graph, key) {
    input = { rows, graph, key };
    const next = mapNodes(rows, graph, key, preferences.mode, compact.matches ? 24 : 70);
    const signature = JSON.stringify([
      next.visible.map(({ key, title, kind }) => [key, title, kind]),
      next.edges,
      preferences.mode,
      preferences.dimension,
      preferences.mode === "focus" && next.selected,
    ]);
    selected = next.visible.findIndex(({ key }) => key === next.selected);
    if (source !== signature) {
      source = signature;
      model = next;
      positions = next.visible.map((node, index) => {
        const point = next.layout.get(node.key);
        const x = point ? (point.x - 400) / 170 : 0;
        const y = point ? (320 - point.y) / 160 : 0;
        return {
          x,
          y,
          z: Math.sin(index * 1.7) * Math.hypot(x, y) * 0.35,
          color: kindColor[node.kind] ?? "#e1c3fd",
        };
      });
      buttons = next.visible.map((node, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "universe-map-node";
        button.dataset.recordKey = node.key;
        button.title = node.title;
        button.style.setProperty("--node-color", positions[index].color);
        const mark = document.createElement("i");
        mark.setAttribute("aria-hidden", "true");
        const title = document.createElement("span");
        title.textContent = node.title;
        button.append(mark, title);
        button.addEventListener("click", () => chooseNode(node.key));
        return button;
      });
      labels.replaceChildren(...buttons);
      buildScene();
    }
    for (const [index, button] of buttons.entries())
      button.setAttribute("aria-pressed", String(index === selected));
    refresh();
  }

  function zoom(factor) {
    camera.zoom = Math.max(0.5, Math.min(2.5, camera.zoom * factor));
    draw();
  }
  function distance() {
    const [a, b] = pointers.values();
    return Math.hypot(a.x - b.x, a.y - b.y);
  }
  host.addEventListener("pointerdown", (event) => {
    if (event.target.closest("button") || pointers.size >= 2) return;
    host.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    refresh();
  });
  host.addEventListener("pointermove", (event) => {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    const before = pointers.size === 2 ? distance() : 0;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (before > 0) zoom(distance() / before);
    else if (preferences.dimension === "3d") {
      camera.yaw += (event.clientX - previous.x) * 0.008;
      camera.pitch = Math.max(-1.4, Math.min(1.4, camera.pitch + (event.clientY - previous.y) * 0.008));
    } else {
      camera.x += event.clientX - previous.x;
      camera.y += event.clientY - previous.y;
    }
    draw();
  });
  for (const type of ["lostpointercapture", "pointerup", "pointercancel"])
    host.addEventListener(type, (event) => {
      if (pointers.delete(event.pointerId)) refresh();
    });
  host.addEventListener(
    "wheel",
    (event) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      zoom(event.deltaY < 0 ? 1.08 : 0.92);
    },
    { passive: false },
  );
  host.addEventListener("keydown", (event) => {
    if (["+", "=", "-"].includes(event.key)) zoom(event.key === "-" ? 0.92 : 1.08);
    else if (event.key === "Home") Object.assign(camera, { yaw: 0.35, pitch: 0.15, zoom: 1, x: 0, y: 0 });
    else if (
      preferences.dimension === "3d" &&
      ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)
    ) {
      if (event.key === "ArrowLeft" || event.key === "ArrowRight")
        camera.yaw += event.key === "ArrowLeft" ? -0.12 : 0.12;
      else
        camera.pitch = Math.max(-1.4, Math.min(1.4, camera.pitch + (event.key === "ArrowUp" ? -0.12 : 0.12)));
    } else return;
    event.preventDefault();
    draw();
  });
  const observer = new ResizeObserver(draw);
  observer.observe(host);
  compact.addEventListener(
    "change",
    () => {
      if (input) update(input.rows, input.graph, input.key);
    },
    listeners,
  );
  reduced.addEventListener("change", refresh, listeners);
  document.addEventListener("visibilitychange", refresh, listeners);
  window.addEventListener(
    "pagehide",
    () => {
      generation++;
      use2d();
      cancelAnimationFrame(frame);
    },
    listeners,
  );
  window.addEventListener(
    "pageshow",
    (event) => {
      if (event.persisted) buildScene();
    },
    listeners,
  );
  return {
    update,
    refresh,
    zoom,
    destroy() {
      lifecycle.abort();
      observer.disconnect();
      generation++;
      use2d();
      cancelAnimationFrame(frame);
    },
  };
}
