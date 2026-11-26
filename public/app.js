/**
 * Agentic AI Dashboard - Frontend Application
 * Handles SSE progress streaming, API communication, and UI updates
 */

class AgentDashboard {
  constructor() {
    this.runId = null;
    this.eventSource = null;
    this.lastEventId = null;
    this.planSteps = [];
    this.stepResults = [];
    this.runStartTime = null;
    this.statusPollTimer = null;
    this.runCompleted = false;

    this.initElements();
    this.bindEvents();
  }

  initElements() {
    // Input elements
    this.goalInput = document.getElementById('goal-input');
    this.injectFailure = document.getElementById('inject-failure');
    this.runBtn = document.getElementById('run-btn');
    this.btnText = this.runBtn.querySelector('.btn-text');
    this.btnLoading = this.runBtn.querySelector('.btn-loading');

    // Section elements
    this.statusSection = document.getElementById('status-section');
    this.planSection = document.getElementById('plan-section');
    this.stepsSection = document.getElementById('steps-section');
    this.researchSection = document.getElementById('research-section');
    this.reportSection = document.getElementById('report-section');
    this.errorSection = document.getElementById('error-section');

    // Status elements
    this.runIdBadge = document.getElementById('run-id-badge');
    this.progressBar = document.getElementById('progress-bar');
    this.statusMessage = document.getElementById('status-message');
    this.stepIndicator = document.getElementById('step-indicator');
    this.elapsedTime = document.getElementById('elapsed-time');

    // Content elements
    this.planStepsContainer = document.getElementById('plan-steps');
    this.stepsContainer = document.getElementById('steps-container');
    this.researchResultsContainer = document.getElementById('research-results');
    this.reportContent = document.getElementById('report-content');
    this.errorMessage = document.getElementById('error-message');

    // Action buttons
    this.downloadBtn = document.getElementById('download-btn');
    this.retryBtn = document.getElementById('retry-btn');
  }

