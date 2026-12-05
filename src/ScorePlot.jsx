import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';

export default function ScorePlot({ classes, formatPercent, models, predictions, primaryModel, motionEnabled }) {
  const [activeModel, setActiveModel] = useState(null);
  const [rendered, setRendered] = useState(false);
  const canvas = useRef(null);
  const scene = useRef(null);
  const latestScores = useRef(null);
  const latestMotion = useRef(motionEnabled);
  const selected = predictions?.[activeModel] ? activeModel : primaryModel;
  const data = predictions?.[selected]?.scores;

  useEffect(() => {
    const values = Object.keys(classes).map((id) => data?.[id]);
    latestScores.current = values.every(Number.isFinite) ? values : null;
    scene.current?.setScores(latestScores.current);
  }, [classes, data]);

  useEffect(() => {
    latestMotion.current = motionEnabled;
    scene.current?.setMotion?.(motionEnabled);
  }, [motionEnabled]);

  useEffect(() => {
    let cancelled = false;
    async function loadScene() {
      try {
        const { createSentimentScene } = await import('./sentimentScene.js');
        if (cancelled) return;
        scene.current = createSentimentScene(canvas.current, () => setRendered(false));
        scene.current.setMotion?.(latestMotion.current);
        scene.current.setScores(latestScores.current);
        setRendered(true);
      } catch {
        if (!cancelled) setRendered(false);
      }
    }

    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      void loadScene();
    }, { rootMargin: '160px' });
    observer.observe(canvas.current);

    return () => {
      cancelled = true;
      observer.disconnect();
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);

  return <section className="class-plot" aria-labelledby="plot-title" aria-describedby="plot-description" data-renderer={rendered ? 'three' : 'css'}>
    <div className="plot-heading">
      <h3 id="plot-title">Pilar sentimen</h3>
      <div className="plot-selector">
        <label htmlFor="graph-model" className="sr-only">Model untuk grafik skor</label>
        <select id="graph-model" value={selected} onChange={(event) => setActiveModel(event.target.value)} disabled={!data}>
          {Object.entries(models).map(([id, model]) => <option key={id} value={id} disabled={Boolean(data && !predictions[id])}>{model.short}</option>)}
        </select>
        <ChevronDown size={14} aria-hidden="true" />
      </div>
    </div>
    <p id="plot-description" className="sr-only">Tinggi pilar mengikuti persentase tiap kelas.</p>
    <div className="plot-figure">
      <div className="plot-visual" aria-hidden="true">
        <div className="plot-fallback">
          {Object.keys(classes).map((id) => <div className={'plot-bar ' + id} key={id}>
            <span style={{ height: Number.isFinite(data?.[id]) ? `${data[id] * 100}%` : 0 }} />
          </div>)}
        </div>
        <canvas ref={canvas} />
      </div>
      <dl className="plot-legend" aria-live="polite">
        {Object.entries(classes).map(([id, label]) => <div key={id} className={id}>
          <dt><i className="dot" aria-hidden="true" />{label}</dt>
          <dd>{formatPercent(data?.[id])}</dd>
        </div>)}
      </dl>
    </div>
  </section>;
}
