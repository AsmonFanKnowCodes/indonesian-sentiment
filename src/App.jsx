import { useEffect, useRef, useState } from 'react';
import './styles.css';

const number = new Intl.NumberFormat('id-ID');
const percent = new Intl.NumberFormat('id-ID', { style: 'percent', maximumFractionDigits: 1 });
const sentimentLabels = { positive: 'Positif', neutral: 'Netral', negative: 'Negatif' };
const sentimentModelNames = {
  nb: 'Multinomial Naive Bayes',
  svm: 'Linear SVM',
  mlp: 'Neural Network (MLP)',
};
const sentimentModelKeys = Object.keys(sentimentModelNames);
const sentimentScoreKeys = Object.keys(sentimentLabels);
const samples = [
  { label: 'positive', text: 'The food was amazing, porsinya juga pas.' },
  { label: 'neutral', text: 'The meeting starts at 10, link-nya ada di email.' },
  { label: 'negative', text: 'Delivery was late dan barangnya rusak.' },
];

function Icon({ name, size = 20 }) {
  const paths = {
    arrow: <path d="M4 12h15m-6-6 6 6-6 6" />,
    diagonal: <path d="M7 17 17 7M7 7h10v10" />,
    warning: <><path d="m12 3 9 16H3L12 3Z" /><path d="M12 9v4m0 3h.01" /></>,
    data: <><path d="M4 19V5m0 14h16M8 15l4-5 3 3 5-6" /></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

const formatPercent = (value) => Number.isFinite(value) ? percent.format(value) : '—';
const formatNumber = (value) => Number.isFinite(value) ? number.format(value) : '—';

async function getJson(path, init) {
  const response = await fetch('/api/sentiment/' + path, init);
  const json = await response.json();
  if (!response.ok) throw new Error(json.error || 'Prediksi gagal. Coba lagi.');
  return json;
}

function usePredictor() {
  const [meta, setMeta] = useState(null);
  const [metaError, setMetaError] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const active = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    getJson('meta', { signal: controller.signal }).then(setMeta).catch(() => {
      if (!controller.signal.aborted) setMetaError(true);
    });
    return () => controller.abort();
  }, []);

  useEffect(() => () => active.current?.abort(), []);

  function reset() {
    active.current?.abort();
    active.current = null;
    setPending(false);
    setError('');
    setResult(null);
  }

  async function predict(payload) {
    reset();
    const controller = new AbortController();
    active.current = controller;
    setPending(true);
    try {
      const output = await getJson('predict', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload), signal: controller.signal,
      });
      if (!controller.signal.aborted) setResult(output);
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure.message);
    } finally {
      if (!controller.signal.aborted) setPending(false);
    }
  }

  return { meta, metaError, result, error, pending, reset, predict };
}

function Header() {
  return <header className="site-header">
    <div className="shell header-inner">
      <a className="wordmark" href="/sentiment"><span className="brand-mark" aria-hidden="true"><i /><i /><i /><i /></span>Sentimen Indonesia</a>
      <nav aria-label="Navigasi" className="main-nav"><a href="#evaluasi"><Icon name="data" size={17} /> Hasil pengujian</a></nav>
    </div>
  </header>;
}

function Hero() {
  return <div className="hero shell">
    <div className="hero-copy">
      <h1>Sentimen<br className="hero-break" /> Indonesia</h1>
      <p>Analisis nada komentar berbahasa Indonesia, termasuk yang bercampur dengan bahasa Inggris.</p>
      <div className="legend" aria-label="Kategori sentimen">
        {Object.entries(sentimentLabels).map(([key, label]) => <span key={key}><i className={'dot ' + key} />{label}</span>)}
      </div>
    </div>
    <img className="hero-image" src="/sentiment.webp" alt="" fetchPriority="high" width="960" height="560" />
  </div>;
}

function ResultPanel({ pending, error, children, idle }) {
  const hasResults = !pending && !error && children;
  return <section className={hasResults ? 'panel result-panel has-results' : 'panel result-panel'} aria-labelledby="result-title" aria-busy={pending}>
    <h2 id="result-title">Hasil analisis</h2>
    <div className="result-region" aria-live="polite" aria-atomic="true">
      {pending ? <p className="state-note"><Icon name="data" /> Model sedang menghitung.</p>
        : error ? <p className="state-note error" role="alert"><Icon name="warning" />{error}</p>
          : children || <p className="state-note"><Icon name="data" />{idle}</p>}
    </div>
  </section>;
}

function Action({ busy, label }) {
  return <button className="primary" type="submit" disabled={busy}>
    {busy ? 'Menghitung…' : label}<Icon name="arrow" size={19} />
  </button>;
}

