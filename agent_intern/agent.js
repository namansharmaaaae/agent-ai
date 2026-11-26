import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import * as llmModule from './llm.js';
import * as toolsModule from './tools.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const LOG_DIR = path.join(__dirname, 'logs');

// Default max execution time for the complete agent run (in milliseconds)
const DEFAULT_MAX_RUN_TIME_MS = 5 * 60 * 1000; // 5 minutes

async function ensureLogDir() {
  try {
    await fs.mkdir(LOG_DIR, { recursive: true });
  } catch {
    // Directory might already exist
  }
}

async function logEvent(event) {
  await ensureLogDir();
  const timestamp = new Date().toISOString();
  const eventWithTimestamp = { ...event, timestamp };
  console.log(JSON.stringify(eventWithTimestamp));

  const logFile = path.join(LOG_DIR, `run_${new Date().toISOString().replace(/[:.]/g, '-')}.jsonl`);
  await fs.appendFile(logFile, JSON.stringify(eventWithTimestamp) + '\n', 'utf-8');
}

const PLAN_PROMPT = `You are a planner. Given a goal, return a JSON array of steps.
Each step: {"step": int, "description": str, "tool": str|null, "args": object|null, "optional": bool}
Tools available: web_search, calculator, file_reader.
Only use tools when necessary. Mark web_search steps as "optional": true if the information could be answered from general knowledge.
Return ONLY the JSON array.`;

const EXECUTE_PROMPT = `You are an executor. Given a step and available tools, choose the tool and arguments.
Return JSON: {"tool": str, "args": object, "reasoning": str}
If no tool needed, return {"tool": null, "args": {}, "reasoning": str}`;

const JUDGE_PROMPT = `You are a judge. Given a step description, tool result, and expected outcome, judge if the result is valid.
Return JSON: {"valid": bool, "reason": str, "retry_args": object|null}
If invalid but retryable, provide retry_args for a revised tool call.
If invalid and not retryable, valid=false, retry_args=null.`;

const REPORT_PROMPT = `You are a reporter. Given the goal, plan, all steps with tool calls, results, failures, and recoveries,
write a final answer in Markdown. Also return JSON with the same info.

CRITICAL INSTRUCTIONS FOR CITATIONS AND REFERENCES:
1. If web search was used and returned results, you MUST include a "## References" section at the end of the report
2. Each reference must be numbered [1], [2], etc. and include: title, URL, and a brief description of what information it provided
3. In the main body, cite sources inline using bracketed numbers like [1], [2] that correspond to the References section
4. ONLY cite sources that were actually returned by the web_search tool - do NOT invent URLs, titles, or sources
5. If web search failed or returned no results, clearly state at the end: "Note: This report is based on internal model knowledge as web search was unavailable."
6. Ensure every claim in the report that cites a source is actually supported by that source's content
7. Do not cite sources for general knowledge that doesn't require attribution
8. If any research steps failed, include a "## Failed Research Steps" section listing the failed steps and their errors

Return ONLY valid JSON. No markdown code fences. No extra text.
JSON format: {"report_md": "string with markdown content", "report_json": {"goal": "string", "plan": [], "steps": [], "failures": [], "recoveries": [], "failed_research": [], "answer": "string"}}`;

async function plan(goal, callLlmFn = llmModule.callLlm) {
  const messages = [
    { role: 'system', content: PLAN_PROMPT },
    { role: 'user', content: `Goal: ${goal}` },
  ];
  const result = await callLlmFn(messages);
  await logEvent({ type: 'plan', goal, steps: result });
  return result;
}

function createProgressEvent(type, data, runStartTime) {
  const elapsedMs = Date.now() - runStartTime;
  return {
    type,
    data: {
      ...data,
      elapsedMs,
      elapsedSec: Math.round(elapsedMs / 1000),
    },
    timestamp: new Date().toISOString(),
  };
}

