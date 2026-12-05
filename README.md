# Indonesian Sentiment

Classify Indonesian and Indonesian–English comments with Multinomial Naive Bayes and Linear SVM. The site compares both predictions and can flag some sarcastic phrasing.

[Run the notebook in Google Colab](https://colab.research.google.com/drive/1a42j1yYhXLnG4Cqj7jRbmxsWsNZodn9Y)

## Run locally

Use Python 3.12 or 3.13 and Node.js 22 or newer. Create and activate a virtual environment named `.venv`, then run:

```sh
python -m pip install -r requirements.txt
python ml/sentiment/train.py --cache .cache/smsa --download
npm ci
npm run dev
```

Open [the local app](http://127.0.0.1:4430). Run `npm test` after training.

Training fetches the pinned [SmSA](https://aclanthology.org/2020.aacl-main.85/), [code-mixed corpus](https://doi.org/10.5281/zenodo.20695458), and [InSet lexicon](https://github.com/fajri91/InSet) sources. Sarcasm can depend on context outside the comment.
