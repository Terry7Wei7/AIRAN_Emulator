import { readJson } from './readJson';
const response=(body,type='application/json',status=200)=>({text:async()=>body,headers:{get:()=>type},ok:status<400,status});
test('HTML returned with status 200 is diagnosed as routing, not parsed as JSON',async()=>{
 await expect(readJson(response('<!doctype html><html>React App</html>','text/html'),'/api/digital-twin/state')).rejects.toThrow('收到 HTML');
});
test('valid values and backend error messages are preserved',async()=>{
 await expect(readJson(response('{"gnbs":[]}'),'/api/digital-twin/state')).resolves.toEqual({gnbs:[]});
 await expect(readJson(response('{"message":"請先登入"}','application/json',401),'/api/digital-twin/state')).rejects.toThrow('請先登入');
});
