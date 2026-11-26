# agent-intern Architecture

```mermaid
flowchart TD
    CLI[CLI<br/>argparse] --> Planner
    Planner[Planner<br/>LLM → JSON steps] --> Executor
    Executor[Executor<br/>Loop + Judge] --> Tools
    Tools[Tools<br/>web_search, calculator, file_reader] --> Executor
    Executor --> Retry{Retry?\nmax 2}
    Retry -->|yes| Executor
    Retry -->|no| Reporter
    Executor --> Logger
    Logger[Logger<br/>JSONL → logs/] --> Reporter
    Reporter[Reporter<br/>LLM → report.md/json] --> Output[report.md + report.json]

    subgraph Monitoring
        Monitor[Monitor<br/>LLM Judge → metrics]
        GenTraces[gen_traces.py<br/>~20 synthetic traces]
        Eval[eval/monitoring_report.md<br/>precision/recall/F1 + confusion matrix]
    end

    GenTraces --> Monitor
    Monitor --> Eval
```

## Components

| Component | File | Responsibility |
|-----------|------|----------------|
| CLI | `agent.py` | Parse args, orchestrate run |
| Planner | `agent.py:plan()` | LLM returns JSON step array |
| Executor | `agent.py:execute_step()` | Per-step tool selection, judge, retry |
| Tools | `tools.py` | web_search (Wikipedia), calculator (AST), file_reader |
| Retry | `agent.py` | Judge-driven, max 2 retries with revised args |
| Logger | `agent.py:log_event()` | Print + append JSONL to `logs/run_<ts>.jsonl` |
| Reporter | `agent.py:generate_report()` | LLM writes final answer to `report.md` + `report.json` |
| Monitor | `monitor.py` | LLM judge classifies failure types |
| Eval | `eval/gen_traces.py`, `monitor.py` | Synthetic traces → metrics report |

## Data Flow

1. **User** runs `python agent.py "goal" [--inject-failure]`
2. **Planner** calls LLM → returns step array (printed as planning trace)
3. **Executor** iterates steps:
   - LLM picks tool + args (or null)
   - Tool executes (with injected failure if flag set)
   - **Judge** LLM validates result → valid → next step; invalid → retry with revised args (max 2)
   - All events logged as JSONL
4. **Reporter** LLM synthesizes `report.md` + `report.json`
5. **Monitor** (offline): `python -m eval.gen_traces` → `python monitor.py` → `eval/monitoring_report.md`