import { useCallback, useEffect, useRef, useState } from 'react';
import './launch-flight.css';

const ascentDuration = 1920;
const arrivalDuration = 250;
const departureDuration = 260;
const descentDuration = 1840;

export default function LaunchFlight({ direction, inOrbit, onProgress, onHandoff, onFinish, onCancel }) {
  const layer = useRef(null);
  const canvas = useRef(null);
  const scene = useRef(null);
  const progress = useRef(inOrbit || direction === 'descent' ? 1 : 0);
  const handlers = useRef({ onProgress, onHandoff, onFinish, onCancel });
  const [renderer, setRenderer] = useState('fallback');
  const [phase, setPhase] = useState(() => direction === 'descent' ? 'departure' : direction ?? 'idle');

  useEffect(() => {
    handlers.current = { onProgress, onHandoff, onFinish, onCancel };
  }, [onProgress, onHandoff, onFinish, onCancel]);

  const draw = useCallback((value) => {
    progress.current = value;
    scene.current?.setProgress(value);
    const style = layer.current.style;
    style.setProperty('--flight-cloud-y', `${-66 + 100 * value}vh`);
    style.setProperty('--flight-sky-opacity', String(Math.min(1, value * 1.48)));
    style.setProperty('--flight-cloud-opacity', String(Math.sin(value * Math.PI) ** 2));
  }, []);

  useEffect(() => {
    let disposed = false;
    import('./launchScene.js').then(({ createLaunchScene }) => {
      if (disposed) return;
      scene.current = createLaunchScene(canvas.current, {
        onContextLost() {
          scene.current?.dispose();
          scene.current = null;
          setRenderer('fallback');
        },
      });
      draw(progress.current);
      setRenderer('three');
    }).catch(() => {
      if (!disposed) setRenderer('fallback');
    });

    return () => {
      disposed = true;
      scene.current?.dispose();
      scene.current = null;
    };
  }, [draw]);

  useEffect(() => {
    if (direction) return;
    setPhase('idle');
    draw(inOrbit ? 1 : 0);
  }, [direction, draw, inOrbit]);

  useEffect(() => {
    if (!direction) return;
    const ascent = direction === 'ascent';
    const preference = matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let started = null;
    let lastDraw = -Infinity;
    let handedOff = false;
    let ended = false;

    setPhase(ascent ? 'ascent' : 'departure');
    draw(ascent ? 0 : 1);

    function handoff() {
      if (handedOff) return;
      handedOff = true;
      setPhase(ascent ? 'arrival' : 'descent');
      handlers.current.onHandoff();
    }

    function finish() {
      if (ended) return;
      ended = true;
      cancelAnimationFrame(frame);

      if (!handedOff) {
        draw(1);
        handlers.current.onProgress(1, direction, ascent ? 0 : 1);
        handoff();
      }
      draw(ascent ? 1 : 0);
      handlers.current.onProgress(ascent ? 1 : 0, direction, ascent ? 1 : undefined);
      handlers.current.onFinish();
    }

    function animate(now) {
      if (ended) return;
      started ??= now;
      const elapsed = now - started;

      if (ascent) {
        const value = Math.min(1, elapsed / ascentDuration);
        if (value < 1) {
          if (now - lastDraw >= 1000 / 30) {
            lastDraw = now;
            draw(value);
            handlers.current.onProgress(value, direction);
          }
        } else {
          if (!handedOff) {
            draw(1);
            handlers.current.onProgress(1, direction, 0);
            handoff();
          }
          const presentation = Math.min(1, (elapsed - ascentDuration) / arrivalDuration);
          if (presentation === 1) {
            finish();
            return;
          }
          handlers.current.onProgress(1, direction, presentation);
        }
      } else if (elapsed < departureDuration) {
        handlers.current.onProgress(1, direction, elapsed / departureDuration);
      } else {
        if (!handedOff) {
          handlers.current.onProgress(1, direction, 1);
          handoff();
        }
        const value = Math.max(0, 1 - (elapsed - departureDuration) / descentDuration);
        if (value === 0) {
          finish();
          return;
        }
        if (now - lastDraw >= 1000 / 30) {
          lastDraw = now;
          draw(value);
          handlers.current.onProgress(value, direction);
        }
      }
      frame = requestAnimationFrame(animate);
    }

    function cancel() {
      if (ended) return;
      ended = true;
      cancelAnimationFrame(frame);
      handlers.current.onCancel();
    }

    function onKeyDown(event) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      if (handedOff) finish();
      else cancel();
    }

    function respectPreference(event) {
      if (event.matches) finish();
    }

    if (preference.matches) {
      finish();
      return;
    }
    frame = requestAnimationFrame(animate);
    window.addEventListener('popstate', cancel);
    window.addEventListener('hashchange', cancel);
    window.addEventListener('keydown', onKeyDown);
    preference.addEventListener('change', respectPreference);

    return () => {
      ended = true;
      cancelAnimationFrame(frame);
      window.removeEventListener('popstate', cancel);
      window.removeEventListener('hashchange', cancel);
      window.removeEventListener('keydown', onKeyDown);
      preference.removeEventListener('change', respectPreference);
    };
  }, [direction, draw]);

  const behindPage = inOrbit && phase !== 'ascent' && phase !== 'descent';
  return <div className="launch-flight" ref={layer} data-renderer={renderer} data-phase={phase}
    data-layer={behindPage ? 'background' : 'foreground'}>
    <div className="launch-flight-fallback" aria-hidden="true" />
    <canvas ref={canvas} aria-hidden="true" />
    {direction && <span className="sr-only" role="status">
      {direction === 'ascent' ? 'Menuju Benchmark di orbit' : 'Kembali ke dermaga'}
    </span>}
  </div>;
}