  bindEvents() {
    this.goalInput.addEventListener('input', () => this.updateRunButton());
    this.runBtn.addEventListener('click', () => this.startRun());
    this.downloadBtn.addEventListener('click', () => this.downloadReport());
    this.retryBtn.addEventListener('click', () => this.resetAndRetry());

    document.querySelectorAll('.example').forEach((chip) => {
      chip.addEventListener('click', () => {
        this.goalInput.value = chip.dataset.goal || '';
        this.updateRunButton();
        this.goalInput.focus();
      });
    });

    this.goalInput.addEventListener('keydown', (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && !this.runBtn.disabled) {
        this.startRun();
      }
    });
  }

  updateRunButton() {
    const hasGoal = this.goalInput.value.trim().length > 0;
    this.runBtn.disabled = !hasGoal;
  }

  async startRun() {
    const goal = this.goalInput.value.trim();
    if (!goal) return;

    this.resetUI();
    document.body.classList.add('is-running', 'is-busy');
    this.runStartTime = Date.now();
    this.showSections(['status']);
    this.runBtn.disabled = true;
    this.btnText.classList.add('hidden');
    this.btnLoading.classList.remove('hidden');

    // Start elapsed time updater
    this.startElapsedTimer();

    try {
      const response = await fetch('/api/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          goal,
          injectFailure: this.injectFailure ? this.injectFailure.checked : false,
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to start agent run');
      }

      const data = await response.json();
      this.runId = data.runId;
      this.runIdBadge.textContent = data.runId;
      this.connectSSE(this.runId);

    } catch (error) {
      this.showError(error.message);
    }
  }

  startElapsedTimer() {
    this.stopElapsedTimer();
    this.elapsedTimer = setInterval(() => {
      if (this.runStartTime) {
        const elapsedSec = Math.floor((Date.now() - this.runStartTime) / 1000);
        const mins = Math.floor(elapsedSec / 60);
        const secs = elapsedSec % 60;
        if (this.elapsedTime) {
          this.elapsedTime.textContent = `${mins}:${secs.toString().padStart(2, '0')}`;
        }
      }
    }, 1000);
  }

  stopElapsedTimer() {
    if (this.elapsedTimer) {
      clearInterval(this.elapsedTimer);
      this.elapsedTimer = null;
    }
  }

  connectSSE(runId) {
    if (this.eventSource) {
      this.eventSource.close();
    }

    this.runCompleted = false;
    this.eventSource = new EventSource(`/api/events/${runId}`);

    // Handle events with custom event types (event: <type>)
    this.eventSource.addEventListener('status', (event) => {
      this.lastEventId = event.lastEventId;
      try {
        const data = JSON.parse(event.data);
        this.handleEvent({ type: 'status', data });
      } catch (e) {
        // Ignore parse errors
      }
    });

    this.eventSource.addEventListener('plan', (event) => {
      this.lastEventId = event.lastEventId;
      try {
        const data = JSON.parse(event.data);
        this.handleEvent({ type: 'plan', data });
      } catch (e) {
      }
    });

    this.eventSource.addEventListener('step_start', (event) => {
      this.lastEventId = event.lastEventId;
      try {
        const data = JSON.parse(event.data);
        this.handleEvent({ type: 'step_start', data });
      } catch (e) {
      }
    });

    this.eventSource.addEventListener('tool_call', (event) => {
      this.lastEventId = event.lastEventId;
      try {
        const data = JSON.parse(event.data);
        this.handleEvent({ type: 'tool_call', data });
      } catch (e) {
      }
    });

    this.eventSource.addEventListener('retry', (event) => {
      this.lastEventId = event.lastEventId;
      try {
        const data = JSON.parse(event.data);
        this.handleEvent({ type: 'retry', data });
      } catch (e) {
      }
    });

    this.eventSource.addEventListener('step_result', (event) => {
      this.lastEventId = event.lastEventId;
      try {
        const data = JSON.parse(event.data);
        this.handleEvent({ type: 'step_result', data });
      } catch (e) {
      }
    });

    this.eventSource.addEventListener('step_failed', (event) => {
      this.lastEventId = event.lastEventId;
      try {
        const data = JSON.parse(event.data);
        this.handleEvent({ type: 'step_failed', data });
      } catch (e) {
      }
    });

    this.eventSource.addEventListener('report', (event) => {
      this.lastEventId = event.lastEventId;
      try {
        const data = JSON.parse(event.data);
        this.handleEvent({ type: 'report', data });
      } catch (e) {
      }
    });

    this.eventSource.addEventListener('run_end', (event) => {
      this.lastEventId = event.lastEventId;
      // run_end doesn't need special handling - status:completed will handle it
    });

    this.eventSource.addEventListener('error', (event) => {
      this.lastEventId = event.lastEventId;
      try {
        const data = JSON.parse(event.data);
        this.handleEvent({ type: 'error', data });
      } catch (e) {
      }
    });

    // Fallback for any events without explicit type (onmessage)
    this.eventSource.onmessage = (event) => {
      this.lastEventId = event.lastEventId;
      // Only handle if not already handled by specific event listeners
      // This catches any events without explicit event: type
    };

    this.eventSource.onerror = () => {
      // Let EventSource auto-reconnect (default behavior)
      // Don't close it here - the browser will retry automatically
      // Fallback polling will handle completion detection
    };

    // Start fallback polling for run completion in case SSE misses events
    this.startStatusPolling(runId);

    // Also check immediately in case run is already complete
    this.checkRunStatus(runId);
  }

  startStatusPolling(runId) {
    this.stopStatusPolling();
    this.statusPollTimer = setInterval(() => {
      if (!this.runCompleted) {
        this.checkRunStatus(runId);
      }
    }, 2000); // Poll every 2 seconds
  }

  stopStatusPolling() {
    if (this.statusPollTimer) {
      clearInterval(this.statusPollTimer);
      this.statusPollTimer = null;
    }
  }

  async checkRunStatus(runId) {
    try {
      const response = await fetch(`/api/run/${runId}`);
      if (!response.ok) return;

      const run = await response.json();
      if (run.status === 'completed' && !this.runCompleted) {
        this.runCompleted = true;
        this.stopStatusPolling();
        this.stopElapsedTimer();

        // If we have the report, show it
        if (run.reportMd) {
          this.showReport({ markdown: run.reportMd, json: run.reportJson });
        }

        // Update UI to completed state
        this.runBtn.disabled = false;
        this.btnText.classList.remove('hidden');
        this.btnLoading.classList.add('hidden');
        document.body.classList.remove('is-busy');
        this.downloadBtn.disabled = false;
        this.progressBar.style.width = '100%';
        this.statusMessage.textContent = 'Run complete';
        this.stepIndicator.classList.remove('visible');

        // Close SSE since we're done
        if (this.eventSource) {
          this.eventSource.close();
          this.eventSource = null;
        }
      } else if (run.status === 'error' && !this.runCompleted) {
        this.runCompleted = true;
        this.stopStatusPolling();
        this.stopElapsedTimer();
        this.showError(run.error || 'Unknown error');
      }
    } catch (error) {
      // Silently ignore polling errors
      console.debug('Status poll failed:', error.message);
    }
  }

  handleEvent(event) {
    switch (event.type) {
      case 'status':
        this.updateStatus(event.data);
        break;
      case 'plan':
        this.showPlan(event.data.steps);
        break;
      case 'step_start':
        this.updateStepStart(event.data);
        break;
      case 'tool_call':
        this.updateToolCall(event.data);
        break;
      case 'retry':
        this.updateRetry(event.data);
        break;
      case 'step_result':
        this.updateStepResult(event.data);
        break;
      case 'step_failed':
        this.updateStepFailed(event.data);
        break;
      case 'report':
        this.showReport(event.data);
        break;
      case 'run_end':
        // Run completed - updateStatus will handle the completion
        break;
      case 'error':
        this.showError(event.data.message);
        break;
    }
  }

  updateStatus(data) {
    this.statusMessage.textContent = data.message;

    // Update progress bar based on status
    const statusProgress = {
      'planning': 10,
      'executing': 30,
      'retrying': 40,
      'generating_report': 80,
      'completed': 100,
      'error': 0,
    };
    this.progressBar.style.width = `${statusProgress[data.status] || 0}%`;

    // Update step indicator with current step and total steps
    if (data.currentStep && data.totalSteps) {
      this.stepIndicator.textContent = `Step ${data.currentStep} of ${data.totalSteps}`;
      this.stepIndicator.classList.add('visible');
    }

    // Update elapsed time if provided
    if (data.elapsedSec !== undefined) {
      const mins = Math.floor(data.elapsedSec / 60);
      const secs = data.elapsedSec % 60;
      if (this.elapsedTime) {
        this.elapsedTime.textContent = `${mins}:${secs.toString().padStart(2, '0')}`;
      }
    }

    if (data.status === 'completed') {
      this.runCompleted = true;
      this.stopStatusPolling();
      this.stepIndicator.classList.remove('visible');
      this.runBtn.disabled = false;
      this.btnText.classList.remove('hidden');
      this.btnLoading.classList.add('hidden');
        document.body.classList.remove('is-busy');
      this.downloadBtn.disabled = false;
      this.stopElapsedTimer();

      // Close SSE since we're done
      if (this.eventSource) {
        this.eventSource.close();
        this.eventSource = null;
      }
    } else if (data.status === 'error') {
      this.runCompleted = true;
      this.stopStatusPolling();
      this.runBtn.disabled = false;
      this.btnText.classList.remove('hidden');
      this.btnLoading.classList.add('hidden');
        document.body.classList.remove('is-busy');
      this.stopElapsedTimer();

      if (this.eventSource) {
        this.eventSource.close();
        this.eventSource = null;
      }
    }
  }

  showPlan(steps) {
    this.planSteps = steps;
    this.planStepsContainer.innerHTML = '';

    steps.forEach((step, index) => {
      const el = document.createElement('div');
      el.className = 'plan-step';
      const optionalBadge = step.optional ? '<span class="optional-badge">Optional</span>' : '';
      el.innerHTML = `
        <div class="plan-step-number">${step.step}</div>
        <div class="plan-step-content">
          <div class="plan-step-description">${this.escapeHtml(step.description)}</div>
          <div class="plan-step-tool">${this.escapeHtml(step.tool || 'none')} ${optionalBadge}</div>
        </div>
      `;
      this.planStepsContainer.appendChild(el);
    });

    this.showSections(['plan']);
  }

  updateStepStart(data) {
    // Find or create step card
    let stepCard = this.stepsContainer.querySelector(`[data-step="${data.step}"]`);
    if (!stepCard) {
      stepCard = this.createStepCard(data);
      this.stepsContainer.appendChild(stepCard);
    }

    stepCard.className = 'step-card running';
    stepCard.querySelector('.step-status').className = 'step-status running';
    stepCard.querySelector('.step-status').textContent = 'Running';

    this.showSections(['steps']);
  }

  createStepCard(data) {
    const card = document.createElement('div');
    card.className = 'step-card pending';
    card.dataset.step = data.step;
    const optionalBadge = data.optional ? '<span class="optional-badge">Optional</span>' : '';
    card.innerHTML = `
      <div class="step-header">
        <div class="step-number">${data.step}</div>
        <div class="step-info">
          <div class="step-description">${this.escapeHtml(data.description)}</div>
          <div class="step-tool">${this.escapeHtml(data.tool || 'none')} ${optionalBadge}</div>
        </div>
        <div class="step-status pending">Pending</div>
      </div>
      <div class="step-details">
        <div class="step-detail-row">
          <span class="step-detail-label">Arguments</span>
          <span class="step-detail-value">${this.escapeHtml(JSON.stringify(data.args, null, 2))}</span>
        </div>
      </div>
    `;
    return card;
  }

  updateToolCall(data) {
    const stepCard = this.stepsContainer.querySelector(`[data-step="${data.step}"]`);
    if (!stepCard) return;

    // Update step card to show tool call in progress
    const details = stepCard.querySelector('.step-details');
    if (details) {
      // Add or update tool call info
      let toolCallEl = details.querySelector('.tool-call-info');
      if (!toolCallEl) {
        toolCallEl = document.createElement('div');
        toolCallEl.className = 'tool-call-info';
        details.appendChild(toolCallEl);
      }
      toolCallEl.innerHTML = `
        <div class="step-detail-row">
          <span class="step-detail-label">Tool</span>
          <span class="step-detail-value">${this.escapeHtml(data.tool)}</span>
        </div>
        <div class="step-detail-row">
          <span class="step-detail-label">Attempt</span>
          <span class="step-detail-value">${data.attempt}</span>
        </div>
      `;
    }
  }

  updateRetry(data) {
    const stepCard = this.stepsContainer.querySelector(`[data-step="${data.step}"]`);
    if (!stepCard) return;

    stepCard.className = 'step-card retrying';
    stepCard.querySelector('.step-status').className = 'step-status retrying';
    stepCard.querySelector('.step-status').textContent = `Retrying (attempt ${data.attempt})`;

    const details = stepCard.querySelector('.step-details');
    if (details) {
      let retryEl = details.querySelector('.retry-info');
      if (!retryEl) {
        retryEl = document.createElement('div');
        retryEl.className = 'retry-info';
        details.appendChild(retryEl);
      }
      retryEl.innerHTML = `
        <div class="step-detail-row">
          <span class="step-detail-label">Retrying with new args</span>
          <span class="step-detail-value">${this.escapeHtml(JSON.stringify(data.new_args, null, 2))}</span>
        </div>
      `;
    }
  }

  updateStepResult(data) {
    const stepCard = this.stepsContainer.querySelector(`[data-step="${data.step}"]`);
    if (!stepCard) return;

    const isSuccess = data.ok === true;
    const isSkipped = data.skipped === true;
    stepCard.className = `step-card ${isSuccess ? 'completed' : (isSkipped ? 'skipped' : 'failed')}`;
    stepCard.querySelector('.step-status').className = `step-status ${isSuccess ? 'completed' : (isSkipped ? 'skipped' : 'failed')}`;
    stepCard.querySelector('.step-status').textContent = isSuccess ? 'Completed' : (isSkipped ? 'Skipped (Optional)' : 'Failed');

    // Add result details
    let details = stepCard.querySelector('.step-details');
    if (!details) {
      details = document.createElement('div');
      details.className = 'step-details';
      stepCard.appendChild(details);
    }

    details.classList.add('visible');

    let resultHtml = '';
    if (data.tool) {
      resultHtml += `
        <div class="step-detail-row">
          <span class="step-detail-label">Tool</span>
          <span class="step-detail-value">${this.escapeHtml(data.tool)}</span>
        </div>
      `;
    }

    if (data.attempts && data.attempts > 1) {
      resultHtml += `
        <div class="step-detail-row">
          <span class="step-detail-label">Attempts</span>
          <span class="step-detail-value">${data.attempts}</span>
        </div>
      `;
    }

    if (data.elapsedMs !== undefined) {
      resultHtml += `
        <div class="step-detail-row">
          <span class="step-detail-label">Elapsed</span>
          <span class="step-detail-value">${Math.round(data.elapsedMs / 1000)}s</span>
        </div>
      `;
    }

    if (data.emptyResults) {
      resultHtml += `
        <div class="step-detail-row empty-results-warning">
          <span class="step-detail-label">Note</span>
          <span class="step-detail-value">No relevant results found, so it stopped without retrying</span>
        </div>
      `;
    }

    if (data.optional) {
      resultHtml += `
        <div class="step-detail-row optional-notice">
          <span class="step-detail-label">Note</span>
          <span class="step-detail-value">Optional step, the run continues</span>
        </div>
      `;
    }

    if (data.ok) {
      resultHtml += `
        <div class="step-result success">
          <div class="step-result-label">Result</div>
          <div class="step-result-content">${this.escapeHtml(JSON.stringify(data.data, null, 2))}</div>
        </div>
      `;
    } else {
      resultHtml += `
        <div class="step-result error">
          <div class="step-result-label">${isSkipped ? 'Skipped' : 'Error'}</div>
          <div class="step-result-content">${this.escapeHtml(data.error || 'Unknown error')}</div>
        </div>
      `;
    }

    details.innerHTML += resultHtml;

    // Store for research results
    this.stepResults.push(data);

    // Update research section if web_search was used and successful
    if (data.tool === 'web_search' && data.ok && data.data) {
      this.updateResearchResults(data);
    }
  }

  updateStepFailed(data) {
    // This is called for failed steps (non-optional or after all retries)
    const stepCard = this.stepsContainer.querySelector(`[data-step="${data.step}"]`);
    if (!stepCard) return;

    stepCard.className = 'step-card failed';
    stepCard.querySelector('.step-status').className = 'step-status failed';
    stepCard.querySelector('.step-status').textContent = 'Failed';

    let details = stepCard.querySelector('.step-details');
    if (!details) {
      details = document.createElement('div');
      details.className = 'step-details';
      stepCard.appendChild(details);
    }

    details.classList.add('visible');

    let resultHtml = '';
    if (data.tool) {
      resultHtml += `
        <div class="step-detail-row">
          <span class="step-detail-label">Tool</span>
          <span class="step-detail-value">${this.escapeHtml(data.tool)}</span>
        </div>
      `;
    }

    if (data.attempts) {
      resultHtml += `
        <div class="step-detail-row">
          <span class="step-detail-label">Attempts</span>
          <span class="step-detail-value">${data.attempts}</span>
        </div>
      `;
    }

    if (data.emptyResults) {
      resultHtml += `
        <div class="step-detail-row empty-results-warning">
          <span class="step-detail-label">Note</span>
          <span class="step-detail-value">No relevant results found, so it stopped without retrying</span>
        </div>
      `;
    }

    resultHtml += `
      <div class="step-result error">
        <div class="step-result-label">Error</div>
        <div class="step-result-content">${this.escapeHtml(data.error || 'Unknown error')}</div>
      </div>
    `;

    details.innerHTML += resultHtml;
  }

  updateResearchResults(data) {
    this.researchResultsContainer.innerHTML = '';

    const results = Array.isArray(data.data) ? data.data : [data.data];
    results.forEach((result, index) => {
      const el = document.createElement('div');
      el.className = 'research-item';
      el.innerHTML = `
        <div class="research-header">
          <div class="research-title">${this.escapeHtml(result.title || `Result ${index + 1}`)}</div>
          ${this.safeUrl(result.url) ? `<a href="${this.escapeHtml(this.safeUrl(result.url))}" target="_blank" rel="noopener noreferrer" class="research-url">View source</a>` : ''}
        </div>
        <div class="research-content">
          ${result.snippet ? `<div class="research-snippet">${this.escapeHtml(result.snippet)}</div>` : ''}
          ${result.extract ? `<div class="research-extract">${this.escapeHtml(result.extract)}</div>` : ''}
        </div>
      `;
      this.researchResultsContainer.appendChild(el);
    });

    this.showSections(['research']);
  }

  showReport(data) {
    this.reportContent.innerHTML = this.renderMarkdown(data.markdown);
    this.downloadBtn.disabled = false;
    this.showSections(['report']);
  }

  renderMarkdown(md) {
    const inline = (text) => this.escapeHtml(text)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>')
      .replace(/`(.+?)`/g, '<code>$1</code>')
      .replace(/\[(\d+)\]/g, '<sup>[$1]</sup>');

    const out = [];
    let listType = null;
    let inCode = false;
    let paragraph = [];

    const flushParagraph = () => {
      if (paragraph.length) {
        out.push(`<p>${paragraph.map(inline).join(' ')}</p>`);
        paragraph = [];
      }
    };
    const closeList = () => {
      if (listType) {
        out.push(`</${listType}>`);
        listType = null;
      }
    };

    for (const line of String(md || '').split('\n')) {
      if (line.trim().startsWith('```')) {
        flushParagraph();
        closeList();
        out.push(inCode ? '</code></pre>' : '<pre><code>');
        inCode = !inCode;
        continue;
      }
      if (inCode) {
        out.push(this.escapeHtml(line) + '\n');
        continue;
      }

      const heading = line.match(/^(#{1,3}) (.*)$/);
      const bullet = line.match(/^\s*[-*] (.*)$/);
      const numbered = line.match(/^\s*\d+\. (.*)$/);

      if (heading) {
        flushParagraph();
        closeList();
        out.push(`<h${heading[1].length}>${inline(heading[2])}</h${heading[1].length}>`);
      } else if (bullet || numbered) {
        flushParagraph();
        const type = bullet ? 'ul' : 'ol';
        if (listType !== type) {
          closeList();
          out.push(`<${type}>`);
          listType = type;
        }
        out.push(`<li>${inline((bullet || numbered)[1])}</li>`);
      } else if (line.trim() === '') {
        flushParagraph();
        closeList();
      } else {
        closeList();
        paragraph.push(line.trim());
      }
    }

    flushParagraph();
    closeList();
    if (inCode) out.push('</code></pre>');
    return out.join('');
  }

  showError(message) {
    this.runCompleted = true;
    this.stopStatusPolling();
    this.errorMessage.textContent = message;
    this.showSections(['error']);
    this.runBtn.disabled = false;
    this.btnText.classList.remove('hidden');
    this.btnLoading.classList.add('hidden');
        document.body.classList.remove('is-busy');
    this.stopElapsedTimer();

    if (this.eventSource) {
      this.eventSource.close();
      this.eventSource = null;
    }
  }

  showSections(sectionNames) {
    const allSections = [
      'status', 'plan', 'steps', 'research', 'report', 'error'
    ];

    allSections.forEach(name => {
      const el = document.getElementById(`${name}-section`);
      if (el) {
        if (sectionNames.includes(name)) el.classList.remove('hidden');
      }
    });
  }

  resetUI() {
    document.body.classList.remove('is-running', 'is-busy');
    this.runId = null;
    this.lastEventId = null;
    this.planSteps = [];
    this.stepResults = [];
    this.runStartTime = null;
    this.runCompleted = false;

    if (this.eventSource) {
      this.eventSource.close();
      this.eventSource = null;
    }
    this.stopElapsedTimer();
    this.stopStatusPolling();

    this.statusSection.classList.add('hidden');
    this.planSection.classList.add('hidden');
    this.stepsSection.classList.add('hidden');
    this.researchSection.classList.add('hidden');
    this.reportSection.classList.add('hidden');
    this.errorSection.classList.add('hidden');

    this.progressBar.style.width = '0%';
    this.statusMessage.textContent = 'Starting up';
    this.stepIndicator.classList.remove('visible');
    if (this.elapsedTime) {
      this.elapsedTime.textContent = '0:00';
    }
    this.planStepsContainer.innerHTML = '';
    this.stepsContainer.innerHTML = '';
    this.researchResultsContainer.innerHTML = '';
    this.reportContent.innerHTML = '';
    this.errorMessage.textContent = '';
    this.downloadBtn.disabled = true;
  }

  resetAndRetry() {
    this.resetUI();
    this.goalInput.focus();
  }

  async downloadReport() {
    if (!this.runId) return;

    try {
      const response = await fetch(`/api/report/${this.runId}/download`);
      if (!response.ok) throw new Error('Failed to download report');

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `report_${this.runId}.md`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (error) {
      console.error('Download failed:', error);
      alert('Failed to download report');
    }
  }

  escapeHtml(text) {
    if (text === null || text === undefined) return '';
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  safeUrl(url) {
    try {
      const parsed = new URL(String(url));
      return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : '';
    } catch {
      return '';
    }
  }
}

// Initialize dashboard when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  new AgentDashboard();
});