import type {
  Action,
  EdgeDef,
  HighlightStyle,
  NodeDef,
  NodeStateValue,
  NodeType,
  PacketKind,
  Scene,
  SceneVariant,
  Step,
} from './types.ts';

export class StepBuilder {
  private readonly actions: Action[] = [];

  send(
    edge: string,
    label?: string,
    opts?: { kind?: PacketKind; durationMs?: number; reverse?: boolean },
  ): this {
    this.actions.push({
      t: 'send',
      edge,
      label,
      kind: opts?.kind ?? 'request',
      durationMs: opts?.durationMs,
      reverse: opts?.reverse,
    });
    return this;
  }

  state(node: string, state: NodeStateValue): this {
    this.actions.push({ t: 'state', node, state });
    return this;
  }

  badge(node: string, text: string): this {
    this.actions.push({ t: 'badge', node, text });
    return this;
  }

  highlight(ids: string[], style: HighlightStyle = 'focus'): this {
    this.actions.push({ t: 'highlight', ids, style });
    return this;
  }

  data(node: string, set: Record<string, unknown>): this {
    this.actions.push({ t: 'data', node, set });
    return this;
  }

  callout(at: string, text: string): this {
    this.actions.push({ t: 'callout', at, text });
    return this;
  }

  metric(key: string, value: number): this {
    this.actions.push({ t: 'metric', key, value });
    return this;
  }

  build(): Action[] {
    return [...this.actions];
  }
}

export class SceneBuilder {
  private readonly _id: string;
  private _title: string;
  private _viewBox: [number, number] = [640, 280];
  private readonly _nodes: NodeDef[] = [];
  private readonly _edges: EdgeDef[] = [];
  private readonly _steps: Step[] = [];
  private readonly _variants: Record<string, SceneVariant> = {};
  private _simplifies?: string;

  constructor(id: string, title = id) {
    this._id = id;
    this._title = title;
  }

  title(title: string): this {
    this._title = title;
    return this;
  }

  viewBox(width: number, height: number): this {
    this._viewBox = [width, height];
    return this;
  }

  simplifies(note: string): this {
    this._simplifies = note;
    return this;
  }

  node(
    id: string,
    type: NodeType,
    label: string,
    x: number,
    y: number,
    opts?: { w?: number; h?: number; badge?: string; meta?: Record<string, unknown> },
  ): this {
    this._nodes.push({ id, type, label, x, y, ...opts });
    return this;
  }

  edge(
    from: string,
    to: string,
    opts?: {
      id?: string;
      label?: string;
      style?: 'solid' | 'dashed' | 'dotted';
      path?: 'straight' | 'curve' | 'orthogonal';
    },
  ): this {
    const id = opts?.id ?? `${from}→${to}`;
    this._edges.push({ id, from, to, label: opts?.label, style: opts?.style, path: opts?.path });
    return this;
  }

  step(
    title: string,
    narration: string,
    configure: (s: StepBuilder) => void,
    durationMs = 1100,
  ): this {
    const sb = new StepBuilder();
    configure(sb);
    this._steps.push({
      id: `step-${this._steps.length + 1}`,
      title,
      narration,
      actions: sb.build(),
      durationMs,
    });
    return this;
  }

  variant(key: string, label: string, configure: (vb: VariantBuilder) => void): this {
    const vb = new VariantBuilder();
    configure(vb);
    this._variants[key] = { label, steps: vb.steps };
    return this;
  }

  build(): Scene {
    return {
      id: this._id,
      title: this._title,
      viewBox: this._viewBox,
      nodes: [...this._nodes],
      edges: [...this._edges],
      steps: [...this._steps],
      variants: Object.keys(this._variants).length > 0 ? { ...this._variants } : undefined,
      simplifies: this._simplifies,
    };
  }
}

export class VariantBuilder {
  readonly steps: Step[] = [];

  step(
    title: string,
    narration: string,
    configure: (s: StepBuilder) => void,
    durationMs = 1100,
  ): this {
    const sb = new StepBuilder();
    configure(sb);
    this.steps.push({
      id: `step-${this.steps.length + 1}`,
      title,
      narration,
      actions: sb.build(),
      durationMs,
    });
    return this;
  }
}

export function scene(id: string, title?: string): SceneBuilder {
  return new SceneBuilder(id, title);
}
