# ============================================================
# V-gNB Dynamic Template (一個 RU 對應一個 Namespace)
# 後端填入參數說明：
#   ${NAMESPACE}  : 動態命名空間 (例: vgnb-001)
#   ${VGNB_ID}     : 基站編號 (例: 001)
#   ${SMO_IP}      : SMO 主機實體 IP (預設: 140.96.104.10)
#   ${RIC_IP}      : RIC 主機實體 IP
# ============================================================

apiVersion: v1
kind: Namespace
metadata:
  name: ${NAMESPACE}
  labels:
    app: ndt
    vgnb-id: "${VGNB_ID}"

---
# ── ConfigMap (拓樸與場景動態設定) ─────────
apiVersion: v1
kind: ConfigMap
metadata:
  name: ndt-config
  namespace: ${NAMESPACE}
data:
  # 拓樸與無線參數 (由前端 scenario/topology 代入)
  VGNB_ID:        "${VGNB_ID}"
  PCI:            "${PCI}"            # 例: "1"
  CELL_ID:        "${CELL_ID}"        # 例: "99f966000214001"
  PLMN:           "${PLMN}"           # 例: "46692"
  NR_BAND:        "${NR_BAND}"        # 例: "n78"
  ARFCN:          "${ARFCN}"          # 例: "620000"
  BANDWIDTH_MHZ:  "${BANDWIDTH_MHZ}"  # 例: "100"
  TX_POWER_DBM:   "${TX_POWER_DBM}"   # 例: "23"
  TDD_PATTERN:    "${TDD_PATTERN}"    # 例: "DDDSU"

  # 集群內部微服務 URL
  MODULE_MGMT_URL: "http://module-mgmt-svc.${NAMESPACE}.svc.cluster.local:8080"
  AI_MODEL_URL:    "http://ai-model-svc.${NAMESPACE}.svc.cluster.local:8000"
  RAN_SIM_URL:     "http://ran-sim-svc.${NAMESPACE}.svc.cluster.local:9000"
  OAM_AGENT_URL:   "http://oam-agent-svc.${NAMESPACE}.svc.cluster.local:8830"
  DB_HOST:         "db-svc.${NAMESPACE}.svc.cluster.local"
  DB_PORT:         "5432"
  DB_NAME:         "ndtdb"

  # 外部 SMO / RIC 介面設定
  SMO_IP:          "${SMO_IP}"        # 例: "140.96.104.10"
  SMO_NETCONF_PORT: "830"
  RIC_IP:          "${RIC_IP}"        # 例: "192.168.1.101"
  RIC_E2_PORT:     "36421"

  INFERENCE_URL:   "http://ai-model-svc.${NAMESPACE}.svc.cluster.local:8000"
  INFERENCE_TIMEOUT: "5000"

---
# ── Secret ───────────────────────────────
apiVersion: v1
kind: Secret
metadata:
  name: ndt-secret
  namespace: ${NAMESPACE}
type: Opaque
data:
  DB_USER:     bmR0dXNlcg==       # ndtuser
  DB_PASSWORD: "Y2hhbmdlLW1l" # example only: replace via a protected Kubernetes Secret

---
# ── ExternalName Service：SMO ──────────────
apiVersion: v1
kind: Service
metadata:
  name: smo-external-svc
  namespace: ${NAMESPACE}
spec:
  type: ExternalName
  externalName: "${SMO_IP}"

---
# ── ExternalName Service：RIC ──────────────
apiVersion: v1
kind: Service
metadata:
  name: ric-external-svc
  namespace: ${NAMESPACE}
spec:
  type: ExternalName
  externalName: "${RIC_IP}"

---
# ── Database (Postgres) ────────────────────
apiVersion: apps/v1
kind: StatefulSet
metadata:
  name: db
  namespace: ${NAMESPACE}
spec:
  serviceName: db-svc
  replicas: 1
  selector:
    matchLabels:
      app: db
  template:
    metadata:
      labels:
        app: db
    spec:
      containers:
      - name: postgres
        image: postgres:15
        imagePullPolicy: IfNotPresent
        env:
        - name: POSTGRES_USER
          valueFrom:
            secretKeyRef:
              name: ndt-secret
              key: DB_USER
        - name: POSTGRES_PASSWORD
          valueFrom:
            secretKeyRef:
              name: ndt-secret
              key: DB_PASSWORD
        - name: POSTGRES_DB
          valueFrom:
            configMapKeyRef:
              name: ndt-config
              key: DB_NAME
        ports:
        - containerPort: 5432
---
apiVersion: v1
kind: Service
metadata:
  name: db-svc
  namespace: ${NAMESPACE}
