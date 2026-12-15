const { createProxyMiddleware } = require('http-proxy-middleware');

module.exports = function setupProxy(app) {
  const target = process.env.REACT_APP_PROXY_TARGET || 'http://140.96.102.38:8080';
  // CRA owns the exact /ws path for hot reload. Only backend SockJS /ws/** is proxied.
  // Register before the HTML history fallback; never forward the HMR upgrade.
  app.use(createProxyMiddleware(path => path === '/api' || path.startsWith('/api/') || path.startsWith('/ws/'), {
    target,
    changeOrigin: true,
    ws: true,
    onProxyReq(proxyRequest) {
      if (proxyRequest.getHeader('origin')) proxyRequest.setHeader('origin', new URL(target).origin);
    },
    onProxyReqWs(proxyRequest) {
      if (proxyRequest.getHeader('origin')) proxyRequest.setHeader('origin', new URL(target).origin);
    },
    onError(_error, _request, response) {
      if (response.destroyed || response.writableEnded) return;
      if (typeof response.writeHead === 'function' && !response.headersSent) {
        response.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
        response.end(JSON.stringify({ error: '後端連線失敗，請確認後端服務與 REACT_APP_PROXY_TARGET 設定。' }));
      } else response.end();
    },
  }));
};
