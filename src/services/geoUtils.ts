export function haversineKm(
  [lat1, lon1]: [number, number],
  [lat2, lon2]: [number, number]
): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export function pointToSegmentDistanceKm(
  point: [number, number],
  segStart: [number, number],
  segEnd: [number, number]
): number {
  const [px, py] = point;
  const [vx, vy] = segStart;
  const [wx, wy] = segEnd;
  const l2 = (wx - vx) ** 2 + (wy - vy) ** 2;
  if (l2 === 0) return haversineKm(point, segStart);
  let t = ((px - vx) * (wx - vx) + (py - vy) * (wy - vy)) / l2;
  t = Math.max(0, Math.min(1, t));
  const proj: [number, number] = [vx + t * (wx - vx), vy + t * (wy - vy)];
  return haversineKm(point, proj);
}

function segmentsCross(
  a1: [number, number],
  a2: [number, number],
  b1: [number, number],
  b2: [number, number]
): boolean {
  const ccw = (p1: [number, number], p2: [number, number], p3: [number, number]) =>
    (p3[1] - p1[1]) * (p2[0] - p1[0]) > (p2[1] - p1[1]) * (p3[0] - p1[0]);
  return (
    ccw(a1, b1, b2) !== ccw(a2, b1, b2) && ccw(a1, a2, b1) !== ccw(a1, a2, b2)
  );
}

export function routeIntersectsBlockedSegment(
  routeWaypoints: [number, number][],
  blockedCoords: [number, number][],
  thresholdKm = 2.2
): boolean {
  if (routeWaypoints.length < 2 || blockedCoords.length === 0) return false;

  // Check interior core of each blocked corridor segment (or single coordinate)
  const samplePoints: [number, number][] = [];
  if (blockedCoords.length === 1) {
    samplePoints.push(blockedCoords[0]);
  } else {
    for (let j = 0; j < blockedCoords.length - 1; j++) {
      const [latA, lonA] = blockedCoords[j];
      const [latB, lonB] = blockedCoords[j + 1];
      for (const t of [0.35, 0.5, 0.65]) {
        samplePoints.push([latA + (latB - latA) * t, lonA + (lonB - lonA) * t]);
      }
    }
  }

  for (let i = 0; i < routeWaypoints.length - 1; i++) {
    const start = routeWaypoints[i];
    const end = routeWaypoints[i + 1];
    const isFinalLeg = i === routeWaypoints.length - 2;

    // 1. Exact geometric crossing of blocked corridor segment
    for (let j = 0; j < blockedCoords.length - 1; j++) {
      if (segmentsCross(start, end, blockedCoords[j], blockedCoords[j + 1])) {
        return true;
      }
    }

    // 2. Proximity along the route segment (excluding adjacent roadblocks strictly beyond destination)
    const [vx, vy] = start;
    const [wx, wy] = end;
    const l2 = (wx - vx) ** 2 + (wy - vy) ** 2;
    for (const sp of samplePoints) {
      let t = l2 === 0 ? 0 : ((sp[0] - vx) * (wx - vx) + (sp[1] - vy) * (wy - vy)) / l2;
      t = Math.max(0, Math.min(1, t));
      if (isFinalLeg && t > 0.96) continue;
      if (pointToSegmentDistanceKm(sp, start, end) <= thresholdKm) {
        return true;
      }
    }
  }
  return false;
}

export function interpolateWaypoints(
  waypoints: [number, number][],
  progressPercent: number
): [number, number] {
  if (waypoints.length === 0) return [13.0827, 80.2707];
  if (waypoints.length === 1) return waypoints[0];
  const clamped = Math.max(0, Math.min(100, progressPercent)) / 100;
  if (clamped === 0) return waypoints[0];
  if (clamped === 1) return waypoints[waypoints.length - 1];

  const segmentLengths: number[] = [];
  let totalLength = 0;
  for (let i = 0; i < waypoints.length - 1; i++) {
    const len = haversineKm(waypoints[i], waypoints[i + 1]);
    segmentLengths.push(len);
    totalLength += len;
  }
  if (totalLength === 0) return waypoints[0];

  let targetDist = clamped * totalLength;
  for (let i = 0; i < segmentLengths.length; i++) {
    const segLen = segmentLengths[i];
    if (targetDist <= segLen || i === segmentLengths.length - 1) {
      const ratio = segLen === 0 ? 0 : targetDist / segLen;
      const [lat1, lon1] = waypoints[i];
      const [lat2, lon2] = waypoints[i + 1];
      return [
        Number((lat1 + (lat2 - lat1) * ratio).toFixed(5)),
        Number((lon1 + (lon2 - lon1) * ratio).toFixed(5)),
      ];
    }
    targetDist -= segLen;
  }
  return waypoints[waypoints.length - 1];
}
