import { render, screen } from '@testing-library/react';
import { TwinDifferences, TwinBadge } from './TwinDetails';
test('shows measured-minus-model delta and hides it when source is stale',()=>{
 const node={calculatedRsrp:-75,calculatedSinr:5,dlThroughput:10,ulThroughput:0,twin:{status:'live',prediction:{calculatedRsrp:-78,calculatedSinr:7,dlThroughput:8,ulThroughput:1}}};
 const {container,rerender}=render(<TwinDifferences node={node}/>);
 expect(container).toHaveTextContent('RSRP：+3.00 dB');expect(container).toHaveTextContent('SINR：-2.00 dB');expect(container).toHaveTextContent('UL：-1.00 Mbps');
 rerender(<TwinDifferences node={{...node,twin:{...node.twin,status:'stale'}}}/>);
 expect(container).not.toHaveTextContent('RSRP：+3.00 dB');expect(container).toHaveTextContent('暫停差值比較');
});
test('green state requires a live node, not only a configured mapping',()=>{
 render(<TwinBadge twin={{status:'waiting',binding:{gnbId:'610',ueId:'27'}}}/>);
 expect(screen.getByText(/已配對，等待資料/)).toBeInTheDocument();expect(screen.queryByText(/MQTT 資料更新中/)).toBeNull();
});
