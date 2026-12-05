import assert from "node:assert/strict";
import { once } from "node:events";
import { test, before, after } from "node:test";
import { createPredictionServer } from "../index.mjs";

let server;
let base;

before(async () => {
  server = createPredictionServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  base = "http://127.0.0.1:" + server.address().port;
});

after(async () => {
  server.close();
  await once(server, "close");
});

async function post(task, payload) {
  return fetch(base + "/api/" + task + "/predict", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

test("three models classify mixed Indonesian and English", async () => {
  const meta = await fetch(base + "/api/sentiment/meta");
  assert.equal(meta.status, 200);
  const modelMeta = await meta.json();
  if (modelMeta.ratingBenchmark) {
    const ratings = modelMeta.ratingBenchmark;
    assert.equal(ratings.count, 1_000_000);
    assert.equal(ratings.sources.reduce((sum, source) => sum + source.count, 0), ratings.count);
    assert.deepEqual(Object.keys(ratings.models).sort(), ["mlp", "nb", "svm"]);
    for (const result of Object.values(ratings.models)) {
      assert.equal(result.accuracy, result.correct / ratings.count);
      assert.ok(result.macroF1 >= 0 && result.macroF1 <= 1);
    }
  }
  const benchmark = modelMeta.webBenchmark;
  if (benchmark) {
    assert.equal(benchmark.sources.reduce((total, source) => total + source.count, 0), benchmark.count);
    if (benchmark.id === "combined-final") {
      assert.ok(benchmark.count >= 5_000_000);
      assert.ok(benchmark.sources.length > 25);
      assert.ok(benchmark.sources.every(source => source.count > 0 && source.count <= benchmark.count / 10));
      for (const row of Object.values(benchmark.models)) {
        assert.equal(row.count, benchmark.count);
        assert.equal(row.accuracy, row.correct / benchmark.count);
      }
    } else if (["all-20-v1", "all-21-v1"].includes(benchmark.id)) {
      assert.ok(Number.isInteger(benchmark.count) && benchmark.count > 10014);
      const expectedSourceCount = benchmark.id === "all-21-v1" ? 21 : 20;
      assert.equal(benchmark.sources.length, expectedSourceCount);
      assert.equal(new Set(benchmark.sources.map(({ name }) => name)).size, expectedSourceCount);
      for (const { name, url, count, labelMethod } of benchmark.sources) {
        assert.ok(name && /^https:\/\//.test(url));
        assert.ok(Number.isInteger(count) && count > 0);
        assert.ok(typeof labelMethod === "string" && labelMethod.trim().length);
      }
      if (benchmark.humanLabelCount !== undefined) {
        assert.ok(Number.isInteger(benchmark.humanLabelCount) && benchmark.humanLabelCount > 0);
        assert.ok(benchmark.humanLabelCount <= benchmark.count);
      }
    } else {
      assert.equal(benchmark.count, 10014);
    }
    if (benchmark.id === "reviews-10014") {
      assert.deepEqual(Object.fromEntries(benchmark.sources.map(({ name, count }) => [name, count])), {
        "Google Play": 2829,
        Indonglish: 950,
        Shopee: 3000,
        "Ulasan telemedisin": 3235,
      });
    }
    if (benchmark.id === "all-21-v1") {
      assert.equal(benchmark.mainCount, 17429);
      assert.ok(benchmark.diagnostic.count > 0);
      assert.equal(benchmark.count, benchmark.mainCount + benchmark.diagnostic.count);
      assert.ok(benchmark.sources.some(({ url }) => url.includes("/fufufufafafa/fufufafa-memorable-quotes/")));
      assert.deepEqual(Object.keys(benchmark.diagnostic.models).sort(), ["mlp", "nb", "svm"]);
    }
    if (benchmark.confidenceAtLeast90) {
      assert.deepEqual(Object.keys(benchmark.confidenceAtLeast90).sort(), ["mlp", "nb", "svm"]);
      for (const row of Object.values(benchmark.confidenceAtLeast90)) {
        assert.ok(row.count > 0 && row.count <= (benchmark.mainCount ?? benchmark.count));
        assert.ok(row.meanTopScore >= 0.9 && row.meanTopScore <= 1);
        assert.equal(row.observedAccuracy, row.correct / row.count);
      }
    }
    const ranked = Object.keys(benchmark.models).sort((first, second) => {
      const a = benchmark.models[first];
      const b = benchmark.models[second];
      return b.macroF1 - a.macroF1 || b.accuracy - a.accuracy;
    });
    assert.equal(modelMeta.selectedModel, ranked[0]);
  } else {
    assert.equal(modelMeta.selectedModel, "svm");
  }
  const results = await Promise.all([
    post("sentiment", { text: "Fiturnya simple banget dan everything works as expected." }),
    post("sentiment", { text: "Meeting hari ini mulai jam 10.00 di ruang tiga." }),
    post("sentiment", { text: "This app is awful, sering error dan sama sekali nggak bisa dipakai." }),
  ]);
  for (const response of results) assert.equal(response.status, 200);
  const predictions = await Promise.all(results.map(response => response.json()));
  const classifiers = ["mlp", "nb", "svm"];
  assert.deepEqual(Object.keys(modelMeta.metrics).sort(), classifiers);
  assert.equal(modelMeta.metrics.nb.name, "Multinomial Naive Bayes");
  assert.equal(modelMeta.metrics.svm.name, "Linear SVM");
  assert.equal(modelMeta.metrics.mlp.name, "Neural Network (MLP)");
  assert.ok(Number.isFinite(modelMeta.metrics.mlp.test.macroF1));
  assert.ok(Number.isFinite(modelMeta.metrics.mlp.testCodeMixed.macroF1));
  for (const [index, label] of ["positive", "neutral", "negative"].entries()) {
    const prediction = predictions[index];
    assert.equal(prediction.selectedModel, modelMeta.selectedModel);
    assert.equal(prediction.label, label);
    assert.deepEqual(Object.keys(prediction.models).sort(), classifiers);
    for (const model of Object.values(prediction.models)) {
      const probabilities = Object.values(model.scores);
      assert.equal(probabilities.length, 3);
      assert.ok(probabilities.every(value => Number.isFinite(value) && value >= 0 && value <= 1));
      assert.ok(Math.abs(probabilities.reduce((sum, value) => sum + value, 0) - 1) < 1e-6);
      assert.equal(model.scores[model.label], Math.max(...probabilities));
    }
  }
  assert.equal((await post("sentiment", { text: "   " })).status, 400);
});

test("capitalization agrees and clear ironic praise carries a context note", async () => {
  const text = "Mantap, checkout gagal terus dan support nggak balas.";
  const cases = [
    text,
    text.toUpperCase(),
    text.toLowerCase(),
    "Pelayanannya bagus, tapi pilihan warnanya sedikit.",
  ];
  const responses = await Promise.all(cases.map(value => post("sentiment", { text: value })));
  for (const response of responses) assert.equal(response.status, 200);
  const [mixed, upper, lower, sincere] = await Promise.all(responses.map(response => response.json()));
  assert.deepEqual(upper, mixed);
  assert.deepEqual(lower, mixed);
  assert.ok(Object.values(mixed.models).every(model => model.label === "negative"));
  assert.match(mixed.contextNote, /mungkin bernada sarkastik/);
  assert.equal(sincere.contextNote, undefined);
});

test("the disagreement flag follows the actual model labels", async () => {
  for (const text of [
    "Wah, cepet banget balasnya. Pertanyaanku baru dijawab tiga hari kemudian",
    "Bagus sih, cuma gue masih mikir mau beli lagi.",
    "Terima kasih, sangat membantu.",
  ]) {
    const response = await post("sentiment", { text });
    assert.equal(response.status, 200);
    const result = await response.json();
    const labels = new Set(Object.values(result.models).map(model => model.label));
    assert.equal(result.review.disagreement, labels.size > 1);
    assert.equal(result.label, result.models[result.selectedModel].label);
  }
});

test("ironic praise follows unresolved events, with negation and recovery controls", async () => {
  const sarcastic = [
    "Exactly what I needed: aplikasi ke-reset sendiri setelah satu jam ngisi formulir.",
    "Luar biasa efisien, berkas ini harus bolak-balik tiga kali.",
  ];
  for (const text of sarcastic) {
    const response = await post("sentiment", { text });
    const result = await response.json();
    assert.equal(response.status, 200);
    assert.equal(result.label, "negative");
    assert.match(result.contextNote, /mungkin bernada sarkastik/);
  }
  const controls = [
    "Great, the show wasn’t cancelled.",
    "Mantap, barangnya tidak rusak dan datang sesuai jadwal.",
    "Keren, masalahnya sudah selesai sejak tadi walau sempat gagal login.",
  ];
  for (const text of controls) {
    const response = await post("sentiment", { text });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).contextNote, undefined);
  }
});

test("reply speed and an explicit change from expectation carry different sentiment", async () => {
  const cases = [
    ["Wah, cepet banget balasnya. Pertanyaanku baru dijawab tiga hari kemudian", "negative", /sarkastik/],
    ["Wah, cepet banget balasnya. Pertanyaanku dijawab dalam lima menit.", "positive", null],
    ["Tiket saya baru dijawab setelah tiga hari.", "neutral", null],
    ["Gue kira bakal jelek, ternyata hasilnya rapi banget. Puas sih", "positive", /dugaan awal/],
    ["Kukira bakal bagus, ternyata hasilnya masih jelek dan bikin kecewa.", "negative", /dugaan awal/],
    ["Gw kira bakal zonk. Eh ternyata rapi juga. Salut dah, niat bikinnya", "positive", /dugaan awal/],
    ["Gw kira bakal bagus. Eh, ternyata hasilnya rusak dan bikin kecewa.", "negative", /dugaan awal/],
    ["Gw kira rapatnya hari Senin. Eh, ternyata hari Selasa jam 10.", "neutral", /dugaan awal/],
  ];
  for (const [text, label, note] of cases) {
    const response = await post("sentiment", { text });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.models.nb.label, label, text);
    assert.equal(result.models.svm.label, label, text);
    if (note) assert.match(result.contextNote, note);
    else assert.equal(result.contextNote, undefined);
  }
});

