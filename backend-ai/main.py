"""MyoGuard AI service entry point (127.0.0.1:8000, internal only)."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import uvicorn  # noqa: E402

from app.config import settings  # noqa: E402

if __name__ == "__main__":
    uvicorn.run("app.api.server:app", host=settings.host, port=settings.port, workers=1, log_level="info")