async function executeStep(step, injectFailure, failureInjected, runStartTime, progressCallback, callLlmFn = llmModule.callLlm, executeToolFn = toolsModule.executeTool) {
  // Backward compatibility: if runStartTime is a function, it's actually callLlmFn (old signature)
  if (typeof runStartTime === 'function') {
    executeToolFn = progressCallback;
    callLlmFn = runStartTime;
    runStartTime = Date.now();
    progressCallback = null;
  }

  const stepNum = step.step;
  const desc = step.description;
  const toolName = step.tool;
  const args = step.args || {};
  const isOptional = step.optional === true;

  await logEvent({ type: 'step_start', step: stepNum, description: desc, tool: toolName, args, optional: isOptional });

  if (progressCallback) {
    progressCallback(createProgressEvent('step_start', { step: stepNum, description: desc, tool: toolName, args, optional: isOptional }, runStartTime));
  }

  if (!toolName) {
    await logEvent({ type: 'step_result', step: stepNum, result: { ok: true, data: 'no tool needed' } });
    if (progressCallback) {
      progressCallback(createProgressEvent('step_result', { step: stepNum, ok: true, tool: null, attempts: 0 }, runStartTime));
    }
    return { ok: true, data: 'no tool needed', tool: null, args: {}, attempts: 0 };
  }

  // Max retries for tool execution (judge-driven retries)
  const maxAttempts = 3;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const attemptNum = attempt + 1;

    if (progressCallback) {
      progressCallback(createProgressEvent('tool_call', { step: stepNum, attempt: attemptNum, tool: toolName, args }, runStartTime));
    }

    const result = await executeToolFn(toolName, args, injectFailure, failureInjected);
    await logEvent({ type: 'tool_call', step: stepNum, attempt: attemptNum, tool: toolName, args, result });

    // Check for empty results from web_search - fail fast without judge retry
    if (toolName === 'web_search' && result.ok === false && result.emptyResults === true) {
      await logEvent({ type: 'step_failed', step: stepNum, reason: result.error, attempts: attemptNum, emptyResults: true });
      if (progressCallback) {
        progressCallback(createProgressEvent('step_failed', { step: stepNum, error: result.error, tool: toolName, attempts: attemptNum, emptyResults: true }, runStartTime));
      }
      // For optional research steps, don't fail the whole run - just mark as skipped
      if (isOptional) {
        return { ok: false, error: result.error, tool: toolName, args, attempts: attemptNum, skipped: true, optional: true };
      }
      return { ok: false, error: result.error, tool: toolName, args, attempts: attemptNum, emptyResults: true };
    }

    const judgeMessages = [
      { role: 'system', content: JUDGE_PROMPT },
      { role: 'user', content: JSON.stringify({ step: desc, tool: toolName, args, result }) },
    ];
    const judgment = await callLlmFn(judgeMessages);
    await logEvent({ type: 'judgment', step: stepNum, attempt: attemptNum, judgment });

    if (judgment.valid === true) {
      return { ok: true, data: result.data, tool: toolName, args, attempts: attemptNum };
    }

    const retryArgs = judgment.retry_args;
    if (retryArgs && attempt < maxAttempts - 1) {
      Object.assign(args, retryArgs);
      await logEvent({ type: 'retry', step: stepNum, attempt: attemptNum, new_args: args });
      if (progressCallback) {
        progressCallback(createProgressEvent('retry', { step: stepNum, attempt: attemptNum, new_args: args, tool: toolName }, runStartTime));
      }
      continue;
    }

    await logEvent({ type: 'step_failed', step: stepNum, reason: judgment.reason, attempts: attemptNum });
    if (progressCallback) {
      progressCallback(createProgressEvent('step_failed', { step: stepNum, error: judgment.reason || 'step failed', tool: toolName, args, attempts: attemptNum }, runStartTime));
    }
    // For optional research steps, don't fail the whole run
    if (isOptional) {
      return { ok: false, error: judgment.reason || 'step failed', tool: toolName, args, attempts: attemptNum, skipped: true, optional: true };
    }
    return { ok: false, error: judgment.reason || 'step failed', tool: toolName, args, attempts: attemptNum };
  }

  const errorMsg = 'max retries exceeded';
  await logEvent({ type: 'step_failed', step: stepNum, reason: errorMsg, attempts: maxAttempts });
  if (progressCallback) {
    progressCallback(createProgressEvent('step_failed', { step: stepNum, error: errorMsg, tool: toolName, args, attempts: maxAttempts }, runStartTime));
  }
  if (isOptional) {
    return { ok: false, error: errorMsg, tool: toolName, args, attempts: maxAttempts, skipped: true, optional: true };
  }
  return { ok: false, error: errorMsg, tool: toolName, args, attempts: maxAttempts };
}

async function generateReport(goal, planSteps, stepResults, callLlmFn = llmModule.callLlm) {
  // Extract failed research steps for the report
  const failedResearch = stepResults.filter(s => s.tool === 'web_search' && !s.ok);

  const messages = [
    { role: 'system', content: REPORT_PROMPT },
    { role: 'user', content: JSON.stringify({ goal, plan: planSteps, steps: stepResults, failedResearch }) },
  ];
  const result = await callLlmFn(messages);
  await logEvent({ type: 'report', goal, report: result });
  return result;
}

/**
 * Run the agent with a goal, with optional progress callback and max execution time.
 * @param {string} goal - The research goal
 * @param {Object} options - Configuration options
 * @param {boolean} options.injectFailure - Whether to inject a failure for testing
 * @param {number} options.maxRunTimeMs - Maximum execution time in milliseconds (default: 5 minutes)
 * @param {Function} options.progressCallback - Callback function for progress events
 * @param {Function} options.callLlmFn - LLM function for testing
 * @param {Function} options.executeToolFn - Tool execution function for testing
 * @returns {Promise<Object>} Result containing report, step results, and metadata
 */
