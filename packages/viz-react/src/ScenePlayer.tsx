import {
  DiagramCanvas,
  DiagramEdge,
  DiagramNode,
  PacketMarker,
  sampleEdgePoint,
} from '@systopia/viz-components';
import {
  computeSceneRenderState,
  decodeShareState,
  type Scene,
  SceneShareSchema,
} from '@systopia/viz-core';
import { useEffect, useId, useMemo, useState } from 'react';
import { useHydrated } from './hooks/useHydrated.ts';
import { usePrefersReducedMotion } from './hooks/usePrefersReducedMotion.ts';
import { useVirtualRaf } from './hooks/useVirtualRaf.ts';
import { persistAndCopyShareState } from './utils/shareUrl.ts';
import { type SimSpeed, VizPlayerShell } from './VizPlayerShell.tsx';

export interface ScenePlayerProps {
  scene: Scene;
  defaultVariant?: string;
}

export function ScenePlayer({ scene, defaultVariant }: ScenePlayerProps) {
  const hydrated = useHydrated();
  const reducedMotion = usePrefersReducedMotion();
  const scrubId = useId();
  const variantKeys = useMemo(
    () => (scene.variants ? Object.keys(scene.variants) : []),
    [scene.variants],
  );
  const initialVariant = defaultVariant ?? variantKeys[0];

  const [variantKey, setVariantKey] = useState<string | undefined>(initialVariant);
  const [stepIndex, setStepIndex] = useState(0);
  const [stepProgress, setStepProgress] = useState(0.65);
  const [running, setRunning] = useState(false);
  const [speed, setSpeed] = useState<SimSpeed>(1);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.location.hash) return;
    const parsed = decodeShareState(window.location.hash, SceneShareSchema, { step: 0 });
    if (parsed.sceneId && parsed.sceneId !== scene.id) return;
    if (parsed.variant && scene.variants?.[parsed.variant]) {
      setVariantKey(parsed.variant);
    }
    setStepIndex(parsed.step);
  }, [scene.id, scene.variants]);

  const effectiveProgress = reducedMotion ? 1 : stepProgress;

  const renderState = useMemo(
    () => computeSceneRenderState(scene, variantKey, stepIndex, effectiveProgress),
    [scene, variantKey, stepIndex, effectiveProgress],
  );

  const totalSteps = renderState.steps.length;
  const clampedStep = Math.max(0, renderState.stepIndex);

  useVirtualRaf({
    running,
    speed,
    reducedMotion,
    onTick: (dt) => {
      if (totalSteps === 0) return;
      const stepDur = renderState.currentStep?.durationMs ?? 1100;
      const deltaProgress = dt / Math.max(200, stepDur);

      setStepProgress((prev) => {
        const next = prev + deltaProgress;
        if (next < 1) return next;

        setStepIndex((currIdx) => {
          if (currIdx < totalSteps - 1) {
            return currIdx + 1;
          }
          setRunning(false);
          return currIdx;
        });
        return reducedMotion ? 1 : 0;
      });
    },
  });

  const nodeMap = useMemo(() => {
    return new Map(renderState.nodes.map((n) => [n.id, n]));
  }, [renderState.nodes]);

  const edgeMap = useMemo(() => {
    return new Map(renderState.edges.map((e) => [e.id, e]));
  }, [renderState.edges]);

  function handleSelectVariant(key: string) {
    setRunning(false);
    setVariantKey(key);
    setStepIndex(0);
    setStepProgress(reducedMotion ? 1 : 0.65);
  }

  function handleStepForward() {
    setRunning(false);
    if (clampedStep < totalSteps - 1) {
      setStepIndex(clampedStep + 1);
      setStepProgress(reducedMotion ? 1 : 0.65);
    }
  }

  function handleStepBack() {
    setRunning(false);
    if (clampedStep > 0) {
      setStepIndex(clampedStep - 1);
      setStepProgress(reducedMotion ? 1 : 0.65);
    }
  }

  function handleReset() {
    setRunning(false);
    setStepIndex(0);
    setStepProgress(reducedMotion ? 1 : 0.65);
  }

  function handleToggleRunning() {
    if (!running && clampedStep >= totalSteps - 1) {
      setStepIndex(0);
      setStepProgress(0);
    }
    setRunning((r) => !r);
  }

  const currentStep = renderState.currentStep;
  const narration = currentStep
    ? `Step ${clampedStep + 1} of ${totalSteps} — ${currentStep.title}: ${currentStep.narration}`
    : 'No steps defined.';

  const headerActions =
    variantKeys.length > 0 ? (
      <fieldset className="m-0 flex flex-wrap gap-1.5 border-0 p-0">
        <legend className="sr-only">Scenario variants</legend>
        {variantKeys.map((key) => {
          const variant = scene.variants?.[key];
          if (!variant) return null;
          const active = variantKey === key;
          return (
            <button
              key={key}
              type="button"
              disabled={!hydrated}
              aria-pressed={active}
              onClick={() => handleSelectVariant(key)}
              className={`min-h-11 rounded-md border px-3 py-1.5 font-display text-xs font-semibold disabled:cursor-wait disabled:opacity-60 ${
                active
                  ? 'border-[var(--blueprint)] bg-[var(--blueprint)] text-[var(--blueprint-ink)]'
                  : 'border-[var(--border-strong)] bg-[var(--paper)] text-[var(--ink)] hover:border-[var(--blueprint)]'
              }`}
            >
              {variant.label}
            </button>
          );
        })}
      </fieldset>
    ) : undefined;

  const controls = (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <label
        htmlFor={scrubId}
        className="font-mono-code text-xs font-semibold text-[var(--ink-muted)]"
      >
        Timeline step ({clampedStep + 1} / {Math.max(1, totalSteps)})
      </label>
      <input
        id={scrubId}
        type="range"
        disabled={!hydrated}
        min={0}
        max={Math.max(0, totalSteps - 1)}
        value={clampedStep}
        onChange={(e) => {
          setRunning(false);
          setStepIndex(Number(e.target.value));
          setStepProgress(reducedMotion ? 1 : 0.65);
        }}
        className="min-h-11 w-full max-w-md accent-[var(--blueprint)] disabled:cursor-wait disabled:opacity-60"
      />
    </div>
  );

  const metricEntries = Object.entries(renderState.metrics);
  const metrics =
    metricEntries.length > 0 ? (
      <div className="flex flex-wrap gap-2">
        {metricEntries.map(([key, value]) => (
          <div
            key={key}
            className="rounded-md border border-[var(--border)] bg-[var(--paper)] px-3 py-1.5 font-mono-code text-xs"
          >
            <span className="text-[var(--ink-muted)]">{key}: </span>
            <span className="font-bold text-[var(--ink)]">{value}</span>
          </div>
        ))}
      </div>
    ) : undefined;

  return (
    <VizPlayerShell
      title={scene.title}
      subtitle="Step through request flow and state transitions"
      tierLabel="Interactive Scene (Tier B)"
      hydrated={hydrated}
      running={running}
      onToggleRunning={handleToggleRunning}
      onStepForward={handleStepForward}
      onStepBack={handleStepBack}
      canStepBack={clampedStep > 0}
      canStepForward={clampedStep < totalSteps - 1}
      speed={speed}
      onChangeSpeed={setSpeed}
      onReset={handleReset}
      onShare={() =>
        persistAndCopyShareState({
          sceneId: scene.id,
          variant: variantKey,
          step: clampedStep,
        })
      }
      narration={narration}
      reducedMotion={reducedMotion}
      simplifies={scene.simplifies}
      transcriptTitle="Scene step-by-step transcript"
      transcriptEntries={renderState.steps.map((s, idx) => ({
        id: s.id,
        label: `Step ${idx + 1} (${s.title})`,
        detail: s.narration,
      }))}
      headerActions={headerActions}
      controls={controls}
      metrics={metrics}
    >
      <DiagramCanvas
        width={scene.viewBox[0]}
        height={scene.viewBox[1]}
        label={`${scene.title} schematic diagram`}
      >
        {/* Edges */}
        {renderState.edges.map((edge) => {
          const from = nodeMap.get(edge.from);
          const to = nodeMap.get(edge.to);
          if (!from || !to) return null;
          return (
            <DiagramEdge
              key={edge.id}
              edge={edge}
              from={from}
              to={to}
              highlight={renderState.highlights[edge.id]}
            />
          );
        })}

        {/* Nodes */}
        {renderState.nodes.map((node) => (
          <DiagramNode
            key={node.id}
            node={node}
            state={renderState.nodeStates[node.id]}
            badge={renderState.nodeBadges[node.id]}
            highlight={renderState.highlights[node.id]}
            data={renderState.nodeData[node.id]}
          />
        ))}

        {/* Packets */}
        {renderState.activePackets.map((pkt) => {
          const edge = edgeMap.get(pkt.edgeId);
          if (!edge) return null;
          const from = nodeMap.get(edge.from);
          const to = nodeMap.get(edge.to);
          if (!from || !to) return null;
          const progress = reducedMotion ? 0.52 : pkt.progress;
          const pos = sampleEdgePoint(from, to, edge, progress, pkt.reverse);
          return (
            <PacketMarker
              key={`${pkt.edgeId}-${pkt.label ?? ''}-${pkt.kind}-${pkt.reverse ? 'rev' : 'fwd'}`}
              x={pos.x}
              y={pos.y}
              label={pkt.label}
              kind={pkt.kind}
              reducedMotion={reducedMotion}
            />
          );
        })}

        {/* Callouts */}
        {renderState.callouts.map((c, idx) => {
          const target = nodeMap.get(c.at);
          if (!target) return null;
          const w = Math.min(230, Math.max(110, c.text.length * 6.4 + 16));
          const x = Math.max(8, Math.min(scene.viewBox[0] - w - 8, target.x - w / 2));
          const y = Math.max(8, target.y - (target.h ?? 64) / 2 - 36 - idx * 24);
          return (
            <g key={`${c.at}-${c.text}`}>
              <rect
                x={x}
                y={y}
                width={w}
                height={22}
                rx={6}
                fill="var(--paper-elevated)"
                stroke="var(--blueprint)"
                strokeWidth="1.5"
              />
              <text
                x={x + w / 2}
                y={y + 14.5}
                textAnchor="middle"
                fill="var(--ink)"
                fontFamily="var(--font-mono)"
                fontSize="10"
                fontWeight="700"
              >
                {c.text}
              </text>
            </g>
          );
        })}
      </DiagramCanvas>
    </VizPlayerShell>
  );
}
