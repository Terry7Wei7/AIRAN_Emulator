import SockJS from 'sockjs-client';

export function createBackendSocket() {
  const base = process.env.REACT_APP_API_URL?.replace(/\/$/, '') || window.location.origin;
  // Never load a proxy/SPA HTML error page through a JSONP <script> or iframe transport.
  return new SockJS(`${base}/ws`, null, {
    transports: ['websocket', 'xhr-streaming', 'xhr-polling'],
  });
}
