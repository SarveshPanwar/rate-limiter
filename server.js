import express from "express";
import { createClient } from "redis";

const app = express();

const redis = createClient({ url: process.env.REDIS_URL });
redis.on("error", (err) => console.error("Redis error:", err.message));
await redis.connect();
console.log("Redis says:", await redis.ping());

const LIMIT = 5;
const WINDOW_MS = 60_000;

async function rateLimit(req, res, next) {
  const keys = [`sliding:ip:${req.ip}`];
  const userId = req.get("x-user-id");
  if (userId) keys.push(`sliding:user:${userId}`);

  const now = Date.now();

  for (const key of keys) {
    const id = crypto.randomUUID();

    const [, , count] = await redis
      .multi()
      .zRemRangeByScore(key, 0, now - WINDOW_MS) // drop old requests
      .zAdd(key, { score: now, value: id })      // record this one
      .zCard(key)                                // count what's left
      .pExpire(key, WINDOW_MS)                   // clean up idle keys
      .exec();

    if (count > LIMIT) {
      await redis.zRem(key, id); // don't count rejected requests
      const [oldest] = await redis.zRangeWithScores(key, 0, 0);
      const retryAfter = Math.ceil((oldest.score + WINDOW_MS - now) / 1000);
      res.set("Retry-After", String(retryAfter));
      return res.status(429).json({ error: "Too many requests" });
    }
  }

  next();
}

app.use(rateLimit);

app.get("/ping", (req, res) => {
  res.json({ message: "pong" });
});

app.listen(3000, () => console.log("Running on http://localhost:3000"));