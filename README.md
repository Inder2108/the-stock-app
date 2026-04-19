# SimpleScreening

Multi-company stock screening dashboard with Playwright scraping, and now
local-LLM powered document analysis.

## Features

- Scrape Screener.in company pages (financials, shareholding, price) via
  Playwright and view them in a dashboard.
- **PDF upload + AI analysis (new)** — drop annual reports, presentations,
  concall transcripts, etc. per company and have them analyzed by a locally
  running Gemma model via MLX.
- **Review-first workflow (new)** — every analysis lands as *pending* and
  only contributes to the company's analyzed data set once you accept it.
- **Chronological timeline (new)** — dated events from accepted analyses
  are merged into a per-company timeline.
- **AI Evaluate (new)** — generate a long-form investment evaluation
  across 11 criteria (entry/exit points, risk, moat, management,
  financial health, growth, valuation, red flags, …) from the final data.

## Requirements

- Node.js 18+
- Python 3.10+
- **Apple Silicon Mac** for the AI features (MLX is Apple-only). The app
  still runs everywhere without AI; upload/evaluate calls will simply
  return a clean 503 off-platform.
- Python packages for the LLM sidecar (only needed for AI features):

  ```bash
  pip install mlx mlx-lm
  ```

  The default model is `google/gemma-4-e4b-it` (override with the
  `MLX_MODEL` env var).

## Run

```bash
npm install
npm start   # dashboard on http://localhost:3000
```

Environment variables:

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `PYTHON_BIN` | `python3` | Python interpreter used for the MLX sidecar |
| `MLX_MODEL` | `google/gemma-4-e4b-it` | Model loaded by `mlx_lm.load` |
| `MLX_TIMEOUT_MS` | `300000` | Kill the sidecar if a single request exceeds this |
| `MLX_MAX_PDF_CHARS` | `60000` | Truncate extracted PDF text before analysis |

## API

### Companies
- `GET /api/companies` — list
- `GET /api/companies/:code` — full company view
- `POST /api/companies { url }` — scrape by Screener URL
- `DELETE /api/companies/:code`

### PDF analysis (AI)
- `POST /api/companies/:code/pdfs` (multipart field `pdf`) — upload + analyze
- `GET /api/companies/:code/analyses` — `{ pending, accepted }`
- `POST /api/companies/:code/analyses/:id/accept`
- `POST /api/companies/:code/analyses/:id/reject`
- `DELETE /api/companies/:code/analyses/:id` — remove an accepted analysis
- `GET /api/companies/:code/timeline` — sorted events from accepted data

### AI Evaluate
- `POST /api/companies/:code/ai-evaluate` — run evaluation against the
  company's financials + accepted analyses
- `GET /api/companies/:code/ai-evaluate` — cached result

## Data layout

```
playwright/output/<CODE>/
  export.xlsx, shareholding.json, scraped_data.json      (scraped)
  pdfs/<id>.pdf, <id>.meta.json                          (uploads)
  analyses/pending/<id>.json                             (awaiting review)
  analyses/accepted/<id>.json                            (review-approved)
  ai_evaluate.json                                       (last AI Evaluate)
```
