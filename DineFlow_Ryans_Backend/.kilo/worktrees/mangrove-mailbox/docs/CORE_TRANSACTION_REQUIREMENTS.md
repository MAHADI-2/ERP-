# Core commercial transaction requirements

Commercial document creation, revision, status conversion and direct invoice/order
creation require MongoDB replica-set or sharded transactions. The application
returns HTTP 503 instead of attempting unsafe atomic document/order writes on
standalone MongoDB.

## Supported deployment

- MongoDB replica set (local/production) or MongoDB sharded cluster.
- MongoDB deployment must advertise `setName` in `hello`/`isMaster`, or `isdbgrid`
  for a sharded deployment.
- Application and test connections must point to the replica set or cluster,
  not a standalone `mongod`.

Example test replica-set command:

```powershell
set "TESTS_USE_MONGO_URL_TEST=true"
node --test --test-concurrency=1 test\core-commercial-api.test.js test\core-commercial-tracking.test.js test\fefo-core.test.js
```

The test runner's replica-set helper is
`test/helpers/memoryMongo.js`.

## Safe fallback

If atomic transactions are unavailable, commercial document create/revise/status
endpoints fail closed with HTTP 503. Existing non-commercial order/refund flows
retain their separate fallback behavior. Do not run commercial document/order
conversion in standalone MongoDB as a supported production workflow.
