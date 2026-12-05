import { useEffect, useRef, useState } from 'react';
import { paintWinterCoast } from './winterCoastArtwork.js';
import './winter-coast.css';

const maxWidth = 560;
const maxHeight = 360;

export default function WinterCoast({ motionEnabled }) {
  const frame = useRef(null);
  const artwork = useRef(null);
  const canvas = useRef(null);
  const scene = useRef(null);
  const latestMotion = useRef(motionEnabled);
  const [rendered, setRendered] = useState(false);

  useEffect(() => {
    latestMotion.current = motionEnabled;
    scene.current?.setMotion(motionEnabled);
  }, [motionEnabled]);

  useEffect(() => {
    const container = frame.current;
    const base = artwork.current;
    const context = base.getContext('2d', { alpha: false });
    if (!context) return;
    let coast;
    let cancelled = false;

    function resize() {
      const { clientWidth, clientHeight } = container;
      if (!clientWidth || !clientHeight) return;
      const scale = Math.min(1, maxWidth / clientWidth, maxHeight / clientHeight);
      const width = Math.max(1, Math.round(clientWidth * scale));
      const height = Math.max(1, Math.round(clientHeight * scale));
      if (coast && base.width === width && base.height === height) return;
      base.width = width;
      base.height = height;
      coast = paintWinterCoast(context);
      scene.current?.resize(coast);
    }

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(container);

    import('./winterCoastScene.js').then(({ createWinterCoastScene }) => {
      if (cancelled) return;
      scene.current = createWinterCoastScene(canvas.current, base, () => setRendered(false));
      if (coast) scene.current.resize(coast);
      scene.current.setMotion(latestMotion.current);
      setRendered(true);
    }).catch(() => {
      if (cancelled) return;
      scene.current?.dispose();
      scene.current = null;
      setRendered(false);
    });

    return () => {
      cancelled = true;
      observer.disconnect();
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);

  return (
    <div className="winter-coast" ref={frame} aria-hidden="true" data-renderer={rendered ? 'three' : 'static'}>
      <canvas className="winter-coast__art" ref={artwork} width={1} height={1} />
      <canvas className="winter-coast__render" ref={canvas} width={1} height={1} />
    </div>
  );
}
