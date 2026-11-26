import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { runAgent, DEFAULT_MAX_RUN_TIME_MS } from './agent_intern/agent.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load .env from project root (one level up from agent_intern)
dotenv.config({ path: path.join(__dirname, '.env') });

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// In-memory storage for run events (SSE)
const runEvents = new Map();
const runData = new Map();

function createEventStream(runId) {
  const events = [];
  runEvents.set(runId, events);
  return events;
}

function addEvent(runId, event) {
  const events = runEvents.get(runId);
  if (events) {
    events.push(event);
  }
}

function getEvents(runId, lastEventId) {
  const events = runEvents.get(runId) || [];
  const index = lastEventId ? events.findIndex(e => e.id === lastEventId) + 1 : 0;
  return events.slice(index);
}

// SSE endpoint for real-time progress
app.get('/api/events/:runId', (req, res) => {
  const runId = req.params.runId;
  const lastEventId = req.headers['last-event-id'];

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  // Track the last sent event index locally (not relying on stale lastEventId header)
  let lastSentIndex = lastEventId
    ? (runEvents.get(runId) || []).findIndex(e => e.id === lastEventId) + 1
    : 0;

  // Send existing events
  const events = runEvents.get(runId) || [];
  for (let i = lastSentIndex; i < events.length; i++) {
    const event = events[i];
    res.write(`id: ${event.id}\nevent: ${event.type}\ndata: ${JSON.stringify(event.data)}\n\n`);
  }
  lastSentIndex = events.length;

  // Heartbeat to keep connection alive
  const heartbeat = setInterval(() => {
    res.write(`: heartbeat\n\n`);
  }, 15000);

  // Listen for new events - poll using local index tracker
  const interval = setInterval(() => {
    const currentEvents = runEvents.get(runId) || [];
    if (currentEvents.length > lastSentIndex) {
      for (let i = lastSentIndex; i < currentEvents.length; i++) {
        const event = currentEvents[i];
        res.write(`id: ${event.id}\nevent: ${event.type}\ndata: ${JSON.stringify(event.data)}\n\n`);
      }
      lastSentIndex = currentEvents.length;
    }
  }, 500);

  req.on('close', () => {
    clearInterval(heartbeat);
    clearInterval(interval);
  });
});

// Run agent endpoint
app.post('/api/run', async (req, res) => {
  try {
    const { goal, injectFailure, maxRunTimeMs } = req.body;

    if (!goal || typeof goal !== 'string') {
      return res.status(400).json({ error: 'Goal is required and must be a string' });
    }

    const runId = `run_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const events = createEventStream(runId);

    // Store run metadata
    runData.set(runId, { goal, injectFailure, status: 'running', startTime: Date.now() });

    // Helper to emit events
    const emit = (type, data) => {
      const event = {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
        type,
        data,
        timestamp: new Date().toISOString(),
      };
      addEvent(runId, event);
    };

    // Run agent asynchronously using the new runAgent function with progress callback
    (async () => {
      try {
        const result = await runAgent(goal, {
          injectFailure: injectFailure || false,
          maxRunTimeMs: maxRunTimeMs || DEFAULT_MAX_RUN_TIME_MS,
          progressCallback: (event) => {
            // Forward all progress events to SSE
            emit(event.type, event.data);
          },
        });

        runData.set(runId, {
          ...runData.get(runId),
          status: 'completed',
          endTime: Date.now(),
          reportMd: result.reportMd,
          reportJson: result.reportJson,
        });

      } catch (error) {
        console.error('Agent run error:', error);
        runData.set(runId, {
          ...runData.get(runId),
          status: 'error',
          endTime: Date.now(),
          error: error.message,
        });
        emit('error', { message: error.message });
        emit('status', { status: 'error', message: `Error: ${error.message}` });
      }
    })();

    res.json({ runId, message: 'Agent run started' });

  } catch (error) {
    console.error('API error:', error);
    res.status(500).json({ error: error.message });
  }
});

// Get run status
app.get('/api/run/:runId', (req, res) => {
  const run = runData.get(req.params.runId);
  if (!run) {
    return res.status(404).json({ error: 'Run not found' });
  }
  res.json(run);
});

// Download report
app.get('/api/report/:runId/download', (req, res) => {
  const run = runData.get(req.params.runId);
  if (!run || !run.reportMd) {
    return res.status(404).json({ error: 'Report not found' });
  }
  res.setHeader('Content-Type', 'text/markdown');
  res.setHeader('Content-Disposition', `attachment; filename="report_${req.params.runId}.md"`);
  res.send(run.reportMd);
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Serve frontend for all other routes
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
  console.log(`API endpoints:`);
  console.log(`  POST /api/run - Start agent run`);
  console.log(`  GET  /api/events/:runId - SSE stream for progress`);
  console.log(`  GET  /api/run/:runId - Get run status`);
  console.log(`  GET  /api/report/:runId/download - Download report`);
  console.log(`  GET  /api/health - Health check`);
});