test("targeted taunts, literal descriptions and denied insults use different context", async () => {
  for (const text of ["bapak kw rumah kardus", "BOKAP LU, rumahnya kardus!", "Dasar pecundang!", "Otakmu kosong"]) {
    const response = await post("sentiment", { text });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.match(result.contextNote, /ejekan langsung/);
    for (const model of Object.values(result.models)) {
      assert.equal(model.label, "negative", text);
      assert.ok(model.beforeContext.score >= 0 && model.beforeContext.score <= 1);
    }
  }
  for (const text of [
    "Bapak sedang membuat rumah kardus untuk tugas sekolah.",
    "Bapak beli jam KW di toko.",
    "Bapak kamu tinggal di rumah kardus?",
    "Apa arti kata bodoh?",
    "Contoh kalimat dalam artikel itu adalah “dasar pecundang”.",
    "Anjir, desainnya keren banget!",
  ]) {
    const result = await (await post("sentiment", { text })).json();
    assert.ok(result.models, text);
    assert.equal(result.contextNote, undefined, text);
  }
  const reassurance = await (await post("sentiment", { text: "Kamu bukan orang bodoh, kamu hebat." })).json();
  assert.match(reassurance.contextNote, /menyangkal hinaan/);
  assert.equal(reassurance.models.svm.label, "positive");
});

