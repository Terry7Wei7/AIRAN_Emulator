"""Create an editable 16:9 technical presentation using native PowerPoint shapes.
No third-party packages or private configuration files are required.
"""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
from xml.sax.saxutils import escape
import json, math, unicodedata, hashlib, re

OUT=Path(__file__).resolve().parent
NAME='RAN_Emulator_Agent與場景功能開發簡報_2026-11-05'
W,H=13.333333,7.5
NAVY='123047';TEAL='087F8C';BLUE='1677B8';GREEN='208460';AMBER='AD6B12';RED='C44848';INK='203447';MUTED='627588';LINE='D8E3EC';PALE='F3F7FB';WHITE='FFFFFF'
EMU=914400
slides=[]
A='http://schemas.openxmlformats.org/drawingml/2006/main'
P='http://schemas.openxmlformats.org/presentationml/2006/main'
R='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
FONT='Noto Sans CJK TC'

def u(v):return str(round(v*EMU))
def fill(color):return f'<a:solidFill><a:srgbClr val="{color}"/></a:solidFill>'
def wrap(s,width,size):
    # Preserve English metric/procedure names and leave margin for font fallback.
    limit=width*72/size*.86
    def measure(value):
        return sum(1 if unicodedata.east_asian_width(c) in 'WF' else .85 if c in 'MWmw' else .65 if c.isupper() else .55 if c.isalnum() else .32 for c in value)
    result=[]
    for raw in s.split('\n'):
        line='';count=0
        for token in re.findall(r'[A-Za-z0-9_][A-Za-z0-9_./-]*|.',raw):
            unit=measure(token)
            if count+unit>limit and line:
                result.append(line.rstrip());line='';count=0
            if unit>limit:
                for ch in token:
                    step=measure(ch)
                    if count+step>limit and line:
                        result.append(line.rstrip());line='';count=0
                    line+=ch;count+=step
            else:
                line+=token;count+=unit
        result.append(line.rstrip())
    return result

class Slide:
    def __init__(self,title,section,subtitle='',note='',dark=False):
        self.title=title;self.section=section;self.subtitle=subtitle;self.note=note;self.dark=dark;self.shapes=[];self.items=[];self.ids=1
        self.rect(0,0,W,H,NAVY if dark else WHITE)
        if not dark:
            self.rect(0,0,.14,H,TEAL)
            self.text(.55,.24,10,.28,section.upper(),11,TEAL,bold=True)
            self.text(.55,.72,12.1,.65,title,29,NAVY,bold=True)
            if subtitle:self.text(.57,1.45,12.1,.58,subtitle,15,MUTED)
            self.rect(.55,6.99,12.2,.012,LINE)
            self.text(.56,7.1,11,.22,'RAN EMULATOR  /  技術開發與功能驗證  /  2026.11.05',9,MUTED)
        slides.append(self)
    def next(self):
        self.ids+=1;return self.ids
    def rect(self,x,y,w,h,color,line=None,radius=False):
        assert x>=0 and y>=0 and x+w<W+.02 and y+h<H+.02,(self.title,x,y,w,h)
        n=self.next();geom='roundRect' if radius else 'rect'
        self.shapes.append(f'<p:sp><p:nvSpPr><p:cNvPr id="{n}" name="Shape {n}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="{u(x)}" y="{u(y)}"/><a:ext cx="{u(w)}" cy="{u(h)}"/></a:xfrm><a:prstGeom prst="{geom}"><a:avLst/></a:prstGeom>{fill(color)}'+(f'<a:ln w="9525">{fill(line)}</a:ln>' if line else '<a:ln><a:noFill/></a:ln>')+'</p:spPr></p:sp>')
    def text(self,x,y,w,h,content,size=18,color=INK,bold=False,align='l',font=FONT):
        assert x>=0 and y>=0 and x+w<W+.02 and y+h<H+.02,(self.title,content,x,y,w,h)
        lines=wrap(content,w,size)
        while len(lines)*size*1.23/72 > h and size>10:
            size-=.5;lines=wrap(content,w,size)
        n=self.next();self.items.append(content)
        paragraphs=''
        for line in lines:
            paragraphs+=f'<a:p><a:pPr algn="{align}"><a:lnSpc><a:spcPct val="112000"/></a:lnSpc><a:spcAft><a:spcPts val="100"/></a:spcAft></a:pPr><a:r><a:rPr lang="zh-TW" sz="{int(size*100)}" b="{int(bold)}">{fill(color)}<a:latin typeface="{font}"/><a:ea typeface="{font}"/><a:cs typeface="{font}"/></a:rPr><a:t>{escape(line)}</a:t></a:r><a:endParaRPr lang="zh-TW" sz="{int(size*100)}"/></a:p>'
        self.shapes.append(f'<p:sp><p:nvSpPr><p:cNvPr id="{n}" name="Text {n}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="{u(x)}" y="{u(y)}"/><a:ext cx="{u(w)}" cy="{u(h)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></p:spPr><p:txBody><a:bodyPr wrap="square" lIns="0" rIns="0" tIns="0" bIns="0" anchor="t"><a:noAutofit/></a:bodyPr><a:lstStyle/>{paragraphs}</p:txBody></p:sp>')
    def arrow(self,x,y,w=.38,h=.24,color=TEAL):
        n=self.next();self.shapes.append(f'<p:sp><p:nvSpPr><p:cNvPr id="{n}" name="Arrow {n}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="{u(x)}" y="{u(y)}"/><a:ext cx="{u(w)}" cy="{u(h)}"/></a:xfrm><a:prstGeom prst="rightArrow"><a:avLst/></a:prstGeom>{fill(color)}<a:ln><a:noFill/></a:ln></p:spPr></p:sp>')
    def line(self,x1,y1,x2,y2,color=LINE,width=1.5,dash=False):
        n=self.next();x,y=min(x1,x2),min(y1,y2);w,h=abs(x2-x1),abs(y2-y1)
        flip=' flipV="1"' if (x2-x1)*(y2-y1)<0 else ''
        self.shapes.append(f'<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="{n}" name="Line {n}"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr><p:spPr><a:xfrm{flip}><a:off x="{u(x)}" y="{u(y)}"/><a:ext cx="{u(w)}" cy="{u(h)}"/></a:xfrm><a:prstGeom prst="line"><a:avLst/></a:prstGeom><a:ln w="{int(width*12700)}">{fill(color)}'+('<a:prstDash val="dash"/>' if dash else '')+'</a:ln></p:spPr></p:cxnSp>')
    def badge(self,x,y,label,color=GREEN,w=1.7):
        self.rect(x,y,w,.35,color,radius=True);self.text(x+.08,y+.045,w-.16,.26,label,10.5,WHITE,bold=True,align='ctr')
    def card(self,x,y,w,h,title,body,color=TEAL,tag=None):
        self.rect(x,y,w,h,PALE,LINE,radius=True);self.rect(x+.04,y+.2,.04,.45,color)
        self.text(x+.22,y+.2,w-.44,.5,title,20,color,bold=True)
        self.text(x+.22,y+.94,w-.44,h-1.15,body,17,INK)
        if tag:self.badge(x+w-1.62,y+.2,tag,color,w=1.4)
    def callout(self,message,y=6.24,color=TEAL):
        self.rect(.55,y,12.2,.5,PALE,radius=True);self.text(.72,y+.1,11.86,.3,message,12.5,color)
    def table(self,x,y,width,headers,rows,widths=None,rowh=.61):
        weights=widths or [1]*len(headers);ws=[width*v/sum(weights) for v in weights]
        for ri,row in enumerate([headers]+rows):
            height=.5 if ri==0 else rowh
            self.rect(x,y,width,height,NAVY if ri==0 else PALE if ri%2 else WHITE,line=LINE)
            xx=x
            for ci,value in enumerate(row):
                self.text(xx+.11,y+.09,ws[ci]-.22,height-.12,str(value),12.5 if ri==0 else 13,WHITE if ri==0 else INK,bold=ri==0)
                xx+=ws[ci]
            y+=height
    def node(self,x,y,w,h,title,sub='',color=TEAL):
        self.rect(x,y,w,h,PALE,LINE,radius=True);self.text(x+.12,y+.16,w-.24,.48,title,18,color,True,align='ctr')
        if sub:self.text(x+.12,y+.73,w-.24,h-.8,sub,13,MUTED,align='ctr')
    def finish(self,index):
        self.text(12.13,7.1,.55,.22,f'{index:02d}',9,WHITE if self.dark else MUTED,align='r')

