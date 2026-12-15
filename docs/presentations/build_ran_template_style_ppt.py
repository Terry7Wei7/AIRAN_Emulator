"""Create an editable 16:9 technical presentation using native PowerPoint shapes.
No third-party packages or private configuration files are required.
"""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
from xml.sax.saxutils import escape
import json, math, unicodedata, hashlib, re

OUT=Path(__file__).resolve().parent
NAME='RAN_Emulator_開發進度簡報_範例風格版_2026-11-06'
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


# Template-derived branding; all content diagrams remain editable native shapes.
NAVY='000099'; BLUE='0070C0'; GREEN='008A3E'; TEAL='008A3E'; INK='263238'; PALE='F5F8FA'; LINE='BCD2DF'
def styled_init(self,title,section='',subtitle='',note='',dark=False):
    self.title=title;self.section=section;self.subtitle=subtitle;self.note=note;self.dark=False;self.shapes=[];self.items=[];self.ids=1
    self.rect(0,0,W,H,WHITE)
    n=self.next()
    self.shapes.append(f'<p:pic><p:nvPicPr><p:cNvPr id="{n}" name="ITRI template logo"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rIdLogo"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="{u(.08)}" y="{u(.06)}"/><a:ext cx="{u(1.78)}" cy="{u(.414)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>')
    self.text(2.03,.11,11.0,.68,title,30,NAVY,True,'ctr')
    if subtitle:self.text(.2,.88,12.9,.42,subtitle,14,MUTED)
    self.text(.12,7.22,11.8,.2,'Copyright 2026 限閱資料、禁止複製、轉載及外流',9,'333333')
    slides.append(self)
def styled_finish(self,index):self.text(12.4,7.17,.65,.28,str(index),12,'111111',align='r')
Slide.__init__=styled_init;Slide.finish=styled_finish

def bullets(s,groups):
    y=1.45
    for heading,lines in groups:
        s.text(.18,y,5.03,.4,'■ '+heading,18,BLUE,True);y+=.48
        for line in lines:
            size=16; ls=wrap('● '+line,4.84,size);h=max(.39,len(ls)*size*1.23/72+.08)
            s.text(.34,y,4.84,h,'● '+line,size,GREEN);y+=h+.08
        y+=.19

def panel(s,y,title,body,color=BLUE,h=1.15):
    s.rect(5.55,y,7.48,h,WHITE,color)
    s.rect(5.55,y,1.57,h,color)
    s.text(5.65,y+.14,1.37,h-.2,title,14,WHITE,True,'ctr')
    s.text(7.3,y+.15,5.55,h-.23,body,16,INK)

def flow(s,steps):
    for i,(title,body) in enumerate(steps):
        y=1.5+i*1.18
        panel(s,y,title,body,[BLUE,GREEN,'BD6B18',BLUE][i%4],.95)
        if i<len(steps)-1:
            s.text(8.8,y+.95,.8,.23,'▼',15,MUTED,align='ctr')

def page(title,groups,steps,note='',subtitle=''):
    s=Slide(title,subtitle=subtitle,note=note);bullets(s,groups);flow(s,steps);return s

page('RAN Emulator 開發進度與功能驗證',[
 ('E2 Agent',['KPM 已支援；RC 持續標準化整合','動態建立 gNB 對應 Agent']),
 ('O1 Agent',['NETCONF／YANG／PM Job 配置']),
 ('情境與 UE',['基本場景驗證與 UE 行為管理','後續規劃 Planner 整合'])],
 [('E2 介面','E2 Procedure、KPM Indication、Radio Control'),('O1 介面','Netopeer2、NRM 模型、PM 量測與檔案'),('環境場景','2D／3D、牆面、覆蓋熱力圖與傳播模型'),('UE 使用','數量變化、群組路線與應用需求')],
 note='依既有專案與使用者確認整理。KPM 已支援；RC Agent 已開發，但目前控制格式非標準，RIC 尚無標準 RC xApp。版本 2026-11-06。',subtitle='E2／O1 Agent、環境場景、UE 使用情境｜2026.11.06')

