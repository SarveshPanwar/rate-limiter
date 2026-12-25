const BASE = "http://localhost:3000";

async function burst(path, total) {
  const started = Date.now();

  // fire all requests at the same time
  const responses = await Promise.all(
    Array.from({ length: total }, () => fetch(BASE + path))
  );

  const allowed = responses.filter((r) => r.status === 200).length;
  const blocked = responses.filter((r) => r.status === 429).length;
  const retry = responses.find((r) => r.status === 429)?.headers.get("retry-after");

  console.log(
    `${path}: sent ${total}, allowed ${allowed}, blocked ${blocked}, ` +
    `Retry-After ${retry}s, took ${Date.now() - started} ms`
  );
}

await burst("/ping", 50);
await burst("/search", 50);