export type NodeType =
  | 'client'
  | 'dns'
  | 'cdn'
  | 'lb'
  | 'gateway'
  | 'server'
  | 'service'
  | 'cache'
  | 'db'
  | 'dbReplica'
  | 'queue'
  | 'topic'
  | 'worker'
  | 'storage'
  | 'search'
  | 'auth'
  | 'lock'
  | 'breaker'
  | 'limiter'
  | 'pod'
  | 'node'
  | 'custom';

export interface NodeDef {
  id: string;
  type: NodeType;
  label: string;
  x: number;
  y: number;
  w?: number;
  h?: number;
  badge?: string;
  meta?: Record<string, unknown>;
}

export interface EdgeDef {
  id: string;
  from: string;
  to: string;
  label?: string;
  style?: 'solid' | 'dashed' | 'dotted';
  path?: 'straight' | 'curve' | 'orthogonal';
}

export type PacketKind = 'request' | 'response' | 'event' | 'error' | 'heartbeat' | 'data';

export type NodeStateValue =
  | 'idle'
  | 'busy'
  | 'down'
  | 'degraded'
  | 'leader'
  | 'follower'
  | 'candidate'
  | 'open'
  | 'half-open'
  | 'closed'
  | string;

export type HighlightStyle = 'focus' | 'warn' | 'fail' | 'ok';

export type Action =
  | {
      t: 'send';
      edge: string;
      label?: string;
      kind?: PacketKind;
      durationMs?: number;
      reverse?: boolean;
    }
  | { t: 'state'; node: string; state: NodeStateValue }
  | { t: 'badge'; node: string; text: string }
  | { t: 'highlight'; ids: string[]; style?: HighlightStyle }
  | { t: 'data'; node: string; set: Record<string, unknown> }
  | { t: 'callout'; at: string; text: string }
  | { t: 'metric'; key: string; value: number };

export interface Step {
  id: string;
  title: string;
  narration: string;
  actions: Action[];
  durationMs: number;
}

export interface SceneVariant {
  label: string;
  steps: Step[];
  nodes?: NodeDef[];
  edges?: EdgeDef[];
}

export interface Scene {
  id: string;
  title: string;
  viewBox: [number, number];
  nodes: NodeDef[];
  edges: EdgeDef[];
  steps: Step[];
  variants?: Record<string, SceneVariant>;
  simplifies?: string;
}
