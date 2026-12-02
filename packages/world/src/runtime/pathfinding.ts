import * as EasyStarNamespace from 'easystarjs';
import type { WorldLayout } from '../types.ts';

type EasyStarConstructor = new () => EasyStarNamespace.js;

function resolveEasyStarConstructor(): EasyStarConstructor {
  const ns = EasyStarNamespace as unknown as {
    js?: EasyStarConstructor;
    default?: { js?: EasyStarConstructor };
  };
  const ctor = ns.default?.js ?? ns.js;
  if (!ctor) {
    throw new Error('EasyStar constructor could not be resolved');
  }
  return ctor;
}

export interface GridPoint {
  x: number;
  y: number;
}

export class WorldPathfinder {
  private readonly easystar: EasyStarNamespace.js;
  private activeToken = 0;

  constructor(layout: WorldLayout) {
    const EasyStarCtor = resolveEasyStarConstructor();
    this.easystar = new EasyStarCtor();

    const grid: number[][] = [];
    for (let y = 0; y < layout.height; y++) {
      const start = y * layout.width;
      grid.push(layout.collision.slice(start, start + layout.width));
    }

    this.easystar.setGrid(grid);
    this.easystar.setAcceptableTiles([0]);
    this.easystar.enableSync();
  }

  findPath(start: GridPoint, goal: GridPoint): GridPoint[] {
    this.activeToken++;
    let resolved: GridPoint[] = [];
    this.easystar.findPath(start.x, start.y, goal.x, goal.y, (path) => {
      if (path) {
        resolved = path.map((p) => ({ x: p.x, y: p.y }));
      }
    });
    this.easystar.calculate();
    return resolved;
  }

  cancel(): void {
    this.activeToken++;
  }

  get token(): number {
    return this.activeToken;
  }
}
