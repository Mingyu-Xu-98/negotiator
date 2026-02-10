const express = require('express');
const { createProxyMiddleware } = require('http-proxy-middleware');
const path = require('path');

const app = express();
const PORT = 8701;
const BACKEND_URL = process.env.BACKEND_URL || 'http://backend:8700';

console.log('Backend URL:', BACKEND_URL);

// Proxy API requests to backend
// http-proxy-middleware v3: pathFilter 在 options 中，全局 use 匹配 /api/**
app.use(createProxyMiddleware({
  target: BACKEND_URL,
  changeOrigin: true,
  pathFilter: '/api/**',
  logger: console,
  on: {
    error: (err, req, res) => {
      console.error('Proxy error:', err);
      res.status(500).json({ error: 'Proxy error' });
    }
  }
}));

// Serve static files from /app/static (Docker container path)
app.use('/static', express.static(path.join(__dirname, 'static')));

// Serve index.html for root and all other routes
app.use((req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Frontend server running on port ${PORT}`);
  console.log(`Proxying API requests to ${BACKEND_URL}`);
});
