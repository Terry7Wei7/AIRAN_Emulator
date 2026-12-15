# O1 雙 YANG 模型／SMO 相容層（2026-11-11）

## 本版範圍

同一 O1 Agent、同一 NETCONF Port 與同一組管理帳密，並存兩套模型：

| 項目 | 原有模型 | 新增 SMO 相容模型 |
| --- | --- | --- |
| 根節點 | ManagedElement list | ME container |
| 模組 | _3gpp-common-managed-element、DU、Cell 等 Release 17 子集 | _3gpp_nr_nrm 及其核心依賴 |
| namespace | urn:3gpp:sa5:_3gpp-common-managed-element（其他模組各自 namespace） | urn:3gpp:tsg:sa5:nrm:ngran |
| 來源 | 原有固定 Rel-17 分支 | 使用者提供 yangfiles_trace_c22，19 個必要檔案原樣複製 |
| 存取 | 原有查詢及受限制的 PM Job 寫入 | 唯讀 get／get-config／get-schema |

不變更 `backend/yangfiles_trace_c22` 原始整包，也不覆蓋現有 Release 17 模型。
19 個選用檔案、原始 SHA256 與零語意修改紀錄，見
`backend/o1-agent/netconf/smo-vendor/SOURCE.json`。不執行整包的 install_schema.sh，
避免載入不需要或重複版本的模組。

本版不新增廠商 PM 寫入、notifyFileReady、Trace、FM、FTP 帳密配置或無線配置寫入。
原有 Release 17 PM Job、第一／二階段 PM 計算與 FTP 流程保持既有行為。
若 SMO 使用 reign／itri PM 入口，需取得實際 RPC，再映射至同一內部 PM Job；
不能只載入 schema 就宣稱已支援這些功能。

## 資料流與映射

`simulation_state → read_snapshot（原有每 gNB 篩選） → 兩個投影`

- 原有：`nrm.py → ManagedElement / GNBDUFunction / NRCellDU / simulation-kpi`。
- 新增：`smo_compat.py → ME / GNBDUFunction / NRCellDU + GNBCUFunction / NRCellCU`。
- CU 與 CU Cell 是虛擬配置投影，userLabel 明確註記，不代表完整 CU 協定程序。
- 不建立第二份可編輯的模擬資料。SMO 模型雖宣告許多 config=true 欄位，
  本版仍由 NACM 拒絕外部寫入，只有內部資料同步能更新。

| 模擬資料 | SMO 投影 |
| --- | --- |
| gNB 610 | ME/id=gnb-610；DU/id=610；CU/id=610 |
| RU1 | DU/NRCellDU/id=RU1；CU/NRCellCU/id=RU1 |
| NCI 十進位整數 | nCI 9 碼十六進位字串（36-bit） |
| PCI | nRPCI（0～1007） |
| PLMN 99966 | pLMNId/MCC=999、MNC=66，保留 MNC 前導零及長度 |
| Frequency | 透過原有函式換算 arfcnDL／arfcnUL |
| RU enabled | administrativeState=Unlocked／Locked |
| RU enabled（get） | operationalState=Enabled／Disabled、cellState=Active／Inactive |

廠商模組限制每 gNB 最多 21 Cell，不截斷或偷偷重新編號；超過限制會記錄相容投影錯誤，
原有 Release 17／KPI 發布繼續。config 投影排除 operationalState／cellState；
get 由 operational provider 提供狀態。替換 SMO running 投影時刪除已從場景移除的 Cell。
資料庫暫時不可讀時不捏造 Cell／KPI；可能仍保留上次的 running 配置投影，
它不是即時量測。原有 simulation-source/data-status 可用來判斷來源是否就緒。

## 查詢範例

SMO `get-config` 查配置：

```xml
<rpc xmlns="urn:ietf:params:xml:ns:netconf:base:1.0" message-id="101">
  <get-config>
    <source><running/></source>
    <filter type="subtree">
      <ME xmlns="urn:3gpp:tsg:sa5:nrm:ngran">
        <id>gnb-610</id>
      </ME>
    </filter>
  </get-config>
</rpc>
```