# 01
s=Slide('RAN Emulator','開發工作與功能驗證',dark=True,note='本簡報依 2026-11-05 工作目錄及外部 E2 Helm 設定整理，著重 E2 Agent、O1 Agent、環境場景與 UE 使用情境。標準程序圖描述整合範圍，不把外部 E2 協定能力視為本專案已自行開發或已完成互通認證。')
s.rect(.65,.62,.63,.1,'23C6C4');s.text(.68,.92,10,.5,'RAN EMULATOR',22,'5ED9D1',True)
s.text(.65,2.05,12,1.25,'Agent 整合開發\n與情境驗證平台',37,WHITE,True)
s.text(.68,3.66,11.9,.9,'E2 Procedure / KPM / RC\nO1 NETCONF / CM / PM  ·  基本場景  ·  UE 行為',21,'C3D5E3')
for x,label in [(.68,'E2 AGENT'),(3.7,'O1 AGENT'),(6.72,'SCENARIO'),(9.74,'UE USE CASE')]:
    s.rect(x,5.48,2.84,.68,'1E455D',radius=True);s.text(x+.1,5.69,2.64,.3,label,14,'DDF6F4',True,align='ctr')
s.text(.68,6.65,11,.3,'技術進度報告  |  2026.11.05  |  現況與後續整合分開呈現',12,'AEC6D9')

# 02
s=Slide('四個開發主軸，形成可操作的驗證環境','OVERVIEW','從虛擬網元接入，到情境生成、控制下發與結果觀察。',note='主軸一為 E2 外部 Agent 的動態部署及對接；二為本專案 O1 Agent 的 Netopeer2、NRM 與 PM Job；三為基本室內場景及可擴充 Planner；四為 UE 的數量、路線與服務需求。綠色表示本專案功能，藍色為外部元件整合，棕色需端到端證據，灰色後續規劃。')
s.card(.55,2.15,5.95,1.75,'01  E2 Agent','Procedure 整合、KPM 資料準備、RC 控制回饋',BLUE)
s.card(6.8,2.15,5.95,1.75,'02  O1 Agent','NETCONF 連線、網元 CM 監控、PM Job 與 XML',TEAL)
s.card(.55,4.12,5.95,1.75,'03  環境場景','先做基本室內款驗證；保留 Planner 整合方向',TEAL)
s.card(6.8,4.12,5.95,1.75,'04  UE 使用情境','數量變化、移動軌跡、應用服務與 Group 管理',TEAL)
s.badge(.55,6.38,'本專案已實作',GREEN);s.badge(3.0,6.38,'外部元件整合',BLUE);s.badge(5.45,6.38,'端到端待驗證',AMBER);s.badge(7.9,6.38,'後續規劃',MUTED)

