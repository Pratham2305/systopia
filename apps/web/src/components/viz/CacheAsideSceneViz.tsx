import { ScenePlayer } from '@systopia/viz-react';
import { cacheAsideScene } from '../../scenes/cache-aside.ts';

export function CacheAsideSceneViz() {
  return <ScenePlayer scene={cacheAsideScene} defaultVariant="hit" />;
}
