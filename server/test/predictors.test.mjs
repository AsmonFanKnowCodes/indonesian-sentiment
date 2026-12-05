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

test("only the two retained models classify mixed Indonesian and English", async () => {
  const meta = await fetch(base + "/api/sentiment/meta");
  assert.equal(meta.status, 200);
  const modelMeta = await meta.json();
  assert.equal(modelMeta.selectedModel, "svm");
  const results = await Promise.all([
    post("sentiment", { text: "Fiturnya simple banget dan everything works as expected." }),
    post("sentiment", { text: "Meeting hari ini mulai jam 10.00 di ruang tiga." }),
    post("sentiment", { text: "This app is awful, sering error dan sama sekali nggak bisa dipakai." }),
  ]);
  for (const response of results) assert.equal(response.status, 200);
  const predictions = await Promise.all(results.map(response => response.json()));
  const classifiers = ["nb", "svm"];
  assert.deepEqual(Object.keys(modelMeta.metrics).sort(), classifiers);
  assert.equal(modelMeta.metrics.nb.name, "Multinomial Naive Bayes");
  assert.equal(modelMeta.metrics.svm.name, "Linear SVM");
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
});