page('平台架構與資料流',[
 ('前端情境管理',['設定 RU、UE、牆面與移動行為']),('後端模擬引擎',['計算鏈路品質、RB 與實際吞吐量','資料寫入 simulation_state']),('對外介面',['E2 連接 RIC；O1 連接 SMO'])],
 [('場景輸入','拓樸、UE 群組／路線／Demand'),('模擬與資料庫','Java KPI 引擎＋選配 Sionna RT → MySQL'),('Agent 介面','E2：RIC 互通；O1：NETCONF 與 PM'),('結果回饋','即時總覽、控制前後比較與 PM 檔案')])

page('E2 Agent：動態部署與網元對應',[
 ('部署機制',['依場景將 RU 按 gNB 分組','每個 gNB 建立一個 E2 Agent']),('網元識別',['傳入各 RU 的 NCI 與 PCI','配置 RIC 位址與 Runtime API']),('開發工作',['串接模擬資料與外部 Agent','Helm 部署與場景生命週期整合'])],
 [('場景拓樸','gNB 610：RU1／RU2 → 兩個 served cells'),('後端整理','依 gNB 彙整 NCI、PCI 與 Agent 參數'),('Helm 部署','gnb-610 → ranemu namespace'),('RIC 連接','E2 Agent 取得 KPI 並參與 E2 程序')],note='協定堆疊使用外部 E2 Agent；本專案重點為部署、識別、Runtime API 與控制回饋整合。')

page('E2 Procedure：連線、訂閱與控制',[
 ('E2 連線程序',['透過 E2 Setup 建立 RIC 關聯']),('量測回報流程',['RIC Subscription → KPM Indication']),('控制流程',['Agent 具備 RC 開發基礎','標準 RC 端到端互通仍待補齊'])],
 [('E2 Setup','Agent 與 RIC 建立連線及交換能力'),('Subscription','RIC 建立量測訂閱'),('Indication','依 KPM 訂閱回報量測資料'),('Control','RC Agent 已開發；格式與 xApp 待整合')],note='為主要程序角色示意，不代表所有 E2AP 程序、失敗情境及標準版本均已完成測試或認證。')

s=Slide('E2 Service Model 支援現況',subtitle='已支援能力、部分開發與後續擴充清楚區分',note='此頁狀態依使用者最新確認。KPM 已有；RC Agent 端已開發，但目前控制格式非標準，RIC 無支援標準 RC 的 xApp。CCC、NI、LLC 尚未支援，列入未來規劃。')
s.table(.22,1.5,12.85,['Service Model','目前狀態','現有能力與缺口'],[
 ['E2SM-KPM','已支援','量測訂閱與 Indication 回報'],
 ['E2SM-RC','部分開發','Agent 已開發；控制格式待標準化、RIC 缺 RC xApp'],
 ['E2SM-CCC','尚未支援','後續補齊模型、程序與 RIC 互通'],
 ['E2SM-NI','尚未支援','後續補齊模型、程序與 RIC 互通'],
 ['E2SM-LLC','尚未支援','後續補齊模型、程序與 RIC 互通']],widths=[2.1,2,7],rowh=.82)
s.text(.28,6.4,12.6,.48,'開發方向：先完成 RC 標準化與端到端驗證，再逐步擴充其他 Service Model。',17,BLUE,True)

page('E2SM-KPM：量測訂閱與 Indication',[
 ('目前已支援',['E2SM-KPM 量測回報能力','透過訂閱提供 RIC 觀測資料']),('模擬資料來源',['UE／RU 吞吐量與無線品質 KPI','由 Runtime API 提供給 Agent']),('驗證重點',['確認量測名稱、單位與回報週期','以 RIC 接收紀錄驗證完整資料流'])],
 [('KPI 產生','UE／RU 無線品質、資源與吞吐量'),('API 取值','E2 Agent 讀取模擬 Runtime 資料'),('KPM 組裝','依支援的量測項目映射／編碼'),('Indication','依 RIC 訂閱回報量測結果')],note='KPM 已支援為使用者確認；未指定的 KPM 版本與量測清單不推定為完整支援。')

