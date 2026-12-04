"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { createServer } = require("../server.js");

function request(port, method, path) {
  return new Promise((resolve, reject) => {
    const req = http.request({ port, method, path, host: "127.0.0.1" }, (res) => {
      let body = "";
      res.on("data", (c) => (body += c));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on("error", reject);
    req.end();
  });
}

test("server", async (t) => {
  const server = createServer();
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address();
  t.after(() => server.close());

  await t.test("GET / serves the dashboard with security headers", async () => {
    const r = await request(port, "GET", "/");
    assert.equal(r.status, 200);
    assert.match(r.headers["content-type"], /text\/html/);
    assert.match(r.body, /Study Dashboard/);
    assert.equal(r.headers["x-content-type-options"], "nosniff");
    assert.match(r.headers["content-security-policy"], /default-src 'self'/);
  });

  await t.test("static assets have the right types", async () => {
    assert.match((await request(port, "GET", "/app.js")).headers["content-type"], /javascript/);
    assert.match((await request(port, "GET", "/styles.css")).headers["content-type"], /text\/css/);
  });

  await t.test("/healthz returns ok JSON", async () => {
    const r = await request(port, "GET", "/healthz");
    assert.equal(r.status, 200);
    assert.equal(JSON.parse(r.body).status, "ok");
  });

  await t.test("unknown path is 404", async () => {
    assert.equal((await request(port, "GET", "/nope.html")).status, 404);
  });

  await t.test("path traversal is blocked", async () => {
    for (const p of ["/../server.js", "/..%2fserver.js", "/%2e%2e/package.json"]) {
      const r = await request(port, "GET", p);
      assert.ok([403, 404].includes(r.status), `${p} -> ${r.status}`);
      assert.doesNotMatch(r.body, /createServer|study-dashboard/);
    }
  });

  await t.test("non-GET methods are rejected", async () => {
    assert.equal((await request(port, "POST", "/")).status, 405);
  });
});
