# agent-intern Writeup

## Design Decisions

**LLM-as-judge for everything**: Planning, tool selection, result validation, retry revision, reporting, and monitoring all use the same LLM via structured JSON prompts. This keeps the codebase small (~500 LOC) and avoids hand-coded heuristics.

**JSON-first protocol**: All LLM interactions request and return JSON. A lightweight repair stripper handles code fences and trailing commas (2 retries). This is more robust than regex parsing.

**Judge-driven retry**: The executor doesn't hardcode retry logic. Instead, a judge LLM evaluates each tool result and optionally supplies revised arguments. Max 2 retries per step.

**Structured logging**: Every event (plan, tool call, judgment, retry, report) is printed to stdout *and* appended as JSONL to `logs/run_<ts>.jsonl`. Enables debugging, auditing, and offline analysis.

**Three tools only**: Wikipedia search, safe AST calculator, file reader. Enough for multi-step reasoning without a sprawling tool surface.

**Monitoring via synthetic traces**: `eval/gen_traces.py` asks the LLM to generate labeled traces (ok, timeout, invalid_response, empty_result, loop, ambiguous_goal). The same LLM judges them. This validates the judge itself.

## Limitations

- No persistent memory across runs
- No parallel tool execution
- Judge can hallucinate; no ground-truth verification for monitoring metrics
- Synthetic traces reflect LLM's *concept* of failures, not real distributions
- Single-model dependency (all roles use same `LLM_MODEL`)
- No authentication/authorization for tools

## Next Steps

- Add vector memory for cross-run context
- Implement tool parallelism for independent steps
- Add human-in-the-loop approval for high-stakes tools
- Calibrate judge with real failure traces from production logs
- Support multiple models per role (planner vs executor vs judge)

## Results

<!-- Fill in after running make_samples.sh and monitor.py -->

| Metric | Value |
|--------|-------|
| Sample runs completed |  |
| Monitoring macro F1 |  |
| Monitoring accuracy |  |
| Test suite status |  |