page('Radio Control 與 E2SM-RC 整合',[
 ('目前可操作功能',['頁面選 gNB／RU／UE 與 RB 區塊','下發成功後保留指定 RB']),('RC 開發現況',['E2 Agent 端已開發','現行 control 格式尚未標準化']),('尚待完成',['RIC 缺少標準 E2SM-RC xApp','需補標準編解碼與互通驗證'])],
 [('目前控制入口','策略頁面 → 後端驗證 gNB／RU／RB'),('既有自訂路徑','SSH → xApp HTTP /api/v1/send_ctrl'),('模擬回饋','保留控制 RB；剩餘資源繼續分配'),('標準化目標','RC 標準格式＋RIC xApp＋端到端測試')],note='自訂 Radio Control 功能驗證與標準 E2SM-RC 是不同成熟度。不可宣稱已完成標準 RC 全流程互通。')

page('O1 Agent：部署與 NETCONF 連線',[
 ('部署機制',['每個 gNB 建立一個 O1 Agent','每個 Agent 配置不同對外 Port']),('NETCONF 服務',['Netopeer2＋Sysrepo＋YANG','NETCONF over SSH']),('SMO 連接',['登記主機 IP 與 Agent Port','以 NETCONF 帳號進行認證'])],
 [('SMO 登錄','外部主機 IP＋各 Agent 的 NETCONF Port'),('SSH 認證','連線到 Netopeer2 服務'),('能力交換','NETCONF hello／YANG 模型能力'),('監控與配置','get 查詢；PM Job edit-config')],note='外部地址依實際部署與網路轉送設定。Pod IP 不作為外部固定管理位址。')

page('O1 CM：Release 17 NRM 資源模型',[
 ('3GPP NRM 子集',['ManagedElement／GNBDUFunction','NRCellDU 對應場景內的 RU']),('目前配置範圍',['可讀取網元識別與無線配置投影','PM Job 子樹允許 SMO 寫入']),('權限界線',['PCI／頻率／RU 開關仍為唯讀','完整 CM 寫入列入後續擴充'])],
 [('Managed\nElement','虛擬網元識別與管理資訊'),('GNBDU\nFunction','gNB／DU 功能層級'),('NRCellDU','各 RU／Cell 的識別與配置投影'),('PM Job','建立／刪除／啟停／週期／Counter')],note='以 Release 17 相關 NRM 子集接入，並非完整 3GPP NRM 或互通認證聲明。')

page('O1 PM：標準 Job 與量測週期彙整',[
 ('PM Job 配置',['建立、刪除、啟停與量測週期','選擇 Counter 與 FTP 目的地']),('資料與產檔',['從 simulation_state 擷取 KPI','彙整後輸出 PM XML']),('資料完整性',['有來源欄位使用模擬 KPI','無來源填 0，保留品質標記'])],
 [('資料取樣','MySQL simulation_state → Agent'),('週期彙整','依 Job 的範圍／Counter／週期聚合'),('PM 檔案','measDataFile XML＋XSD 驗證'),('SMO 交付','檔案下載／FTP 傳送')],note='目前範本 4,734 counters，其中 8 項有模擬近似來源，其餘 4,726 項以 0 補齊，並保留 suspect 標記；不應視為真實設備全量 PM。')

page('環境場景：基本款功能驗證',[
 ('先建立可重現場景',['建議 1 gNB、2 RU、6 UE','搭配兩種牆面測試遮蔽影響']),('場景編輯',['2D SVG 畫布與 3D 檢視','RU 功率、方向與開關控制']),('場景保存',['儲存拓樸與模擬情境範本','供後續展示與回歸驗證'])],
 [('場域設定','範例：100 × 60 m／2 RU／6 UE'),('牆面材質','混凝土 30 dB；輕隔間 9 dB（Java 近似）'),('覆蓋觀察','RSRP／SINR Heatmap、UE 連線'),('功能驗證','移動／換手／RB 控制與 PM 輸出')],note='場景數字為建議展示配置，並非已執行測試結果。牆面固定衰減適用 Java 近似模型，Sionna 依材質與射線計算。')

