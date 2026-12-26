const http = require('http');
const fs = require('fs');
const path = require('path');
const { GoogleGenAI } = require('@google/genai');

const PORT = Number(process.env.PORT) || 4000;
const MAX_BODY_SIZE = 1 * 1024 * 1024;
const GEMINI_KEY = process.env.GEMINI_API_KEY;
const client = GEMINI_KEY ? new GoogleGenAI({ apiKey: GEMINI_KEY }) : null;

function sendJson(res, statusCode, data) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';

    req.setEncoding('utf8');
    req.on('data', (chunk) => {
      body += chunk;
      if (Buffer.byteLength(body, 'utf8') > MAX_BODY_SIZE) {
        reject(new Error('Request body is too large.'));
        req.destroy();
      }
    });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

async function handleAiRequest(req, res) {
  if (!client) {
    sendJson(res, 500, { error: 'GEMINI_API_KEY is not configured on the server.' });
    return;
  }

  try {
    const body = JSON.parse(await readRequestBody(req));
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';

    if (!prompt) {
      sendJson(res, 400, { error: 'Please provide a prompt.' });
      return;
    }

    const interaction = await client.interactions.create({
      model: 'gemini-3.5-flash-lite',
      input: prompt,
    });

    sendJson(res, 200, { answer: interaction.output_text || 'No answer was generated.' });
  } catch (error) {
    console.error('AI request failed:', error.message);
    const statusCode = error.message === 'Request body is too large.' ? 413 : 400;
    sendJson(res, statusCode, { error: error.message || 'Unable to process the request.' });
  }
}

const server = http.createServer((req, res) => {
  const requestUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  if (requestUrl.pathname === '/' && req.method === 'GET') {
    const indexPath = path.join(__dirname, 'index.html');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    fs.createReadStream(indexPath)
      .on('error', () => sendJson(res, 500, { error: 'Unable to load the page.' }))
      .pipe(res);
    return;
  }

  if (requestUrl.pathname === '/ai') {
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'Method not allowed.' });
      return;
    }

    handleAiRequest(req, res);
    return;
  }

  sendJson(res, 404, { error: 'Route not found.' });
});

server.listen(PORT, () => {
  console.log(`Open http://localhost:${PORT}`);
  if (!GEMINI_KEY) {
    console.warn('Warning: set GEMINI_API_KEY before using the AI endpoint.');
  }
});
