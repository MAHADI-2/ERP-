# Container and demo setup

## Backend stack

The root `docker-compose.yml` runs the Node.js API, MongoDB, and Redis. MongoDB starts as a single-node replica set because the application uses MongoDB transactions.

1. Provide the required values in your own local `.env` file: `SECRET_PASS` (or `JWT_SECRET`), `CLIENT_URL`, `SERVER_URL`, and `CORS_ORIGINS`.
2. Optionally provide `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `GEMINI_API_KEY`, and `REDIS_PASSWORD`.
3. Run `docker compose up --build -d`, then `docker compose logs -f backend`.

Uploaded avatar and product images use Cloudinary. Image upload requests return `503` until all three Cloudinary settings are provided. The chatbot endpoint requires `GEMINI_API_KEY`; it only gives Gemini aggregate daily sales and active-product statistics, not direct database access.

## Local demo data

`node seed-demo.js` creates or updates the demo company, three employee accounts, 50 products, 100 orders, and one balanced source-linked journal entry for each delivered order. It is idempotent and does not delete existing records. It refuses to run with `NODE_ENV=production` and only connects to localhost by default.

Set `MONGO_URL` (or `MONGO_URI`) to a local MongoDB URL before running the seeder. New demo users receive randomly generated one-time passwords printed in the terminal. To set a shared password for demo users, provide `DEMO_SEED_PASSWORD` in the process environment; do not use that option for production accounts.
