# Build context: repository root (needs backend-ai/, data/models/ and data/datasets/).
FROM python:3.11-slim
ENV PYTHONUNBUFFERED=1 MYOGUARD_AI_HOST=0.0.0.0 MYOGUARD_AI_PORT=8000 MYOGUARD_AI_DATA_DIR=/app/data
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 && rm -rf /var/lib/apt/lists/*
WORKDIR /app/backend-ai
COPY backend-ai/requirements.txt .
# Optional PyPI mirror for slow networks (e.g. https://repo.huaweicloud.com/repository/pypi/simple); empty = pypi.org
ARG PIP_INDEX_URL=
RUN pip install --no-cache-dir --retries 10 --timeout 120 ${PIP_INDEX_URL:+-i $PIP_INDEX_URL} -r requirements.txt
COPY backend-ai/ .
COPY data/models /app/data/models
COPY data/datasets /app/data/datasets
# model_registry.json stores absolute paths from the training machine; point them at the image's models dir.
RUN python - <<'PY'
import json, pathlib, re
p = pathlib.Path("/app/data/models/model_registry.json")
reg = json.loads(p.read_text(encoding="utf-8"))
for e in reg:
    for k in ("modelPath", "scalerPath", "headPath"):
        if e.get(k):
            e[k] = str(p.parent / re.split(r"[\\/]", e[k])[-1])
p.write_text(json.dumps(reg, ensure_ascii=False, indent=2), encoding="utf-8")
PY
EXPOSE 8000
CMD ["python", "main.py"]
