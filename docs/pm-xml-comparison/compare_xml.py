"""Compare PM counter definitions and reported values; never equate missing with zero."""
from pathlib import Path
import collections, csv, json, html, xml.etree.ElementTree as ET
SRC = Path(__file__).resolve().parents[2] / 'backend/1411028arc'
OUT = Path(__file__).resolve().parent
local = lambda e: e.tag.rsplit('}', 1)[-1]
def write(name, headers, rows):
    with (OUT/name).open('w', encoding='utf-8-sig', newline='') as f:
        w=csv.writer(f); w.writerow(headers); w.writerows(rows)
def table(headers, rows):
    return '<table><thead><tr>'+''.join('<th>'+html.escape(str(x))+'</th>' for x in headers)+'</tr></thead><tbody>'+''.join('<tr>'+''.join('<td>'+html.escape(str(x))+'</td>' for x in row)+'</tr>' for row in rows)+'</tbody></table>'
groups={'CU':[], 'DU':[]}; errors=[]; anomalies=[]; orphan_values=[]; structures=collections.defaultdict(set)
for f in sorted(SRC.glob('*.xml')):
    kind='CU' if f.name.endswith('-cu.xml') else 'DU' if f.name.endswith('-du1.xml') else None
    if not kind:
        errors.append([f.name,'未識別 CU/DU']); continue
    try: root=ET.parse(f).getroot()
    except ET.ParseError as exc:
        errors.append([f.name,str(exc)]); continue
    rec={'file':f.name,'defs':set(),'values':collections.defaultdict(list),'objects':[]}
    def walk(e,path):
        path=path+'/'+local(e); structures[(kind,path)].update('@'+k for k in e.attrib)
        for c in e: walk(c,path)
    walk(root,'')
    for info in root.iter():
        if local(info)!='measInfo': continue
        defs={}
        for d in info:
            if local(d)=='measType':
                key=(d.get('p',''),(d.text or '').strip())
                if key[0] in defs and defs[key[0]]!=key:
                    anomalies.append([kind,f.name,'重複 p 定義',key[0]])
                defs[key[0]]=key; rec['defs'].add(key)
        for obj in info:
            if local(obj)!='measValue': continue
            oid=obj.get('measObjLdn',''); present=set()
            for v in obj:
                if local(v) not in ('r','measType'): continue
                p=v.get('p',''); key=defs.get(p)
                if key is None:
                    anomalies.append([kind,f.name,'數值無對應定義',p]); orphan_values.append([kind,f.name,oid,p,(v.text or '').strip()]); continue
                val=(v.text or '').strip(); present.add(key)
                rec['values'][key].append((oid,val))
            rec['objects'].append((oid,set(defs.values()),present))
    groups[kind].append(rec)
