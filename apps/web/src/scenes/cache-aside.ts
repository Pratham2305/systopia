import { type Scene, scene } from '@systopia/viz-core';

export const cacheAsideScene: Scene = scene('cache-aside', 'Cache-Aside (Lazy Population)')
  .viewBox(680, 265)
  .simplifies(
    'Shows single-threaded request ordering without concurrent write/read race conditions or singleflight deduplication.',
  )
  .node('client', 'client', 'Client', 86, 132, { w: 110, h: 58 })
  .node('app', 'service', 'App Server', 284, 132, { w: 128, h: 66 })
  .node('cache', 'cache', 'Cache (RAM)', 535, 62, {
    w: 156,
    h: 64,
    badge: 'user:42 warm',
  })
  .node('db', 'db', 'Database', 535, 202, {
    w: 156,
    h: 68,
    badge: 'source of truth',
  })
  .edge('client', 'app', { id: 'c-app' })
  .edge('app', 'cache', { id: 'app-cache', label: '~1 ms' })
  .edge('app', 'db', { id: 'app-db', label: '~25 ms', style: 'dashed' })
  .variant('hit', 'Cache Hit', (v) => {
    v.step(
      'Client requests user:42',
      'The client sends GET /users/42 to the application server.',
      (s) => {
        s.state('client', 'busy')
          .send('c-app', 'GET user:42', { kind: 'request' })
          .highlight(['client', 'c-app', 'app'], 'focus')
          .metric('DB queries', 0);
      },
    )
      .step(
        'App checks cache first',
        'Under cache-aside, the app always checks in-memory cache before touching the database.',
        (s) => {
          s.state('client', 'idle')
            .state('app', 'busy')
            .send('app-cache', 'GET user:42', { kind: 'request' })
            .highlight(['app', 'app-cache', 'cache'], 'focus')
            .callout('cache', 'Key present in RAM');
        },
      )
      .step(
        'Cache hit returned (~1 ms)',
        'The cache hits and returns the stored value directly without waking the database.',
        (s) => {
          s.state('cache', 'busy')
            .badge('cache', 'HIT')
            .data('cache', { 'user:42': 'v3' })
            .send('app-cache', 'HIT {name}', { kind: 'response', reverse: true })
            .highlight(['cache', 'app-cache'], 'ok')
            .metric('DB queries', 0);
        },
      )
      .step(
        'App responds to client',
        'Total read latency stays fast and database CPU remains completely untouched.',
        (s) => {
          s.state('cache', 'idle')
            .state('app', 'idle')
            .send('c-app', '200 OK', { kind: 'response', reverse: true })
            .highlight(['c-app', 'client'], 'ok');
        },
      );
  })
  .variant('miss', 'Cache Miss & Fill', (v) => {
    v.step(
      'Client requests user:99',
      'A client asks for a cold key that is not currently cached.',
      (s) => {
        s.state('client', 'busy')
          .badge('cache', 'cold for :99')
          .send('c-app', 'GET user:99', { kind: 'request' })
          .highlight(['client', 'c-app'], 'focus')
          .metric('DB queries', 0);
      },
    )
      .step(
        'Cache lookup misses',
        'The app checks the cache and gets a cache miss (null).',
        (s) => {
          s.state('client', 'idle')
            .state('app', 'busy')
            .badge('cache', 'MISS')
            .send('app-cache', 'GET user:99', { kind: 'request' })
            .highlight(['app-cache', 'cache'], 'warn')
            .callout('cache', 'Key absent → fallback');
        },
      )
      .step(
        'Fallback query to database',
        'The application fetches the authoritative row from the database (~25 ms).',
        (s) => {
          s.state('db', 'busy')
            .send('app-db', 'SELECT user:99', { kind: 'request' })
            .highlight(['app', 'app-db', 'db'], 'focus')
            .metric('DB queries', 1);
        },
      )
      .step(
        'Backfill cache with TTL',
        'After reading the row, the application writes user:99 into cache with a bounded TTL so subsequent reads hit.',
        (s) => {
          s.state('db', 'idle')
            .state('cache', 'busy')
            .badge('cache', 'SET user:99')
            .data('cache', { 'user:99': 'v1 (TTL 60s)' })
            .send('app-cache', 'SET user:99', { kind: 'data' })
            .highlight(['app-cache', 'cache'], 'ok');
        },
      )
      .step(
        'Return response to client',
        'The first caller pays the miss penalty; future callers hit fast memory.',
        (s) => {
          s.state('cache', 'idle')
            .state('app', 'idle')
            .send('c-app', '200 OK', { kind: 'response', reverse: true })
            .highlight(['c-app', 'client'], 'ok');
        },
      );
  })
  .variant('invalidate', 'Write & Invalidate', (v) => {
    v.step(
      'Client submits an update',
      'A caller sends PATCH /users/42 to modify persisted profile data.',
      (s) => {
        s.state('client', 'busy')
          .badge('cache', 'user:42 = v3')
          .data('cache', { 'user:42': 'v3' })
          .send('c-app', 'PATCH user:42', { kind: 'data' })
          .highlight(['client', 'c-app'], 'focus')
          .metric('DB queries', 0);
      },
    )
      .step(
        'App commits to database first',
        'The application updates the backing database row cleanly to v4.',
        (s) => {
          s.state('client', 'idle')
            .state('app', 'busy')
            .state('db', 'busy')
            .badge('db', 'user:42 = v4')
            .send('app-db', 'UPDATE user:42', { kind: 'data' })
            .highlight(['app-db', 'db'], 'ok')
            .metric('DB queries', 1);
        },
      )
      .step(
        'App deletes stale cache key',
        'Rather than overwriting cache blindly (which races under concurrency), cache-aside deletes user:42 so the next read reloads v4.',
        (s) => {
          s.state('db', 'idle')
            .state('cache', 'degraded')
            .badge('cache', 'DEL user:42')
            .data('cache', { 'user:42': 'deleted' })
            .send('app-cache', 'DEL user:42', { kind: 'error' })
            .highlight(['app-cache', 'cache'], 'warn')
            .callout('cache', 'Invalidated cleanly');
        },
      )
      .step(
        'Acknowledge write to client',
        'Client receives 200 OK; the next read for user:42 will see a cache miss and backfill v4.',
        (s) => {
          s.state('app', 'idle')
            .state('cache', 'idle')
            .send('c-app', '200 Updated', { kind: 'response', reverse: true })
            .highlight(['c-app', 'client'], 'ok');
        },
      );
  })
  .build();
