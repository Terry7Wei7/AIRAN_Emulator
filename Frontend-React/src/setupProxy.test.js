jest.mock('http-proxy-middleware',()=>({createProxyMiddleware:jest.fn(()=>()=>{})}));
const {createProxyMiddleware}=require('http-proxy-middleware');
const setup=require('./setupProxy');
test('routes backend SockJS without intercepting webpack hot reload',()=>{
 const app={use:jest.fn()};setup(app);
 const [matches,options]=createProxyMiddleware.mock.calls[0];
 expect(matches('/api/digital-twin/state')).toBe(true);expect(matches('/ws/info')).toBe(true);
 expect(matches('/ws/123/test/xhr_streaming')).toBe(true);expect(matches('/static/js/main.js')).toBe(false);expect(matches('/topology')).toBe(false);
 expect(matches('/ws')).toBe(false);expect(matches('/ws?token=hmr')).toBe(false);
 expect(matches('/ws/001/session/websocket')).toBe(true);expect(matches('/ws/websocket')).toBe(true);
 expect(options.ws).toBe(true);expect(require('../package.json').proxy).toBeUndefined();
 const res={writeHead:jest.fn(),end:jest.fn()};options.onError(new Error('unreachable'),{},res);
 expect(res.writeHead).toHaveBeenCalledWith(502,{'Content-Type':'application/json; charset=utf-8'});
 expect(JSON.parse(res.end.mock.calls[0][0]).error).toContain('後端連線失敗');
});

test('does not write again after the proxy socket has ended',()=>{
 const app={use:jest.fn()};setup(app);const options=createProxyMiddleware.mock.calls.at(-1)[1];
 const response={destroyed:false,writableEnded:true,writeHead:jest.fn(),end:jest.fn()};
 options.onError(new Error('closed'),{},response);expect(response.writeHead).not.toHaveBeenCalled();expect(response.end).not.toHaveBeenCalled();
});
