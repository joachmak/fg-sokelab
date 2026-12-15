FROM python:3.12-slim

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Last ned noen modeller på forhånd, så møtet ikke står og venter på nettverket.
# Dere kan fritt bruke andre modeller – de lastes da ned første gang de brukes.
ENV HF_HOME=/models
COPY download_models.py .
RUN python download_models.py

COPY . .