function Scores({ scoreEntries }) {
  return <div className="score-bars">{scoreEntries.map(({ id, label, score }) => <div key={id} className="score-line">
    <div><span>{label}</span><strong>{formatPercent(score)}</strong></div>
    <div className="score-track" aria-hidden="true"><span className={id} style={{ width: (score * 100) + '%' }} /></div>
  </div>)}</div>;
}

function SentimentResult({ result }) {
  const available = sentimentModelKeys.filter((key) => result.models?.[key]);
  if (!available.includes(result.selectedModel)) return <p className="state-note">Hasil belum tersedia. Coba analisis lagi.</p>;

  const displayOrder = [result.selectedModel, ...available.filter((key) => key !== result.selectedModel)];
  const adjustedLabel = result.contextDecision !== result.models[result.selectedModel].label
    ? result.contextDecision
    : null;
  return (
    <>
      {adjustedLabel && <p className="final-sentiment">Hasil akhir <strong>{sentimentLabels[adjustedLabel]}</strong></p>}
      <div className="model-outcomes">
        {displayOrder.map((key) => {
          const prediction = result.models[key];
          const isSelected = key === result.selectedModel;
          return <section key={key} className={isSelected ? 'model-outcome is-selected' : 'model-outcome'} aria-labelledby={'outcome-' + key}>
            <header className="model-outcome-header">
              <h3 id={'outcome-' + key}>{sentimentModelNames[key]}</h3>
              {isSelected && <span className="model-choice">Model pilihan</span>}
            </header>
            <div className="outcome"><i className={'dot ' + prediction.label} aria-hidden="true" /><strong>{sentimentLabels[prediction.label]}</strong></div>
            <Scores scoreEntries={sentimentScoreKeys.map((id) => ({ id, label: sentimentLabels[id], score: prediction.scores[id] }))} />
          </section>;
        })}
      </div>
    </>
  );
}

function SentimentTool({ state }) {
  const [comment, setComment] = useState('');
  const [chosenSample, setChosenSample] = useState(null);
  const maxLength = state.meta?.input?.maxLength || 2000;
  const sampleOptions = state.meta?.examples?.length ? state.meta.examples : samples;
  const [validation, setValidation] = useState('');

  function update(value) {
    setComment(value);
    setChosenSample(null);
    setValidation('');
    state.reset();
  }

  function submit(event) {
    event.preventDefault();
    if (!/\p{L}/u.test(comment)) {
      setValidation('Masukkan teks yang mengandung huruf.');
      return;
    }
    state.predict({ text: comment.trim() });
  }

  function useSample(example) {
    setComment(example.text);
    setChosenSample(example.label);
    setValidation('');
    state.predict({ text: example.text });
  }

  return <div className="workbench shell" id="prediksi">
    <section className="panel input-panel" aria-labelledby="input-title">
      <h2 id="input-title">Analisis komentar</h2>
      <form onSubmit={submit}>
        <label className="field-label" htmlFor="comment">Teks komentar</label>
        <textarea autoComplete="off" id="comment" placeholder="Aplikasinya smooth dan gampang dipakai." required
          maxLength={maxLength} value={comment} onChange={(event) => update(event.target.value)}
          aria-invalid={Boolean(validation)} aria-describedby={validation ? 'input-validation' : 'character-count'} />
        <p className="character-count" id="character-count">{formatNumber(comment.length)} / {formatNumber(maxLength)} karakter</p>
        {validation && <p className="validation" id="input-validation" role="alert">{validation}</p>}
        <div className="example-group">
          <span className="example-label">Coba contoh</span>
          <div className="examples">{sampleOptions.map((example) => <button type="button" key={example.label}
            aria-pressed={chosenSample === example.label} className="example" onClick={() => useSample(example)}>
            <i className={'dot ' + example.label} />{sentimentLabels[example.label]}
          </button>)}</div>
        </div>
        <Action busy={state.pending} label="Analisis sentimen" />
      </form>
    </section>
    <ResultPanel pending={state.pending} error={state.error} idle="Tulis komentar atau pilih salah satu contoh untuk melihat sentimennya.">
      {state.result && <SentimentResult result={state.result} />}
    </ResultPanel>
  </div>;
}

