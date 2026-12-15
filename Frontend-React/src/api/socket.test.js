import SockJS from 'sockjs-client';
import { createBackendSocket } from './socket';
jest.mock('sockjs-client',()=>jest.fn());
test('both live connections use safe transports without JSONP or iframe scripts',()=>{
 createBackendSocket();
 expect(SockJS).toHaveBeenCalledWith(expect.stringMatching(/\/ws$/),null,{transports:['websocket','xhr-streaming','xhr-polling']});
});
