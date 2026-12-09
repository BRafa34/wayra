export const demoMaxWalk = 600;
export const demoWalkSpeed = 75;
const rideSpeed = 250;
const maxTransferWalk = 180;

/** @typedef {[number, number]} Point */
/** @typedef {{rutaId?:string,id?:string,recorridoId?:string,codigo:string,coordenadas:Point[],paradas:[number,string][],demostracion:boolean,destino?:string,sentido?:string,color?:string | null}} Route */
/** @typedef {Route & {recorridos?:Route[]}} CatalogRoute */
/** @typedef {{index:number,name:string,point:Point}} Stop */
/** @typedef {{route:Route,stops:Stop[],meters:number[],circular:boolean}} Trace */
/** @typedef {{trace:Trace,board:Stop,alight:Stop,distance:number}} Ride */

export const tripPriorities = [
  { id: 'time', label: 'Menor tiempo' },
  { id: 'walk', label: 'Menos caminata' },
  { id: 'direct', label: 'Sin transbordo' },
  { id: 'near', label: 'Más cercano' },
];

/** @param {Iterable<CatalogRoute>} routes */
export function catalogTraces(routes) {
  return Array.from(routes).flatMap(route => route.recorridos?.length
    ? route.recorridos.map(trace => ({ ...route, ...trace, rutaId: route.id }))
    : [{ ...route, rutaId: route.id }]);
}

/** @param {Point} from @param {Point} to */
export function distanceMeters([fromLng, fromLat], [toLng, toLat]) {
  const radians = Math.PI / 180;
  const lat = (toLat - fromLat) * radians;
  const lng = (toLng - fromLng) * radians;
  const square = Math.sin(lat / 2) ** 2
    + Math.cos(fromLat * radians) * Math.cos(toLat * radians) * Math.sin(lng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(Math.min(1, square)));
}

/** @param {Route} route @returns {Trace} */
function prepareTrace(route) {
  const points = route.coordenadas;
  const first = points[0];
  const last = points.at(-1);
  const circular = points.length > 2 && first[0] === last?.[0] && first[1] === last?.[1];
  const meters = [0];
  for (let index = 1; index < points.length; index++) {
    meters[index] = meters[index - 1] + distanceMeters(points[index - 1], points[index]);
  }
  const stops = route.paradas.flatMap(([index, name]) => points[index] ? [{ index, name, point: points[index] }] : []);
  return { route, stops, meters, circular };
}

/** @param {Trace} trace @param {Stop} board @param {Stop} alight */
function rideDistance(trace, board, alight) {
  if (alight.index < board.index && !trace.circular) return 0;
  return trace.meters[alight.index] - trace.meters[board.index]
    + (alight.index < board.index ? trace.meters[trace.meters.length - 1] : 0);
}

/** @param {Ride[]} rides @param {Point} origin @param {Point} destination */
function describePlan(rides, origin, destination) {
  const first = rides[0];
  const last = rides[rides.length - 1];
  /** @type {[Point, Point][]} */
  const walk = [[origin, first.board.point]];
  for (let i = 1; i < rides.length; i++) walk.push([rides[i - 1].alight.point, rides[i].board.point]);
  walk.push([last.alight.point, destination]);
  const walkMeters = walk.reduce((sum, [from, to]) => sum + distanceMeters(from, to), 0);
  const rideMinutes = Math.ceil(rides.reduce((sum, ride) => sum + ride.distance / rideSpeed, 0));
  const lines = rides.map(({ trace, board, alight }) => {
    const { route } = trace;
    const points = route.coordenadas;
    return {
      rutaId: route.rutaId,
      recorridoId: route.recorridoId,
      codigo: route.codigo,
      color: route.color,
      sentido: trace.circular ? 'Recorrido circular' : 'Sentido hacia ' + (route.destino || trace.stops.at(-1)?.name),
      coordinates: points,
      board, alight,
      path: alight.index < board.index
        ? points.slice(board.index).concat(points.slice(1, alight.index + 1))
        : points.slice(board.index, alight.index + 1),
    };
  });
  const demo = rides.some(({ trace }) => trace.route.demostracion);
  const totalMinutes = rideMinutes + Math.ceil(walkMeters / demoWalkSpeed);
  return {
    id: lines.map(line => [line.rutaId, line.recorridoId, line.codigo, line.board.index, line.alight.index].join(':')).join('/'),
    lines,
    transfers: rides.length - 1,
    walkMeters,
    nearbyMeters: distanceMeters(origin, first.board.point),
    totalMinutes,
    segments: { walk, transit: lines[0].path, transitLines: lines.map(line => line.path) },
    rideMinutes,
    duration: '≈ ' + totalMinutes + ' min',
    walk: 'Hasta la parada' + (demo ? ' de prueba ' : ' ') + first.board.name,
    walkDetail: 'Buscando un camino por las calles…',
    line: lines.map(line => 'Línea ' + line.codigo + ' · Baja en ' + line.alight.name).join(' → '),
    lineDetail: lines.map(line => line.sentido).join(' · ') + ' · ' + rideMinutes + ' min en vehículo aprox.',
    finalStep: 'Desde ' + last.alight.name + ' hasta tu destino',
    final: 'Buscando un camino por las calles…',
    note: (demo ? 'Recorrido y paradas de demostración. ' : '') + 'La duración es aproximada y excluye la espera.',
  };
}

