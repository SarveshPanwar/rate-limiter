import express from "express";
import { createClient } from "redis";

const app = express();

const redis = createClient({ url: process.env.REDIS_URL });
redis.on("error", (err) => console.error("Redis error:", err.message));
await redis.connect();
console.log("Redis says:", await redis.ping());

const LIMIT = 5;
const WINDOW_MS = 60_000;
const REFILL_MS = WINDOW_MS / LIMIT; // one token every 12 s

// Each algorithm returns 0 if allowed, else seconds to wait
async function slidingWindow(key) {
  const now = Date.now();
  const id = crypto.randomUUID();

  const [, , count] = await redis
    .multi()
    .zRemRangeByScore(key, 0, now - WINDOW_MS)
    .zAdd(key, { score: now, value: id })
    .zCard(key)
    .pExpire(key, WINDOW_MS)
    .exec();

  if (count <= LIMIT) return 0;

  await redis.zRem(key, id);
  const [oldest] = await redis.zRangeWithScores(key, 0, 0);
  return Math.ceil((oldest.score + WINDOW_MS - now) / 1000);
}

// Lua runs inside Redis as one step, so two requests can't spend the same token
const BUCKET_SCRIPT = `
local capacity = tonumber(ARGV[1])
local refill = tonumber(ARGV[2])
local now = tonumber(ARGV[3])
local data = redis.call('HMGET', KEYS[1], 'tokens', 'time')
local tokens = tonumber(data[1]) or capacity
local last = tonumber(data[2]) or now
tokens = math.min(capacity, tokens + math.max(0, now - last) / refill)
local wait = 0
if tokens >= 1 then
  tokens = tokens - 1
else
  wait = math.ceil((1 - tokens) * refill / 1000)
end
redis.call('HSET', KEYS[1], 'tokens', tokens, 'time', now)
redis.call('PEXPIRE', KEYS[1], capacity * refill)
return wait
`;

async function tokenBucket(key) {
  return redis.eval(BUCKET_SCRIPT, {
    keys: [key],
    arguments: [String(LIMIT), String(REFILL_MS), String(Date.now())],
  });
}

function rateLimit(name, algorithm) {
  return async (req, res, next) => {
    const keys = [`${name}:ip:${req.ip}`];
    const userId = req.get("x-user-id");
    if (userId) keys.push(`${name}:user:${userId}`);

    for (const key of keys) {
      const retryAfter = await algorithm(key);
      if (retryAfter > 0) {
        res.set("Retry-After", String(retryAfter));
        return res.status(429).json({ error: "Too many requests" });
      }
    }

    next();
  };
}

app.use(rateLimit("bucket", tokenBucket));

app.get("/ping", (req, res) => {
  res.json({ message: "pong" });
});

app.listen(3000, () => console.log("Running on http://localhost:3000"));