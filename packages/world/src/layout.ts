import { createRng, nextInt } from '@systopia/viz-core';
import { WORLD_DISTRICTS } from './districts.ts';
import type {
  DecorItem,
  DecorKind,
  PlacedBuilding,
  TileKind,
  WorldDistrictLayout,
  WorldLayout,
  WorldTopicEntry,
} from './types.ts';

export const WORLD_TILE_SIZE = 32;
export const DISTRICT_COLS = 4;
export const DISTRICT_ROWS = 4;
export const DISTRICT_TILE_W = 22;
export const DISTRICT_TILE_H = 16;
export const AVENUE_WIDTH = 2;
export const WORLD_MARGIN = 2;

export const WORLD_WIDTH =
  WORLD_MARGIN * 2 + DISTRICT_COLS * DISTRICT_TILE_W + (DISTRICT_COLS - 1) * AVENUE_WIDTH; // 98

export const WORLD_HEIGHT =
  WORLD_MARGIN * 2 + DISTRICT_ROWS * DISTRICT_TILE_H + (DISTRICT_ROWS - 1) * AVENUE_WIDTH; // 74

const BUILDING_W = 3;
const BUILDING_H = 2;

export function hashDistrictSeed(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function idx(x: number, y: number): number {
  return y * WORLD_WIDTH + x;
}

function inWorld(x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < WORLD_WIDTH && y < WORLD_HEIGHT;
}

function rectOverlaps(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
  padding = 0,
): boolean {
  return !(
    a.x + a.w + padding <= b.x ||
    b.x + b.w + padding <= a.x ||
    a.y + a.h + padding <= b.y ||
    b.y + b.h + padding <= a.y
  );
}

function findShortestWalkablePath(
  start: { x: number; y: number },
  goal: { x: number; y: number },
  collision: number[],
  bounds?: { x: number; y: number; w: number; h: number },
): Array<{ x: number; y: number }> {
  const minX = bounds ? bounds.x : 0;
  const maxX = bounds ? bounds.x + bounds.w - 1 : WORLD_WIDTH - 1;
  const minY = bounds ? bounds.y : 0;
  const maxY = bounds ? bounds.y + bounds.h - 1 : WORLD_HEIGHT - 1;

  const startKey = idx(start.x, start.y);
  const goalKey = idx(goal.x, goal.y);
  const visited = new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT);
  const parent = new Int32Array(WORLD_WIDTH * WORLD_HEIGHT).fill(-1);
  const queue: number[] = [startKey];
  visited[startKey] = 1;

  const dirs = [
    [0, 1],
    [1, 0],
    [-1, 0],
    [0, -1],
  ] as const;

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++]!;
    if (cur === goalKey) break;
    const cx = cur % WORLD_WIDTH;
    const cy = Math.floor(cur / WORLD_WIDTH);

    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < minX || nx > maxX || ny < minY || ny > maxY) continue;
      const nKey = idx(nx, ny);
      if (visited[nKey] || collision[nKey] === 1) continue;
      visited[nKey] = 1;
      parent[nKey] = cur;
      queue.push(nKey);
    }
  }

  if (!visited[goalKey]) {
    return [];
  }

  const path: Array<{ x: number; y: number }> = [];
  let trace = goalKey;
  while (trace !== -1) {
    path.push({ x: trace % WORLD_WIDTH, y: Math.floor(trace / WORLD_WIDTH) });
    if (trace === startKey) break;
    trace = parent[trace] ?? -1;
  }
  path.reverse();
  return path;
}

function buildDistrictLayouts(): WorldDistrictLayout[] {
  return WORLD_DISTRICTS.map((d) => {
    const x = WORLD_MARGIN + d.gridCol * (DISTRICT_TILE_W + AVENUE_WIDTH);
    const y = WORLD_MARGIN + d.gridRow * (DISTRICT_TILE_H + AVENUE_WIDTH);
    const gate = {
      x: x + Math.floor(DISTRICT_TILE_W / 2),
      y: y + DISTRICT_TILE_H - 1,
    };
    return {
      ...d,
      bounds: { x, y, w: DISTRICT_TILE_W, h: DISTRICT_TILE_H },
      gate,
    };
  });
}

