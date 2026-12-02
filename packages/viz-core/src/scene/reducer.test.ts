import { describe, expect, it } from 'vitest';
import { computeSceneRenderState, recordTrace, scene, type TraceFrame } from '../index.ts';

describe('Scene builder & computeSceneRenderState', () => {
  const sampleScene = scene('demo', 'Demo Scene')
    .viewBox(600, 240)
    .node('client', 'client', 'Client', 80, 120)
    .node('cache', 'cache', 'Cache', 300, 120, { badge: '0 keys' })
    .edge('client', 'cache', { id: 'c-cache' })
    .step('Step 1', 'Client sends lookup', (s) => {
      s.state('client', 'busy')
        .send('c-cache', 'GET k', { kind: 'request' })
        .highlight(['client', 'c-cache'], 'focus')
        .metric('hits', 0);
    })
    .step('Step 2', 'Cache responds', (s) => {
      s.state('client', 'idle')
        .state('cache', 'busy')
        .badge('cache', '1 hit')
        .data('cache', { key: 'user:1' })
        .send('c-cache', '200 OK', { kind: 'response', reverse: true })
        .metric('hits', 1);
    })
    .variant('miss', 'Cache Miss', (v) => {
      v.step('Miss Step', 'Not found', (s) => {
        s.badge('cache', 'MISS').callout('cache', 'Fallback to DB');
      });
    })
    .build();

  it('computes identical state regardless of navigation direction (forward vs backward step)', () => {
    const forwardStep1 = computeSceneRenderState(sampleScene, undefined, 0, 0.5);
    const step2 = computeSceneRenderState(sampleScene, undefined, 1, 0.5);
    const backToStep1 = computeSceneRenderState(sampleScene, undefined, 0, 0.5);

    expect(step2.nodeBadges.cache).toBe('1 hit');
    expect(step2.nodeData.cache).toEqual({ key: 'user:1' });
    expect(step2.metrics.hits).toBe(1);

    expect(backToStep1).toEqual(forwardStep1);
    expect(backToStep1.nodeBadges.cache).toBe('0 keys');
    expect(backToStep1.nodeData.cache).toBeUndefined();
    expect(backToStep1.metrics.hits).toBe(0);
  });

  it('resolves named variants cleanly', () => {
    const missState = computeSceneRenderState(sampleScene, 'miss', 0, 1);
    expect(missState.steps).toHaveLength(1);
    expect(missState.nodeBadges.cache).toBe('MISS');
    expect(missState.callouts).toEqual([{ at: 'cache', text: 'Fallback to DB' }]);
  });
});

describe('recordTrace', () => {
  it('truncates traces cleanly at maxFrames', () => {
    let counter = 0;
    function* gen(): Generator<TraceFrame, void, unknown> {
      for (let i = 0; i < 20; i += 1) {
        counter += 1;
        yield { type: 'tick', idx: [i] };
      }
    }

    const trace = recordTrace(gen(), () => ({ counter }), 5);
    expect(trace.truncated).toBe(true);
    expect(trace.frames).toHaveLength(5);
    expect(trace.snapshots).toEqual([
      { counter: 1 },
      { counter: 2 },
      { counter: 3 },
      { counter: 4 },
      { counter: 5 },
    ]);
  });
});
