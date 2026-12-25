# Rate Limiter Service

Rate limiting for REST APIs using Node.js, Express and Redis, with no rate limiting libraries.

## Features
- Token bucket and sliding window algorithms
- Limits per IP address and per user (`x-user-id` header)
- Counts stored in Redis, so they are shared across server instances
- 429 responses with a `Retry-After` header
- Configurable limits per route

## Routes
| Route | Algorithm | Limit |
|---|---|---|
| `/ping` | Token bucket | 5 per minute |
| `/search` | Sliding window | 10 per minute |

## Run
1. `npm install`
2. Create `.env` containing `REDIS_URL=redis://default:PASSWORD@HOST:PORT`
3. `node --env-file=.env server.js`
4. In another terminal: `node burst-test.js`

## Limitation
The `x-user-id` header is trusted as sent. A real app should take the user from a verified login token.