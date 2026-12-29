import assert from "node:assert/strict";
import test from "node:test";

import worker from "./video-worker.mjs";

const video = "0123456789";
const modified = "Mon, 28 Dec 2026 10:00:00 GMT";

async function request(range, more = {}, method = "GET") {
  const headers = new Headers(more);
  if (range) headers.set("Range", range);
  const input = new Request("https://example.com/assets/video.mp4?v=1", { headers, method });
  return worker.fetch(input, {
    ASSETS: {
      fetch(full) {
        assert.equal(full.headers.has("range"), false);
        assert.equal(full.headers.has("if-range"), false);
        let index = 0;
        const body =
          method === "HEAD"
            ? null
            : new ReadableStream({
                pull(controller) {
                  controller.enqueue(new TextEncoder().encode(video.slice(index, index + 3)));
                  index += 3;
                  if (index >= video.length) controller.close();
                },
              });
        return new Response(body, {
          headers: {
            "content-type": "video/mp4",
            "content-length": String(video.length),
            etag: '"abc"',
            "last-modified": modified,
          },
        });
      },
    },
  });
}

test("MP4 probes, seeks across chunks, open-ended and suffix ranges", async () => {
  for (const [range, start, end] of [
    ["bytes=0-1", 0, 1],
    ["bytes=2-6", 2, 6],
    ["bytes=3-3", 3, 3],
    ["bytes=6-", 6, 9],
    ["bytes=-4", 6, 9],
    ["bytes=-30", 0, 9],
    ["bytes=9-999", 9, 9],
  ]) {
    const response = await request(range);
    assert.equal(response.status, 206);
    assert.equal(response.headers.get("content-range"), `bytes ${start}-${end}/10`);
    assert.equal(response.headers.get("content-length"), String(end - start + 1));
    assert.equal(response.headers.get("accept-ranges"), "bytes");
    assert.equal(response.headers.get("etag"), '"abc"');
    assert.equal(await response.text(), video.slice(start, end + 1));
  }
});

test("use the build-time size when the asset binding omits Content-Length", async () => {
  const input = new Request("https://example.com/video.mp4", { headers: { Range: "bytes=0-1" } });
  const response = await worker.fetch(input, {
    ASSETS: {
      fetch: () =>
        new Response(video, {
          headers: { "Content-Type": "video/mp4", "X-Video-Size": "10" },
        }),
    },
  });
  assert.equal(response.status, 206);
  assert.equal(response.headers.get("content-range"), "bytes 0-1/10");
  assert.equal(response.headers.has("x-video-size"), false);
  assert.equal(await response.text(), "01");
});

test("return the full representation for missing, malformed and multipart ranges", async () => {
  for (const range of [null, "items=0-2", "bytes=-", "bytes=a-b", "bytes=1-2,4-6"]) {
    const response = await request(range);
    assert.equal(response.status, 200);
    assert.equal(response.headers.has("content-range"), false);
    assert.equal(await response.text(), video);
  }
});

test("unsatisfiable ranges identify the complete size", async () => {
  for (const range of ["bytes=10-", "bytes=9-5", "bytes=-0"]) {
    const response = await request(range);
    assert.equal(response.status, 416);
    assert.equal(response.headers.get("content-range"), "bytes */10");
    assert.equal(await response.text(), "");
  }
});

test("If-Range requires a matching strong ETag or modification time", async () => {
  for (const validator of [
    '"abc"',
    modified,
    '"old"',
    'W/"abc"',
    "Mon, 28 Dec 2026 09:00:00 GMT",
  ]) {
    const response = await request("bytes=0-1", { "If-Range": validator });
    const matches = validator === '"abc"' || validator === modified;
    assert.equal(response.status, matches ? 206 : 200);
    assert.equal(await response.text(), matches ? "01" : video);
  }
});

test("HEAD advertises ranges without sending any bytes", async () => {
  const response = await request("bytes=0-1", {}, "HEAD");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("accept-ranges"), "bytes");
  assert.equal(response.headers.get("content-length"), "10");
  assert.equal(response.body, null);
});

test("pass through missing assets, cache revalidation and non-video paths", async () => {
  for (const [path, status] of [
    ["missing.mp4", 404],
    ["hit.mp4", 304],
    ["elsewhere", 301],
  ]) {
    const input = new Request(`https://example.com/${path}`, { headers: { Range: "bytes=0-1" } });
    const response = new Response(null, { status });
    assert.equal(await worker.fetch(input, { ASSETS: { fetch: () => response } }), response);
  }
});
