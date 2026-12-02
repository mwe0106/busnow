FROM python:3.13-slim

COPY --from=ghcr.io/astral-sh/uv:0.11 /uv /usr/local/bin/uv

WORKDIR /srv
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PROJECT_ENVIRONMENT=/srv/.venv

COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev

COPY app ./app
COPY fixtures ./fixtures

# Live by default in a deployed container. Set BUSNOW_MODE=replay to serve recorded data only.
ENV BUSNOW_MODE=live PORT=8000
EXPOSE 8000
CMD ["sh", "-c", "/srv/.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port ${PORT}"]