/** @typedef {ReturnType<typeof describePlan>} TripPlan */

/** @param {TripPlan[]} plans @param {string} [priority] */
export function sortTripPlans(plans, priority = 'time') {
  return [...plans].sort((a,b) => {
    const rank = priority === 'walk' ? a.walkMeters - b.walkMeters
      : priority === 'direct' ? a.transfers - b.transfers
        : priority === 'near' ? a.nearbyMeters - b.nearbyMeters : 0;
    return rank || a.totalMinutes - b.totalMinutes || a.transfers - b.transfers || a.walkMeters - b.walkMeters;
  });
}

/** @param {Iterable<CatalogRoute>} routes @param {Point} origin @param {Point} destination @param {{transfers?:boolean}} [options] */
export function mappedTripPlans(routes, origin, destination, {transfers = true} = {}) {
  const maxDistance = distanceMeters(origin, destination);
  const candidates = catalogTraces(routes).filter(route => route.coordenadas.length > 1 && route.paradas.length > 1)
    .map(prepareTrace).map(trace => ({
      trace,
      boards: trace.stops.filter(stop => distanceMeters(origin, stop.point) <= demoMaxWalk),
      exits: trace.stops.filter(stop => distanceMeters(destination, stop.point) <= demoMaxWalk),
    }));
  /** @type {TripPlan[]} */
  const plans = [];
  for (const { trace, boards, exits } of candidates) {
    const direct = [];
    for (const board of boards) {
      for (const alight of exits) {
        const distance = rideDistance(trace, board, alight);
        if (distance > 0 && distanceMeters(origin, board.point) + distanceMeters(alight.point, destination) < maxDistance) {
          direct.push(describePlan([{trace, board, alight, distance}], origin, destination));
        }
      }
    }
    for (const priority of tripPriorities) {
      const best = sortTripPlans(direct, priority.id)[0];
      if (best && !plans.some(item => item.id === best.id)) plans.push(best);
    }
  }
  if (transfers) {
    const arrivals = candidates.filter(item => item.exits.length);
    for (const { trace: first, boards } of candidates.filter(item => item.boards.length)) {
      for (const { trace: second, exits } of arrivals) {
        if (first.route.codigo === second.route.codigo) continue;
        let best = null;
        let bestScore = Infinity;
        for (const alight of first.stops) {
          for (const nextBoard of second.stops) {
            const transfer = distanceMeters(alight.point, nextBoard.point);
            if (transfer > maxTransferWalk) continue;
            for (const board of boards) {
              const firstDistance = rideDistance(first, board, alight);
              if (firstDistance <= 0) continue;
              for (const last of exits) {
                const secondDistance = rideDistance(second, nextBoard, last);
                const totalWalk = distanceMeters(origin, board.point) + transfer + distanceMeters(last.point, destination);
                const score = totalWalk / demoWalkSpeed + (firstDistance + secondDistance) / rideSpeed;
                if (secondDistance > 0 && totalWalk < maxDistance && score < bestScore) {
                  best = describePlan([
                    { trace:first, board, alight, distance:firstDistance },
                    { trace:second, board:nextBoard, alight:last, distance:secondDistance },
                  ], origin, destination);
                  bestScore = score;
                }
              }
            }
          }
        }
        if (best) plans.push(best);
      }
    }
  }
  return sortTripPlans(plans);
}