# 03
s=Slide('整體架構：同一套場景支援 RIC 與 SMO 驗證','ARCHITECTURE','一個 gNB 可掛多個 RU；每 gNB 配置 E2 Agent 與 O1 Agent。',note='來源：E2AgentController、GnbProvisioningEngineService、O1AgentProvisioningService。前端驅動模擬 tick，Java 計算後寫 simulation_state。外部 Helm Agent 的 API server 配置指向 /api/simulation-runtime 與 /api/simulation-state，但其內部 ASN.1 編碼與實際取值範圍需驗證。O1 Agent 直接讀取資料庫並提供 NETCONF／PM。')
s.node(.55,2.35,2.48,1.46,'場景／UE 編輯','React · SVG · 3D');s.arrow(3.15,2.94)
s.node(3.65,2.35,2.7,1.46,'共同模擬引擎','Java KPI / HO / RB');s.arrow(6.48,2.94)
s.node(6.99,2.35,2.55,1.46,'Runtime','MySQL 最新狀態');s.arrow(9.67,2.94)
s.node(10.18,2.35,2.55,1.46,'外部系統','RIC / xApp / SMO',BLUE)
s.node(3.65,4.35,2.7,1.25,'Sionna RT','選配傳播模型')
s.node(6.99,4.35,2.55,1.25,'E2 Agent','Helm 外部映像',BLUE)
s.node(10.18,4.35,2.55,1.25,'O1 Agent','NETCONF / PM')
s.line(5,3.81,5,4.35,TEAL);s.line(8.25,3.81,8.25,4.35,BLUE,dash=True);s.line(11.45,3.81,11.45,4.35,TEAL)
s.callout('確認範圍：Pod 部署成功、HTTP 成功、E2 協定成功、SMO 納管成功，分別需要證據。')

# 04
s=Slide('E2 Agent｜已完成的部署與資料對接工作','01 / E2 AGENT','本專案負責生成與配置；E2 協定棧由既有 Agent 提供。',note='可確認開發工作：依 sceneId 讀場景 RU，依 gnb_id 分組，檢查 NCI／PCI，Helm upgrade --install gnb-{id}，傳 servedCells JSON 與 RIC 位址。外部 chart 為 /home/k200/shen/e2agent_test/helm/ran-e2agent，映像 itri/e2agent:1.0.0。本簡報未執行真實 RIC 操作。')
s.card(.55,2.13,5.98,3.62,'部署生命週期','• 開始模擬時觸發 Agent 部署\n• 依 gNB 分組，一 gNB 一個 release\n• 多 RU／Cell 以 servedCells 帶入\n• Helm upgrade／install 可重複更新',BLUE)
s.card(6.79,2.13,5.95,3.62,'識別與介面配置','• gNB ID、NCI、PCI 保持可對應\n• 指定 RIC 位址與連接埠\n• API server 指向模擬 Runtime\n• 顯示部署日誌與失敗原因',TEAL)
s.callout('開發歸屬：本專案完成部署／配置／資料介面；外部 Agent 內部協定功能另行確認。')

# 05
s=Slide('E2 Procedure｜整合流程與驗證重點','01 / E2 PROCEDURE','區分程序角色；實際支援版本與成功紀錄需由 Agent／RIC 封包確認。',note='標準角色參考：ETSI TS104040 v4.0.0 table5-1，以及 O-RAN SC Subscription Manager User Guide。此圖為對接流程，不宣稱外部映像完整實作所有 E2AP procedure。Reset、Service Update、異常重連與多版本未取得證據，應列後續確認。')
steps=[('01','E2 Setup','節點身分與 RAN Function'),('02','RIC Subscription','建立 KPM 量測訂閱'),('03','RIC Indication','回報已訂閱量測'),('04','RIC Control','接收控制與回應')]
for i,(n,title,sub) in enumerate(steps):
    x=.55+i*3.1;s.node(x,2.48,2.84,1.72,title,sub,BLUE);s.text(x+.15,2.14,2.54,.25,n,12,BLUE,True)
    if i<3:s.arrow(x+2.89,3.14,.17,.2,BLUE)
s.table(.55,4.62,12.2,['目前已確認','需補的端到端證據'],[['gNB／Cell 配置與部署入口','Setup Response、宣告的 RAN Function'],['KPI 來源與控制請求流程','Subscription、Indication、Control ACK／Failure']],[1,1.4],rowh=.56)
s.callout('後續驗證：subscription delete、斷線重連、錯誤處理與 Agent／RIC 支援版本。',6.43,AMBER)

# 06
s=Slide('E2SM-KPM｜Indication 的資料準備與對接','01 / KPM INDICATION','模擬量測來源已具備；標準 KPM 對映、編碼與送出由 Agent 整合驗證。',note='simulation_state 提供 serving UE、RSRP、SINR、CQI／MCS、DL／UL throughput、PRB 等資料。外部 Helm get_path 指向 /api/simulation-runtime。無法僅由 chart 證明完整 E2SM-KPM indication 或確定實際 Metric 名稱、report style、ASN.1 revision。需由外部 Agent 程式與 RIC 收件端補證。')
for x,title,sub,color in [(.55,'模擬 KPI','每 RU／UE 產生',TEAL),(3.72,'Runtime API','可供 Agent 讀取',TEAL),(6.89,'KPM Mapping','名稱／單位／範圍',BLUE),(10.06,'RIC Indication','訂閱後回報',BLUE)]:s.node(x,2.24,2.7,1.55,title,sub,color)
for x in [3.35,6.52,9.69]:s.arrow(x,2.88,.23,.2,BLUE)
s.card(.55,4.16,5.96,1.77,'已提供的資料來源','RSRP／SINR、UE count、吞吐量、PRB、CQI／MCS',TEAL)
s.card(6.79,4.16,5.95,1.77,'要驗證的 Indication','Metric 名稱／單位、Cell／UE ID、週期與訂閱一致性',AMBER)
s.callout('API 內存在 KPI ≠ 已證明相同資料成功出現在標準 E2SM-KPM Indication。',6.28,AMBER)

# 07
s=Slide('E2SM-RC｜動態 RB 控制與模擬回饋','01 / RC CONTROL','前端可選 gNB／RU／UE／RB；成功確認後保留 RB，再分配剩餘資源。',note='本專案動態控制走 PageStrategy → StrategyService → SSH sudo python3 → xApp HTTP /api/v1/send_ctrl，成功後寫入 radio_control_json 並更新模擬結果。E2SM-RC 的真正 Control／ACK 由外部 xApp／Agent 路徑承擔，HTTP send_ctrl - OK 不是獨立 E2 ACK 證據。每次控制一個 RU、支持多 block，PCI 對應 cell_id；目前273 PRB。')
for i,(title,sub) in enumerate([('設定控制','gNB / RU / UE / RB'),('後端驗證','邊界／重疊／serving'),('RIC xApp','SSH → HTTP'),('模擬回饋','保留 RB、比較 KPI')]):
    x=.55+i*3.1;s.node(x,2.15,2.84,1.42,title,sub,BLUE if i==2 else TEAL)
    if i<3:s.arrow(x+2.9,2.73,.16,.2)