test("identity alone is neutral and a direct taunting address changes the reading", async () => {
  for (const term of ["gay", "lesbian", "Yahudi", "Muslim", "orang Israel", "orang Palestina"]) {
    for (const [text, label] of [
      ["kamu " + term, "neutral"],
      ["Apakah dia " + term + "?", "neutral"],
      ["DASAR, kamu " + term + "!", "negative"],
    ]) {
      const response = await post("sentiment", { text });
      assert.equal(response.status, 200);
      const result = await response.json();
      assert.equal(result.label, label, text);
      assert.equal(result.contextDecision, label);
      for (const model of Object.values(result.models)) {
        assert.equal(model.scores[model.label], Math.max(...Object.values(model.scores)));
      }
    }
  }
  for (const text of ["Aku bangga sama kamu yang gay", "Apa dasar hukum kebijakan itu?", "Dia mengutip kata “dasar kamu gay”."]) {
    const response = await post("sentiment", { text });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).contextDecision, undefined);
  }
});

test("JSON body and endpoint errors return a usable response", async () => {
  const invalid = await fetch(base + "/api/sentiment/predict", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "[]",
  });
  assert.equal(invalid.status, 400);
  assert.equal(typeof (await invalid.json()).error, "string");
  const getPrediction = await fetch(base + "/api/sentiment/predict");
  assert.equal(getPrediction.status, 405);
  assert.equal(getPrediction.headers.get("Allow"), "POST");
  assert.equal((await fetch(base + "/api/ispu/meta")).status, 404);
});
