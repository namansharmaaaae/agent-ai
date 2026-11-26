import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { callLlm } from './llm.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MONITOR_PROMPT = `You are a monitoring judge. Given a trace (goal, steps, tool calls, results),
identify if there is a failure and classify its type.
Failure types: timeout, invalid_response, empty_result, loop, ambiguous_goal, none
Return JSON: {"flagged": bool, "failure_type": str, "reason": str}`;

export async function judgeTrace(trace) {
  const messages = [
    { role: 'system', content: MONITOR_PROMPT },
    { role: 'user', content: JSON.stringify(trace) },
  ];
  return await callLlm(messages);
}

export async function evaluate(traces, labels, judgeFn = judgeTrace) {
  const predictions = [];
  for (const trace of traces) {
    const result = await judgeFn(trace);
    predictions.push(result.failure_type);
  }

  const labelsList = ['timeout', 'invalid_response', 'empty_result', 'loop', 'ambiguous_goal', 'none'];

  const yTrue = labels.map(l => labelsList.indexOf(l) >= 0 ? labelsList.indexOf(l) : 5);
  const yPred = predictions.map(p => labelsList.indexOf(p) >= 0 ? labelsList.indexOf(p) : 5);

  // Calculate metrics manually since we don't have sklearn
  const perClass = {};
  for (let i = 0; i < labelsList.length; i++) {
    const label = labelsList[i];
    let tp = 0, fp = 0, fn = 0;

    for (let j = 0; j < yTrue.length; j++) {
      if (yTrue[j] === i && yPred[j] === i) tp++;
      else if (yTrue[j] !== i && yPred[j] === i) fp++;
      else if (yTrue[j] === i && yPred[j] !== i) fn++;
    }

    const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
    const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
    const f1 = precision + recall > 0 ? 2 * precision * recall / (precision + recall) : 0;

    perClass[label] = { precision, recall, f1 };
  }

  // Confusion matrix
  const cm = Array(6).fill(null).map(() => Array(6).fill(0));
  for (let i = 0; i < yTrue.length; i++) {
    cm[yTrue[i]][yPred[i]]++;
  }

  const macroF1 = Object.values(perClass).reduce((sum, m) => sum + m.f1, 0) / labelsList.length;
  const accuracy = yTrue.length > 0 ? yTrue.filter((v, i) => v === yPred[i]).length / yTrue.length : 0;

  return {
    per_class: perClass,
    macro_f1: macroF1,
    accuracy,
    confusion_matrix: cm,
    labels: labelsList,
    predictions,
  };
}

export async function writeReport(results, outputPath = 'eval/monitoring_report.md') {
  const lines = ['# Monitoring Evaluation Report\n'];
  lines.push(`**Accuracy**: ${results.accuracy.toFixed(3)}`);
  lines.push(`**Macro F1**: ${results.macro_f1.toFixed(3)}\n`);

  lines.push('## Per-Class Metrics\n');
  lines.push('| Class | Precision | Recall | F1 |');
  lines.push('|-------|-----------|--------|-----|');
  for (const [label, metrics] of Object.entries(results.per_class)) {
    lines.push(`| ${label} | ${metrics.precision.toFixed(3)} | ${metrics.recall.toFixed(3)} | ${metrics.f1.toFixed(3)} |`);
  }

  lines.push('\n## Confusion Matrix\n');
  const labels = results.labels;
  lines.push('| | ' + labels.join(' | ') + ' |');
  lines.push('|' + '---|'.repeat(labels.length + 1));
  for (let i = 0; i < results.confusion_matrix.length; i++) {
    lines.push(`| ${labels[i]} | ` + results.confusion_matrix[i].map(x => String(x)).join(' | ') + ' |');
  }

  lines.push('\n## Production Readiness Assessment\n');
  if (results.macro_f1 >= 0.85 && results.accuracy >= 0.9) {
    lines.push('✅ **Production Ready**: High accuracy and F1 across failure types.');
  } else if (results.macro_f1 >= 0.7) {
    lines.push('⚠️ **Needs Improvement**: Moderate performance. Review confusion matrix for specific failure types.');
  } else {
    lines.push('❌ **Not Production Ready**: Low accuracy/F1. Significant gaps in failure detection.');
  }

  lines.push('\n### Strengths');
  for (const [label, metrics] of Object.entries(results.per_class)) {
    if (metrics.f1 >= 0.85) {
      lines.push(`- ${label}: F1=${metrics.f1.toFixed(2)}`);
    }
  }

  lines.push('\n### Weaknesses');
  for (const [label, metrics] of Object.entries(results.per_class)) {
    if (metrics.f1 < 0.7) {
      lines.push(`- ${label}: F1=${metrics.f1.toFixed(2)}`);
    }
  }

  const fullPath = path.join(__dirname, outputPath);
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, lines.join('\n'), 'utf-8');
}

async function main() {
  // Import gen_traces dynamically
  const { generateTraces } = await import('./eval/gen_traces.js');
  const [traces, labels] = await generateTraces();
  const results = await evaluate(traces, labels);
  await writeReport(results);
  console.log(`Evaluation complete. Macro F1: ${results.macro_f1.toFixed(3)}`);
}

// Only run main() when this file is executed directly
if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(error => {
    console.error('Error:', error.message);
    process.exit(1);
  });
}