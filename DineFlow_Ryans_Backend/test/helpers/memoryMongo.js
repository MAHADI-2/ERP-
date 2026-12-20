import { MongoMemoryReplSet } from "mongodb-memory-server";

const delay = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

export const createTestMongoReplicaSet = async () => {
  let lastError;

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    let replSet;
    try {
      replSet = await MongoMemoryReplSet.create({
        replSet: { count: 1, storageEngine: "wiredTiger" },
      });
      await replSet.waitUntilRunning();
      return replSet;
    } catch (error) {
      lastError = error;
      if (replSet) await replSet.stop();
      if (attempt < 3) await delay(attempt * 250);
    }
  }

  throw new Error(`Could not start the in-memory MongoDB replica set: ${lastError.message}`, {
    cause: lastError,
  });
};

export const connectTestMongo = async (mongoose, replicaSet = null) => {
  const replSet = replicaSet || await createTestMongoReplicaSet();
  let lastError;

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      await replSet.waitUntilRunning();
      await mongoose.connect(replSet.getUri(), {
        serverSelectionTimeoutMS: 10000,
        connectTimeoutMS: 10000,
      });
      await mongoose.connection.db.admin().ping();
      return replSet;
    } catch (error) {
      lastError = error;
      if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
      if (attempt < 3) await delay(attempt * 250);
    }
  }

  await replSet.stop();
  throw new Error(`Could not connect to the in-memory MongoDB replica set: ${lastError.message}`, {
    cause: lastError,
  });
};
