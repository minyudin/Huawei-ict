# Build context: repository root (the knowledge base also indexes docs/).
FROM python:3.11-slim
ENV PYTHONUNBUFFERED=1 KNOWLEDGE_HOST=0.0.0.0 KNOWLEDGE_PORT=8001 KNOWLEDGE_DATA_DIR=/data/knowledge
WORKDIR /app/knowledge-service
RUN pip install --no-cache-dir fastapi "uvicorn[standard]" "pydantic>=2" httpx
COPY docs /app/docs
COPY knowledge-service/ .
EXPOSE 8001
CMD ["python", "main.py"]
