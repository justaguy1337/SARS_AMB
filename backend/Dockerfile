FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY main.py migrate.py ./
COPY migrations ./migrations
COPY models ./models
COPY routers ./routers
COPY services ./services

RUN useradd --system --no-create-home sars \
    && mkdir /app/data \
    && chown sars /app/data
USER sars

EXPOSE 8000
CMD ["sh", "-ec", "if [ \"$SARS_SEED_DEMO\" = 1 ]; then python migrate.py --seed-demo; else python migrate.py; fi; exec python -m uvicorn main:app --host 0.0.0.0 --port 8000 --proxy-headers"]
