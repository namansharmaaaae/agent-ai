import * as llmModule from '../llm.js';

const GEN_PROMPT = `Generate a synthetic agent trace (goal, plan, tool calls, results) for the given fault type.
Fault types: timeout, invalid_response, empty_result, loop, ambiguous_goal, ok
Return JSON: {"trace": object, "label": str}
Make traces realistic but distinct. Include: goal, steps (with tool, args, result, judgment).`;

export async function generateTrace(faultType, callLlmFn = llmModule.callLlm) {
  const messages = [
    { role: 'system', content: GEN_PROMPT },
    { role: 'user', content: `Fault type: ${faultType}` },
  ];
  const result = await callLlmFn(messages);
  return [result.trace, result.label];
}

export async function generateTraces(nPerType = 3, callLlmFn = llmModule.callLlm) {
  const faultTypes = ['ok', 'timeout', 'invalid_response', 'empty_result', 'loop', 'ambiguous_goal'];
  const traces = [];
  const labels = [];

  for (const ft of faultTypes) {
    for (let i = 0; i < nPerType; i++) {
      const [trace, label] = await generateTrace(ft, callLlmFn);
      traces.push(trace);
      labels.push(label);
    }
  }
  return [traces, labels];
}

async function main() {
  const [traces, labels] = await generateTraces();
  console.log(JSON.stringify({ traces, labels }, null, 2));
}

// Only run main() when this file is executed directly
if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(error => {
    console.error('Error:', error.message);
    process.exit(1);
  });
}