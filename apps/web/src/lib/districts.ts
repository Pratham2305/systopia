export const DISTRICT_IDS = [
  'foundations',
  'gateway',
  'data',
  'speed',
  'messaging',
  'consensus',
  'resilience',
  'microservices',
  'observatory',
  'security',
  'cloud',
  'future',
] as const;

export type DistrictId = (typeof DISTRICT_IDS)[number];

export interface DistrictMeta {
  id: DistrictId;
  name: string;
  shortName: string;
  accentVar: string;
  metaphor: string;
  description: string;
}

export const DISTRICTS: Record<DistrictId, DistrictMeta> = {
  foundations: {
    id: 'foundations',
    name: 'Foundations Village',
    shortName: 'Foundations',
    accentVar: '--district-foundations',
    metaphor: 'Starter town & estimation square',
    description:
      'Core metrics and mental models: scalability, availability, reliability, estimation, and trade-off thinking.',
  },
  gateway: {
    id: 'gateway',
    name: 'Gateway Harbor',
    shortName: 'Traffic & Gateway',
    accentVar: '--district-harbor',
    metaphor: 'Roundabouts, gates & toll booths',
    description:
      'Edge traffic routing, load balancing, API gateways, rate limiting, CDNs, DNS, and API protocols.',
  },
  data: {
    id: 'data',
    name: 'Data Mountains',
    shortName: 'Data & Storage',
    accentVar: '--district-data',
    metaphor: 'Vaults, winged libraries & catalogs',
    description:
      'Storage engines, indexing, replication, sharding, partitioning, SQL vs NoSQL, search, and object stores.',
  },
  speed: {
    id: 'speed',
    name: 'Speed Meadow',
    shortName: 'Caching & Speed',
    accentVar: '--district-speed',
    metaphor: 'Doorstep sheds & overflowing bins',
    description:
      'Caching strategies, eviction policies, hot-key mitigation, cache stampedes, and probabilistic filters.',
  },
  messaging: {
    id: 'messaging',
    name: 'Messaging Bay',
    shortName: 'Async & Streaming',
    accentVar: '--district-messaging',
    metaphor: 'Post offices, belts & radio towers',
    description:
      'Message queues, pub/sub, event-driven architecture, log brokers, batch vs stream processing, and CQRS.',
  },
  consensus: {
    id: 'consensus',
    name: 'Consensus Desert',
    shortName: 'Distributed Core',
    accentVar: '--district-consensus',
    metaphor: 'Council halls & round-table plazas',
    description:
      'CAP/PACELC, consistency models, Raft consensus, leader election, distributed locks, clocks, and consistent hashing.',
  },
  resilience: {
    id: 'resilience',
    name: 'Resilience Fortress',
    shortName: 'Reliability & Faults',
    accentVar: '--district-resilience',
    metaphor: 'Substations, valves & twin bunkers',
    description:
      'Fault tolerance, high availability, circuit breakers, retries with jitter, backpressure, bulkheads, and DR.',
  },
  microservices: {
    id: 'microservices',
    name: 'Microservices Metropolis',
    shortName: 'Service Architecture',
    accentVar: '--district-microservices',
    metaphor: 'City blocks & multi-vault relays',
    description:
      'Monolith vs microservices, service discovery, distributed transactions, Saga, 2PC, idempotency, and outbox.',
  },
  observatory: {
    id: 'observatory',
    name: 'Observatory Hill',
    shortName: 'Observability',
    accentVar: '--district-observatory',
    metaphor: 'Telescopes & tracing domes',
    description:
      'Structured logging, metrics, distributed tracing waterfalls, SLO/SLIs, error budgets, and alerting.',
  },
  security: {
    id: 'security',
    name: 'Security Keep',
    shortName: 'Security & Auth',
    accentVar: '--district-security',
    metaphor: 'Gate guards, keycards & vaults',
    description:
      'Authentication (OAuth2/OIDC/JWT), authorization (RBAC/ABAC), TLS encryption, multi-tenancy, and secrets.',
  },
  cloud: {
    id: 'cloud',
    name: 'Cloud Cove',
    shortName: 'Cloud & Infra',
    accentVar: '--district-cloud',
    metaphor: 'Container yards & harbor cranes',
    description:
      'Cloud regions/AZs, containers, Kubernetes scheduling and autoscaling, IaC, and zero-downtime deployments.',
  },
  future: {
    id: 'future',
    name: 'Future Peak',
    shortName: 'AI Systems',
    accentVar: '--district-future',
    metaphor: 'Hilltop AI systems lab',
    description:
      'Architectural patterns for AI systems: RAG pipelines, vector indexing trade-offs, and LLM serving.',
  },
};

export const DISTRICT_LIST: DistrictMeta[] = DISTRICT_IDS.map((id) => DISTRICTS[id]);
