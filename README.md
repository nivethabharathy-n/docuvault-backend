# DocuVault – Back End (Node.js + Express)

REST API for secure file upload.

## Run
npm install
npm run dev   # http://localhost:5000

Create a `.env` file:
PORT=5000
CLIENT_ORIGIN=http://localhost:5173

## Endpoints
GET    /api/health
POST   /api/upload      (form field name: file)
GET    /api/files
GET    /api/files/:id
DELETE /api/files/:id

## Security
Rate limiting (express-rate-limit), request size limits (1 MB JSON,
10 MB files), CORS restricted to the front-end origin, security
headers (helmet), file type whitelist, random stored file names.