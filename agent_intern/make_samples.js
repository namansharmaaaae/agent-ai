import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { spawn } from 'child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function runAgent(goal, injectFailure = false, logFile) {
  const args = ['agent_intern/agent.js', goal];
  if (injectFailure) args.push('--inject-failure');

  return new Promise((resolve, reject) => {
    const child = spawn('node', args, {
      cwd: path.dirname(__dirname),
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env }
    });

    let output = '';
    child.stdout.on('data', data => {
      output += data.toString();
      if (logFile) fs.appendFile(logFile, data.toString()).catch(() => {});
    });
    child.stderr.on('data', data => {
      output += data.toString();
      if (logFile) fs.appendFile(logFile, data.toString()).catch(() => {});
    });

    child.on('close', code => {
      if (code === 0) resolve(output);
      else reject(new Error(`Process exited with code ${code}: ${output}`));
    });

    child.on('error', reject);
  });
}

async function main() {
  if (!process.env.LLM_API_KEY) {
    console.log('LLM_API_KEY not set. Skipping sample generation.');
    process.exit(0);
  }

  const samplesDir = path.join(__dirname, 'samples');
  await fs.mkdir(samplesDir, { recursive: true });

  console.log('=== Sample 1: Simple research goal ===');
  const log1 = path.join(samplesDir, 'run1.log');
  await runAgent('Find the population of Tokyo and calculate 10% of it', false, log1);
  await fs.copyFile(path.join(__dirname, 'report.md'), path.join(samplesDir, 'report1.md')).catch(() => {});
  await fs.copyFile(path.join(__dirname, 'report.json'), path.join(samplesDir, 'report1.json')).catch(() => {});

  console.log('=== Sample 2: Multi-step calculation ===');
  const log2 = path.join(samplesDir, 'run2.log');
  await runAgent('What is the square root of the sum of the first 10 prime numbers?', false, log2);
  await fs.copyFile(path.join(__dirname, 'report.md'), path.join(samplesDir, 'report2.md')).catch(() => {});
  await fs.copyFile(path.join(__dirname, 'report.json'), path.join(samplesDir, 'report2.json')).catch(() => {});

  console.log('=== Sample 3: Injected failure ===');
  const log3 = path.join(samplesDir, 'run3.log');
  await runAgent('Calculate 2 + 2', true, log3);
  await fs.copyFile(path.join(__dirname, 'report.md'), path.join(samplesDir, 'report3.md')).catch(() => {});
  await fs.copyFile(path.join(__dirname, 'report.json'), path.join(samplesDir, 'report3.json')).catch(() => {});

  console.log('Samples written to samples/');
}

// Only run main() when this file is executed directly
if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(error => {
    console.error('Error:', error.message);
    process.exit(1);
  });
}