write('parse_errors.csv',['檔案','問題'],errors)
write('undefined_values.csv',['類型','檔案','物件','p','原始數值'],orphan_values)
write('anomalies.csv',['類型','檔案','問題','p'],anomalies)
write('xml_structure.csv',['類型','XML 路徑','屬性'],[(k,p,'; '.join(sorted(attrs))) for (k,p),attrs in sorted(structures.items())])
report=['<!doctype html><meta charset="utf-8"><title>CU／DU PM XML 參數比對</title><style>body{font:15px sans-serif;margin:32px;color:#172033}table{border-collapse:collapse;margin:18px 0;width:100%}td,th{border:1px solid #ccd3de;padding:6px;text-align:left}th{background:#edf3fa;position:sticky;top:0}td{overflow-wrap:anywhere}h2{margin-top:40px}</style><h1>CU／DU PM XML 參數彙整</h1>', '<p>來源：'+html.escape(str(SRC))+'</p><p>以 measInfo 直屬 measType 的 p 與參數原名作為識別。measValue 內的 r 或 measType 是量測值，並非新參數。缺少、空值與數值 0 分開統計。下表為整批檔案聯集，並非任何單一時刻的完整量測。未推定單位，亦未修正廠商原始拼字。</p>']
summary={}
for kind,recs in groups.items():
    keys=sorted(set().union(*(r['defs'] for r in recs)),key=lambda k:(int(k[0]) if k[0].isdigit() else 10**15,k[1]))
    n=len(recs); rows=[]; conflicts=[]
    ids=collections.defaultdict(set); names=collections.defaultdict(set)
    for p,name in keys: ids[p].add(name); names[name].add(p)
    for key in keys:
        p,name=key; defined=sum(key in r['defs'] for r in recs); vals=[v for r in recs for _,v in r['values'].get(key,[])]
        reported=sum(bool(r['values'].get(key)) for r in recs)
        nonempty=sum(any(v!='' for _,v in r['values'].get(key,[])) for r in recs)
        zero=0; nonnum=0
        for v in vals:
            if not v: continue
            try: zero+=float(v)==0
            except ValueError: nonnum+=1
        scopes=sorted({oid for r in recs for oid,_ in r['values'].get(key,[])})
        rows.append([p,name,defined,n-defined,reported,n-reported,nonempty,len(vals),zero,sum(v=='' for v in vals),nonnum,'; '.join(scopes)])
    headers=['p','參數名稱','有定義檔數','未定義檔數','有回報節點檔數','未回報檔數','有非空值檔數','數值節點總數','零值節點數','空值節點數','非數字節點數','回報物件']
    write(kind+'_parameters.csv',headers,rows)
    write(kind+'_file_presence.csv',['檔案']+[p+' | '+name for p,name in keys],([r['file']]+['未定義' if k not in r['defs'] else '有值' if any(v!='' for _,v in r['values'].get(k,[])) else '空值' if r['values'].get(k) else '已定義未回報' for k in keys] for r in recs))
    write(kind+'_values.csv',['檔案','物件','p','參數名稱','原始數值'],([r['file'],oid,*k,v] for r in recs for k,vs in r['values'].items() for oid,v in vs))
    write(kind+'_object_missing.csv',['檔案','物件','p','參數名稱'],([r['file'],oid,*k] for r in recs for oid,defs,seen in r['objects'] for k in sorted(defs-seen)))
    write(kind+'_files.csv',['檔案','定義數','有回報參數數','物件數','缺少聯集參數'],([r['file'],len(r['defs']),len(r['values']),len(r['objects']),'; '.join(p+' '+name for p,name in keys if (p,name) not in r['defs'])] for r in recs))
    for p,ns in ids.items():
        if len(ns)>1: conflicts.append(['同 p 不同名稱',p,'; '.join(sorted(ns))])
    for name,ps in names.items():
        if len(ps)>1: conflicts.append(['同名稱不同 p',name,'; '.join(sorted(ps))])
    write(kind+'_mapping_conflicts.csv',['問題','識別','對應值'],conflicts)
    catalog=ET.Element('parameterCatalog',{'type':kind,'sourceFileCount':str(n),'purpose':'union-of-definitions-not-a-PM-report'})
    for row in rows:
        ET.SubElement(catalog,'parameter',{'p':row[0],'name':row[1],'definedFiles':str(row[2]),'reportedFiles':str(row[4])})
    ET.indent(catalog); ET.ElementTree(catalog).write(OUT/(kind+'_parameter_catalog.xml'),encoding='utf-8',xml_declaration=True)
    summary[kind]={'files':n,'parameters':len(keys),'always_defined':sum(row[2]==n for row in rows),'always_reported':sum(row[4]==n for row in rows),'mapping_conflicts':len(conflicts),'definition_patterns':len({frozenset(r['defs']) for r in recs})}
    report+=['<h2>'+kind+' 彙整</h2>', '<p>'+html.escape(json.dumps(summary[kind],ensure_ascii=False))+'</p>', '<p>完整表格：<a href="'+kind+'_parameters.csv">參數聯集 CSV</a>；<a href="'+kind+'_file_presence.csv">每檔參數存在矩陣</a>；<a href="'+kind+'_values.csv">各檔各物件原始值</a>；<a href="'+kind+'_object_missing.csv">物件未回報明細</a>；<a href="'+kind+'_files.csv">逐檔統計</a>；<a href="'+kind+'_parameter_catalog.xml">參數目錄 XML（非 PM 檔）</a></p>',table(['p','參數名稱','定義檔數 / 全部','回報檔數 / 全部','零值節點','非數字節點'],[(r[0],r[1],f'{r[2]} / {n}',f'{r[4]} / {n}',r[8],r[10]) for r in rows])]
report+=['<p>特別發現：'+str(len({r[1] for r in orphan_values}))+' 份 CU 檔案有 p=10001 回報但缺少同檔定義，共 '+str(len(orphan_values))+' 個節點。其他檔案將此 p 定義為 RRC.ConnEstabAtt.sum；此處不自動補定義，這些節點未計入參數表的已對應回報數，原始值另存 <a href="undefined_values.csv">undefined_values.csv</a>。</p>']
report+=['<h2>檢查結果</h2><p>解析失敗／未分類：'+str(len(errors))+'；未定義 p／重複定義異常：'+str(len(anomalies))+'。<a href="xml_structure.csv">XML 結構與屬性清單</a>。</p><p>有回報不代表數值非零。非數字可能是 RU availability 的 JSON，保留原始內容於 values.csv。參數未出現在檔案或特定 Cell，不能單憑此資料認定為 0、設備故障或不支援。各檔數值屬於不同時間區間，不直接加總為一份 PM 量測。</p>']
(OUT/'index.html').write_text('\n'.join(report),encoding='utf-8')
(OUT/'summary.json').write_text(json.dumps({'source':str(SRC),'groups':summary,'errors':errors,'anomalies':anomalies},ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps(summary,ensure_ascii=False,indent=2)); print('errors',len(errors),'anomalies',len(anomalies))