spec:
  ports:
  - port: 5432
  selector:
    app: db

---
# ── AI Service (FastAPI) ───────────────────
apiVersion: apps/v1
kind: Deployment
metadata:
  name: ai-model
  namespace: ${NAMESPACE}
spec:
  replicas: 1
  selector:
    matchLabels:
      app: ai-model
  template:
    metadata:
      labels:
        app: ai-model
    spec:
      containers:
      - name: ai-model
        image: airan-backend:v1
        imagePullPolicy: IfNotPresent
        envFrom:
        - configMapRef:
            name: ndt-config
        ports:
        - containerPort: 8000
---
apiVersion: v1
kind: Service
metadata:
  name: ai-model-svc
  namespace: ${NAMESPACE}
spec:
  ports:
  - port: 8000
  selector:
    app: ai-model

---
# ── E2 Agent ───────────────────────────────
apiVersion: apps/v1
kind: Deployment
metadata:
  name: e2-agent
  namespace: ${NAMESPACE}
spec:
  replicas: 1
  selector:
    matchLabels:
      app: e2-agent
  template:
    metadata:
      labels:
        app: e2-agent
    spec:
      containers:
      - name: e2-agent
        image: airan-backend:v1
        imagePullPolicy: IfNotPresent
        envFrom:
        - configMapRef:
            name: ndt-config
        ports:
        - containerPort: 36421
---
apiVersion: v1
kind: Service
metadata:
  name: e2-agent-svc
  namespace: ${NAMESPACE}
spec:
  ports:
  - port: 36421
  selector:
    app: e2-agent

---
# ── O1 Agent (含自動向 SMO 註冊 PM Job 機制) ─
apiVersion: apps/v1
kind: Deployment
metadata:
  name: oam-agent
  namespace: ${NAMESPACE}
spec:
  replicas: 1
  selector:
    matchLabels:
      app: oam-agent
  template:
    metadata:
      labels:
        app: oam-agent
    spec:
      # 💡 O1 自動註冊 InitContainer
      initContainers:
      - name: register-smo-pm
        image: curlimages/curl:8.5.0
        envFrom:
        - configMapRef:
            name: ndt-config
        command: ["/bin/sh", "-c"]
        args:
        - |
          echo "[O1-Init] Attempting PM Job registration to SMO at http://${SMO_IP}:8080..."
          
          # 持續嘗試直到 SMO 回傳 200 OK 成功為止
          until curl -s -f -X POST -H "Content-Type: application/json" \
            -d "{\"session\":\"*\", \"id\":[\"${VGNB_ID}\"], \"ftpip\":\"${SMO_IP}\", \"ftpid\":\"k200\", \"ftpkey\":\"k200123\", \"folderpath\":\"/home/k200/pm\", \"pmint\":900, \"fmint\":1, \"metric\":\"*\"}" \
            "http://${SMO_IP}:8080/irm/updatePmFtpInfoByComp"; do
              echo "[O1-Init] SMO (${SMO_IP}) unavailable or returned error. Retrying in 5s..."
              sleep 5
          done
          
          echo "[O1-Init] Successfully registered PM Job for VGNB_${VGNB_ID}!"

      containers:
      - name: oam-agent
        image: airan-backend:v1
        imagePullPolicy: IfNotPresent
        envFrom:
        - configMapRef:
            name: ndt-config
        ports:
        - containerPort: 8080

---
# ── O1 Agent Service ───────────────────────
apiVersion: v1
kind: Service
metadata:
  name: oam-agent-svc
  namespace: ${NAMESPACE}
spec:
  ports:
  - port: 8830
    targetPort: 8080
    protocol: TCP
  selector:
    app: oam-agent

---
# ── Ingress 路由規則 ───────────────────────
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: vgnb-ingress
  namespace: ${NAMESPACE}
  annotations:
    nginx.ingress.kubernetes.io/enable-cors: "true"
    nginx.ingress.kubernetes.io/proxy-body-size: "50m"
    nginx.ingress.kubernetes.io/rewrite-target: /$2
spec:
  ingressClassName: "nginx"
  rules:
  - host: ${NAMESPACE}.ndt.local
    http:
      paths:
      - path: /ai(/|$)(.*)
        pathType: ImplementationSpecific
        backend:
          service:
            name: ai-model-svc
            port:
              number: 8000
      - path: /oam(/|$)(.*)
        pathType: ImplementationSpecific
        backend:
          service:
            name: oam-agent-svc
            port:
              number: 8830
      - path: /e2(/|$)(.*)
        pathType: ImplementationSpecific
        backend:
          service:
            name: e2-agent-svc
            port:
              number: 36421