page('傳播模型與 3D 覆蓋觀察',[
 ('保留 Java KPI 引擎',['3GPP 近似傳播與牆面衰減']),('加入 Sionna RT',['Ray Tracing／多徑與鏈路品質','3D Heatmap 與天線方向影響']),('比較與限制',['比較兩模型的 RSRP／SINR','光達背景不等於完整射線幾何'])],
 [('場景幾何','RU、UE、牆面材質與天線方向'),('模型選擇','Java 3GPP 近似／Python Sionna RT'),('傳播結果','Path Loss／RSRP／SINR／多徑'),('視覺呈現','2D／3D Heatmap 與模型結果比較')])

page('Planner 整合：後續擴充方向',[
 ('目前基礎',['手動建立場景、RU 與牆面','可驗證 UE 行為與控制效果']),('規劃中的銜接',['匯入 Planner 場域與站點配置','統一座標、尺寸與材質定義']),('預期效益',['比較覆蓋、干擾與容量','規劃結果轉為可執行驗證情境'])],
 [('階段一：目前','基本場景＋手動配置＋功能驗證'),('階段二：規劃','Planner 場域／候選站點交換介面'),('階段三：規劃','覆蓋／干擾／容量方案比較'),('交付方向','可儲存與重複執行的測試情境')],note='Planner 為未來規劃，尚未宣稱已完成產品整合。')

page('UE 使用情境：數量變化與出現時間',[
 ('Population Curve',['依時間設定 UE 增加與減少','支援固定位置的數量變化']),('個別 UE 排程',['設定出現與離開 tick','依各 UE／群組管理行為']),('觀察結果',['RU 負載與 UE 吞吐量變化','可與控制下發時間一起比較'])],
 [('0–60 秒','示例：3 UE，建立初始負載'),('60–120 秒','示例：6 UE，增加資源競爭'),('120–200 秒','示例：4 UE，觀察負載下降'),('200 秒後','示例：8 UE，測試較高負載')],note='此處為人口曲線示意，非量測結果；手動／群組 UE 與自動生成 UE 的管理範圍需依介面設定。')

page('UE 使用情境：群組與多條移動路線',[
 ('Group 管理',['同組 UE 共用路線與行為設定','可調整個別 UE 的所屬群組']),('多模式共存',['固定、隨機與指定路線 UE','儲存多條路線並同時執行']),('驗證情境',['穿牆、跨 RU 移動與換手','比較不同群組的需求與品質'])],
 [('Group A','固定位置：觀察穩定負載與數量變化'),('Group B','路線一：跨 RU 移動與換手'),('Group C','路線二／隨機移動：不同活動區域'),('執行與保存','群組、路線、速度、需求與出現排程')])

page('UE 使用情境：應用服務與流量需求',[
 ('三種快捷設定',['文字訊息、視訊通話、串流影片','各 UE 保留快捷按鈕']),('資源計算',['需求＋SINR → MCS／效率','依資源配置估算實際吞吐量']),('用途界線',['代表 UE Demand 預設情境','尚非真實應用流量產生器'])],
 [('文字訊息','DL 2 Mbps／UL 1 Mbps'),('視訊通話','DL 25 Mbps／UL 5 Mbps'),('串流影片','DL 100 Mbps／UL 20 Mbps'),('實際結果','受 SINR、可用 PRB 與控制策略影響')],note='應用設定是需求參數，不代表有真實訊息、視訊或影片封包流量。')

page('驗證展示：從情境到控制效果',[
 ('展示起點',['載入基本拓樸與 UE 情境','開始模擬後觀察 KPI']),('策略驗證',['選目標 gNB／RU／UE','下發 RB 並比較前後吞吐量']),('管理驗證',['SMO 透過 O1 查詢與配置 PM','取得標準格式的 PM 檔案'])],
 [('建立基準','啟動模擬 → 收集 Before 吞吐量'),('下發控制','指定 UE／RB → 成功後保留資源'),('量化比較','After 曲線＋Summary Delta 卡片'),('O1 串接','NETCONF 查詢／PM Job／檔案交付')],note='畫面上的前後比較來自模擬結果，需保留場景與模型設定才能合理解讀；不直接等同實體基地台效益。')

