FROM python:3.12-slim

WORKDIR /app

# Install uv
COPY --from=ghcr.io/astral-sh/uv:0.10.8 /uv /bin/uv

# Copy backend manifest & install dependencies
COPY backend/pyproject.toml backend/uv.lock /app/backend/
WORKDIR /app/backend
RUN uv sync --frozen --no-dev --no-install-project

# Copy source and dataset
COPY backend /app/backend
COPY data /app/data

ENV PATH="/app/backend/.venv/bin:$PATH"
ENV DATASET_DIR="/app/data"

EXPOSE 8000

CMD ["sh", "-c", "alembic upgrade head && python -m app.db.seed && uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]

