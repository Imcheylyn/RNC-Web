(() => {
  "use strict";
  const scene = typeof module === "object" && module.exports ? require("./library-scene.js") : window.RNCLibraryScene;
  const GAP = 12, EDGE = 12, EPS = 0.00001;
  let cached;
  function spriteSize(width) { return Math.max(80, Math.min(150, width * 0.1)) * (scene.spriteScale || 1); }
  function scaleAt(y) { return 0.88 + (y - scene.floor.back) * 1.35; }
  // Reserve the largest body silhouette so two Chibi remain separate at every depth.
  function bounds(point, width, height) {
    const size = spriteSize(width) * scaleAt(scene.floor.front);
    return { left: point.x * width - size * 0.55 - 4, right: point.x * width + size * 0.55 + 4,
      top: point.y * height - size - 5, bottom: point.y * height + 4 };
  }
  function separated(a, b) {
    return a.right + GAP <= b.left || b.right + GAP <= a.left || a.bottom + GAP <= b.top || b.bottom + GAP <= a.top;
  }
  function inside(point, rect) { return point.x >= rect.left && point.x <= rect.right && point.y >= rect.top && point.y <= rect.bottom; }
  function intersects(from, to, rect) {
    let near = 0, far = 1;
    for (const [axis, lo, hi] of [["x", "left", "right"], ["y", "top", "bottom"]]) {
      const delta = to[axis] - from[axis];
      if (Math.abs(delta) < 1e-12) { if (from[axis] < rect[lo] || from[axis] > rect[hi]) return false; continue; }
      const first = (rect[lo] - from[axis]) / delta, second = (rect[hi] - from[axis]) / delta;
      near = Math.max(near, Math.min(first, second)); far = Math.min(far, Math.max(first, second));
      if (near > far) return false;
    }
    return true;
  }
  function geometry(width, height) {
    if (cached?.room === scene.id && cached?.width === width && cached?.height === height) return cached;
    const size = spriteSize(width) * scaleAt(scene.floor.front);
    const footX = size * 0.16 / width, footY = size * 0.045 / height;
    const perspectiveEdges = Boolean(scene.navigation?.perspectiveEdges);
    const edgePadding = scene.navigation?.edgePadding ?? EDGE;
    const edge = perspectiveEdges ? edgePadding / width : (size * 0.55 + 4 + edgePadding) / width;
    const range = { left: Math.max(scene.floor.left + footX, edge),
      right: Math.min(scene.floor.right - footX, 1 - edge),
      top: scene.floor.back + footY + EPS, bottom: scene.floor.front - footY - EPS };
    const obstacles = scene.props.filter(prop => !prop.visualOnly).map(prop => {
      const rect = scene.footprint(prop, width, height);
      const [clearX,clearY]=prop.footClearance||[1,1];
      return { left: rect.left - footX*clearX, right: rect.right + footX*clearX, top: rect.top - footY*clearY, bottom: rect.bottom + footY*clearY };
    });
    cached = { room: scene.id, width, height, size, footX, footY, range, obstacles, perspectiveEdges, edgePadding, grid: null };
    return cached;
  }
  function crowdBarriers(others, width, height, self) {
    const size = spriteSize(width) * scaleAt(scene.floor.front), half = size * 0.55 + 4;
    return others.filter(other => other !== self && !other.disabled).map(other => {
      const box = bounds(other, width, height);
      return { left: (box.left - half - GAP) / width, right: (box.right + half + GAP) / width,
        top: (box.top - 4 - GAP) / height, bottom: (box.bottom + size + 5 + GAP) / height };
    });
  }
  function pointAllowed(point, geometry, barriers = []) {
    const r = geometry.range;
    // Narrow doors near an edge must use the actual body size at that floor
    // depth, rather than the larger foreground silhouette. Walking/gait is unchanged.
    const edge = geometry.perspectiveEdges
      ? (spriteSize(geometry.width) * scaleAt(point.y) * .55 + 4 + geometry.edgePadding) / geometry.width : 0;
    return point.x >= Math.max(r.left, edge) && point.x <= Math.min(r.right, 1 - edge) && point.y >= r.top && point.y <= r.bottom
      && !geometry.obstacles.some(rect => inside(point, rect)) && !barriers.some(rect => inside(point, rect));
  }
  function segmentAllowed(from, to, geometry, barriers = []) {
    return pointAllowed(from, geometry, barriers) && pointAllowed(to, geometry, barriers)
      && !geometry.obstacles.some(rect => intersects(from, to, rect)) && !barriers.some(rect => intersects(from, to, rect));
  }
  function isFree(point, others, width, height, self) {
    if (!pointAllowed(point, geometry(width, height))) return false;
    const box = bounds(point, width, height);
    return others.every(other => other === self || other.disabled || separated(box, bounds(other, width, height)));
  }
  function canTravel(from, to, others, width, height, self) {
    return segmentAllowed(from, to, geometry(width, height), crowdBarriers(others, width, height, self));
  }
  function distance(a, b, width, height) { return Math.hypot((b.x - a.x) * width, (b.y - a.y) * height); }
  function gridFor(g) {
    if (g.grid) return g.grid;
    const cols = 61, rows = 17, nodes = [], ids = new Int32Array(cols * rows).fill(-1);
    for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
      const point = { x: g.range.left + (g.range.right - g.range.left) * col / (cols - 1),
        y: g.range.top + (g.range.bottom - g.range.top) * row / (rows - 1) };
      if (!pointAllowed(point, g)) continue;
      ids[row * cols + col] = nodes.length; nodes.push({ ...point, row, col, edges: [] });
    }
    for (const node of nodes) {
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if ((!dx && !dy) || node.row + dy < 0 || node.row + dy >= rows || node.col + dx < 0 || node.col + dx >= cols) continue;
        const id = ids[(node.row + dy) * cols + node.col + dx];
        if (id >= 0 && segmentAllowed(node, nodes[id], g)) node.edges.push({ id, cost: distance(node, nodes[id], g.width, g.height) });
      }
    }
    // Source-space door landmarks connect tight entrances that can otherwise
    // fall between two regular grid columns at some viewport sizes.
    for (const point of scene.navigation?.waypoints || []) {
      if (!pointAllowed(point, g)) continue;
      const edges = nodes.map((node, id) => ({ id, cost: distance(point, node, g.width, g.height) }))
        .filter(edge => segmentAllowed(point, nodes[edge.id], g)).sort((a, b) => a.cost - b.cost).slice(0, 8);
      const id = nodes.length;
      nodes.push({ ...point, edges });
      for (const edge of edges) nodes[edge.id].edges.push({ id, cost: edge.cost });
    }
    g.grid = nodes; return nodes;
  }
  class Heap {
    constructor() { this.items = []; }
    push(item) {
      let i = this.items.length; this.items.push(item);
      while (i > 0) { const parent = (i - 1) >> 1; if (this.items[parent].score <= item.score) break; this.items[i] = this.items[parent]; i = parent; }
      this.items[i] = item;
    }
    pop() {
      const first = this.items[0], last = this.items.pop();
      if (this.items.length) {
        let i = 0;
        while (i * 2 + 1 < this.items.length) {
          let child = i * 2 + 1;
          if (child + 1 < this.items.length && this.items[child + 1].score < this.items[child].score) child++;
          if (last.score <= this.items[child].score) break;
          this.items[i] = this.items[child]; i = child;
        }
        this.items[i] = last;
      }
      return first;
    }
  }
  function findPath(from, to, width, height, others = [], self) {
    const g = geometry(width, height), barriers = crowdBarriers(others, width, height, self);
    if (!pointAllowed(from, g, barriers) || !pointAllowed(to, g, barriers)) return [];
    if (segmentAllowed(from, to, g, barriers)) return [{ x: to.x, y: to.y }];
    const nodes = gridFor(g), allowed = nodes.map(node => pointAllowed(node, g, barriers));
    function connections(point) {
      const sorted = nodes.map((node, id) => ({ id, cost: distance(point, node, width, height) })).filter(item => allowed[item.id]).sort((a, b) => a.cost - b.cost);
      const result = [];
      for (const item of sorted) {
        if (segmentAllowed(point, nodes[item.id], g, barriers)) result.push(item);
        if (result.length === 8) break;
      }
      return result;
    }
    const starts = connections(from), goals = new Map(connections(to).map(item => [item.id, item.cost]));
    if (!starts.length || !goals.size) return [];
    const costs = new Float64Array(nodes.length).fill(Infinity), parents = new Int32Array(nodes.length).fill(-1), heap = new Heap();
    for (const start of starts) {
      costs[start.id] = start.cost;
      heap.push({ id: start.id, cost: start.cost, score: start.cost + distance(nodes[start.id], to, width, height) });
    }
    while (heap.items.length) {
      const item = heap.pop(); if (item.cost > costs[item.id]) continue;
      if (goals.has(item.id)) {
        const raw = [{ x: to.x, y: to.y }];
        for (let id = item.id; id !== -1; id = parents[id]) raw.push({ x: nodes[id].x, y: nodes[id].y });
        raw.reverse();
        const path = []; let anchor = from, cursor = 0;
        while (cursor < raw.length) {
          let last = raw.length - 1;
          while (last > cursor && !segmentAllowed(anchor, raw[last], g, barriers)) last--;
          path.push(raw[last]); anchor = raw[last]; cursor = last + 1;
        }
        return path;
      }
      for (const edge of nodes[item.id].edges) {
        if (!allowed[edge.id] || !segmentAllowed(nodes[item.id], nodes[edge.id], g, barriers)) continue;
        const nextCost = item.cost + edge.cost;
        if (nextCost + 1e-8 >= costs[edge.id]) continue;
        costs[edge.id] = nextCost; parents[edge.id] = item.id;
        heap.push({ id: edge.id, cost: nextCost, score: nextCost + distance(nodes[edge.id], to, width, height) });
      }
    }
    return [];
  }
  function layout(count, width, height = width * scene.canvas.height / scene.canvas.width) {
    if (!count) return [];
    const g = geometry(width, height), fullWidth = g.size * 1.1 + 8;
    // On a shallow panoramic floor, leave room between bodies to wander sideways
    // rather than filling every available standing position with a stationary crowd.
    const laneDepth = (scene.floor.front - scene.floor.back) * height;
    const wanderingSpace = Math.max(0, g.size - laneDepth) * 0.65;
    const capacity = Math.max(1, Math.floor((width - EDGE * 2 + GAP) / (fullWidth + GAP + wanderingSpace)));
    const visible = Math.min(count, capacity), points = [];
    for (let index = 0; index < visible; index++) {
      const fraction = visible === 1 ? 0.5 : visible <= 3 ? (index + 0.5) / visible : index / (visible - 1);
      const preferred = { x: g.range.left + (g.range.right - g.range.left) * fraction,
        y: index % 2 ? g.range.bottom - 0.002 : g.range.top + 0.013 };
      if (isFree(preferred, points, width, height)) { points.push(preferred); continue; }
      const alternatives = gridFor(g).filter(node => isFree(node, points, width, height)).sort((a, b) => distance(a, preferred, width, height) - distance(b, preferred, width, height));
      if (alternatives.length) points.push({ x: alternatives[0].x, y: alternatives[0].y });
    }
    return points;
  }
  function destination(walker, others, width, height) {
    const g = geometry(width, height), middle = (g.range.top + g.range.bottom) / 2;
    for (let attempt = 0; attempt < 18; attempt++) {
      const opposite = attempt < 9;
      const low = opposite && walker.y < middle ? middle + 0.02 : g.range.top;
      const high = opposite && walker.y >= middle ? middle - 0.02 : g.range.bottom;
      const point = { x: g.range.left + walker.random() * (g.range.right - g.range.left), y: low + walker.random() * (high - low) };
      if (distance(walker, point, width, height) < spriteSize(width) * 0.35) continue;
      if (!isFree(point, others, width, height, walker)) continue;
      const path = findPath(walker, point, width, height, others, walker);
      if (path.length) return { ...point, path };
    }
    return { x: walker.x, y: walker.y, path: [] };
  }
  function advance(walker, others, width, height, seconds) {
    let aim = walker.path?.[0] || { x: walker.targetX, y: walker.targetY };
    while (walker.path?.length && distance(walker, aim, width, height) < 0.0001) {
      walker.path.shift(); aim = walker.path[0] || { x: walker.targetX, y: walker.targetY };
    }
    const dx = (aim.x - walker.x) * width, dy = (aim.y - walker.y) * height, length = Math.hypot(dx, dy);
    const finalLeg=!walker.path||walker.path.length<=1;
    if(length<(finalLeg?1.2:.0001)) {
      const clear=canTravel(walker,aim,others,width,height,walker);
      stop(walker);return {x:clear?aim.x:walker.x,y:clear?aim.y:walker.y,arrived:clear,blocked:!clear};
    }
    const dt=Math.max(0,Math.min(.05,seconds)), cruise=walker.speed*width;
    let remaining=length;
    for(let index=1;index<(walker.path?.length||0);index++) remaining+=distance(walker.path[index-1],walker.path[index],width,height);
    const acceleration=cruise/.32, deceleration=cruise/.38;
    const wanted=Math.min(cruise,remaining/.32,Math.sqrt(2*deceleration*remaining));
    const current=(walker.motionSpeed||0)*width;
    const rate=wanted>current?acceleration:deceleration;
    const velocity=current+Math.max(-rate*dt,Math.min(rate*dt,wanted-current));
    walker.motionSpeed=velocity/width;
    const step = Math.min(length,dt*(current+velocity)/2);
    const next = { x: walker.x + dx / length * step / width, y: walker.y + dy / length * step / height };
    if (!canTravel(walker, next, others, width, height, walker)) { stop(walker);return { x: walker.x, y: walker.y, arrived: false, blocked: true }; }
    return { ...next, arrived: false, blocked: false };
  }
  function stop(walker) { walker.motionSpeed=0; }
  const movement = { stop, spriteSize, scaleAt, bounds, separated, layout, isFree, canTravel, findPath, destination, advance };
  if (typeof module === "object" && module.exports) module.exports = movement;
  else window.RNCLibraryMovement = movement;
})();
