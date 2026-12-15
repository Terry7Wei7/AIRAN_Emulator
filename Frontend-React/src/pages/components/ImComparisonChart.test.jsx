import { fireEvent,render,screen } from '@testing-library/react';
import ImComparisonChart from './ImComparisonChart';
jest.mock('recharts',()=>({
 ResponsiveContainer:({children})=><div>{children}</div>,LineChart:({children})=><div>{children}</div>,
 XAxis:({domain})=><span data-testid="im-axis">{JSON.stringify(domain)}</span>,YAxis:()=>null,CartesianGrid:()=>null,Tooltip:()=>null,Legend:()=>null,Line:()=>null,ReferenceLine:()=>null,
}));
const model={ready:true,phase:'AFTER',comparison:{beforeTick:8,afterTick:10},cohort:[{ueId:'UE1',ruId:'RU1',servingRsrp:-75,neighborRuId:'RU2',neighborRsrp:-82,differenceDb:7,sirDb:7,inrDb:0,snrDb:7,interferenceSinrDb:3.9897,deltaSinrDb:3.0103,reason:'SIR ≤ 12 dB；INR 0.00 dB ≥ 0 dB（Edge）'}],
 current:[{ueId:'UE1',ruId:'RU2',eligible:true,edge:false}],points:[{tick:8,throughputBefore:10,sinrBefore:-2},{tick:11,throughputAfter:20,sinrAfter:5}]};
test('shows throughput and SINR summaries with a common tick axis and current edge status',()=>{
 const setTarget=jest.fn(),setDirection=jest.fn();render(<ImComparisonChart sceneId="18" comparison={{model,target:'all',direction:'dl',setTarget,setDirection}}/>);
 expect(screen.getByText('Delta · 效益提升').parentElement).toHaveTextContent('+100.00%');
 expect(screen.getByText('Delta · SINR 改善').parentElement).toHaveTextContent('+7.00 dB');
 expect(screen.getByRole('columnheader',{name:'干擾損失 ΔSINR（前）'})).toBeInTheDocument();
 expect(screen.getByRole('cell',{name:'3.01 dB'})).toBeInTheDocument();
 expect(screen.getByRole('cell',{name:'RU1 → RU2'})).toBeInTheDocument();expect(screen.getByRole('cell',{name:'非 Edge'})).toBeInTheDocument();
 const axes=screen.getAllByTestId('im-axis');expect(axes[0].textContent).toEqual(axes[1].textContent);
 fireEvent.change(screen.getByLabelText('IM Edge UE'),{target:{value:'UE1'}});expect(setTarget).toHaveBeenCalledWith('UE1');
 fireEvent.change(screen.getByLabelText('IM 吞吐量方向'),{target:{value:'ul'}});expect(setDirection).toHaveBeenCalledWith('ul');
});
test('an empty edge cohort never fabricates improvement',()=>{
 render(<ImComparisonChart sceneId="18" comparison={{model:{ready:true,phase:'BEFORE',cohort:[],points:[]},target:'all',direction:'dl',setTarget:jest.fn(),setDirection:jest.fn()}}/>);
 expect(screen.getByText(/本次觀察名單沒有 Edge UE/)).toBeInTheDocument();expect(screen.getByText('Delta · 效益提升').parentElement).toHaveTextContent('—');
});
