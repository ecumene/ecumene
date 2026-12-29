// Safari probes MP4s with bytes=0-1. Static assets may return the full file instead.
function sliceStream(body, start, end) {
  let offset = 0;
  const slice = body.pipeThrough(
    new TransformStream({
      transform(chunk, controller) {
        const next = offset + chunk.byteLength;
        if (next > start)
          controller.enqueue(chunk.subarray(Math.max(0, start - offset), end + 1 - offset));
        offset = next;
        // Stop consuming the asset as soon as the requested bytes are available.
        if (offset > end) controller.terminate();
      },
    }),
  );
  // Workers derives Content-Length from the stream, ignoring a manually set header.
  if (typeof FixedLengthStream === "undefined") return slice;
  const stream = new FixedLengthStream(end - start + 1);
  // A disconnected player cancels the pipe. Errors also propagate to the readable end.
  slice.pipeTo(stream.writable).catch(() => {});
  return stream.readable;
}

function matchesValidator(value, headers) {
  if (!value) return true;
  if (value.startsWith('"')) return value === headers.get("etag");
  return value === headers.get("last-modified") && Number.isFinite(Date.parse(value));
}

export default {
  async fetch(request, env) {
    if (
      !new URL(request.url).pathname.endsWith(".mp4") ||
      !["GET", "HEAD"].includes(request.method)
    ) {
      return env.ASSETS.fetch(request);
    }

    const full = new Request(request);
    full.headers.delete("range");
    full.headers.delete("if-range");
    const asset = await env.ASSETS.fetch(full);
    if (asset.status !== 200 || !asset.headers.get("content-type")?.startsWith("video/mp4")) {
      return asset;
    }

    const headers = new Headers(asset.headers);
    // The ASSETS binding can omit Content-Length even though the edge sends it.
    const size = Number(headers.get("content-length") ?? headers.get("x-video-size") ?? NaN);
    headers.delete("x-video-size");
    headers.set("accept-ranges", "bytes");
    if (Number.isSafeInteger(size)) headers.set("content-length", String(size));
    const range = /^bytes=(\d*)-(\d*)$/i.exec(request.headers.get("range") ?? "");
    // Ignore malformed or multipart ranges, as well as stale If-Range validators.
    if (
      request.method === "HEAD" ||
      !range ||
      (!range[1] && !range[2]) ||
      !Number.isSafeInteger(size) ||
      !matchesValidator(request.headers.get("if-range"), headers)
    ) {
      return new Response(asset.body, { headers });
    }

    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(size - 1, Number(range[2])) : size - 1;
    if (start > end) {
      await asset.body.cancel();
      headers.set("content-range", `bytes */${size}`);
      headers.delete("content-length");
      return new Response(null, { status: 416, headers });
    }

    headers.set("content-range", `bytes ${start}-${end}/${size}`);
    headers.set("content-length", String(end - start + 1));
    return new Response(sliceStream(asset.body, start, end), { status: 206, headers });
  },
};
