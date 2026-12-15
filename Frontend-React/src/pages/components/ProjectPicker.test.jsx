import { fireEvent, render, screen } from '@testing-library/react';
import ProjectPicker from './ProjectPicker';
import { projectRequest } from '../../api/projects';
jest.mock('../../api/projects',()=>({projectRequest:jest.fn()}));
test('creates a project and selects it for the next simulation',async()=>{
 projectRequest.mockResolvedValueOnce([]).mockResolvedValueOnce({id:7,name:'新專案'});
 const change=jest.fn();render(<ProjectPicker value="" onChange={change} disabled={false}/>);
 fireEvent.click(screen.getByRole('button',{name:'＋ 新增專案'}));fireEvent.change(screen.getByLabelText('專案名稱'),{target:{value:'新專案'}});
 fireEvent.click(screen.getByRole('button',{name:'建立並選擇'}));await screen.findByRole('option',{name:'新專案'});
 expect(projectRequest).toHaveBeenCalledWith('',{method:'POST',body:JSON.stringify({name:'新專案'})});expect(change).toHaveBeenCalledWith('7');
});
