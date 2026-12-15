import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from xml.etree.ElementTree import Element, tostring
from oran_pm import decode, xml_tree, settings, measurement, NS, EXT
from pm import Store
from sftp_delivery import send_pending


def control(enabled=True):
    return {'performance-measurement-objects': {'enable-SFTP-upload':enabled,
        'file-upload-interval':2,'notification-interval':1,'remote-SFTP-uploads':[
            {'remote-SFTP-upload-path':'sftp://u@host:22/incoming','password':{'password':'test-secret'}}]}}


class OranTests(unittest.TestCase):
    def test_config_uri_and_legacy_presentation_spelling(self):
        data=control();result=decode(data)
        self.assertTrue(result['enabled']);self.assertEqual('/incoming',result['destinations'][0]['path'])
        data['performance-measurement-objects']['remote-SFTP-uploads'][0]['remote-SFTP-upload-path']='u@host:/home/pmlog/'
        self.assertEqual('/home/pmlog/',decode(data)['destinations'][0]['path'])
        self.assertFalse(decode({})['enabled'])

    def test_rejects_unsupported_and_invalid_settings(self):
        for field,value in [('enable-random-file-upload',True),('file-upload-interval',0),
                            ('notification-interval',-1),('airan-oran-pm:simulation-measurement-interval',0),
                            ('transceiver-measurement-objects',[{'measurement-object':'RX_POWER','active':True}])]:
            data=control();data['performance-measurement-objects'][field]=value
            with self.assertRaises(ValueError):decode(data)
        for uri in ['ftp://u@host/in','sftp://u:secret@host/in','sftp://u@host/../in','sftp://host/in']:
            data=control();data['performance-measurement-objects']['remote-SFTP-uploads'][0]['remote-SFTP-upload-path']=uri
            with self.assertRaises(ValueError):decode(data)

    def test_xml_credentials_are_in_pm_namespace(self):
        xml=f'<performance-measurement-objects xmlns="{NS}"><enable-SFTP-upload>true</enable-SFTP-upload><remote-SFTP-uploads><remote-SFTP-upload-path>sftp://u@host/in</remote-SFTP-upload-path><password><password>test-secret</password></password></remote-SFTP-uploads></performance-measurement-objects>'
        self.assertEqual('test-secret',decode(xml_tree(xml))['destinations'][0]['password'])

    def test_all_destinations_must_ack_and_schedule_is_obeyed(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);store=Store(root/'pm.sqlite');path=root/'file.xml';path.write_text('<pm/>')
            store.db.execute('INSERT INTO files VALUES(?,?,?,?,?,?)',('file.xml','job',str(path),'',0,1));store.db.commit()
            body=control()['performance-measurement-objects'];body['remote-SFTP-uploads'].append({
                'remote-SFTP-upload-path':'sftp://u@host2/incoming','password':{'password':'second-secret'}})
            from xml.etree.ElementTree import SubElement
            top=Element(f'{{{NS}}}performance-measurement-objects')
            for name,value in [('enable-SFTP-upload','true'),('file-upload-interval','2')]:SubElement(top,f'{{{NS}}}{name}').text=value
            for item in body['remote-SFTP-uploads']:
                dest=SubElement(top,f'{{{NS}}}remote-SFTP-uploads');SubElement(dest,f'{{{NS}}}remote-SFTP-upload-path').text=item['remote-SFTP-upload-path']
                SubElement(SubElement(dest,f'{{{NS}}}password'),f'{{{NS}}}password').text=item['password']['password']
            (root/'oran-pm.xml').write_bytes(tostring(top))
            with patch('sftp_delivery.upload',side_effect=[None,OSError('no route')]) as upload, patch('time.time',return_value=100):
                send_pending(store,{},root);self.assertEqual(2,upload.call_count)
            self.assertEqual(0,store.db.execute('SELECT sent FROM files').fetchone()[0])
            with patch('sftp_delivery.upload') as upload, patch('time.time',return_value=101):
                send_pending(store,{},root);upload.assert_not_called()
            with patch('sftp_delivery.upload') as upload, patch('time.time',return_value=103):
                send_pending(store,{},root);self.assertEqual(1,upload.call_count)
                self.assertEqual('host2',upload.call_args[0][1]['host'])
            self.assertEqual(1,store.db.execute('SELECT sent FROM files').fetchone()[0])
            top.find(f'{{{NS}}}enable-SFTP-upload').text='false';(root/'oran-pm.xml').write_bytes(tostring(top))
            with patch('sftp_delivery.upload') as upload:
                self.assertEqual('oran-disabled',send_pending(store,{},root));upload.assert_not_called()
            store.db.close()

    def test_notification_is_weighted_and_missing_metrics_not_fabricated(self):
        with tempfile.TemporaryDirectory() as directory:
            store=Store(Path(directory)/'pm.sqlite')
            for index,(at,value,seconds) in enumerate([(1,10000,1),(2,20000,3)]):
                store.db.execute('INSERT INTO samples VALUES(?,?,?,?)',(at,str(index),index,json.dumps({'RU1':{
                    'metrics':{'AIRAN.CellThpDlKbps':value},'seconds':seconds}})))
            store.db.commit();root=Element(f'{{{NS}}}measurement-result-stats')
            measurement(root,directory,0,2)
            self.assertEqual('2',root.findtext(f'.//{{{EXT}}}sample-count'))
            self.assertEqual('17500.000000',root.findtext(f'.//{{{EXT}}}metric/{{{EXT}}}value'))
            self.assertEqual('kbps',root.findtext(f'.//{{{EXT}}}metric/{{{EXT}}}unit'))
            self.assertNotIn('RX_POWER',tostring(root).decode())
            empty=Element('test');measurement(empty,directory,3,4)
            self.assertEqual('0',empty.findtext(f'.//{{{EXT}}}sample-count'))
            self.assertFalse(empty.findall(f'.//{{{EXT}}}cell'))
            store.db.close()


if __name__=='__main__':unittest.main()
