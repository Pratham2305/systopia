export {
  SceneBuilder,
  StepBuilder,
  scene,
  VariantBuilder,
} from './scene/builder.ts';
export {
  type ActivePacket,
  computeSceneRenderState,
  resolveSceneVariant,
  type SceneRenderState,
  SceneShareSchema,
} from './scene/reducer.ts';
export type {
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
} from './scene/types.ts';
export { createVirtualClock, type VirtualClock } from './sim/clock.ts';
export { EventQueue } from './sim/event-queue.ts';
export { type MetricBucket, type MetricsSnapshot, MetricsTracker } from './sim/metrics.ts';
export {
  CACHE_STRATEGIES,
  type CacheEntry,
  type CachePacket,
  type CacheParams,
  CacheShareSchema,
  CacheSim,
  type CacheSnapshot,
  type CacheStrategy,
} from './sim/models/cache.ts';
export {
  LB_ALGORITHMS,
  type LbAlgorithm,
  type LbPacket,
  type LoadBalancerParams,
  LoadBalancerShareSchema,
  LoadBalancerSim,
  type LoadBalancerSnapshot,
  type ServerConfig,
  type ServerSnapshot,
} from './sim/models/load-balancer.ts';
export {
  RATE_LIMITER_ALGORITHMS,
  type RateLimitEventTick,
  type RateLimiterAlgorithm,
  type RateLimiterParams,
  RateLimiterShareSchema,
  RateLimiterSim,
  type RateLimiterSnapshot,
} from './sim/models/rate-limiter.ts';
export {
  createRng,
  nextInt,
  nextRange,
  type RngFn,
  sampleExponential,
} from './sim/rng.ts';
export { decodeShareState, encodeShareState } from './sim/share.ts';
export { type RecordedTrace, recordTrace, type TraceFrame } from './trace/types.ts';
