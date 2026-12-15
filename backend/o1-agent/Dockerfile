FROM python:3.12-slim
WORKDIR /app
RUN pip install --no-cache-dir PyMySQL==1.1.1 cryptography==44.0.3
COPY agent.py .
USER 10001:10001
ENV PYTHONUNBUFFERED=1
EXPOSE 8080
CMD ["python", "agent.py"]
