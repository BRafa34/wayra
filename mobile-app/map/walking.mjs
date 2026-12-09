import { distanceMeters } from './planner.mjs';
function walkingTileSource(homeMap) {
  return homeMap.getStyle().layers.find(layer => layer['source-layer'] === 'transportation')?.source;
}

function walkingStreetGraph(homeMap, [origin, destination]) {
  const source = walkingTileSource(homeMap);
  if (!source) return [];

  const walkableClasses = new Set(['primary', 'secondary', 'tertiary', 'minor', 'service', 'track', 'path', 'pedestrian']);
  const grid = new Map();
  const segments = [];
  const nodes = new Map();
  const edges = [];
  const minX = Math.min(origin[0], destination[0]) - 0.009;
  const maxX = Math.max(origin[0], destination[0]) + 0.009;
  const minY = Math.min(origin[1], destination[1]) - 0.009;
  const maxY = Math.max(origin[1], destination[1]) + 0.009;

  function nodeAt(point, grade) {
    const key = `${point.map(value => value.toFixed(6)).join(',')}/${grade}`;
    if (!nodes.has(key)) nodes.set(key, {point, neighbors: new Map()});
    return nodes.get(key);
  }

  function addSegment(from, to, grade) {
    const west = Math.max(minX, Math.min(from[0], to[0]));
    const east = Math.min(maxX, Math.max(from[0], to[0]));
    const south = Math.max(minY, Math.min(from[1], to[1]));
    const north = Math.min(maxY, Math.max(from[1], to[1]));
    if (west > east || south > north) return;
    const segment = {from, to, grade, cuts: [0, 1]};
    const neighbors = new Set();
    for (let x = Math.floor(west * 1000); x <= Math.floor(east * 1000); x++) {
      for (let y = Math.floor(south * 1000); y <= Math.floor(north * 1000); y++) {
        const key = `${x},${y},${grade}`;
        if (!grid.has(key)) grid.set(key, []);
        const cell = grid.get(key);
        cell.forEach(other => neighbors.add(other));
        cell.push(segment);
      }
    }
    for (const other of neighbors) splitStreetJunction(segment, other);
    segments.push(segment);
  }

  for (const {properties, geometry} of homeMap.querySourceFeatures(source, {sourceLayer:'transportation'})) {
    const {class: roadClass, subclass, foot, access, ramp, brunnel, layer} = properties;
    const pedestrianAccess = ['yes', 'designated', 'permissive'].includes(foot);
    if (!walkableClasses.has(roadClass) || foot === 'no' || foot === 'private' || (!pedestrianAccess &&
        (['no', 'private', false].includes(access) || Number(ramp) === 1 || subclass === 'cycleway'))) continue;
    const grade = `${layer || 0}/${brunnel || ''}`;

    const lines = geometry.type === 'MultiLineString' ? geometry.coordinates
      : geometry.type === 'LineString' ? [geometry.coordinates] : [];
    for (const line of lines) {
      for (let index = 1; index < line.length; index++) {
        addSegment(line[index - 1], line[index], grade);
      }
    }
  }

  const endpoints = new Map();
  for (const {from, to, grade, cuts} of segments) {
    let previous = null;
    for (const part of cuts.sort((a, b) => a - b)) {
      const point = from.map((value, index) => value + part * (to[index] - value));
      const current = nodeAt(point, grade);
      if (previous && previous !== current && !previous.neighbors.has(current)) {
        const meters = distanceMeters(previous.point, current.point);
        previous.neighbors.set(current, meters);
        current.neighbors.set(previous, meters);
        edges.push({from:previous, to:current});
      }
      if (part === 0 || part === 1) {
        const key = point.map(value => value.toFixed(6)).join(',');
        const others = endpoints.get(key) || new Set();
        for (const other of others) {
          if (other !== current) {
            other.neighbors.set(current, 0);
            current.neighbors.set(other, 0);
          }
        }
        others.add(current);
        endpoints.set(key, others);
      }
      previous = current;
    }
  }

  for (const node of nodes.values()) {
    if (node.component) continue;
    node.component = node;
    const pending = [node];
    while (pending.length) {
      for (const next of pending.pop().neighbors.keys()) {
        if (next.component) continue;
        next.component = node;
        pending.push(next);
      }
    }
  }
  return edges;
}

function splitStreetJunction(first, second) {
  const ax = first.to[0] - first.from[0], ay = first.to[1] - first.from[1];
  const bx = second.to[0] - second.from[0], by = second.to[1] - second.from[1];
  const dx = second.from[0] - first.from[0], dy = second.from[1] - first.from[1];
  const cross = ax * by - ay * bx;
  if (Math.abs(cross) < 1e-14) {
    if (Math.abs(dx * ay - dy * ax) >= 1e-14) return;
    // Los recortes de mosaicos pueden repetir una calle con extremos distintos.
    function splitOverlap(segment, other, vx, vy) {
      const size = vx * vx + vy * vy;
      for (const point of [other.from, other.to]) {
        const fraction = ((point[0] - segment.from[0]) * vx + (point[1] - segment.from[1]) * vy) / size;
        if (fraction > 0 && fraction < 1) segment.cuts.push(fraction);
      }
    }
    splitOverlap(first, second, ax, ay);
    splitOverlap(second, first, bx, by);
    return;
  }
  const a = (dx * by - dy * bx) / cross;
  const b = (dx * ay - dy * ax) / cross;
  if (a >= 0 && a <= 1 && b >= 0 && b <= 1) {
    first.cuts.push(a);
    second.cuts.push(b);
  }
}