function Evaluation({ meta, metaError }) {
  const benchmark = meta?.webBenchmark;
  const expanded = benchmark?.sources?.length > 4;
  const entries = sentimentModelKeys.flatMap((key) => {
    const metrics = benchmark?.models?.[key] ?? meta?.metrics?.[key]?.test;
    return metrics ? [[key, metrics]] : [];
  }).sort(([, a], [, b]) => b.macroF1 - a.macroF1 || b.accuracy - a.accuracy);
  const testCount = benchmark?.count ?? meta?.dataset?.clean?.test;
  const paperLink = meta?.source?.paperUrl;
  const sourceLink = meta?.source?.url;
  const examples = entries.find(([key]) => key === meta?.selectedModel)?.[1].perClass;
  return <section className="evaluation shell" aria-labelledby="eval-title" id="evaluasi">
    <div className="eval-intro">
      <h2 id="eval-title">Hasil pengujian</h2>
      <p>{expanded
        ? 'Peringkat mengikuti macro-F1 gabungan. Label acuan mencakup anotasi teks dan rating pengguna.'
        : benchmark
        ? 'Data uji mencakup ulasan pengguna dan komentar berbahasa campuran. Model dipilih berdasarkan macro-F1 gabungan.'
        : 'Evaluasi memakai pembagian uji resmi SmSA. Macro-F1 memberi bobot yang sama untuk setiap kelas.'}</p>
      {expanded ? <details className="eval-sources">
        <summary>{formatNumber(benchmark.sources.length)} kelompok data uji</summary>
        <ul>
          {benchmark.sources.map(({ id, name, url, count, labelMethod }) => <li key={id ?? url + name}>
            <a href={url} target="_blank" rel="noreferrer">{name} <Icon name="diagonal" size={14} /></a>
            <span className="eval-source-count">{formatNumber(count)} teks</span>
            <p>{labelMethod}</p>
          </li>)}
        </ul>
      </details> : benchmark ? <div className="source-links">
        {benchmark.sources.map(({ name, url }) => <a key={url} href={url} target="_blank" rel="noreferrer">{name} <Icon name="diagonal" size={14} /></a>)}
      </div> : (sourceLink || paperLink) && <div className="source-links">
        {sourceLink && <a href={sourceLink} target="_blank" rel="noreferrer">{meta.source.name || 'Dataset'} <Icon name="diagonal" size={14} /></a>}
        {paperLink && <a href={paperLink} target="_blank" rel="noreferrer">Paper IndoNLU <Icon name="diagonal" size={14} /></a>}
      </div>}
    </div>
    <div className="eval-data">
      {entries.length ? <>
        <div className="eval-meta">
          <span><strong>{formatNumber(testCount)}</strong> data uji</span>
          {expanded && Number.isFinite(benchmark.humanLabelCount) && <span>
            <strong>{formatNumber(benchmark.humanLabelCount)}</strong> berlabel manusia
          </span>}
        </div>
        <table className="test-table">
          <caption className="sr-only">Metrik pada data uji</caption>
          <thead><tr><th scope="col">Metode</th><th scope="col">Akurasi</th><th scope="col">Macro F1</th></tr></thead>
          <tbody>{entries.map(([key, row]) => <tr key={key}>
            <th scope="row">{sentimentModelNames[key]}{key === meta.selectedModel && <small>Model terpilih</small>}</th>
            <td>{formatPercent(row.accuracy)}</td><td>{formatPercent(row.macroF1)}</td>
          </tr>)}</tbody>
        </table>
        {examples && <details className="class-detail">
          <summary>Recall per kelas · {sentimentModelNames[meta.selectedModel]}</summary>
          <Scores scoreEntries={sentimentScoreKeys.map((key) => ({ id: key, label: sentimentLabels[key], score: examples[key].recall }))} />
        </details>}
        {benchmark?.confidenceAtLeast90 && <details className="class-detail">
          <summary>Seberapa akurat prediksi dengan skor ≥90%?</summary>
          <p>Setiap baris mencakup teks yang mendapat skor tertinggi minimal 90% dari model tersebut. Jumlah dan teksnya bisa berbeda antar model.</p>
          <table className="test-table">
            <caption className="sr-only">Skor tinggi dan akurasi pada data uji utama</caption>
            <thead><tr><th scope="col">Model</th><th scope="col">Rata-rata skor</th><th scope="col">Akurasi</th></tr></thead>
            <tbody>{Object.entries(benchmark.confidenceAtLeast90).map(([key, row]) => <tr key={key}>
              <th scope="row">{sentimentModelNames[key]}<small>{formatNumber(row.count)} teks</small></th>
              <td>{formatPercent(row.meanTopScore)}</td><td>{formatPercent(row.observedAccuracy)}</td>
            </tr>)}</tbody>
          </table>
        </details>}
      </> : <p className="state-note">{metaError ? 'Data pengujian belum bisa dimuat. Muat ulang untuk mencoba lagi.' : 'Memuat hasil pengujian…'}</p>}
    </div>
  </section>;
}

export default function App() {
  const state = usePredictor();
  return <div className="app app-sentiment">
    <a className="skip-link" href="#prediksi">Langsung ke alat prediksi</a>
    <Header />
    <main>
      <Hero />
      <SentimentTool state={state} />
      <Evaluation meta={state.meta} metaError={state.metaError} />
    </main>
    <footer className="shell site-footer">
      <span>Sentimen Indonesia</span>
      <span>Makna sarkasme, sindiran, dan ungkapan kiasan bergantung pada konteks.</span>
    </footer>
  </div>;
}
