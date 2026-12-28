FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    BRIDGE_HOST=0.0.0.0 \
    BRIDGE_PORT=8080 \
    BRIDGE_DATA_DIR=/data \
    KAGGLE_TPU_LAB_DIR=/opt/kaggle-tpu-lab \
    BRIDGE_DEFAULT_MODEL=glm53-flash

RUN apt-get update \
    && apt-get install -y --no-install-recommends git ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && pip install --no-cache-dir kaggle \
    && git clone --depth 1 https://github.com/ARahim3/kaggle-tpu-lab /opt/kaggle-tpu-lab \
    && mkdir -p /data /root/.kaggle

WORKDIR /app
COPY bridge.py /app/bridge.py

VOLUME ["/data"]
EXPOSE 8080

HEALTHCHECK --interval=20s --timeout=4s --start-period=10s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8080/health', timeout=3)"

CMD ["python", "/app/bridge.py"]
