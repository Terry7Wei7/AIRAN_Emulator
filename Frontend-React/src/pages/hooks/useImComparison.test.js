import {act,renderHook,waitFor} from '@testing-library/react';
import useImComparison from './useImComparison';
beforeEach(()=>{jest.useFakeTimers();global.fetch=jest.fn();Object.defineProperty(document,'hidden',{configurable:true,value:false});});
afterEach(()=>jest.useRealTimers());
const response=(runId='one')=>({ok:true,json:async()=>({ready:true,runId,target:'all',direction:'dl',points:[],cohort:[]})});
test('polls each second only while IM is selected and pauses during remote commands',async()=>{
 fetch.mockResolvedValue(response());const hook=renderHook(({enabled})=>useImComparison('18',enabled),{initialProps:{enabled:false}});
 expect(fetch).not.toHaveBeenCalled();hook.rerender({enabled:true});await waitFor(()=>expect(hook.result.current.model?.runId).toBe('one'));
 act(()=>hook.result.current.begin());await act(async()=>jest.advanceTimersByTime(1000));expect(fetch).toHaveBeenCalledTimes(1);
 fetch.mockResolvedValue(response('new-run'));await act(async()=>hook.result.current.finish());await waitFor(()=>expect(hook.result.current.model?.runId).toBe('new-run'));
 act(()=>hook.result.current.setDirection('ul'));await waitFor(()=>expect(fetch.mock.calls.at(-1)[0]).toContain('direction=ul'));
 hook.unmount();const count=fetch.mock.calls.length;await act(async()=>jest.advanceTimersByTime(3000));expect(fetch).toHaveBeenCalledTimes(count);
});
test('a delayed response from a different scene cannot overwrite the selected scene',async()=>{
 let resolve;fetch.mockReturnValueOnce(new Promise(done=>{resolve=done;})).mockResolvedValue(response('scene-19'));
 const hook=renderHook(({scene})=>useImComparison(scene,true),{initialProps:{scene:'18'}});hook.rerender({scene:'19'});
 await waitFor(()=>expect(hook.result.current.model?.runId).toBe('scene-19'));
 await act(async()=>resolve(response('old-scene-18')));expect(hook.result.current.model.runId).toBe('scene-19');hook.unmount();
});
