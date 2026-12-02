FROM python:3.13-slim

COPY --from=ghcr.io/astral-sh/uv:0.11 /uv /usr/local/bin/uv

WORKDIR /srv
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PROJECT_ENVIRONMENT=/srv/.venv

COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev

COPY app ./app
COPY fixtures ./fixtures

# V1 ships with dummy data (no keys needed). For real data set BUSNOW_MODE=live and
# BUSNOW_SERVICE_KEY at deploy time; never bake the key into the image.
# Access logs stay on: app.log_safety masks device_id (and serviceKey) in every logged URL.
ENV BUSNOW_MODE=dummy PORT=8000
EXPOSE 8000
CMD ["sh", "-c", "/srv/.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port ${PORT}"]
