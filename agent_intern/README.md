# agent-intern

Minimal agentic AI project with planning, execution, retry, logging, reporting, and monitoring.

## Quick Start (Windows PowerShell)

```powershell
# 1. Install dependencies
npm install

# 2. Configure LLM (from project root)
# Copy the example to create your .env at the project root
Copy-Item agent_intern/.env.example .env
# Edit .env with your API key (OpenRouter default, or Gemini/Groq/xAI)
notepad .env

# 3. Run agent (from project root)
node agent_intern/agent.js "Find the population of Tokyo and calculate 10% of it"

# 4. Run with injected failure (tests retry logic)
node agent_intern/agent.js "Calculate 2 + 2" --inject-failure

# 5. Run tests (offline, LLM mocked)
npm test

# 6. Generate monitoring evaluation (requires LLM_API_KEY)
npm run gen-traces
npm run monitor
# Results in eval/monitoring_report.md

# 7. Generate sample runs (requires LLM_API_KEY)
npm run make-samples
# Outputs in samples/

# 8. Generate architecture diagram
npm run architecture
# Outputs docs/architecture.mermaid and docs/architecture.html
```

## Assumptions

- **Live public APIs**: Wikipedia API (no key), LLM endpoint (requires key in `.env`)
- **Synthetic traces**: `eval/gen_traces.js` uses the LLM to generate ~20 labeled traces for monitoring evaluation
- **Injected failure**: `--inject-failure` makes the first tool call time out (tests retry/recovery)
- **Rate limits**: LLM client backs off on 429 (exponential backoff, max 3 attempts)
- **Offline tests**: `tests/` mock the LLM and tools — no API calls

## Project Structure

```
agent_intern/
├── agent.js              # CLI, planner, executor, reporter
├── tools.js              # web_search, calculator, file_reader
├── llm.js                # OpenAI-compatible client, JSON repair, backoff
├── monitor.js            # LLM judge + metrics
├── make_samples.js       # Runs 3 sample goals
├── eval/
│   ├── gen_traces.js     # Synthetic trace generation
│   └── __init__.py       # (empty, for package compatibility)
├── tests/                # Offline unit tests (mocked LLM)
│   ├── agent.test.js
│   ├── llm.test.js
│   ├── tools.test.js
│   ├── monitor.test.js
│   └── gen_traces.test.js
├── docs/
│   ├── gen_architecture.js  # Generates architecture.mermaid + architecture.html
│   ├── architecture.mermaid # Mermaid diagram
│   └── architecture.html    # Renderable HTML
├── ARCHITECTURE.md       # Mermaid diagram + component table
├── package.json
├── .env.example
├── .gitignore
└── WRITEUP.md
```

## Outputs

- `report.md` / `report.json` — Final answer per run
- `logs/run_<timestamp>.jsonl` — Full event log (plan, tool calls, judgments, retries)
- `eval/monitoring_report.md` — Precision/recall/F1 + confusion matrix
- `samples/` — Sample runs from `npm run make-samples`

## Architecture

See [ARCHITECTURE.md](ARCHITECTURE.md) for the Mermaid diagram and component table.

### Components

| Component | File | Responsibility |
|-----------|------|----------------|
| CLI | `agent.js` | Parse args, orchestrate run |
| Planner | `agent.js:plan()` | LLM returns JSON step array |
| Executor | `agent.js:executeStep()` | Per-step tool selection, judge, retry |
| Tools | `tools.js` | web_search (Wikipedia), calculator (safe eval), file_reader |
| Retry | `agent.js` | Judge-driven, max 2 retries with revised args |
| Logger | `agent.js:logEvent()` | Print + append JSONL to `logs/run_<ts>.jsonl` |
| Reporter | `agent.js:generateReport()` | LLM writes final answer to `report.md` + `report.json` |
| Monitor | `monitor.js` | LLM judge classifies failure types |
| Eval | `eval/gen_traces.js`, `monitor.js` | Synthetic traces → metrics report |

### Data Flow

1. **User** runs `node agent.js "goal" [--inject-failure]`
2. **Planner** calls LLM → returns step array (printed as planning trace)
3. **Executor** iterates steps:
   - LLM picks tool + args (or null)
   - Tool executes (with injected failure if flag set)
   - **Judge** LLM validates result → valid → next step; invalid → retry with revised args (max 2)
   - All events logged as JSONL
4. **Reporter** LLM synthesizes `report.md` + `report.json`
5. **Monitor** (offline): `npm run gen-traces` → `npm run monitor` → `eval/monitoring_report.md`

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `LLM_BASE_URL` | `https://api.x.ai/v1` | OpenAI-compatible API base URL |
| `LLM_API_KEY` | *(required)* | API key for LLM provider |
| `LLM_MODEL` | `grok-beta` | Model name to use |

Supported providers (OpenAI-compatible):
- **xAI Grok**: `https://api.x.ai/v1` (default)
- **Google Gemini**: `https://generativelanguage.googleapis.com/v1beta/openai/`
- **Groq**: `https://api.groq.com/openai/v1`

## Testing

Tests use Node.js built-in test runner with mocking. Run with:

```powershell
npm test
```

All tests are offline — they mock the LLM and external APIs.