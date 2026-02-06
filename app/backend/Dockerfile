FROM python:3.12-slim

WORKDIR /app

# Install system dependencies
RUN apt-get update && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*

# Copy requirements first for better caching
COPY requirements.txt .

# Install Python dependencies
RUN pip install --no-cache-dir -r requirements.txt

# Copy application code
COPY app.py .
COPY skills/ ./skills/
COPY templates/ ./templates/
COPY static/ ./static/

# Copy environment file
COPY app/.env .env

# Create empty scenarios.json if not exists
RUN echo '{}' > scenarios.json

# Expose port
EXPOSE 8700

# Run the application
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8700"]