s.text(.55,3.91,12,.37,'273 PRB 配置示意｜同區塊 UE 共用同一段頻譜',17,NAVY,True)
x=.55;totalw=12.2
for width,label,color in [(110,'UE1 + UE2 · 110 PRB',BLUE),(97,'UE3 · 97 PRB',TEAL),(66,'剩餘 · 66 PRB','A8B7C5')]:
    ww=totalw*width/273;s.rect(x,4.56,ww,.7,color);s.text(x+.1,4.8,ww-.2,.25,label,12,WHITE,True,align='ctr');x+=ww
s.text(.55,5.52,12.2,.4,'Start 0 / Width 110 → PRB 0–109；Start 110 / Width 97 → PRB 110–206',15,MUTED)
s.callout('已做控制驗證與本地回饋；E2SM-RC Control ACK／Failure 與實際網元執行仍需封包核對。',6.25,AMBER)

# 08
s=Slide('O1 Agent｜NETCONF 連線 Procedure','02 / O1 NETCONF','Netopeer2 + Sysrepo + YANG，對每個 gNB 提供獨立管理接口。',note='本專案 O1 Agent 提供真實 Netopeer2 NETCONF over SSH，容器埠830，外部NodePort各自配置。SMO需使用140.96.102.38加對應netconf port與MGMT帳密，非Pod IP或FTP帳密。hello／YANG Library／get-schema／get／get-config可檢查模型與資料，edit-config僅允許PM Job。')
for i,(title,sub) in enumerate([('連線','SSH 認證 / host key'),('能力交換','NETCONF hello'),('模型發現','YANG Library / schema'),('操作','get / PM edit-config')]):
    x=.55+i*3.1;s.node(x,2.3,2.84,1.6,title,sub)
    if i<3:s.arrow(x+2.9,2.94,.16,.2)
s.card(.55,4.3,5.97,1.65,'對外位址','主機 IP + 各 gNB 的 NETCONF NodePort',TEAL)
s.card(6.79,4.3,5.95,1.65,'持續管理','保留 SSH host key；PM Job 與檔案存 PVC',TEAL)
s.callout('HTTP 管理與 NETCONF 為不同連接埠；Pod Running 不代表 SMO 已完成納管。')

# 09
s=Slide('O1 CM｜網元資源模型與配置權限','02 / CONFIGURATION MANAGEMENT','目前提供 NRM 配置投影與監控；一般無線配置尚未開放 SMO 寫入。',note='官方Rel-17 NRM以ManagedElement→GNBDUFunction→NRCellDU映射，每gNB一ME。running提供配置投影，operational提供模擬KPI。airan-3gpp-profile declarations明示未提供feature。SMO可寫PerfMetricJob，不可藉NETCONF改PCI、頻率或RU電源。')
s.node(.55,2.35,3.65,1.07,'ManagedElement','每 gNB 一個管理網元')
s.node(.55,3.8,3.65,1.07,'GNBDUFunction','gNB ID 與 DU 配置')
s.node(.55,5.25,3.65,1.07,'NRCellDU','RU／Cell、PCI、PLMN')
s.line(2.37,3.42,2.37,3.8,TEAL);s.line(2.37,4.87,2.37,5.25,TEAL)
s.card(4.62,2.35,8.12,1.78,'已完成：CM 讀取與投影','get-config：running 配置；get：配置＋operational KPI',TEAL)
s.card(4.62,4.44,8.12,1.78,'寫入範圍：PM Job','建立／修改／刪除、啟停與量測配置；無線參數仍唯讀',AMBER)
s.text(.62,6.57,12,.23,'Rel-17 監控子集；不宣稱完整 NRM、所有 feature 或通用 SMO 認證。',11,MUTED)

# 10
s=Slide('O1 PM｜PM Job、週期彙整與 XML 傳送','02 / PERFORMANCE MANAGEMENT','從 simulation_state 取樣，按 Job 週期彙整，提供檔案下載與 FTP。',note='default-pm預設60秒granularity、1分鐘report。granularityPeriod是秒，fileReportingPeriod是分鐘。PM XML使用TS28.532 measDataFile、發布前XSD驗證；8個計數器近似，其他填0，suspect=true。4Jobs／Agent、1Gi PVC；FTP需SMO接收帳密。')
for i,(title,sub) in enumerate([('資料取樣','DB 最新 KPI'),('Job 彙整','週期／Counter／Scope'),('標準 XML','XSD 驗證'),('交付 SMO','下載／被動 FTP')]):
    x=.55+i*3.1;s.node(x,2.18,2.84,1.54,title,sub)
    if i<3:s.arrow(x+2.9,2.8,.16,.2)
for x,big,label,color in [(.55,'4,734','範本 Counter 數',BLUE),(4.72,'8','已接模擬近似來源',TEAL),(8.89,'4,726','缺少來源時填 0',AMBER)]:
    s.rect(x,4.04,3.86,1.68,PALE,LINE,radius=True);s.text(x+.2,4.27,3.46,.68,big,32,color,True,align='ctr');s.text(x+.2,5.1,3.46,.35,label,14,MUTED,align='ctr')
s.callout('格式驗證與計數器語義分開：suspect=true；沒有 FTP 帳密時保存待傳，不宣稱 SMO 已收件。',6.25,AMBER)

