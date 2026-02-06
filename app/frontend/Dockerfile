FROM node:20-alpine

WORKDIR /app

# Create package.json for dependencies
RUN echo '{"dependencies":{"express":"^4.18.2","http-proxy-middleware":"^2.0.6"}}' > package.json

# Install dependencies
RUN npm install --production

# Copy static files and templates
COPY static/ ./static/
COPY templates/index.html ./index.html

# Copy server script
COPY app/frontend/server.js ./server.js

# Expose port
EXPOSE 8701

# Run the server
CMD ["node", "server.js"]