function snapToWalkingStreet(point, edges) {
  const longitudeScale = Math.cos(point[1] * Math.PI / 180);
  const nearby = new Map();
  for (const edge of edges) {
    const {from, to} = edge;
    const dx = (to.point[0] - from.point[0]) * longitudeScale;
    const dy = to.point[1] - from.point[1];
    const px = (point[0] - from.point[0]) * longitudeScale;
    const py = point[1] - from.point[1];
    const fraction = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy)));
    const projected = [from.point[0] + fraction * (to.point[0] - from.point[0]), from.point[1] + fraction * dy];
    const meters = distanceMeters(point, projected);
    const component = from.component;
    if (meters < 80 && meters < (nearby.get(component)?.snapDistance ?? Infinity)) {
      nearby.set(component, {edge, point: projected, snapDistance:meters, neighbors: new Map([
        [from, distanceMeters(projected, from.point)], [to, distanceMeters(projected, to.point)],
      ])});
    }
  }
  return nearby;
}

function routeWalkingSegment([origin, destination], edges) {
  if (distanceMeters(origin, destination) < 1) return {coordinates: [], meters: 0};
  const starts = snapToWalkingStreet(origin, edges);
  const goals = snapToWalkingStreet(destination, edges);
  let start, goal;
  let snapDistance = Infinity;
  for (const [component, candidate] of starts) {
    const end = goals.get(component);
    if (!end || candidate.snapDistance + end.snapDistance >= snapDistance) continue;
    start = candidate;
    goal = end;
    snapDistance = candidate.snapDistance + end.snapDistance;
  }
  if (!start || !goal) return null;
  if (start.edge === goal.edge) return {coordinates:[start.point, goal.point], meters:distanceMeters(start.point, goal.point)};

  const previous = new Map();
  const distance = new Map([[start, 0]]);
  const open = new Map([[start, distanceMeters(start.point, goal.point)]]);
  while (open.size) {
    let current = null;
    let bestScore = Infinity;
    for (const [node, score] of open) {
      if (score < bestScore) {
        current = node;
        bestScore = score;
      }
    }
    if (current === goal) {
      const coordinates = [];
      for (let node = goal; node; node = previous.get(node)) coordinates.push(node.point);
      return {coordinates: coordinates.reverse(), meters: distance.get(goal)};
    }
    open.delete(current);
    function consider(node, meters) {
      const nextDistance = distance.get(current) + meters;
      if (nextDistance >= (distance.get(node) ?? Infinity)) return;
      distance.set(node, nextDistance);
      previous.set(node, current);
      open.set(node, nextDistance + distanceMeters(node.point, goal.point));
    }
    for (const [node, meters] of current.neighbors) consider(node, meters);
    if (goal.neighbors.has(current)) consider(goal, goal.neighbors.get(current));
  }
  return null;
}
function waitForTripMapTiles(homeMap) {
  if (homeMap.loaded() && !homeMap.isMoving()) return Promise.resolve();
  return new Promise(resolve => {
    const timeout = setTimeout(ready, 2500);
    homeMap.on('idle', ready);
    function ready() {
      clearTimeout(timeout);
      homeMap.off('idle', ready);
      resolve();
    }
  });
}
async function fillMissingWalkingPaths(homeMap, segments, paths, isCurrent) {
  const source = homeMap.getStyle().sources[walkingTileSource(homeMap)];
  if (source?.type !== 'vector') return;

  const container = document.createElement('div');
  container.setAttribute('aria-hidden', 'true');
  Object.assign(container.style, {position:'fixed', left:'-1000px', top:'0', width:'768px', height:'768px', pointerEvents:'none'});
  document.body.append(container);
  let tileMap;
  try {
    for (const [index, segment] of segments.entries()) {
      if (paths[index] || !isCurrent()) continue;
      const center = segment[0].map((value, axis) => (value + segment[1][axis]) / 2);
      if (!tileMap) {
        tileMap = new globalThis.maplibregl.Map({
          container, center, zoom:15.25, interactive:false, attributionControl:false, fadeDuration:0,
          style: {
            version: 8,
            sources: {streets: source},
            layers: [{id:'streets', type:'line', source:'streets', 'source-layer':'transportation'}],
          },
        });
      } else {
        tileMap.jumpTo({center});
      }

      await waitForTripMapTiles(tileMap);
      if (!isCurrent()) return;
      paths[index] = routeWalkingSegment(segment, walkingStreetGraph(tileMap, segment));
    }
  } finally {
    tileMap?.remove();
    container.remove();
  }
}

export async function calculateWalkingPaths(map, segments, isCurrent) {
  await waitForTripMapTiles(map);
  if (!isCurrent()) return [];
  const paths = segments.map(segment => routeWalkingSegment(segment, walkingStreetGraph(map, segment)));
  if (paths.includes(null)) {
    await fillMissingWalkingPaths(map, segments, paths, isCurrent).catch(() => {});
  }
  return paths;
}