# 11
s=Slide('基本場景｜先用小型室內款驗證功能','03 / BASIC SCENARIO','建議驗證範本：1 gNB、2 RU、6 UE、2 種牆面，先確立可重現的案例。',note='此頁為建議的基本驗證配置與示意圖，不是當下DB快照或量測結果。場域100×60m，4850MHz、PLMN99966、100MHz／30kHz為目前預設類型。UE共6人可分3人路線、2人固定、1人隨機；人口曲線先設0自動UE，避免群組／手動UE另加造成數量誤解。')
s.rect(.55,2.12,7.25,4.36,PALE,LINE,radius=True)
for n in range(1,10):s.line(.75+n*.68,2.35,.75+n*.68,6.21,'E6EDF3',.5)
for n in range(1,6):s.line(.75,2.35+n*.63,7.58,2.35+n*.63,'E6EDF3',.5)
s.rect(3.2,2.75,.07,2.72,'64748B');s.rect(4.85,4.74,2.1,.045,'D99133')
s.badge(1.15,3.05,'RU1',BLUE,1.05);s.badge(5.85,3.05,'RU2',TEAL,1.05)
for x,y,label,color in [(1.25,5.55,'UE1',BLUE),(1.85,5.55,'UE2',BLUE),(2.45,5.55,'UE3',BLUE),(5.3,5.55,'UE4',TEAL),(5.95,5.55,'UE5',TEAL),(6.45,3.95,'UE6',AMBER)]:
    s.rect(x,y,.13,.13,color,radius=True);s.text(x-.05,y+.22,.68,.25,label,10,color)
s.text(.78,2.25,6.6,.32,'場域示意（非即時 KPI）',12,MUTED)
s.card(8.15,2.12,4.59,4.36,'基本款驗證目標','• RU 可開／關與調功率\n• 穿牆造成 RSRP 變化\n• UE 移動與服務 RU 切換\n• KPI→Agent→控制回饋\n• O1 納管與 PM 檔案',TEAL)

# 12
s=Slide('環境能力｜快速模型與 Sionna RT 並存','03 / PROPAGATION MODELS','從基本幾何開始，再逐步提高空間傳播分析精度。',note='Java採既有簡化3GPP路損，混凝土30dB／矽酸鈣9dB固定牆損。Sionna採RT、多徑與電磁近似材質，不強制等同固定牆損。比較模式主Runtime為Java。2D熱圖是Java式估算，3D為Sionna指定高度切片，強紅弱藍；圖例是強度視覺化不是實測證據。')
s.card(.55,2.18,5.97,2.7,'3GPP · Java','快速算 KPI 與需求型排程\n牆面損耗：混凝土 30 dB／輕隔間 9 dB\n適合功能迭代與基本案例',TEAL)
s.card(6.79,2.18,5.95,2.7,'Sionna RT','射線追蹤、多徑與方向性\n3D Heatmap、UE 路徑、干擾排名\n適合進一步檢查空間影響',BLUE)
s.text(.55,5.2,12.2,.4,'共用 KPI 引擎：SINR → CQI → MCS → SE → RB → DL／UL Throughput',18,NAVY,True)
colors=['0284C7','22C55E','FACC15','F59E0B','DC2626']
for i,c in enumerate(colors):s.rect(.55+i*1.06,5.94,1.06,.21,c)
s.text(6.2,5.91,6.4,.4,'Heatmap：弱藍 → 強紅；模型結果屬模擬估計',13,MUTED)

# 13
s=Slide('Planner｜先定資料契約，再整合規劃功能','03 / PLANNER ROADMAP','目前已有幾何與傳播基礎；Planner 為後續整合方向。',note='目前不存在完整Planner功能、站點最佳化或自動光達牆體擷取。後續先定義公尺尺度、座標原點、牆面材質／高度與RU候選點資料契約，再將Planner結果套回場景，最終才做最佳化比較。STCM目前僅視覺底圖，不可直接視為電磁幾何。')
for i,(title,sub,color) in enumerate([('Phase 1','基本場景／手動畫牆\nRU／UE 功能驗證',TEAL),('Phase 2','Planner 介面整合\n候選站點／場域匯入',MUTED),('Phase 3','規劃方案比較\n覆蓋／干擾／容量評估',MUTED)]):
    x=.55+i*4.16;s.node(x,2.42,3.88,2.15,title,sub,color)
    if i<2:s.arrow(x+3.93,3.3,.17,.2,MUTED)
s.table(.55,5.0,12.2,['整合資料','必要規格'],[['幾何與載波','座標、尺寸、公尺單位、牆材質／高度、頻率'],['輸出與評估','RU 位置／方向／功率；以相同 UE 情境比較方案']],[1,2.7],rowh=.53)
s.badge(.55,6.4,'後續規劃',MUTED)

# 14
s=Slide('UE 數量變化｜Population Curve 與出現時間','04 / UE POPULATION','以分段人數、個別排程與群組成員建立尖峰／離場情境。',note='示例自動UE曲線0秒3、60秒6、120秒4、200秒8，採分段保持，不線性插值。群組及手動UE保留且不被人口曲線刪減，總數需另加。startTime≤tick<endTime，等待與離場不占serving／RB／throughput。瀏覽器仍驅動tick，後端自主重播為後續能力。')
x0,y0=1.1,5.18;cw,ch=7.0,2.6
s.line(x0,y0,x0+cw,y0,MUTED);s.line(x0,y0,x0,y0-ch,MUTED)
points=[(0,3),(60,6),(120,4),(200,8),(300,8)]
for n in [0,4,8]:
 y=y0-n/8*ch;s.line(x0,y,x0+cw,y,LINE,.7);s.text(.6,y-.12,.35,.25,str(n),11,MUTED)
for (t,n),(nt,nn) in zip(points,points[1:]):
 x=x0+t/300*cw;nx=x0+nt/300*cw;y=y0-n/8*ch;ny=y0-nn/8*ch;s.line(x,y,nx,y,TEAL,3);s.line(nx,y,nx,ny,TEAL,3)
