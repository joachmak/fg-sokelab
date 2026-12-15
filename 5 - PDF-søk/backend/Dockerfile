FROM python:3.12-slim

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Last ned noen modeller på forhånd, så møtet ikke står og venter på nettverket.
# Dere kan fritt bruke andre modeller – de lastes da ned første gang de brukes.
ENV HF_HOME=/models
COPY download_models.py .
RUN python download_models.py

# OCR for skannede sider: Tesseract er et eget program (ikke en Python-pakke).
# PyMuPDF bruker det via page.get_textpage_ocr(). Ligger etter pip-steget, så
# endringer her ikke tvinger frem ny installasjon av torch og modellene.
RUN apt-get update \
    && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-eng \
    && rm -rf /var/lib/apt/lists/*

COPY . .
