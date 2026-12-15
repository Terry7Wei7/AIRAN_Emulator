/* Local integration regression: real webpack HMR and proxied backend SockJS coexist. */
const assert = require('assert/strict');
const http = require('http');
const express = require('express');
const WS = require('webpack-dev-server/node_modules/ws');
const HmrServer = require('webpack-dev-server/lib/servers/WebsocketServer');
const setupProxy = require('../src/setupProxy');
const listen = server => new Promise(resolve => server.listen(0, '127.0.0.1', resolve));

async function run() {
  const errors = [];
  let backendConnections = 0;
  const backend = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ path: req.url }));
  });
  const backendWs = new WS.Server({ noServer: true });
  backend.on('upgrade', (req, socket, head) => {
    if (!new URL(req.url, 'http://localhost').pathname.startsWith('/ws/')) return socket.destroy();
    backendWs.handleUpgrade(req, socket, head, peer => backendWs.emit('connection', peer));
  });
  backendWs.on('connection', peer => {
    backendConnections++;
    peer.on('error', error => errors.push(error));
    peer.on('message', message => peer.send('backend:' + message));
  });
  await listen(backend);
  const originalTarget = process.env.REACT_APP_PROXY_TARGET;
  process.env.REACT_APP_PROXY_TARGET = `http://127.0.0.1:${backend.address().port}`;
  const app = express();
  setupProxy(app);
  app.use((_req, res) => res.type('html').send('<html>SPA fallback</html>'));
  const frontend = http.createServer(app);
  const hmr = new HmrServer({
    server: frontend,
    options: { webSocketServer: { options: { path: '/ws' } } },
    logger: { error: message => errors.push(new Error(message)) },
  });
  hmr.implementation.on('connection', peer => {
    peer.on('error', error => errors.push(error));
    peer.on('message', message => peer.send('hmr:' + message));
  });
  await listen(frontend);
  const base = `http://127.0.0.1:${frontend.address().port}`;
  const roundTrip = (path, prefix) => new Promise((resolve, reject) => {
    const peer = new WS(base.replace('http:', 'ws:') + path);
    let received = false;
    const timer = setTimeout(() => { peer.terminate(); reject(new Error(`Timeout: ${path}`)); }, 5000);
    peer.on('error', reject);
    peer.on('open', () => peer.send('probe'));
    peer.on('message', message => {
      try { assert.equal(message.toString(), prefix + ':probe'); received = true; peer.close(); }
      catch (error) { peer.terminate(); reject(error); }
    });
    peer.on('close', () => { clearTimeout(timer); received ? resolve() : reject(new Error(`Closed before echo: ${path}`)); });
  });
  try {
    for (const path of ['/api/probe', '/ws/info']) {
      const response = await fetch(base + path, { headers: { Accept: 'text/html' } });
      assert.equal((await response.json()).path, path);
    }
    for (let index = 0; index < 10; index++) {
      await Promise.all([roundTrip('/ws', 'hmr'), roundTrip(`/ws/000/session${index}/websocket`, 'backend')]);
    }
    assert.equal(backendConnections, 10, 'HMR must never reach the backend');
    assert.deepEqual(errors, []);
    console.log('PASS: 10 HMR + 10 backend WebSocket connect/close cycles; API and SockJS HTTP routing preserved.');
  } finally {
    for (const peer of hmr.clients) peer.terminate();
    for (const peer of backendWs.clients) peer.terminate();
    hmr.implementation.close(); backendWs.close();
    frontend.closeAllConnections(); backend.closeAllConnections();
    frontend.close(); backend.close();
    if (originalTarget === undefined) delete process.env.REACT_APP_PROXY_TARGET;
    else process.env.REACT_APP_PROXY_TARGET = originalTarget;
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