page('下一階段：標準化與互通補齊',[
 ('E2 優先項目',['RC 標準格式與 RIC xApp 整合','端到端控制、錯誤與回報測試']),('Service Model 擴充',['逐步補齊 CCC／NI／LLC','依實際測試需求安排順序']),('平台深化',['O1 模型覆蓋與 PM 來源擴充','Planner、可重現測試與報告'])],
 [('已具備','KPM、動態 Agent、基本場景與 UE 行為'),('近期重點','RC 標準化＋相容 xApp＋互通證據'),('後續擴充','CCC／NI／LLC、更多 CM／PM 能力'),('驗證交付','版本清單、測試案例、封包與結果報告')],note='此頁為方向規劃，未承諾未確認的交付日期。標準支援狀態應以版本、量測清單與互通紀錄持續維護。')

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
 parts[f'ppt/slides/_rels/slide{i}.xml.rels']=rels([('rIdLayout','slideLayout','../slideLayouts/slideLayout1.xml'),('rIdNotes','notesSlide',f'../notesSlides/notesSlide{i}.xml'),('rIdLogo','image','../media/itri-logo.png')])
 nt=escape(f'{i:02d}｜{s.title}\n\n{s.note}')
 parts[f'ppt/notesSlides/notesSlide{i}.xml']=XML+f'<p:notes {NS}><p:cSld><p:spTree>{GROUP}<p:sp><p:nvSpPr><p:cNvPr id="2" name="Notes Body"/><p:cNvSpPr txBox="1"/><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="zh-TW" sz="1200"/><a:t>{nt}</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>'
 parts[f'ppt/notesSlides/_rels/notesSlide{i}.xml.rels']=rels([('rIdMaster','notesMaster','../notesMasters/notesMaster1.xml'),('rIdSlide','slide',f'../slides/slide{i}.xml')])
 ct.extend([(f'/ppt/slides/slide{i}.xml','application/vnd.openxmlformats-officedocument.presentationml.slide+xml'),(f'/ppt/notesSlides/notesSlide{i}.xml','application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml')])
parts['[Content_Types].xml']=XML+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>'+''.join(f'<Override PartName="{path}" ContentType="{ctype}"/>' for path,ctype in ct)+'</Types>'
parts['ppt/media/itri-logo.png']=ZipFile(OUT/'簡報範例.pptx').read('ppt/media/image1.png')
with ZipFile(OUT/(NAME+'.pptx'),'w',ZIP_DEFLATED) as z:
 for path,value in parts.items():z.writestr(path,value)
notes=['# RAN Emulator Agent 與場景功能開發簡報\n','版本：2026-11-06；18 頁、16:9；PPT 文字與圖形可編輯。\n']
for i,s in enumerate(slides,1):
 notes.extend([f'\n## {i:02d}. {s.title}\n',s.subtitle+'\n','\n講者備註：'+s.note+'\n'])
notes.extend(['\n## 官方角色參考\n','- [ETSI TS 104 040：E2SM／E2AP 程序關係](https://www.etsi.org/deliver/etsi_ts/104000_104099/104040/04.00.00_60/ts_104040v040000p.pdf)\n','- [O-RAN SC Subscription Manager](https://docs.o-ran-sc.org/projects/o-ran-sc-ric-plt-submgr/en/latest/user-guide.html)\n','\n參考資料用於說明程序角色；不是本外部 Agent 的標準版本或認證證明。\n'])
(OUT/(NAME+'_講稿與來源.md')).write_text('\n'.join(notes),encoding='utf-8')
(OUT/(NAME+'_內容索引.json')).write_text(json.dumps([{'slide':i,'title':s.title,'section':s.section,'text':s.items,'speaker_notes':s.note} for i,s in enumerate(slides,1)],ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({'slides':len(slides),'native_shapes':sum(len(s.shapes) for s in slides),'pptx':str(OUT/(NAME+'.pptx'))},ensure_ascii=False))
