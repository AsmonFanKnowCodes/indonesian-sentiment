import { useState } from 'react';
import { ArrowDown, ArrowUpRight, ChevronDown } from 'lucide-react';
import BenchmarkStage from './BenchmarkStage.jsx';
import './benchmark.css';

const metrics = [
  { key: 'macroF1', label: 'Macro-F1', description: 'Rata-rata skor F1 dari tiga kelas sentimen dengan bobot yang sama.' },
  { key: 'accuracy', label: 'Akurasi', description: 'Persentase seluruh teks uji yang diprediksi dengan benar.' },
];

function isRatio(value) {
  return Number.isFinite(value) && value >= 0 && value <= 1;
}

function isCount(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function metricRows(data, models) {
  return Object.entries(models).flatMap(([key, model]) => {
    const values = data?.[key];
    return values && metrics.some(({ key: metric }) => isRatio(values[metric]))
      ? [{ key, model, values }]
      : [];
  });
}

function orderedRows(rows, key) {
  return [...rows].sort((a, b) => {
    const value = (row, metric) => isRatio(row.values[metric]) ? row.values[metric] : -1;
    return value(b, key) - value(a, key) || value(b, 'macroF1') - value(a, 'macroF1');
  });
}

function findComposition(rows, labels, count) {
  if (!isCount(count) || count === 0 || !rows.length) return [];

  const classes = Object.entries(labels).map(([id, label]) => ({
    id, label, count: rows[0].values.perClass?.[id]?.support,
  }));
  if (!classes.every((item) => isCount(item.count)) || classes.reduce((sum, item) => sum + item.count, 0) !== count) return [];
  if (!rows.every(({ values }) => classes.every((item) => values.perClass?.[item.id]?.support === item.count))) return [];

  return classes.map((item) => ({ ...item, share: item.count / count }));
}

function BenchmarkRanking({ rows, selectedModel, formatPercent, motionEnabled }) {
  const [activeKey, setActiveKey] = useState(metrics[0].key);
  const metric = metrics.find(({ key }) => key === activeKey);
  const ordered = orderedRows(rows, activeKey);

  return <section className="benchmark-ranking" aria-labelledby="benchmark-ranking-title">
    <h2 id="benchmark-ranking-title" className="sr-only">Perbandingan model</h2>
    <div className="benchmark-controls shell">
      <p id="benchmark-metric-description">{metric.description}</p>
      <div className="benchmark-toggle" role="group" aria-label="Metrik perbandingan" aria-describedby="benchmark-metric-description">
        {metrics.map(({ key, label }) => <button key={key} type="button" aria-pressed={activeKey === key}
          onClick={() => setActiveKey(key)}>{label}</button>)}
      </div>
    </div>
    <BenchmarkStage rows={ordered} selectedModel={selectedModel} metric={metric.label} valueKey={activeKey}
      formatPercent={formatPercent} motionEnabled={motionEnabled} />
  </section>;
}

function RecallProfile({ rows, labels, formatPercent }) {
  const classes = Object.entries(labels);
  const lowest = rows.length > 1 && classes.find(([id]) => rows.every(({ values }) => {
    const recall = values.perClass?.[id]?.recall;
    return isRatio(recall) && classes.every(([other]) => {
      const comparison = values.perClass?.[other]?.recall;
      return other === id || (isRatio(comparison) && recall < comparison);
    });
  }));
  return <section className="benchmark-recall" aria-labelledby="benchmark-recall-title">
    <div className="benchmark-card-heading">
      <div>
        <h2 id="benchmark-recall-title">Recall tiap kelas</h2>
        <p>Persentase teks dari tiap kelas yang berhasil dikenali model.</p>
      </div>
    </div>
    <div className="benchmark-recall-list">
      {classes.map(([id, label]) => <div key={id} className="benchmark-recall-row" data-class={id}>
        <h3>{label}</h3>
        <ul className="benchmark-recall-models" aria-label={`Recall ${label}`}>
          {rows.map(({ key, model, values }) => {
            const recall = values.perClass?.[id]?.recall;
            const supported = isRatio(recall);
            return <li key={key} data-model={key}>
              <span className="benchmark-recall-caption">
                <span title={model.name}>{model.short || model.name}</span>
                <strong>{formatPercent(supported ? recall : undefined)}</strong>
              </span>
              <span className="benchmark-recall-track" aria-hidden="true">
                {supported && <span style={{ left: `${recall * 100}%` }} />}
              </span>
            </li>;
          })}
        </ul>
      </div>)}
    </div>
    {lowest && <p className="benchmark-insight"><strong>{lowest[1]}</strong> punya recall terendah pada semua model.</p>}
  </section>;
}

function Composition({ classes, formatNumber, formatPercent }) {
  return <section className="benchmark-composition" aria-labelledby="benchmark-composition-title">
    <div className="benchmark-card-heading">
      <div>
        <h2 id="benchmark-composition-title">Komposisi data uji</h2>
        <p>Proporsi teks menurut sentimen acuan. Persentase dibulatkan.</p>
      </div>
    </div>
    <div className="benchmark-composition-bar" aria-hidden="true">
      {classes.map(({ id, share }) => <span key={id} data-class={id} style={{ width: `${share * 100}%` }} />)}
    </div>
    <ul className="benchmark-composition-legend">
      {classes.map(({ id, label, count, share }) => <li key={id} data-class={id}>
        <span className="benchmark-class-dot" aria-hidden="true" />
        <span>{label}</span>
        <span className="benchmark-class-count">{formatNumber(count)} teks</span>
        <strong>{formatPercent(share)}</strong>
      </li>)}
    </ul>
  </section>;
}

function SourceList({ sources, formatNumber }) {
  const [query, setQuery] = useState('');
  const search = query.trim().toLocaleLowerCase('id-ID');
  const matching = sources.filter(({ name }) => !search || name?.toLocaleLowerCase('id-ID').includes(search));

  return <>
    {sources.some(({ labelMethod }) => labelMethod) && <p>Metode pelabelan beragam, termasuk anotasi manusia, rating pengguna, dan label otomatis.</p>}
    {sources.length > 10 && <div className="benchmark-source-filter">
      <label htmlFor="benchmark-source-search">Cari sumber data</label>
      <input id="benchmark-source-search" type="search" placeholder="Masukkan nama sumber" value={query}
        onChange={(event) => setQuery(event.target.value)} />
    </div>}
    {matching.length ? <ul className="benchmark-source-list eval-sources">
      {matching.map(({ id, name, url, count, labelMethod }) => <li key={id ?? `${url}-${name}`}>
        {/^https?:\/\//i.test(url ?? '') ? <a href={url} target="_blank" rel="noreferrer">{name} <ArrowUpRight size={14} aria-hidden="true" /></a> : <strong>{name}</strong>}
        {isCount(count) && <span className="eval-source-count">{formatNumber(count)} teks</span>}
        {labelMethod && <p>{labelMethod}</p>}
      </li>)}
    </ul> : <p role="status">Sumber data tidak ditemukan.</p>}
  </>;
}

function BenchmarkDetails({ rows, selectedModel, sources, confidence, formatNumber, formatPercent }) {
  const confidenceRows = rows.filter(({ key }) => confidence?.[key]);

  return <section className="benchmark-details" aria-labelledby="benchmark-details-title">
    <div className="benchmark-card-heading"><h2 id="benchmark-details-title">Rincian pengujian</h2></div>
    <details>
      <summary>Tabel skor model <ChevronDown size={16} aria-hidden="true" /></summary>
      <div className="benchmark-disclosure">
        <table className="test-table benchmark-table">
          <caption className="sr-only">Akurasi dan Macro-F1 tiap model</caption>
          <thead><tr><th scope="col">Model</th><th scope="col">Akurasi</th><th scope="col">Macro-F1</th></tr></thead>
          <tbody>{rows.map(({ key, model, values }) => <tr key={key} className={key === selectedModel ? 'benchmark-selected' : undefined}>
            <th scope="row">{model.name}{key === selectedModel && <small>Model pilihan</small>}</th>
            <td>{formatPercent(values.accuracy)}</td><td>{formatPercent(values.macroF1)}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </details>
    {sources.length > 0 && <details>
      <summary>Sumber data uji <ChevronDown size={16} aria-hidden="true" /></summary>
      <div className="benchmark-disclosure"><SourceList sources={sources} formatNumber={formatNumber} /></div>
    </details>}
    {confidenceRows.length > 0 && <details>
      <summary>Prediksi dengan skor minimal 90% <ChevronDown size={16} aria-hidden="true" /></summary>
      <div className="benchmark-disclosure">
        <p>Setiap model diuji pada teks yang mendapat skor prediksi tertinggi minimal 90% dari model tersebut.</p>
        <table className="test-table benchmark-table">
          <caption className="sr-only">Skor dan akurasi pada prediksi dengan skor minimal 90%</caption>
          <thead><tr><th scope="col">Model</th><th scope="col">Rata-rata skor</th><th scope="col">Akurasi</th></tr></thead>
          <tbody>{confidenceRows.map(({ key, model }) => {
            const row = confidence[key];
            return <tr key={key}>
              <th scope="row">{model.name}{isCount(row.count) && <small>{formatNumber(row.count)} teks</small>}</th>
              <td>{formatPercent(row.meanTopScore)}</td><td>{formatPercent(row.observedAccuracy)}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>
    </details>}
  </section>;
}

export default function BenchmarkPage({ meta, metaError, backControl, motionEnabled, models, labels, formatPercent, formatNumber }) {
  const aggregateRows = metricRows(meta?.webBenchmark?.models, models);
  const benchmark = aggregateRows.length ? meta.webBenchmark : null;
  const rows = orderedRows(benchmark ? aggregateRows : metricRows(Object.fromEntries(
    Object.entries(meta?.metrics ?? {}).map(([key, entry]) => [key, entry?.test]),
  ), models), 'macroF1');
  const count = benchmark ? benchmark.count : meta?.dataset?.clean?.test;
  const sources = benchmark?.sources ?? [];
  const fallbackSources = meta?.source ? [
    ...(meta.source.url ? [{ name: meta.source.name || 'Dataset', url: meta.source.url }] : []),
    ...(meta.source.paperUrl ? [{ name: 'Paper IndoNLU', url: meta.source.paperUrl }] : []),
  ] : [];
  const facts = [
    { label: 'Teks uji', value: count },
    { label: 'Kelompok data', value: sources.length || undefined },
    { label: 'Berlabel manusia', value: benchmark?.humanLabelCount },
  ].filter(({ value }) => isCount(value));
  const composition = findComposition(rows, labels, count);
  const hasRecall = rows.some(({ values }) => Object.keys(labels).some((id) => isRatio(values.perClass?.[id]?.recall)));

  return <section className="benchmark-page" aria-labelledby="benchmark-title" id="evaluasi" tabIndex={-1}>
    <div className="benchmark-flight" data-chart={rows.length > 0 ? 'ready' : undefined}>
      <div className="benchmark-masthead shell">
        <div className="benchmark-tools">{backControl}</div>
        <header className="benchmark-intro">
          <h1 id="benchmark-title" tabIndex={-1}>Benchmark model</h1>
          <p>Skor tiga model sentimen pada skala 0–100%.</p>
        </header>
      </div>
      {rows.length > 0 && <>
        <BenchmarkRanking rows={rows} selectedModel={meta?.selectedModel}
          formatPercent={formatPercent} motionEnabled={motionEnabled} />
        <div className="benchmark-orbit-actions shell">
          <a href="#benchmark-ledger">Lihat rincian <ArrowDown size={15} aria-hidden="true" /></a>
        </div>
      </>}
    </div>
    <div className="benchmark-ledger shell" id="benchmark-ledger" tabIndex={-1}>
      {facts.length > 0 && <dl className="benchmark-kpis">
        {facts.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{formatNumber(value)}</dd></div>)}
      </dl>}
      {rows.length ? <>
        {(hasRecall || composition.length > 0) && <div className="benchmark-overview">
          {hasRecall && <RecallProfile rows={rows} labels={labels} formatPercent={formatPercent} />}
          {composition.length > 0 && <Composition classes={composition} formatNumber={formatNumber} formatPercent={formatPercent} />}
        </div>}
        <BenchmarkDetails rows={rows} selectedModel={meta?.selectedModel} sources={benchmark ? sources : fallbackSources}
          confidence={benchmark?.confidenceAtLeast90} formatNumber={formatNumber} formatPercent={formatPercent} />
      </> : <p className="state-note" role="status">{metaError ? 'Data pengujian belum bisa dimuat. Muat ulang halaman untuk mencoba lagi.' : 'Memuat data pengujian…'}</p>}
    </div>
  </section>;
}
