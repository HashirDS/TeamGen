// Local model client (Ollama). One GPU, so every call goes through a single queue.
// Tuned for one 16 GB GPU: a fixed 8K context (gpt-oss:20b then uses about 12.7 GB, all on the GPU)
// and a 30 minute keep-alive so the model is not reloaded between runs (each reload costs 10 to 20 seconds).
const TUNING = { numCtx: 8192, keepAlive: '30m' };
const tune = t => Object.assign(TUNING, t || {});
'use strict';

let chain = Promise.resolve();
const controllers = new Set();

function queued(fn) {
  const run = chain.then(fn, fn);
  chain = run.catch(() => {});
  return run;
}

// Abort every running or waiting call (Stop all agents).
function abortAll() { for (const c of controllers) c.abort(); controllers.clear(); }

async function post(url, body, timeoutMs, headers = {}) {
  const ctrl = new AbortController();
  controllers.add(ctrl);
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { method: 'POST', signal: ctrl.signal, headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error('Model error ' + r.status + ': ' + (await r.text()).slice(0, 200));
    return await r.json();
  } catch (err) {
    if (err.name === 'AbortError') throw new Error('Stopped');
    throw err;
  } finally { clearTimeout(timer); controllers.delete(ctrl); }
}

// Chat with a model. json=true asks Ollama for a JSON object and parses it.
// With tools: uses Ollama native tool calling and returns { tool, args, thought, native: true },
// or falls back to a JSON object written in the reply text.
function chat({ url, model, messages, json = false, tools = null, timeoutMs = 240000, gateway = null }) {
  stats.calls++;
  if (gateway && gateway.enabled && gateway.url) {
    // Gateway first; on an empty or failed upstream reply retry once, then fall back to Ollama directly
    // so a meeting never stops because of the gateway. Auth errors are not retried (they need a fix in settings).
    const viaGateway = () => gatewayChat({ gateway, model, messages, json, tools, timeoutMs }).then(r => { stats.gatewayCalls++; return r; });
    return viaGateway()
      .catch(err => /Stopped|401|403/.test(err.message) ? Promise.reject(err) : viaGateway())
      .catch(err => {
        if (/Stopped|401|403/.test(err.message)) throw err;
        stats.fallbacks++;
        stats.lastError = err.message.slice(0, 160);
        return chat({ url, model, messages, json, tools, timeoutMs });
      });
  }
  if (tools) {
    return queued(async () => {
      const body = { model, messages, tools, stream: false, keep_alive: TUNING.keepAlive, options: { temperature: 0.3, num_ctx: TUNING.numCtx } };
      if (/gpt-oss/i.test(model)) body.think = 'low';
      let j;
      try { j = await post(url + '/api/chat', body, timeoutMs); }
      catch (err) {
        if (!/does not support tools/i.test(err.message)) throw err;
        // Model without tool support: ask for a JSON object in the text instead.
        delete body.tools; body.format = 'json';
        j = await post(url + '/api/chat', body, timeoutMs);
        return parseJson((j.message || {}).content || '');
      }
      const m = j.message || {};
      const call = (m.tool_calls || [])[0];
      if (call && call.function) {
        let args = call.function.arguments || {};
        if (typeof args === 'string') { try { args = JSON.parse(args); } catch { args = {}; } }
        return { tool: call.function.name, args, thought: (m.content || m.thinking || '').slice(0, 300), native: true };
      }
      if (m.content) {
        try { return parseJson(m.content); } catch { return { tool: 'finish', args: { summary: m.content.slice(0, 300) }, thought: '' }; }
      }
      throw new Error('Model gave no tool call and no text');
    });
  }
  // Reasoning models (gpt-oss) return empty content when Ollama's JSON mode is forced on long prompts,
  // so for them we ask for JSON in the prompt, keep reasoning low, and extract the object from the reply.
  const reasoning = /gpt-oss|qwen3(?!-coder)|deepseek-r1/i.test(model);
  return queued(async () => {
    const body = { model, messages, stream: false, keep_alive: TUNING.keepAlive, options: { temperature: json ? 0.3 : 0.7, num_ctx: TUNING.numCtx } };
    if (json && !reasoning) body.format = 'json';
    if (reasoning) body.think = /gpt-oss/i.test(model) ? 'low' : false;
    const j = await post(url + '/api/chat', body, timeoutMs);
    const text = (j.message && j.message.content) || '';
    if (!json) return text;
    try { return parseJson(text); }
    catch (err) { if (!text && j.message && j.message.thinking) return parseJson(j.message.thinking); throw err; }
  });
}