for t in [0,60,120,200,300]:s.text(x0+t/300*cw-.18,5.36,.64,.27,str(t),11,MUTED)
s.text(1.1,5.8,7,.35,'自動 UE 數量示例 · X 軸為模擬秒',13,MUTED)
s.card(8.55,2.2,4.2,3.8,'可驗證情境','• 尖峰人數增加／減少\n• 固定位置增減 UE\n• UE 延後出現與定時離場\n• 需求壅塞與資源競爭',TEAL)
s.callout('計數口徑：總 UE = 人口曲線自動 UE + 手動／個別／群組 UE。')

# 15
s=Slide('UE 移動軌跡｜多路線與 Group 行為管理','04 / UE MOBILITY','固定、隨機、指定路線可共存；同組共用路線、速度與出現時間。',note='已實作多條共用路線、預設路線、個別路線／Group配置、迴圈或終點停止。Group可拖曳加入，也可下拉選擇；模擬時Group編輯鎖定。不同路線可同時執行。隨機同組共用參數但不代表同一軌跡。Zone-based已移除。')
s.rect(.55,2.16,7.35,4.0,PALE,LINE,radius=True)
for a,b in [((1,5.5),(2.6,5.5)),((2.6,5.5),(2.6,3.1)),((2.6,3.1),(4.25,3.1))]:s.line(*a,*b,BLUE,3)
for a,b in [((4.4,5.45),(6.85,5.45)),((6.85,5.45),(6.85,3.3)),((6.85,3.3),(5.15,3.3))]:s.line(*a,*b,TEAL,3)
s.badge(.93,2.5,'Group A · 路線 1',BLUE,2.5);s.badge(4.4,2.5,'Group B · 路線 2',TEAL,2.7)
for x,y in [(1.12,5.45),(1.5,5.45),(1.9,5.45)]:s.rect(x,y,.13,.13,BLUE,radius=True)
for x,y in [(4.6,5.4),(5.02,5.4)]:s.rect(x,y,.13,.13,TEAL,radius=True)
s.card(8.22,2.16,4.52,4,'操作與驗證','• 多條路線可儲存／套用\n• 拖曳 UE 加入群組\n• 同組共用行為與需求\n• 驗證換手、牆損與覆蓋\n• 固定 UE 可作對照組',TEAL)
s.callout('管理方式：Group 定義共同設定；個別 UE 仍保留自己的位置、serving 與 KPI。')

# 16
s=Slide('UE 應用服務｜三種快捷情境與需求模型','04 / UE APPLICATIONS','把應用類型轉為 DL／UL demand，觀察不同通道與 RB 分配下的實得速率。',note='每UE卡片已恢復三種快捷按鈕。未分組只改自己，已分組同步整組。這是需求設定，沒有啟動真實視訊、串流或封包流量。實得速率依SE、PRB、MIMO、TDD、overhead估算，再以需求封頂。')
for x,title,dl,ul,color in [(.55,'文字訊息','2','1',BLUE),(4.72,'視訊通話','25','5',TEAL),(8.89,'串流影片','100','20',AMBER)]:
 s.rect(x,2.2,3.86,3.62,PALE,LINE,radius=True);s.text(x+.22,2.43,3.42,.55,title,23,color,True,align='ctr');s.text(x+.22,3.28,3.42,.7,dl+' / '+ul,34,color,True,align='ctr');s.text(x+.22,4.25,3.42,.4,'DL / UL · Mbps',16,MUTED,align='ctr');s.text(x+.22,5.03,3.42,.45,'單 UE／Group 快捷套用',13,MUTED,align='ctr')
s.callout('應用服務按鈕設定的是需求；不是啟動真實通話／串流。Throughput 由模型與資源計算。',6.25,AMBER)

# 17
s=Slide('基本款驗證｜用六個檢查點完成一次展示','VALIDATION / BASIC DEMO','先驗證功能鏈，再逐步增加模型精度、網元規模與 Planner。',note='這是建議驗證腳本，非本次已執行成功的結果。測試需留scene/run/agent/version/seed/tick與外部封包證據。可按鏈路分組驗收：場景→DB→Agent部署→E2收件→RC回應→O1PM。')
rows=[['01','建立基本場景','1 gNB／2 RU／6 UE；儲存身分與配置'],['02','開始模擬','Group 行為、移動與 KPI 寫入 Runtime'],['03','E2 接入與訂閱','查 Setup／Subscription 成功及版本'],['04','KPM Indication','RIC 收到量測；核對 Cell／UE、名稱、單位'],['05','RC Control','配置 RB；核對 Control 回應及資源保留'],['06','O1／PM','SMO 讀 NRM、配置 Job、收到有效報告']]
s.table(.55,2.13,12.2,['步驟','驗證項目','應留下的結果'],rows,[.45,1.3,2.8],rowh=.58)
s.callout('本次簡報整理不會對真實 RIC／SMO 發出控制；端到端結果由現場驗證補齊。',6.42,AMBER)

# 18
s=Slide('驗證證據｜把「看得到」變成「可追溯」','VALIDATION / EVIDENCE','相同場景、相同目標、相同時序，連結資料來源、控制與結果。',note='目前已有前端趨勢、策略日誌與Runtime。完整後端TestRun、固定seed統一重播、request correlation與自動Pass/Fail尚屬後續。資料證據需對齊時間與單位，不把xApp HTTP成功、E2 ACK和模擬器本地覆寫視為同一事件。')
s.card(.55,2.18,3.86,3.69,'情境證據','場景／gNB／RU／UE\n路線、需求與人口曲線\n模型、版本與時間 tick',TEAL)
s.card(4.72,2.18,3.86,3.69,'協定證據','Setup／Subscription\nKPM Indication\nRC ACK／Failure\nNETCONF RPC／PM XML',BLUE)
s.card(8.89,2.18,3.86,3.69,'結果證據','RB 是否保留\n吞吐量 Before／After\nHO、RSRP／SINR\nPM 週期與計數一致',TEAL)
s.callout('後續加入：Test Run、固定條件重播、自動 Pass／Fail、完整控制關聯 ID。',6.25,MUTED)

