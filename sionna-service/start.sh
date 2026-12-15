#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if [[ ! -x .venv/bin/python ]]; then
  echo '請先依 README.md 建立 .venv 並安裝 requirements.txt' >&2
  exit 1
fi
exec .venv/bin/python -m uvicorn app:app --host 127.0.0.1 --port "${SIONNA_PORT:-8091}" --workers 1
