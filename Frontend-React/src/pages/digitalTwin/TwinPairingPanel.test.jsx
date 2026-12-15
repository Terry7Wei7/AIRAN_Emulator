import { fireEvent, render, screen } from '@testing-library/react';
import TwinPairingPanel from './TwinPairingPanel';
const props={config:{},onChange:jest.fn(),rus:[{id:'RU1'}],ues:[],selectedRU:{id:'RU1'},feed:{gnbs:[{gnb_id:'610',cells:[{cell_id:'aaa',pci:611,ues:[]}]},{gnb_id:'133',cells:[{cell_id:'bbb',pci:133,ues:[]}]}]}};
test('offers all gNB cells and emits scene-local bindings',()=>{
 const onChange=jest.fn();render(<TwinPairingPanel {...props} onChange={onChange}/>);
 expect(screen.getByRole('option',{name:/gNB 133/})).toBeInTheDocument();
 fireEvent.change(screen.getByLabelText('MQTT 配對來源'),{target:{value:JSON.stringify(['610','aaa'])}});
 expect(onChange).toHaveBeenCalledWith({ruBindings:{RU1:{gnbId:'610',cellId:'aaa'}}});
});
test('prevents duplicate pairing within the scene',()=>{
 const alert=jest.spyOn(window,'alert').mockImplementation(()=>{}),onChange=jest.fn();
 render(<TwinPairingPanel {...props} rus={[{id:'RU1'},{id:'RU2'}]} config={{ruBindings:{RU2:{gnbId:'610',cellId:'aaa'}}}} onChange={onChange}/>);
 fireEvent.change(screen.getByLabelText('MQTT 配對來源'),{target:{value:JSON.stringify(['610','aaa'])}});
 expect(alert).toHaveBeenCalled();expect(onChange).not.toHaveBeenCalled();alert.mockRestore();
});
