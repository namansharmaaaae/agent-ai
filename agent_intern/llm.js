import OpenAI from 'openai';
import dotenv from 'dotenv';

dotenv.config();

let client = null;

function getConfig() {
  return {
    baseURL: process.env.LLM_BASE_URL || 'https://api.x.ai/v1',
    apiKey: process.env.LLM_API_KEY || '',
    model: process.env.LLM_MODEL || 'grok-beta',
  };
}

function getClient() {
  if (!client) {
    const config = getConfig();
    if (!config.apiKey) {
      throw new Error('LLM_API_KEY not set. Create .env at project root from agent_intern/.env.example and configure.');
    }
    client = new OpenAI({
      baseURL: config.baseURL,
      apiKey: config.apiKey,
      timeout: 180000, // 180 seconds in ms
    });
  }
  return client;
}

function getModel() {
  return getConfig().model;
}

/**
 * Strip markdown code fences from text
 */
export function stripCodeFences(text) {
  text = text.trim();
  if (text.startsWith('```')) {
    const lines = text.split('\n');
    if (lines[0].startsWith('```')) {
      lines.shift();
    }
    if (lines.length && lines[lines.length - 1].startsWith('```')) {
      lines.pop();
    }
    text = lines.join('\n');
  }
  return text.trim();
}

/**
 * Attempt to repair common JSON issues
 */
export function repairJson(text) {
  text = stripCodeFences(text);
  try {
    JSON.parse(text);
    return text;
  } catch {
    // Remove trailing commas before } or ]
    text = text.replace(/,\s*([}\]])/g, '$1');
    // Add quotes around unquoted keys
    text = text.replace(/(\w+):/g, '"$1":');
    return text;
  }
}

/**
 * Call LLM with retry logic and JSON parsing
 */
export async function callLlm(messages, temperature = 0.0, maxTokens = 4000) {
  const openaiClient = getClient();
  const model = getModel();
  let content = '';
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await openaiClient.chat.completions.create({
        model,
        messages,
        temperature,
        max_tokens: maxTokens,
      });

      content = response.choices[0]?.message?.content || '';
      const repaired = repairJson(content);
      return JSON.parse(repaired);
    } catch (error) {
      if (error instanceof SyntaxError) {
        if (attempt === 2) {
          throw new Error(`LLM returned invalid JSON after 3 attempts: ${error.message}\nContent: ${content?.slice(0, 500)}`);
        }
      } else if (error.message?.includes('429') || error.message?.toLowerCase().includes('rate')) {
        await new Promise(resolve => setTimeout(resolve, 2 ** attempt * 1000));
        continue;
      } else {
        // Enhanced error logging for non-rate-limit errors
        const errorDetails = error.response?.data ? JSON.stringify(error.response.data) : error.message;
        const statusCode = error.response?.status || 'unknown';
        if (attempt === 2) {
          throw new Error(`LLM API error (status ${statusCode}): ${errorDetails}`);
        }
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    }
  }
  throw new Error('LLM call failed after retries');
}

export { getConfig, getClient, getModel };