/** @param {Iterable<CatalogRoute>} routes @param {Point} origin @param {Point} destination */
export function mappedTripPlan(routes, origin, destination) {
  return mappedTripPlans(routes, origin, destination, {transfers: false})[0] ?? null;
}

/** @typedef {{latitud:number,longitud:number,observadoEn:string}} VehiclePosition */

/** @param {TripPlan['lines'][number]} line @param {VehiclePosition & {anterior?:VehiclePosition | null}} vehicle */
export function arrivalMinutes(line, vehicle) {
  if (!vehicle.anterior) return null;
  const points = line.coordinates;
  const seconds = (Date.parse(vehicle.observadoEn) - Date.parse(vehicle.anterior.observadoEn)) / 1000;
  if (!Number.isFinite(seconds) || seconds < 5 || seconds > 60) return null;
  const meters = [0];
  for (let i = 1; i < points.length; i++) meters[i] = meters[i - 1] + distanceMeters(points[i - 1], points[i]);

  /** @param {VehiclePosition} sample */
  function progression(sample) {
    /** @type {Point} */
    const position = [sample.longitud, sample.latitud];
    let best = null;
    let ambiguous = false;
    const factor = Math.cos(sample.latitud * Math.PI / 180);
    for (let i = 1; i < points.length; i++) {
      const [lng, lat] = points[i - 1];
      const [endLng, endLat] = points[i];
      const dx = (endLng - lng) * factor;
      const dy = endLat - lat;
      const length = dx * dx + dy * dy;
      if (!length) continue;
      const offset = Math.max(0, Math.min(1, (((position[0] - lng) * factor) * dx + (position[1] - lat) * dy) / length));
      const distance = distanceMeters(position, [lng + (endLng - lng) * offset, lat + dy * offset]);
      const along = meters[i - 1] + (meters[i] - meters[i - 1]) * offset;
      if (best && Math.abs(best.distance - distance) < 18 && Math.abs(best.along - along) > 120) ambiguous = true;
      if (!best || distance < best.distance) best = { distance, along };
    }
    return !ambiguous && best && best.distance < 120 ? best.along : null;
  }

  const current = progression(vehicle);
  const previous = progression(vehicle.anterior);
  if (current === null || previous === null) return null;
  const speed = (current - previous) / seconds;
  const remaining = meters[line.board.index] - current;
  return speed >= 1 && speed <= 20 && remaining >= 0 ? Math.ceil(remaining / speed / 60) : null;
}

/** @param {TripPlan} plan @param {({meters:number} | null)[]} walks */
export function withWalkingResults(plan, walks) {
  const firstWalk = walks[0];
  const lastWalk = walks.at(-1);
  /** @param {{meters:number} | null | undefined} walk */
  const walkDetail = walk => {
    if (!walk) return 'Trazado a pie no disponible en este mapa.';
    if (walk.meters < 1) return 'En la parada · 0 m';
    return Math.ceil(walk.meters / demoWalkSpeed) + ' min aprox. · ' + Math.round(walk.meters) + ' m por calles';
  };
  const legs = walks.filter(walk => walk !== null);
  const full = walks.length === plan.segments.walk.length && walks.length === legs.length;
  const total = legs.reduce((sum, walk) => sum + Math.ceil(walk.meters / demoWalkSpeed), plan.rideMinutes);
  return {
    ...plan,
    duration: full ? '≈ ' + total + ' min' : '≈ ' + plan.rideMinutes + ' min en vehículo',
    walkDetail: walkDetail(firstWalk),
    final: walkDetail(lastWalk),
  };
}