// OpenAI-compatible gateway (OmniRoute, or Ollama's own /v1). Model names can be mapped to gateway routes.
function gatewayChat({ gateway, model, messages, json, tools, timeoutMs }) {
  return queued(async () => {
    // OmniRoute lists local models as 'ollama/<name>'; a route or the prefix maps TeamX's model names.
    const route = (gateway.routes && gateway.routes[model]) || (gateway.modelPrefix && !model.includes('/') ? gateway.modelPrefix + model : model);
    let lastId = null, n = 0;
    const msgs = messages.map(m => {
      if (m.role === 'assistant' && m.tool_calls) {
        const calls = m.tool_calls.map(c => ({ id: (lastId = 'call_' + (++n)), type: 'function', function: { name: c.function.name, arguments: JSON.stringify(c.function.arguments || {}) } }));
        return { role: 'assistant', content: m.content || '', tool_calls: calls };
      }
      if (m.role === 'tool') return { role: 'tool', tool_call_id: lastId || 'call_0', content: m.content };
      return { role: m.role, content: m.content };
    });
    const body = { model: route, messages: msgs, temperature: json || tools ? 0.3 : 0.7 };
    if (/gpt-oss/i.test(model)) body.reasoning_effort = 'low'; // keeps reasoning short so the answer is not empty
    if (tools) body.tools = tools;
    const headers = gateway.key ? { Authorization: 'Bearer ' + gateway.key } : {};
    const j = await post(gateway.url.replace(/\/+$/, '') + '/chat/completions', body, timeoutMs, headers);
    const m = ((j.choices || [])[0] || {}).message || {};
    const call = (m.tool_calls || [])[0];
    if (tools && call && call.function) {
      let args = call.function.arguments || {};
      if (typeof args === 'string') { try { args = JSON.parse(args); } catch { args = {}; } }
      return { tool: call.function.name, args, thought: (m.content || '').slice(0, 300), native: true };
    }
    const text = m.content || m.reasoning_content || '';
    if (tools) { try { return parseJson(text); } catch { return { tool: 'finish', args: { summary: text.slice(0, 300) }, thought: '' }; } }
    return json ? parseJson(text) : text;
  });
}

function parseJson(text) {
  const t = String(text || '').replace(/```(?:json)?/gi, '').trim();
  try { return JSON.parse(t); } catch {}
  // Try every balanced {...} block, last one first (models often think aloud before the answer).
  const blocks = [];
  for (let i = 0; i < t.length; i++) {
    if (t[i] !== '{') continue;
    let depth = 0, inStr = false;
    for (let k = i; k < t.length; k++) {
      const c = t[k];
      if (inStr) { if (c === '\\') k++; else if (c === '"') inStr = false; continue; }
      if (c === '"') inStr = true; else if (c === '{') depth++; else if (c === '}' && --depth === 0) { blocks.push(t.slice(i, k + 1)); break; }
    }
  }
  for (const b of blocks.reverse()) { try { return JSON.parse(b); } catch {} }
  throw new Error('Model did not return valid JSON: ' + JSON.stringify(String(text).slice(0, 160)));
}

function embed({ url, model, input, timeoutMs = 120000 }) {
  return queued(async () => (await post(url + '/api/embed', { model, input, keep_alive: TUNING.keepAlive }, timeoutMs)).embeddings || []);
}

// Counters shown in Settings: calls answered through the gateway and calls that fell back to Ollama.
const stats = { calls: 0, gatewayCalls: 0, fallbacks: 0 };

module.exports = { chat, embed, abortAll, parseJson, stats, tune, TUNING };
