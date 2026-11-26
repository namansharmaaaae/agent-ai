import fs from 'fs/promises';
import path from 'path';

/**
 * Safe calculator using AST-like validation
 * Only allows basic arithmetic operations
 */
export function calculator(expression) {
  try {
    // Validate expression - only allow safe characters
    // This is a simpler approach than Python's AST for Node.js
    const safePattern = /^[\d\s+\-*/().%]+$/;
    if (!safePattern.test(expression)) {
      return { ok: false, error: 'Disallowed expression: contains invalid characters' };
    }

    // Additional safety: check for dangerous patterns
    const dangerousPatterns = [
      /__/,  // dunder methods
      /import/,
      /eval/,
      /function/,
      /constructor/,
      /prototype/,
      /\[/,
      /\]/,
      /\{/,
      /\}/,
    ];

    for (const pattern of dangerousPatterns) {
      if (pattern.test(expression)) {
        return { ok: false, error: `Disallowed expression: ${pattern.source}` };
      }
    }

    // Use Function constructor safely with restricted scope
    // This is safer than eval as it doesn't have access to outer scope
    const result = Function('"use strict"; return (' + expression + ')')();
    return { ok: true, data: result };
  } catch (error) {
    return { ok: false, error: `calculator failed: ${error.message}` };
  }
}

/**
 * Web search using Wikipedia API
 * Implements retry with exponential backoff for HTTP 429 (rate limiting)
 * Returns full page extracts for richer content
 * Fails fast on empty/irrelevant results (no infinite retries)
 */
export async function webSearch(query, timeout = 5500, maxRetries = 2) {
  const url = 'https://en.wikipedia.org/w/api.php';
  const params = new URLSearchParams({
    action: 'query',
    list: 'search',
    srsearch: query,
    format: 'json',
    srlimit: '5',
  });

  let lastError;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeout);

    try {
      const response = await fetch(`${url}?${params}`, { signal: controller.signal });
      clearTimeout(timeoutId);

      if (!response.ok) {
        // Handle rate limiting (HTTP 429) with retry
        if (response.status === 429 && attempt < maxRetries) {
          // Exponential backoff: 1s, 2s, 4s...
          const backoffMs = Math.pow(2, attempt) * 1000;
          await new Promise(resolve => setTimeout(resolve, backoffMs));
          continue;
        }
        throw new Error(`HTTP ${response.status}`);
      }

      const data = await response.json();
      const searchResults = data.query?.search || [];

      // Fail fast on empty results - no retries for irrelevant/empty queries
      if (searchResults.length === 0) {
        return { ok: false, error: 'web_search returned no results', emptyResults: true };
      }

      // Fetch full page extracts for top 3 results for richer content
      const results = [];
      for (const r of searchResults.slice(0, 3)) {
        const extract = await fetchPageExtract(r.pageid, timeout);
        results.push({
          title: r.title,
          url: `https://en.wikipedia.org/?curid=${r.pageid}`,
          snippet: r.snippet,
          extract: extract,
          pageid: r.pageid,
        });
      }

      // Check if all results have empty extracts (irrelevant)
      const hasContent = results.some(r => r.extract && r.extract.trim().length > 0);
      if (!hasContent) {
        return { ok: false, error: 'web_search returned irrelevant results (empty extracts)', emptyResults: true };
      }

      return { ok: true, data: results, fromCache: false };
    } catch (error) {
      clearTimeout(timeoutId);
      lastError = error;

      if (error.name === 'AbortError' || error.message?.includes('timeout')) {
        return { ok: false, error: 'web_search timeout' };
      }

      // If it's a 429 error and we have retries left, continue to next attempt
      if (error.message?.includes('HTTP 429') && attempt < maxRetries) {
        const backoffMs = Math.pow(2, attempt) * 1000;
        await new Promise(resolve => setTimeout(resolve, backoffMs));
        continue;
      }

      // For other errors or exhausted retries, return error
      return { ok: false, error: `web_search failed: ${error.message}` };
    }
  }

  // Should not reach here, but fallback
  return { ok: false, error: `web_search failed after ${maxRetries} retries: ${lastError?.message}` };
}

/**
 * Fetch full page extract from Wikipedia for a given page ID
 */
async function fetchPageExtract(pageid, timeout) {
  const url = 'https://en.wikipedia.org/w/api.php';
  const params = new URLSearchParams({
    action: 'query',
    prop: 'extracts',
    exintro: 'true',
    explaintext: 'true',
    format: 'json',
    pageids: pageid.toString(),
  });

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeout);

    const response = await fetch(`${url}?${params}`, { signal: controller.signal });
    clearTimeout(timeoutId);

    if (!response.ok) {
      return '';
    }

    const data = await response.json();
    const page = data.query?.pages?.[pageid];
    return page?.extract || '';
  } catch {
    return '';
  }
}

/**
 * Read a file from the filesystem
 */
export async function fileReader(filePath) {
  try {
    const content = await fs.readFile(filePath, 'utf-8');
    return { ok: true, data: content };
  } catch (error) {
    return { ok: false, error: `file_reader failed: ${error.message}` };
  }
}

export const TOOLS = {
  web_search: { fn: webSearch, desc: 'Search Wikipedia. Args: query (str)' },
  calculator: { fn: calculator, desc: 'Evaluate math expression. Args: expression (str)' },
  file_reader: { fn: fileReader, desc: 'Read a file. Args: path (str)' },
};

export const TOOL_SCHEMA = {
  web_search: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
  calculator: { type: 'object', properties: { expression: { type: 'string' } }, required: ['expression'] },
  file_reader: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
};

/**
 * Execute a tool by name with optional failure injection
 */
export async function executeTool(name, args, injectFailure = false, failureInjected = null) {
  if (injectFailure && failureInjected !== null && !failureInjected[0]) {
    failureInjected[0] = true;
    await new Promise(resolve => setTimeout(resolve, 10000)); // 10 second timeout
    return { ok: false, error: 'injected timeout' };
  }

  if (!(name in TOOLS)) {
    return { ok: false, error: `Unknown tool: ${name}` };
  }

  return await TOOLS[name].fn(...Object.values(args));
}