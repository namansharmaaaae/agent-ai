# Agentic AI Workflow Automation System

A professional, browser-based Agentic AI application that autonomously researches, plans, executes multi-step tasks, and generates comprehensive reports. Built for an AI engineering internship take-home assignment.

---

## 🚀 Quick Start (Windows PowerShell)

### Prerequisites

- **Node.js 18+** (includes native `fetch`)
- **npm** (comes with Node.js)
- **LLM API Key** from one of the supported providers:
  - [OpenRouter](https://openrouter.ai/) (default — free tier available)
  - [Google Gemini](https://aistudio.google.com/apikey)
  - [Groq](https://console.groq.com/keys)
  - [xAI Grok](https://console.x.ai/)

### Installation

```powershell
# 1. Clone or navigate to the project
cd AI-agent

# 2. Install dependencies
npm.cmd install

# 3. Configure environment (create .env at project root)
Copy-Item agent_intern\.env.example .env
# Edit .env with your API key (notepad .env)

# 4. Start the web dashboard
npm.cmd run dev
# Server runs at http://localhost:3000
```

### Running the CLI Agent (Alternative)

```powershell
# Run agent directly from command line
npm.cmd start "Research quantum computing and create a summary report"

# Test retry logic with injected failure
npm.cmd start "Calculate 2 + 2" --inject-failure
```

### Running Tests

```powershell
# Run all tests (offline, LLM mocked)
npm.cmd test

# Watch mode
npm.cmd run test:watch
```

---

## 📁 Project Structure

```
AI-agent/
├── package.json              # Root config, scripts, dependencies
├── server.js                 # Express backend server
├── agent_intern/             # Core agent library
│   ├── agent.js              # Planner, Executor, Reporter (CLI entry)
│   ├── llm.js                # OpenAI-compatible client, JSON repair, backoff
│   ├── tools.js              # web_search (Wikipedia), calculator, file_reader
│   ├── monitor.js            # LLM judge + metrics evaluation
│   ├── eval/gen_traces.js    # Synthetic trace generation
│   ├── tests/                # Offline unit tests (44 tests passing)
│   │   ├── agent.test.js
│   │   ├── llm.test.js
│   │   ├── tools.test.js
│   │   ├── monitor.test.js
│   │   ├── gen_traces.test.js
│   │   └── api.test.js       # Backend API tests
│   ├── .env.example          # Environment template
│   ├── .gitignore
│   ├── report.md             # Technical report
│   ├── ARCHITECTURE.md       # Architecture diagrams
│   └── README.md             # Legacy CLI docs
├── public/                   # Frontend assets
│   ├── index.html            # Dashboard HTML
│   ├── style.css             # Professional styling
│   └── app.js                # Frontend logic (SSE progress, API)
└── README.md                 # This file
```

---

## 🎯 Features

### Core Agent Capabilities
- **Autonomous Planning**: Decomposes high-level goals into executable steps
- **Tool Use**: Web search (Wikipedia), safe calculator, file reader
- **Retry & Recovery**: LLM-driven judgment with revised arguments (max 2 retries)
- **Structured Reporting**: Markdown + JSON output with citations
- **Comprehensive Logging**: JSONL event logs for every run

### Web Dashboard
- **Real-time Progress**: Server-Sent Events (SSE) for live execution updates
- **Visual Plan Display**: Step-by-step plan with tool assignments
- **Execution Tracking**: Live step status (pending/running/completed/failed)
- **Research Results**: Expandable Wikipedia extracts with source links
- **Report Viewer**: Rendered Markdown with syntax highlighting
- **Download Reports**: One-click Markdown download
- **Error Handling**: Graceful error display with retry option

### Security
- **API Keys on Backend Only**: Never exposed to frontend
- **Environment-based Config**: `.env` file (gitignored)
- **Input Validation**: Server-side validation on all endpoints

---

## 🏗️ Architecture

### System Overview

```
┌─────────────┐     HTTP/SSE      ┌─────────────┐     Direct Import     ┌──────────────────┐
│   Browser   │ ◄──────────────►  │  Express    │ ◄───────────────────►  │  Existing Agent  │
│  (Frontend) │   /api/run +      │  (Backend)  │   import {plan,       │  (agent.js,      │
│             │   /events stream  │             │    executeStep,       │   llm.js,        │
└─────────────┘                   └─────────────┘    generateReport}    │   tools.js)      │
                                              ▲                            └──────────────────┘
                                              │
                                              ▼
                                    ┌─────────────────┐
                                    │   .env (keys)   │
                                    │  LLM_API_KEY    │
                                    │  LLM_BASE_URL   │
                                    │  LLM_MODEL      │
                                    └─────────────────┘
```

### Agent Execution Cycle

```
User Goal → Planning → Tool Selection → Execution → Observation → Evaluation → Completion or Re-planning
```

1. **User Goal**: Human provides a high-level objective
2. **Planning**: LLM produces step-by-step plan (optional CoT/ToT reasoning)
3. **Tool Selection**: Agent picks appropriate tool for current step
4. **Execution**: Tool runs and returns result
5. **Observation**: Agent incorporates output into working memory
6. **Evaluation**: Judge LLM validates result → success or retry
7. **Completion/Re-planning**: Final report or revised plan

### Component Responsibilities

| Component | File | Responsibility |
|-----------|------|----------------|
| **Express Server** | `server.js` | API routes, SSE streaming, static file serving |
| **Frontend** | `public/` | Dashboard UI, SSE client, Markdown rendering |
| **Planner** | `agent.js:plan()` | LLM returns JSON step array |
| **Executor** | `agent.js:executeStep()` | Per-step tool selection, judge, retry |
| **Tools** | `tools.js` | web_search (Wikipedia), calculator, file_reader |
| **Retry Logic** | `agent.js` | Judge-driven, max 2 retries with revised args |
| **Logger** | `agent.js:logEvent()` | Print + append JSONL to `logs/run_<ts>.jsonl` |
| **Reporter** | `agent.js:generateReport()` | LLM writes final answer to `report.md` + `report.json` |
| **Monitor** | `monitor.js` | LLM judge classifies failure types |

---

## 🔧 Configuration

### Environment Variables (`.env`)

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `3000` | Server port |
| `LLM_BASE_URL` | `https://api.x.ai/v1` | OpenAI-compatible API base URL |
| `LLM_API_KEY` | *(required)* | API key for LLM provider |
| `LLM_MODEL` | `grok-beta` | Model name to use |

### Supported LLM Providers

```bash
# xAI Grok (default)
LLM_BASE_URL=https://api.x.ai/v1
LLM_API_KEY=your_xai_key
LLM_MODEL=grok-beta

# Google Gemini
LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai/
LLM_API_KEY=your_gemini_key
LLM_MODEL=gemini-1.5-pro

# Groq
LLM_BASE_URL=https://api.groq.com/openai/v1
LLM_API_KEY=your_groq_key
LLM_MODEL=llama-3.1-70b-versatile
```

---

## 📡 API Reference

### POST `/api/run`
Start a new agent run.

**Request:**
```json
{
  "goal": "Research the latest AI developments and create a report",
  "injectFailure": false
}
```

**Response:**
```json
{
  "runId": "run_1700000000_abc123",
  "message": "Agent run started"
}
```

### GET `/api/events/:runId`
Server-Sent Events stream for real-time progress.

**Event Types:**
- `status` - Current execution status
- `plan` - Generated plan steps
- `step_start` - Step execution started
- `step_result` - Step completed/failed with result
- `report` - Final report (markdown + JSON)
- `error` - Error occurred

### GET `/api/run/:runId`
Get run status and metadata.

### GET `/api/report/:runId/download`
Download the generated report as Markdown file.

### GET `/api/health`
Health check endpoint.

---

## 🧪 Testing

```bash
# Run all tests
npm test

# Output (44 tests passing):
# ✔ agent module (8 tests)
# ✔ backend API (12 tests)
# ✔ gen_traces module (1 test)
# ✔ llm module (8 tests)
# ✔ monitor module (2 tests)
# ✔ tools module (13 tests)
```

### Test Categories
- **Unit Tests**: Agent logic, LLM utilities, tools, monitor (all mocked)
- **API Tests**: Express endpoints, SSE streaming, error handling
- **Integration**: Web search with Wikipedia API (rate-limited)

---

## 📸 Screenshots

*Screenshots are not included in this repository. To capture your own:*

1. Start the dashboard: `npm.cmd run dev`
2. Open `http://localhost:3000` in your browser
3. Enter a research goal and click **Run Agent**
4. Use your OS screenshot tool (Win+Shift+S on Windows, Cmd+Shift+4 on Mac) to capture:
   - Task input screen
   - Execution progress with live steps
   - Research results with Wikipedia extracts
   - Final rendered Markdown report
5. Save screenshots to `agent_intern/docs/` if desired

---

## 💡 Example Usage

### Research Task
```powershell
# Via CLI
npm.cmd start "Research the impact of transformer architecture on NLP and create a technical summary"

# Via Web Dashboard
# 1. Open http://localhost:3000
# 2. Enter: "Research the impact of transformer architecture on NLP and create a technical summary"
# 3. Click "Run Agent"
# 4. Watch real-time progress
# 5. Download the Markdown report
```

### Data Analysis Task
```powershell
npm.cmd start "Find the population of Tokyo, Japan and calculate 15% of it"
```

### Code Research Task
```powershell
npm.cmd start "Search for information about React Server Components and explain their benefits"
```

---

## 📝 Scripts Reference

| Command | Description |
|---------|-------------|
| `npm.cmd run dev` | Start Express server with dashboard (port 3000) |
| `npm.cmd run start:server` | Alias for dev |
| `npm.cmd start` | Run CLI agent directly |
| `npm.cmd test` | Run all tests (offline) |
| `npm.cmd run test:watch` | Run tests in watch mode |
| `npm.cmd run gen-traces` | Generate synthetic traces for monitoring |
| `npm.cmd run monitor` | Run monitoring evaluation |
| `npm.cmd run make-samples` | Generate sample runs |
| `npm.cmd run architecture` | Generate architecture diagrams |

---

## 🔒 Security Notes

- **Never commit `.env`** — It's in `.gitignore`
- **API keys stay on backend** — Frontend only communicates via HTTP/SSE
- **No `eval()` in calculator** — Uses safe `Function` constructor with strict validation
- **Input sanitization** — All user inputs validated server-side
- **Rate limiting** — LLM client implements exponential backoff on 429

---

## 📚 Technical Report

See [`agent_intern/report.md`](agent_intern/report.md) for the detailed technical report covering:
- Agentic AI definition and architecture
- Execution cycle and components
- Real-world applications
- Advantages and limitations
- Future scope and trends
- References (11 authoritative sources)

---

## 📄 License

ISC License — See `package.json` for details.

---

## 🤝 Contributing

This is an internship take-home assignment. The codebase demonstrates:
- Clean architecture separation (frontend/backend/agent)
- Modern Node.js (ES modules, native fetch, async/await)
- Real-time progress via SSE
- Comprehensive test coverage (unit + API)
- Professional documentation

---

**Built with ❤️ for AI Engineering Internship Submission**