`get` 查配置與狀態：

```xml
<rpc xmlns="urn:ietf:params:xml:ns:netconf:base:1.0" message-id="102">
  <get>
    <filter type="subtree">
      <ME xmlns="urn:3gpp:tsg:sa5:nrm:ngran"/>
    </filter>
  </get>
</rpc>
```

本版已用實際 Netopeer2 在隔離環境驗證 `<ME xmlns=""/>` namespace wildcard
subtree filter 也能匹配新模型，解決先前「ME without a namespace」找不到根節點的情境。
仍建議 SMO 明確指定 namespace。任意其他錯誤 namespace 不做猜測或自動改寫。
若用原始 ssh 手動測試，先完成 client hello，再為各 XML 加 `]]>]]>` 分隔符。

新舊模型均可由 YANG Library／get-schema 發現。廠商查詢本版沒有直接新增 KPI 葉節點，
KPI 仍透過既有 airan-o1、Rel-17 augment 與 PM 檔案提供。

## 建置／啟用

```bash
# 專案根目錄：完整建置
minikube image build -t airan-o1-agent:v9-smo-dual -f netconf/Dockerfile backend/o1-agent
# 已有 v8-pm-phase2 時，可改用 -f netconf/Dockerfile.smo 做增量建置
mvn -f backend/pom.xml package
```

新版 `backend/00-vgnb-template.yaml` 指向 v9。使用新 JAR 重啟提供 API 的後端，
後續開始模擬會依既有部署流程更新 Agent。舊後端仍持有舊版內嵌 template，
會在再次部署時還原舊映像，因此只手動改 Pod image 不等於持久啟用新版。

也可先手動更新既有 Agent（會短暫斷開該 Agent 的 NETCONF Session）：

```bash
kubectl set image deployment/gnb-510-o1agent o1-agent=airan-o1-agent:v9-smo-dual -n ranemu
kubectl set image deployment/gnb-610-o1agent o1-agent=airan-o1-agent:v9-smo-dual -n ranemu
kubectl rollout status deployment/gnb-510-o1agent -n ranemu
kubectl rollout status deployment/gnb-610-o1agent -n ranemu
```

Secret、SSH Host Key、PVC 與 Service NodePort 沿用既有設定，不需重建 SMO 網元。
本次修改／建置不自動更新現有 Deployment 或重啟實際 API。

啟用後驗證：

```bash
python3 backend/o1-agent/netconf/smoke.py --gnb 510 --smo --nrm
python3 backend/o1-agent/netconf/smoke.py --gnb 610 --smo
```

有完整模擬資料時可加 `--nrm` 檢查原有 KPI。`waiting` 時可用 `--smo` 驗證根節點及
虛擬 DU／CU inventory；不要求不存在的 Cell。查詢成功仍需 SMO 檢查回應是否符合
它實際的 ID、路徑與欄位需求，不能單憑 NETCONF 登入宣稱整套 SMO 功能互通。

## 驗證與限制

- Schema：廠商 19 個檔案與原有 Rel-17 一起載入，原始檔 hash 驗證。
- XML：兩個根節點共同驗證 config／operational、waiting／有 Cell 場景。
- 單元測試：NCI、PLMN、狀態、跨 gNB 篩選、21 Cell 上限、資料不變性、原子替換。
- 隔離 Netopeer2：真實 SSH 認證、get-schema、兩套模型查詢、無 namespace ME 查詢、
  拒絕廠商寫入、既有 PM Job 權限、刪除 Cell 後的投影一致性。

隔離整合測試不連線實際 MySQL、FTP、SMO 或運作中的 Pod，可重現執行：

```bash
minikube image build -t airan-o1-agent:smo-integration-test -f netconf/Dockerfile.smo-test backend/o1-agent
```

測試映像的 Paramiko 與合成管理帳密只用於隔離測試，不取代正式 NETCONF Secret。
YANG 載入時仍可能看到原始模型 Trace 的 XPath／enum 警告，本次未改動那些未啟用功能；
核心 NRM 與配置樣本的驗證結果須成功。後續若導入 Trace／FM，應另外驗證該功能。