# 19
s=Slide('現況矩陣｜已完成、已整合與後續工作','DELIVERY / STATUS','以開發工作與驗證證據區分，不把外部元件能力當成本專案全部自研。',note='矩陣按目前原始碼與Helm設定分級，不是認證結論。E2標準程序版本、KPM metric mapping、RC實際ACK需外部證據；O1一般無線寫入未開放，僅PMJob可寫。Planner目前規劃中。')
rows=[['E2 動態部署','已完成','gNB／Cell 配置、Helm、日誌'],['E2 Procedure / KPM','外部整合／待驗證','版本、訂閱、Indication 收件證據'],['RC 控制與 RB 回饋','已完成整合','動態 JSON；E2 ACK 另行確認'],['O1 NETCONF / CM','已實作子集','連線、NRM 讀取；無線配置唯讀'],['O1 PM','已實作／需接收端','Job／XML／FTP；近似與填零明示'],['場景／UE 三種情境','已實作','基本環境、Group、路線、需求'],['Planner／自動化驗收','後續規劃','資料契約、重播、Pass／Fail']]
s.table(.55,2.12,12.2,['項目','狀態','說明'],rows,[1.5,1.15,2.6],rowh=.53)

# 20
s=Slide('下一步｜從基本功能驗證走向可重複測試','ROADMAP','先完成通訊證據與資料一致性，再擴大模型與應用範圍。',note='此頁無承諾工期，依現場需求排優先順序。近期重點為E2版本與封包驗證、KPM對映、Control回應、O1 CM/PM子集驗證。其後建立可重播測試與報告，Planner整合則從資料契約開始。Interference Management自動控制未完成。')
s.card(.55,2.18,3.86,3.66,'現在：基本款','小型場景驗證\nE2／O1 Agent 接入\nUE 數量／路線／服務\n控制前後差異觀察',TEAL)
s.card(4.72,2.18,3.86,3.66,'接著：證據與自動化','補齊 E2 協定紀錄\n確認 KPM／RC 對映\nTest Run 與可重播\n自動測試報告',BLUE)
s.card(8.89,2.18,3.86,3.66,'後續：Planner 整合','統一場域資料契約\n匯入候選站點配置\n同 UE 情境比較方案\n擴展干擾管理用例',MUTED)
s.callout('交付目標：用可配置場景，驗證接入、量測、控制與管理功能。')

# 21
s=Slide('附錄｜來源與簡報使用方式','APPENDIX / SOURCES','內容基準：2026-11-05 工作目錄；本簡報未重新執行正式網路互通測試。',note='標準來源僅說明程序角色，不證明本外部Agent支援相同版本或通過認證。官方參考：ETSI TS104040 v4.0.0 https://www.etsi.org/deliver/etsi_ts/104000_104099/104040/04.00.00_60/ts_104040v040000p.pdf；O-RAN SC Subscription Manager https://docs.o-ran-sc.org/projects/o-ran-sc-ric-plt-submgr/en/latest/user-guide.html。')
s.text(.65,2.19,12,.45,'本專案來源',19,TEAL,True)
s.text(.65,2.85,12,1.05,'E2AgentController / GnbProvisioningEngineService\nRadioControlConfigService / RadioControlSshService / RadioRbPolicyService\nO1AgentProvisioningService / backend/o1-agent / PM_JOBS.md',16,INK)
s.text(.65,4.04,12,.4,'外部 Agent 與標準角色參考',19,TEAL,True)
s.text(.65,4.64,12,1.1,'外部 Helm：shen/e2agent_test/helm/ran-e2agent；映像 itri/e2agent:1.0.0\nETSI TS 104 040：E2SM 與 E2AP 程序角色\nO-RAN SC Subscription Manager：訂閱與 Indication 路由',15,INK)
s.callout('投影片文字、卡片、流程、數量曲線與 RB 圖皆可編輯；完整來源與講稿另附。')

# Package.
GROUP='<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>'
CLRM='<p:clrMap accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" bg1="lt1" bg2="lt2" folHlink="folHlink" hlink="hlink" tx1="dk1" tx2="dk2"/>'
XML='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
NS=f'xmlns:a="{A}" xmlns:r="{R}" xmlns:p="{P}"'
def rels(items):
 return XML+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+''.join(f'<Relationship Id="{rid}" Type="{R}/{kind}" Target="{target}"/>' for rid,kind,target in items)+'</Relationships>'
