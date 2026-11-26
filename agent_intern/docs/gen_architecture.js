import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Generate Mermaid diagram as text (can be rendered by GitHub, VS Code, etc.)
const mermaidDiagram = `flowchart TD
    CLI[CLI<br/>argparse] --> Planner
    Planner[Planner<br/>LLM → JSON steps] --> Executor
    Executor[Executor<br/>Loop + Judge] --> Tools
    Tools[Tools<br/>web_search, calculator, file_reader] --> Executor
    Executor --> Retry{Retry?\\nmax 2}
    Retry -->|yes| Executor
    Retry -->|no| Reporter
    Executor --> Logger
    Logger[Logger<br/>JSONL → logs/] --> Reporter
    Reporter[Reporter<br/>LLM → report.md/json] --> Output[report.md + report.json]

    subgraph Monitoring
        Monitor[Monitor<br/>LLM Judge → metrics]
        GenTraces[gen_traces.js<br/>~20 synthetic traces]
        Eval[eval/monitoring_report.md<br/>precision/recall/F1 + confusion matrix]
    end

    GenTraces --> Monitor
    Monitor --> Eval
`;

async function main() {
  // Write Mermaid diagram to markdown file
  const outputPath = path.join(__dirname, 'architecture.mermaid');
  await fs.writeFile(outputPath, mermaidDiagram, 'utf-8');
  console.log('architecture.mermaid generated');

  // Also create a simple HTML file that can render the diagram
  const htmlContent = `<!DOCTYPE html>
<html>
<head>
  <title>agent-intern Architecture</title>
  <script src="https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.min.js"></script>
  <script>mermaid.initialize({ startOnLoad: true });</script>
  <style>
    body { font-family: system-ui, sans-serif; max-width: 1000px; margin: 2rem auto; padding: 0 1rem; }
    h1 { text-align: center; }
    .mermaid { text-align: center; }
  </style>
</head>
<body>
  <h1>agent-intern Architecture</h1>
  <div class="mermaid">
${mermaidDiagram}
  </div>
</body>
</html>`;

  const htmlPath = path.join(__dirname, 'architecture.html');
  await fs.writeFile(htmlPath, htmlContent, 'utf-8');
  console.log('architecture.html generated (open in browser to view)');
}

main().catch(error => {
  console.error('Error:', error.message);
  process.exit(1);
});