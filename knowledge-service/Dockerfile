# Build context: repository root (the knowledge base also indexes docs/).
FROM python:3.11-slim
ENV PYTHONUNBUFFERED=1 KNOWLEDGE_HOST=0.0.0.0 KNOWLEDGE_PORT=8001 KNOWLEDGE_DATA_DIR=/data/knowledge
WORKDIR /app/knowledge-service
# Optional PyPI mirror for slow networks (e.g. https://repo.huaweicloud.com/repository/pypi/simple); empty = pypi.org
ARG PIP_INDEX_URL=
RUN pip install --no-cache-dir ${PIP_INDEX_URL:+-i $PIP_INDEX_URL} fastapi "uvicorn[standard]" "pydantic>=2" httpx
COPY docs /app/docs
COPY knowledge-service/ .
EXPOSE 8001
CMD ["python", "main.py"]
