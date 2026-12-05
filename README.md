# Indonesian Sentiment

Classify Indonesian and Indonesian–English comments as positive, neutral, or negative. Compare Multinomial Naive Bayes, Linear SVM, and a Neural Network (MLP) at an interactive 3D harbor, then launch into orbit to explore their benchmark scores.

[Live demo](https://indonesian-sentiment.vercel.app/sentiment) · [Open in Google Colab](https://colab.research.google.com/drive/1a42j1yYhXLnG4Cqj7jRbmxsWsNZodn9Y)

## Run locally

Use Python 3.13 and Node.js 22.12 or newer. Create and activate a virtual environment named `.venv`, then run:

```sh
python -m pip install -r requirements.txt
npm ci
npm run dev
```

Open the [sentiment demo](http://127.0.0.1:4430/sentiment) or [benchmark](http://127.0.0.1:4430/benchmark). The trained models are included.

## Build for Vercel

The prediction function bundles `mlp-inference.joblib`. Regenerate it and its SHA-256 manifest whenever the full `mlp.joblib` changes.

```sh
python -m scripts.compact_mlp
node scripts/check-vercel-model.mjs
```

Include `mlp-inference.joblib` and `mlp-inference-manifest.json` in the release. The Vercel build checks both model files against the manifest before running Vite.


## Evaluation

| Model | Accuracy | Macro F1 |
| --- | ---: | ---: |
| Multinomial Naive Bayes | 69.79% | 55.06% |
| Linear SVM | 71.80% | 58.87% |
| **Neural Network (MLP)** | **73.44%** | **60.86%** |

The benchmark covers 6,426,289 texts with human annotations and review rating labels.
