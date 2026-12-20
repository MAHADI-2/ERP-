# Container and demo setup

## Backend stack

The root `docker-compose.yml` runs the Node.js API, MongoDB, and Redis. MongoDB starts as a single-node replica set because the application uses MongoDB transactions.

1. Provide the required values in your own local `.env` file: `SECRET_PASS` (or `JWT_SECRET`), `CLIENT_URL`, `SERVER_URL`, and `CORS_ORIGINS`.
2. Optionally provide `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `GEMINI_API_KEY`, and `REDIS_PASSWORD`.
3. Run `docker compose up --build -d`, then `docker compose logs -f backend`.

Uploaded avatar and product images use Cloudinary. Image upload requests return `503` until all three Cloudinary settings are provided. The chatbot endpoint requires `GEMINI_API_KEY`; it only gives Gemini aggregate daily sales and active-product statistics, not direct database access.

## Local demo data

There is no demo-data seeder in this repository. Use a dedicated test environment and approved test accounts for demonstrations; do not seed production data. See [the demo guide](DEMO_GUIDE.md) for a safe walkthrough.
