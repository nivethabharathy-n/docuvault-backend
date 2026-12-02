require("dotenv").config();
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const { randomUUID } = require("crypto");

const app = express();
const UPLOAD_DIR = path.join(__dirname, "uploads");
const MAX_SIZE = 10 * 1024 * 1024; // 10 MB, same as the front end
const CLIENT = process.env.CLIENT_ORIGIN || "http://localhost:5173";

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// the 5 allowed format groups: extension -> allowed MIME types
const ALLOWED = {
  ".pdf":  ["application/pdf"],
  ".png":  ["image/png"],
  ".jpg":  ["image/jpeg"],
  ".jpeg": ["image/jpeg"],
  ".doc":  ["application/msword"],
  ".docx": ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  ".xlsx": ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
  ".txt":  ["text/plain"],
};

// ---- security middleware ----
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" },
  frameguard: false,
  contentSecurityPolicy: { directives: { frameAncestors: ["'self'", CLIENT] } },
}));
app.use(cors({ origin: [CLIENT, "http://127.0.0.1:5173"] }));
app.use(express.json({ limit: "1mb" }));

const limitHandler = (req, res) =>
  res.status(429).json({ error: "Too many requests, try again later", code: "RATE_LIMITED" });
app.use(rateLimit({ windowMs: 15 * 60 * 1000, max: 300, handler: limitHandler }));
const uploadLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 50, handler: limitHandler });

// ---- multer (file upload) ----
const storage = multer.diskStorage({
  destination: UPLOAD_DIR,
  // random safe name, the original name is never used on disk
  filename: (req, file, cb) =>
    cb(null, randomUUID() + path.extname(file.originalname).toLowerCase()),
});
const upload = multer({
  storage,
  limits: { fileSize: MAX_SIZE },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    // accept by extension (the browser's MIME type is unreliable for Office files)
    if (ALLOWED[ext]) return cb(null, true);
    const err = new Error("Unsupported file type");
    err.code = "INVALID_TYPE";
    cb(err);
  },
});

// list kept in memory (fine for the demo; resets when the server restarts)
let files = [];

// ---- routes ----
app.get("/", (req, res) =>
  res.json({ name: "DocuVault API", status: "running", health: "/api/health" })
);


app.post("/api/upload", uploadLimiter, upload.single("file"), (req, res) => {
  if (!req.file) return res.status(400).json({ error: "No file sent", code: "NO_FILE" });
  const ext = path.extname(req.file.originalname).toLowerCase();
  const id = path.parse(req.file.filename).name;
  const rec = {
    id,
    originalName: req.file.originalname,
    storedName: req.file.filename,
    size: req.file.size,
    mimeType: ALLOWED[ext][0],
    url: `/api/files/${id}`,
    uploadedAt: new Date().toISOString(),
  };
  files.push(rec);
  res.status(201).json(rec);
});

app.get("/api/files", (req, res) => res.json(files));

app.get("/api/files/:id", (req, res) => {
  const f = files.find((x) => x.id === req.params.id);
  if (!f) return res.status(404).json({ error: "File not found", code: "NOT_FOUND" });
  res.setHeader("Content-Type", f.mimeType);
  res.setHeader("Content-Disposition", `inline; filename="${encodeURIComponent(f.originalName)}"`);
  res.sendFile(path.join(UPLOAD_DIR, f.storedName));
});

app.delete("/api/files/:id", (req, res) => {
  const f = files.find((x) => x.id === req.params.id);
  if (!f) return res.status(404).json({ error: "File not found", code: "NOT_FOUND" });
  fs.unlink(path.join(UPLOAD_DIR, f.storedName), () => {});
  files = files.filter((x) => x.id !== f.id);
  res.json({ message: "Deleted" });
});

// ---- error handler (must be last) ----
app.use((err, req, res, next) => {
  if (err.code === "LIMIT_FILE_SIZE")
    return res.status(413).json({ error: "File too large (max 10 MB)", code: "FILE_TOO_LARGE" });
  if (err.code === "INVALID_TYPE")
    return res.status(400).json({ error: err.message, code: "INVALID_TYPE" });
  console.error(err);
  res.status(500).json({ error: "Server error", code: "SERVER_ERROR" });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));