export async function runAgent(goal, options = {}) {
  const {
    injectFailure = false,
    maxRunTimeMs = DEFAULT_MAX_RUN_TIME_MS,
    progressCallback,
    callLlmFn = llmModule.callLlm,
    executeToolFn = toolsModule.executeTool,
  } = options;

  const runStartTime = Date.now();
  const failureInjected = [false];

  // Create a timeout promise that rejects after maxRunTimeMs
  const timeoutPromise = new Promise((_, reject) => {
    setTimeout(() => reject(new Error(`Agent run exceeded maximum execution time of ${maxRunTimeMs}ms`)), maxRunTimeMs);
  });

  const runPromise = (async () => {
    await logEvent({ type: 'run_start', goal, inject_failure: injectFailure, maxRunTimeMs });

    if (progressCallback) {
      progressCallback(createProgressEvent('status', { status: 'planning', message: 'Planning steps...' }, runStartTime));
    }

    const planSteps = await plan(goal, callLlmFn);

    if (progressCallback) {
      progressCallback(createProgressEvent('plan', { steps: planSteps }, runStartTime));
    }

    const stepResults = [];
    for (const step of planSteps) {
      // Check if we've exceeded max run time before each step
      if (Date.now() - runStartTime > maxRunTimeMs) {
        throw new Error(`Agent run exceeded maximum execution time of ${maxRunTimeMs}ms`);
      }

      if (progressCallback) {
        progressCallback(createProgressEvent('status', {
          status: 'executing',
          message: `Executing step ${step.step}: ${step.description}`,
          currentStep: step.step,
          totalSteps: planSteps.length
        }, runStartTime));
      }

      const result = await executeStep(step, injectFailure, failureInjected, runStartTime, progressCallback, callLlmFn, executeToolFn);
      stepResults.push({ step: step.step, description: step.description, ...result });

      if (progressCallback) {
        const status = result.ok ? 'completed' : (result.skipped ? 'skipped' : 'failed');
        progressCallback(createProgressEvent('step_result', { step: step.step, ...result, status }, runStartTime));
      }
    }

    if (progressCallback) {
      progressCallback(createProgressEvent('status', { status: 'generating_report', message: 'Generating final report...' }, runStartTime));
    }

    const report = await generateReport(goal, planSteps, stepResults, callLlmFn);

    const reportMd = report.report_md || '';
    const reportJson = report.report_json || {
      goal,
      plan: planSteps,
      steps: stepResults,
      failures: stepResults.filter(s => !s.ok && !s.skipped),
      recoveries: stepResults.filter(s => s.attempts > 1),
      failedResearch: stepResults.filter(s => s.tool === 'web_search' && !s.ok),
      answer: reportMd,
    };

    await fs.writeFile(path.join(__dirname, 'report.md'), reportMd, 'utf-8');
    await fs.writeFile(path.join(__dirname, 'report.json'), JSON.stringify(reportJson, null, 2), 'utf-8');

    await logEvent({ type: 'run_end', goal });

    if (progressCallback) {
      progressCallback(createProgressEvent('run_end', { goal }, runStartTime));
      progressCallback(createProgressEvent('status', { status: 'completed', message: 'Agent run completed successfully' }, runStartTime));
      progressCallback(createProgressEvent('report', { markdown: reportMd, json: reportJson }, runStartTime));
    }

    return { reportMd, reportJson, stepResults, planSteps };
  })();

  try {
    return await Promise.race([runPromise, timeoutPromise]);
  } catch (error) {
    await logEvent({ type: 'run_error', goal, error: error.message });
    if (progressCallback) {
      progressCallback(createProgressEvent('status', { status: 'error', message: `Error: ${error.message}` }, runStartTime));
      progressCallback(createProgressEvent('error', { message: error.message }, runStartTime));
    }
    throw error;
  }
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    console.error('Usage: node agent.js "goal" [--inject-failure] [--max-time-ms <ms>]');
    process.exit(1);
  }

  const injectFailure = args.includes('--inject-failure');
  const maxTimeIndex = args.indexOf('--max-time-ms');
  let maxRunTimeMs = DEFAULT_MAX_RUN_TIME_MS;
  if (maxTimeIndex !== -1 && args[maxTimeIndex + 1]) {
    maxRunTimeMs = parseInt(args[maxTimeIndex + 1], 10);
  }

  // Filter out flags and their values
  const filteredArgs = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg.startsWith('--')) {
      // Skip flag and its value if it's --max-time-ms
      if (arg === '--max-time-ms') {
        i++; // Skip the next argument (the value)
      }
      continue;
    }
    filteredArgs.push(arg);
  }
  const goal = filteredArgs.join(' ');

  try {
    const result = await runAgent(goal, { injectFailure, maxRunTimeMs });
    console.log('\n=== REPORT ===');
    console.log(result.reportMd);
  } catch (error) {
    console.error('Error:', error.message);
    process.exit(1);
  }
}

// Only run main() when this file is executed directly
// Use pathToFileURL for Windows-compatible file:// URL comparison
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    console.error('Error:', error.message);
    process.exit(1);
  });
}

export { plan, executeStep, generateReport, logEvent, DEFAULT_MAX_RUN_TIME_MS };