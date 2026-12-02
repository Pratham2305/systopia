export const ALL_WORLD_DISTRICT_IDS = [
  'foundations',
  'gateway',
  'speed',
  'data',
  'messaging',
  'consensus',
  'resilience',
  'microservices',
  'observatory',
  'security',
  'cloud',
  'future',
  'algorithms',
  'colosseum',
  'chaos',
  'library',
] as const;

export type WorldDistrictId = (typeof ALL_WORLD_DISTRICT_IDS)[number];

export type TopicTier = 'A' | 'B' | 'C';

export type TopicStatus = 'draft' | 'review' | 'published';

export type BuildingStatus = TopicStatus | 'planned';

export type BuildingProgressState = 'placeholder' | 'unseen' | 'visited' | 'learned';

export type TileKind = 0 | 1 | 2 | 3 | 4 | 5;
// 0 = water / moat, 1 = district ground, 2 = road, 3 = gate plaza, 4 = bridge, 5 = border wall

export interface WorldDistrictDef {
  id: WorldDistrictId;
  name: string;
  shortName: string;
  metaphor: string;
  accentHex: string;
  accentVar: string;
  gridCol: number;
  gridRow: number;
  fullyBuilt: boolean;
  islandWithMoat?: boolean;
}

export interface WorldDistrictLayout extends WorldDistrictDef {
  bounds: { x: number; y: number; w: number; h: number };
  gate: { x: number; y: number };
}

export interface PlannedTopicDef {
  id: string;
  title: string;
  district: WorldDistrictId;
  landmark: string;
  tier: TopicTier;
  tldr?: string;
  anchor?: string;
}

export interface AuthoredTopicWorldInput {
  id: string;
  title: string;
  tldr: string;
  district: WorldDistrictId;
  difficulty: 1 | 2 | 3;
  tier: TopicTier;
  landmark: string;
  anchor?: string;
  pos?: [number, number];
  href: string;
  status: TopicStatus;
}

export interface WorldTopicEntry {
  id: string;
  title: string;
  tldr: string;
  district: WorldDistrictId;
  difficulty: 1 | 2 | 3;
  tier: TopicTier;
  landmark: string;
  anchor?: string;
  pos?: [number, number];
  href: string | null;
  status: BuildingStatus;
  placeholder: boolean;
  enterable: boolean;
}

export interface PlacedBuilding {
  id: string;
  title: string;
  tldr: string;
  district: WorldDistrictId;
  districtName: string;
  difficulty: 1 | 2 | 3;
  tier: TopicTier;
  landmark: string;
  href: string | null;
  status: BuildingStatus;
  placeholder: boolean;
  enterable: boolean;
  rect: { x: number; y: number; w: number; h: number };
  door: { x: number; y: number };
  anchor?: string;
}

export type DecorKind = 'tree' | 'lamp' | 'flower' | 'bench' | 'rock' | 'buoy' | 'signpost';

export interface DecorItem {
  id: string;
  kind: DecorKind;
  x: number;
  y: number;
  district: WorldDistrictId;
  solid: boolean;
}

export interface WorldLayout {
  schema: 1;
  seed: number;
  tileSize: number;
  width: number;
  height: number;
  spawn: { x: number; y: number };
  districts: WorldDistrictLayout[];
  buildings: PlacedBuilding[];
  decor: DecorItem[];
  tiles: number[];
  collision: number[];
}

export interface WorldPersistenceState {
  schema: 1;
  x: number;
  y: number;
  zoom: number;
  toured: boolean;
}

export type WorldTheme = 'light' | 'dark';

export interface WorldController {
  destroy: () => void;
  teleportToTopic: (topicId: string) => boolean;
  teleportToDistrict: (districtId: WorldDistrictId) => boolean;
  setTheme: (theme: WorldTheme) => void;
  setReducedMotion: (reduced: boolean) => void;
  setLiteMode: (lite: boolean) => void;
  setProgressMap: (map: Record<string, BuildingProgressState>) => void;
  setZoom: (zoom: number) => void;
  stepMove: (dx: -1 | 0 | 1, dy: -1 | 0 | 1) => void;
  enterNearbyBuilding: () => boolean;
  getState: () => {
    ready: boolean;
    renderer: 'webgl' | 'canvas';
    playerTile: { x: number; y: number };
    zoom: number;
    nearbyTopicId: string | null;
  };
}
