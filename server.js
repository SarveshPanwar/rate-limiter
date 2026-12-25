import express from "express";
import { createClient } from "redis";

const app = express();

const redis = createClient({ url: process.env.REDIS_URL });
redis.on("error", (err) => console.error("Redis error:", err.message));
await redis.connect();
console.log("Redis says:", await redis.ping());

const LIMIT = 5;
const WINDOW_SECONDS = 60;

async function rateLimit(req, res, next) {
  const keys = [`rate:ip:${req.ip}`];
  const userId = req.get("x-user-id");
  if (userId) keys.push(`rate:user:${userId}`);

  for (const key of keys) {
    const [count, , ttl] = await redis
      .multi()
      .incr(key)
      .expire(key, WINDOW_SECONDS, "NX")
      .ttl(key)
      .exec();

    if (count > LIMIT) {
      res.set("Retry-After", String(ttl));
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