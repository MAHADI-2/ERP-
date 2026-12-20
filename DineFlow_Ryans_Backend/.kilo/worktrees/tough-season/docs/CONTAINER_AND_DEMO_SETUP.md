# Container and demo setup

## Backend stack

The root `docker-compose.yml` runs the Node.js API, MongoDB, and Redis. MongoDB starts as a single-node replica set because the application uses MongoDB transactions.

1. Provide the required values in your own local `.env` file: `SECRET_PASS` (or `JWT_SECRET`), `CLIENT_URL`, `SERVER_URL`, and `CORS_ORIGINS`.
2. Optionally provide `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, and `REDIS_PASSWORD`.
3. Run `docker compose up --build -d`, then `docker compose logs -f backend`.

Uploaded avatar and product images use Cloudinary. Image upload requests return `503` until all three Cloudinary settings are provided. The Priority & Recovery Assistant opens with a read-only action brief for unsettled COD, failed deliveries, and (for Operations Managers) SLA-delayed/unassigned orders and dispatch work; it links to the relevant ERP pages without changing records. It can also answer supported sales, collection, profit, stock, and backlog questions. It does not require or send data to an external AI service. It is limited to Admin, Business Owner, Operations Manager, and Accountant roles; Operations Manager results are restricted to assigned warehouses.

The storefront also has a customer-care chat assistant. It greets customers in Bangladesh time, gives catalog-grounded recommendations for published in-stock products, and lets signed-in customers view only their own order/shipment status. Courier live GPS and ETA are not available until a courier integration provides them, so the assistant never invents distance or arrival estimates.

## Local demo data

There is no demo-data seeder in this repository. Use a dedicated test environment and approved test accounts for demonstrations; do not seed production data. See [the demo guide](DEMO_GUIDE.md) for a safe walkthrough.