export function generateWorldLayout(topics: readonly WorldTopicEntry[]): WorldLayout {
  const tiles = new Array<number>(WORLD_WIDTH * WORLD_HEIGHT).fill(1 satisfies TileKind);
  const collision = new Array<number>(WORLD_WIDTH * WORLD_HEIGHT).fill(0);

  // Outer world boundary walls (1 tile thick around outer perimeter)
  for (let x = 0; x < WORLD_WIDTH; x++) {
    tiles[idx(x, 0)] = 5;
    collision[idx(x, 0)] = 1;
    tiles[idx(x, WORLD_HEIGHT - 1)] = 5;
    collision[idx(x, WORLD_HEIGHT - 1)] = 1;
  }
  for (let y = 0; y < WORLD_HEIGHT; y++) {
    tiles[idx(0, y)] = 5;
    collision[idx(0, y)] = 1;
    tiles[idx(WORLD_WIDTH - 1, y)] = 5;
    collision[idx(WORLD_WIDTH - 1, y)] = 1;
  }

  const districts = buildDistrictLayouts();

  // Horizontal & vertical avenues around and between every district
  const horizAvenueRows: number[] = [WORLD_MARGIN - 1, WORLD_HEIGHT - WORLD_MARGIN];
  for (let r = 0; r < DISTRICT_ROWS - 1; r++) {
    const rowEnd = WORLD_MARGIN + (r + 1) * DISTRICT_TILE_H + r * AVENUE_WIDTH;
    horizAvenueRows.push(rowEnd, rowEnd + 1);
  }
  for (const ay of horizAvenueRows) {
    for (let x = 1; x < WORLD_WIDTH - 1; x++) {
      tiles[idx(x, ay)] = 2;
    }
  }

  const vertAvenueCols: number[] = [WORLD_MARGIN - 1, WORLD_WIDTH - WORLD_MARGIN];
  for (let c = 0; c < DISTRICT_COLS - 1; c++) {
    const colEnd = WORLD_MARGIN + (c + 1) * DISTRICT_TILE_W + c * AVENUE_WIDTH;
    vertAvenueCols.push(colEnd, colEnd + 1);
  }
  for (const ax of vertAvenueCols) {
    for (let y = 1; y < WORLD_HEIGHT - 1; y++) {
      tiles[idx(ax, y)] = 2;
    }
  }

  // Paint island moats and bridges before placing gates/buildings
  for (const d of districts) {
    if (!d.islandWithMoat) continue;
    const { x, y, w, h } = d.bounds;
    for (let mx = x - 1; mx <= x + w; mx++) {
      for (const my of [y - 1, y + h]) {
        if (inWorld(mx, my)) {
          tiles[idx(mx, my)] = 0;
          collision[idx(mx, my)] = 1;
        }
      }
    }
    for (let my = y - 1; my <= y + h; my++) {
      for (const mx of [x - 1, x + w]) {
        if (inWorld(mx, my)) {
          tiles[idx(mx, my)] = 0;
          collision[idx(mx, my)] = 1;
        }
      }
    }
    for (let bx = d.gate.x - 1; bx <= d.gate.x + 1; bx++) {
      const southBridgeY = y + h;
      const northBridgeY = y - 1;
      for (const by of [southBridgeY, northBridgeY]) {
        if (inWorld(bx, by)) {
          tiles[idx(bx, by)] = 4;
          collision[idx(bx, by)] = 0;
        }
      }
    }
  }

  // Gate plazas for all 16 districts
  for (const d of districts) {
    for (let gx = d.gate.x - 1; gx <= d.gate.x + 1; gx++) {
      for (let gy = d.gate.y - 1; gy <= d.gate.y; gy++) {
        if (inWorld(gx, gy)) {
          tiles[idx(gx, gy)] = 3;
          collision[idx(gx, gy)] = 0;
        }
      }
    }
    const outsideY = d.gate.y + 1;
    if (inWorld(d.gate.x, outsideY) && tiles[idx(d.gate.x, outsideY)] !== 4) {
      tiles[idx(d.gate.x, outsideY)] = 2;
      collision[idx(d.gate.x, outsideY)] = 0;
    }
  }

  const buildings: PlacedBuilding[] = [];
  const decor: DecorItem[] = [];

  for (const district of districts) {
    const districtTopics = topics
      .filter((t) => t.district === district.id)
      .sort((a, b) => a.id.localeCompare(b.id));

    const rng = createRng(hashDistrictSeed(`district:${district.id}`));
    const { x: dx, y: dy, w: dw, h: dh } = district.bounds;

    const gateReserve = {
      x: district.gate.x - 2,
      y: district.gate.y - 2,
      w: 5,
      h: 3,
    };

    const candidateSlots: Array<{ x: number; y: number }> = [];
    for (let sy = dy + 2; sy <= dy + dh - BUILDING_H - 3; sy += 4) {
      for (let sx = dx + 2; sx <= dx + dw - BUILDING_W - 2; sx += 4) {
        const rect = { x: sx, y: sy, w: BUILDING_W, h: BUILDING_H };
        const doorRect = { x: sx + 1, y: sy + BUILDING_H, w: 1, h: 1 };
        if (rectOverlaps(rect, gateReserve, 0) || rectOverlaps(doorRect, gateReserve, 0)) {
          continue;
        }
        candidateSlots.push({ x: sx, y: sy });
      }
    }

    const shuffledSlots = [...candidateSlots];
    for (let i = shuffledSlots.length - 1; i > 0; i--) {
      const j = nextInt(rng, 0, i + 1);
      const tmp = shuffledSlots[i]!;
      shuffledSlots[i] = shuffledSlots[j]!;
      shuffledSlots[j] = tmp;
    }

    const districtBuildings: PlacedBuilding[] = [];

    const canPlaceAt = (rx: number, ry: number): boolean => {
      if (
        rx < dx + 1 ||
        ry < dy + 1 ||
        rx + BUILDING_W > dx + dw - 1 ||
        ry + BUILDING_H + 1 > dy + dh - 1
      ) {
        return false;
      }
      const rectWithDoor = { x: rx, y: ry, w: BUILDING_W, h: BUILDING_H + 1 };
      if (rectOverlaps(rectWithDoor, gateReserve, 0)) {
        return false;
      }
      for (const existing of districtBuildings) {
        const existingWithDoor = {
          x: existing.rect.x,
          y: existing.rect.y,
          w: existing.rect.w,
          h: existing.rect.h + 1,
        };
        if (rectOverlaps(rectWithDoor, existingWithDoor, 1)) {
          return false;
        }
      }
      return true;
    };

    const orderedTopics = [
      ...districtTopics.filter((t) => !t.anchor),
      ...districtTopics.filter((t) => Boolean(t.anchor)),
    ];

    for (const topic of orderedTopics) {
      let chosen: { x: number; y: number } | null = null;

      if (topic.pos) {
        const [px, py] = topic.pos;
        const absX = px < 0 ? px : dx + px;
        const absY = py < 0 ? py : dy + py;
        if (canPlaceAt(absX, absY)) {
          chosen = { x: absX, y: absY };
        }
      }

      if (!chosen && topic.anchor) {
        const anchorBldg = districtBuildings.find((b) => b.id === topic.anchor);
        if (anchorBldg) {
          const sortedByAnchor = [...shuffledSlots].sort((a, b) => {
            const da = Math.hypot(a.x - anchorBldg.rect.x, a.y - anchorBldg.rect.y);
            const db = Math.hypot(b.x - anchorBldg.rect.x, b.y - anchorBldg.rect.y);
            return da - db;
          });
          chosen = sortedByAnchor.find((slot) => canPlaceAt(slot.x, slot.y)) ?? null;
        }
      }

      if (!chosen) {
        chosen = shuffledSlots.find((slot) => canPlaceAt(slot.x, slot.y)) ?? null;
      }

      if (!chosen) {
        outer: for (let ry = dy + 1; ry <= dy + dh - BUILDING_H - 3; ry++) {
          for (let rx = dx + 1; rx <= dx + dw - BUILDING_W - 1; rx++) {
            if (canPlaceAt(rx, ry)) {
              chosen = { x: rx, y: ry };
              break outer;
            }
          }
        }
      }

      if (!chosen) {
        throw new Error(`District "${district.id}" ran out of space placing "${topic.id}"`);
      }

      const rect = { x: chosen.x, y: chosen.y, w: BUILDING_W, h: BUILDING_H };
      const door = { x: chosen.x + 1, y: chosen.y + BUILDING_H };

      for (let by = rect.y; by < rect.y + rect.h; by++) {
        for (let bx = rect.x; bx < rect.x + rect.w; bx++) {
          collision[idx(bx, by)] = 1;
        }
      }
      collision[idx(door.x, door.y)] = 0;

      const placed: PlacedBuilding = {
        id: topic.id,
        title: topic.title,
        tldr: topic.tldr,
        district: district.id,
        districtName: district.name,
        difficulty: topic.difficulty,
        tier: topic.tier,
        landmark: topic.landmark,
        href: topic.href,
        status: topic.status,
        placeholder: topic.placeholder,
        enterable: topic.enterable,
        rect,
        door,
        anchor: topic.anchor,
      };
      districtBuildings.push(placed);
      buildings.push(placed);
    }

    for (const b of districtBuildings) {
      const path = findShortestWalkablePath(b.door, district.gate, collision, district.bounds);
      for (const step of path) {
        const k = idx(step.x, step.y);
        if (tiles[k] === 1) {
          tiles[k] = 2;
        }
      }
    }

    const decorRng = createRng(hashDistrictSeed(`decor:${district.id}`));
    const decorPool: DecorKind[] = district.fullyBuilt
      ? district.id === 'gateway'
        ? ['lamp', 'buoy', 'tree', 'bench']
        : district.id === 'speed'
          ? ['flower', 'tree', 'bench', 'lamp']
          : ['tree', 'lamp', 'flower', 'bench']
      : ['rock', 'tree'];

    const targetCount = district.fullyBuilt ? 14 : 4;
    let placedDecor = 0;
    let attempts = 0;

    while (placedDecor < targetCount && attempts < 140) {
      attempts++;
      const rx = nextInt(decorRng, dx + 1, dx + dw - 1);
      const ry = nextInt(decorRng, dy + 1, dy + dh - 1);
      const k = idx(rx, ry);

      if (tiles[k] !== 1 || collision[k] === 1) continue;

      const nearImportant =
        Math.abs(rx - district.gate.x) <= 2 && Math.abs(ry - district.gate.y) <= 2;
      if (nearImportant) continue;

      let nearDoorOrBuilding = false;
      for (const b of districtBuildings) {
        if (
          rectOverlaps(
            { x: rx, y: ry, w: 1, h: 1 },
            { x: b.rect.x, y: b.rect.y, w: b.rect.w, h: b.rect.h + 1 },
            1,
          )
        ) {
          nearDoorOrBuilding = true;
          break;
        }
      }
      if (nearDoorOrBuilding) continue;

      if (decor.some((existing) => existing.x === rx && existing.y === ry)) continue;

      const kind = decorPool[nextInt(decorRng, 0, decorPool.length)]!;
      const solid = kind === 'tree' || kind === 'lamp' || kind === 'bench' || kind === 'rock';

      if (solid) {
        const neighbors = [
          tiles[idx(rx + 1, ry)],
          tiles[idx(rx - 1, ry)],
          tiles[idx(rx, ry + 1)],
          tiles[idx(rx, ry - 1)],
        ];
        if (neighbors.some((t) => t === 2 || t === 3)) continue;
        collision[k] = 1;
      }

      decor.push({
        id: `${district.id}-decor-${placedDecor}`,
        kind,
        x: rx,
        y: ry,
        district: district.id,
        solid,
      });
      placedDecor++;
    }

    const signX = district.gate.x - 2;
    const signY = district.gate.y;
    if (
      tiles[idx(signX, signY)] === 1 &&
      collision[idx(signX, signY)] === 0 &&
      !decor.some((item) => item.x === signX && item.y === signY)
    ) {
      collision[idx(signX, signY)] = 1;
      decor.push({
        id: `${district.id}-signpost`,
        kind: 'signpost',
        x: signX,
        y: signY,
        district: district.id,
        solid: true,
      });
    }
  }

  const foundationsDistrict = districts.find((d) => d.id === 'foundations')!;
  const spawn = {
    x: foundationsDistrict.gate.x,
    y: foundationsDistrict.gate.y - 1,
  };

  return {
    schema: 1,
    seed: hashDistrictSeed('systopia-world-v1'),
    tileSize: WORLD_TILE_SIZE,
    width: WORLD_WIDTH,
    height: WORLD_HEIGHT,
    spawn,
    districts,
    buildings,
    decor,
    tiles,
    collision,
  };
}

export function isDoorReachableFromGate(layout: WorldLayout, building: PlacedBuilding): boolean {
  const district = layout.districts.find((d) => d.id === building.district);
  if (!district) return false;
  const path = findShortestWalkablePath(building.door, district.gate, layout.collision);
  if (path.length === 0) return false;
  return path.every((step) => {
    const t = layout.tiles[idx(step.x, step.y)];
    return t === 2 || t === 3 || t === 4;
  });
}

export function isDistrictGateReachableFromSpawn(
  layout: WorldLayout,
  district: WorldDistrictLayout,
): boolean {
  const path = findShortestWalkablePath(layout.spawn, district.gate, layout.collision);
  return path.length > 0;
}