parts={}
parts['_rels/.rels']=rels([('rId1','officeDocument','ppt/presentation.xml')])
parts['ppt/presentation.xml']=XML+f'<p:presentation {NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rIdMaster"/></p:sldMasterIdLst><p:notesMasterIdLst><p:notesMasterId r:id="rIdNotesMaster"/></p:notesMasterIdLst><p:sldIdLst>'+''.join(f'<p:sldId id="{255+i}" r:id="rIdSlide{i}"/>' for i in range(1,len(slides)+1))+f'</p:sldIdLst><p:sldSz cx="{u(W)}" cy="{u(H)}" type="screen16x9"/><p:notesSz cx="6858000" cy="9144000"/><p:defaultTextStyle><a:defPPr><a:defRPr lang="zh-TW"/></a:defPPr></p:defaultTextStyle></p:presentation>'
parts['ppt/_rels/presentation.xml.rels']=rels([('rIdMaster','slideMaster','slideMasters/slideMaster1.xml'),('rIdNotesMaster','notesMaster','notesMasters/notesMaster1.xml')]+[(f'rIdSlide{i}','slide',f'slides/slide{i}.xml') for i in range(1,len(slides)+1)])
parts['ppt/slideMasters/slideMaster1.xml']=XML+f'<p:sldMaster {NS}><p:cSld><p:spTree>{GROUP}</p:spTree></p:cSld>{CLRM}<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rIdLayout"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>'
parts['ppt/slideMasters/_rels/slideMaster1.xml.rels']=rels([('rIdLayout','slideLayout','../slideLayouts/slideLayout1.xml'),('rIdTheme','theme','../theme/theme1.xml')])
parts['ppt/slideLayouts/slideLayout1.xml']=XML+f'<p:sldLayout {NS} type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>{GROUP}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>'
parts['ppt/slideLayouts/_rels/slideLayout1.xml.rels']=rels([('rIdMaster','slideMaster','../slideMasters/slideMaster1.xml')])
parts['ppt/notesMasters/notesMaster1.xml']=XML+f'<p:notesMaster {NS}><p:cSld><p:spTree>{GROUP}</p:spTree></p:cSld>{CLRM}<p:notesStyle><a:lvl1pPr><a:defRPr sz="1200"><a:latin typeface="{FONT}"/><a:ea typeface="{FONT}"/></a:defRPr></a:lvl1pPr></p:notesStyle></p:notesMaster>'
parts['ppt/notesMasters/_rels/notesMaster1.xml.rels']=rels([('rIdTheme','theme','../theme/theme1.xml')])
colors={'dk1':INK,'lt1':WHITE,'dk2':NAVY,'lt2':PALE,'accent1':TEAL,'accent2':BLUE,'accent3':GREEN,'accent4':AMBER,'accent5':RED,'accent6':MUTED,'hlink':BLUE,'folHlink':'7952A8'}
parts['ppt/theme/theme1.xml']=XML+f'<a:theme xmlns:a="{A}" name="RAN Emulator"><a:themeElements><a:clrScheme name="RAN">'+''.join(f'<a:{k}>{fill(v)[len("<a:solidFill>"):-len("</a:solidFill>")]}</a:{k}>' for k,v in colors.items())+f'</a:clrScheme><a:fontScheme name="RAN"><a:majorFont><a:latin typeface="{FONT}"/><a:ea typeface="{FONT}"/><a:cs typeface="{FONT}"/></a:majorFont><a:minorFont><a:latin typeface="{FONT}"/><a:ea typeface="{FONT}"/><a:cs typeface="{FONT}"/></a:minorFont></a:fontScheme><a:fmtScheme name="RAN"><a:fillStyleLst>'+''.join(fill(v) for v in [WHITE,PALE,TEAL])+'</a:fillStyleLst><a:lnStyleLst>'+''.join(f'<a:ln w="{v}">{fill(LINE)}<a:prstDash val="solid"/></a:ln>' for v in [9525,19050,28575])+'</a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst>'+''.join(fill(v) for v in [WHITE,PALE,NAVY])+'</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>'
ct=[('/ppt/presentation.xml','application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml'),('/ppt/slideMasters/slideMaster1.xml','application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml'),('/ppt/slideLayouts/slideLayout1.xml','application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml'),('/ppt/notesMasters/notesMaster1.xml','application/vnd.openxmlformats-officedocument.presentationml.notesMaster+xml'),('/ppt/theme/theme1.xml','application/vnd.openxmlformats-officedocument.theme+xml')]
for i,s in enumerate(slides,1):
 s.finish(i)
 parts[f'ppt/slides/slide{i}.xml']=XML+f'<p:sld {NS}><p:cSld name="{escape(s.title)}"><p:spTree>{GROUP}'+''.join(s.shapes)+'</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>'
 parts[f'ppt/slides/_rels/slide{i}.xml.rels']=rels([('rIdLayout','slideLayout','../slideLayouts/slideLayout1.xml'),('rIdNotes','notesSlide',f'../notesSlides/notesSlide{i}.xml')])
 nt=escape(f'{i:02d}｜{s.title}\n\n{s.note}')
 parts[f'ppt/notesSlides/notesSlide{i}.xml']=XML+f'<p:notes {NS}><p:cSld><p:spTree>{GROUP}<p:sp><p:nvSpPr><p:cNvPr id="2" name="Notes Body"/><p:cNvSpPr txBox="1"/><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="zh-TW" sz="1200"/><a:t>{nt}</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>'
 parts[f'ppt/notesSlides/_rels/notesSlide{i}.xml.rels']=rels([('rIdMaster','notesMaster','../notesMasters/notesMaster1.xml'),('rIdSlide','slide',f'../slides/slide{i}.xml')])
 ct.extend([(f'/ppt/slides/slide{i}.xml','application/vnd.openxmlformats-officedocument.presentationml.slide+xml'),(f'/ppt/notesSlides/notesSlide{i}.xml','application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml')])
parts['[Content_Types].xml']=XML+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+''.join(f'<Override PartName="{path}" ContentType="{ctype}"/>' for path,ctype in ct)+'</Types>'
with ZipFile(OUT/(NAME+'.pptx'),'w',ZIP_DEFLATED) as z:
 for path,value in parts.items():z.writestr(path,value)
notes=['# RAN Emulator Agent 與場景功能開發簡報\n','版本：2026-11-05；21 頁、16:9；PPT 文字與圖形可編輯。\n']
for i,s in enumerate(slides,1):
 notes.extend([f'\n## {i:02d}. {s.title}\n',s.subtitle+'\n','\n講者備註：'+s.note+'\n'])
notes.extend(['\n## 官方角色參考\n','- [ETSI TS 104 040：E2SM／E2AP 程序關係](https://www.etsi.org/deliver/etsi_ts/104000_104099/104040/04.00.00_60/ts_104040v040000p.pdf)\n','- [O-RAN SC Subscription Manager](https://docs.o-ran-sc.org/projects/o-ran-sc-ric-plt-submgr/en/latest/user-guide.html)\n','\n參考資料用於說明程序角色；不是本外部 Agent 的標準版本或認證證明。\n'])
(OUT/(NAME+'_講稿與來源.md')).write_text('\n'.join(notes),encoding='utf-8')
(OUT/(NAME+'_內容索引.json')).write_text(json.dumps([{'slide':i,'title':s.title,'section':s.section,'text':s.items,'speaker_notes':s.note} for i,s in enumerate(slides,1)],ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({'slides':len(slides),'native_shapes':sum(len(s.shapes) for s in slides),'pptx':str(OUT/(NAME+'.pptx'))},ensure_ascii=False))
