"use strict";
// Tiny static file server with a health endpoint. No dependencies.
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const PUBLIC_DIR = path.join(__dirname, "public");
const ENVIRONMENT = process.env.ENVIRONMENT || "local";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy":
    "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; base-uri 'none'; form-action 'self'",
};

function send(res, status, headers, body) {
  res.writeHead(status, { ...SECURITY_HEADERS, ...headers });
  res.end(body);
}

function createServer() {
  return http.createServer((req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      return send(res, 405, { Allow: "GET, HEAD" }, "Method Not Allowed");
    }

    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
    } catch {
      return send(res, 400, {}, "Bad Request");
    }

    if (pathname === "/healthz") {
      const body = JSON.stringify({ status: "ok", environment: ENVIRONMENT });
      return send(res, 200, { "Content-Type": MIME[".json"], "Cache-Control": "no-store" }, body);
    }

    if (pathname === "/") pathname = "/index.html";

    // Resolve inside public/ only (blocks ../ traversal).
    const filePath = path.join(PUBLIC_DIR, path.normalize(pathname));
    if (!filePath.startsWith(PUBLIC_DIR + path.sep)) {
      return send(res, 403, {}, "Forbidden");
    }

    fs.readFile(filePath, (err, data) => {
      if (err) return send(res, 404, { "Content-Type": "text/plain; charset=utf-8" }, "Not Found");
      const type = MIME[path.extname(filePath)] || "application/octet-stream";
      send(res, 200, { "Content-Type": type }, req.method === "HEAD" ? undefined : data);
    });
  });
}

if (require.main === module) {
  // Azure App Service for Linux provides PORT (8080 by default for Node).
  const port = Number(process.env.PORT) || 8080;
  createServer().listen(port, () => {
    console.log(`Study dashboard (${ENVIRONMENT}) listening on port ${port}`);
  });
}

module.exports = { createServer };
