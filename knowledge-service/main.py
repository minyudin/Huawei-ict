"""knowledge-service entry point (127.0.0.1:8001, internal only)."""
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import uvicorn  # noqa: E402

if __name__ == "__main__":
    uvicorn.run("app:app", host=os.environ.get("KNOWLEDGE_HOST", "127.0.0.1"),
                port=int(os.environ.get("KNOWLEDGE_PORT", "8001")), log_level="info")
