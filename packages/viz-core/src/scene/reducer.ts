import { z } from 'zod';
import type {
  EdgeDef,
  HighlightStyle,
  NodeDef,
  NodeStateValue,
  PacketKind,
  Scene,
  Step,
} from './types.ts';

export interface ActivePacket {
  edgeId: string;
  label?: string;
  kind: PacketKind;
  progress: number; // 0..1
  reverse: boolean;
}

export interface SceneRenderState {
  sceneId: string;
  title: string;
  viewBox: [number, number];
  nodes: NodeDef[];
  edges: EdgeDef[];
  steps: Step[];
  stepIndex: number;
  stepProgress: number;
  currentStep: Step | null;
  nodeStates: Record<string, NodeStateValue>;
  nodeBadges: Record<string, string>;
  nodeData: Record<string, Record<string, unknown>>;
  highlights: Record<string, HighlightStyle>;
  callouts: { at: string; text: string }[];
  metrics: Record<string, number>;
  activePackets: ActivePacket[];
}

export function resolveSceneVariant(scene: Scene, variantKey?: string) {
  const variant = variantKey && scene.variants ? scene.variants[variantKey] : undefined;
  return {
    nodes: variant?.nodes ?? scene.nodes,
    edges: variant?.edges ?? scene.edges,
    steps: variant?.steps ?? scene.steps,
  };
}

/**
 * Pure deterministic renderer reducer: render = f(scene, variantKey, stepIndex, stepProgress).
 */
export function computeSceneRenderState(
  scene: Scene,
  variantKey: string | undefined,
  stepIndex: number,
  stepProgress: number,
): SceneRenderState {
  const { nodes, edges, steps } = resolveSceneVariant(scene, variantKey);
  const clampedStep = steps.length === 0 ? -1 : Math.max(0, Math.min(steps.length - 1, stepIndex));
  const clampedProgress = Math.max(0, Math.min(1, stepProgress));

  const nodeStates: Record<string, NodeStateValue> = {};
  const nodeBadges: Record<string, string> = {};
  const nodeData: Record<string, Record<string, unknown>> = {};
  const metrics: Record<string, number> = {};

  for (const n of nodes) {
    nodeStates[n.id] = 'idle';
    if (n.badge) {
      nodeBadges[n.id] = n.badge;
    }
  }

  let highlights: Record<string, HighlightStyle> = {};
  let callouts: { at: string; text: string }[] = [];
  const activePackets: ActivePacket[] = [];

  for (let i = 0; i <= clampedStep; i += 1) {
    const step = steps[i];
    if (!step) continue;

    // Highlights and callouts are scoped to the active step; state/badge/data/metrics accumulate.
    if (i === clampedStep) {
      highlights = {};
      callouts = [];
    }

    for (const action of step.actions) {
      switch (action.t) {
        case 'state':
          nodeStates[action.node] = action.state;
          break;
        case 'badge':
          nodeBadges[action.node] = action.text;
          break;
        case 'data':
          nodeData[action.node] = { ...(nodeData[action.node] ?? {}), ...action.set };
          break;
        case 'metric':
          metrics[action.key] = action.value;
          break;
        case 'highlight':
          if (i === clampedStep) {
            for (const id of action.ids) {
              highlights[id] = action.style ?? 'focus';
            }
          }
          break;
        case 'callout':
          if (i === clampedStep) {
            callouts.push({ at: action.at, text: action.text });
          }
          break;
        case 'send':
          if (i === clampedStep) {
            activePackets.push({
              edgeId: action.edge,
              label: action.label,
              kind: action.kind ?? 'request',
              progress: clampedProgress,
              reverse: Boolean(action.reverse),
            });
          }
          break;
      }
    }
  }

  return {
    sceneId: scene.id,
    title: scene.title,
    viewBox: scene.viewBox,
    nodes,
    edges,
    steps,
    stepIndex: clampedStep,
    stepProgress: clampedProgress,
    currentStep: clampedStep >= 0 ? (steps[clampedStep] ?? null) : null,
    nodeStates,
    nodeBadges,
    nodeData,
    highlights,
    callouts,
    metrics,
    activePackets,
  };
}

export const SceneShareSchema = z.object({
  sceneId: z.string().optional(),
  variant: z.string().optional(),
  step: z.number().int().min(0).max(100).default(0),
});
