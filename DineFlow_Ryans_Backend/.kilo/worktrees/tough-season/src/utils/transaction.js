import mongoose from "mongoose";
import AppError from "./AppError.js";
import { consumeProductCacheInvalidation, invalidateProductCaches } from "./productCacheInvalidation.js";

let transactionSupport;

export const supportsTransactions = (hello) =>
  Boolean(hello?.setName || hello?.msg === "isdbgrid");

export const withTransaction = async (operation) => {
  const connection = mongoose.connection;
  if (connection.readyState !== 1 || !connection.db) {
    throw new AppError("MongoDB is not connected", 503);
  }

  if (transactionSupport === undefined) {
    try {
      const hello = await connection.db.admin().command({ hello: 1 });
      transactionSupport = supportsTransactions(hello);
    } catch {
      transactionSupport = false;
    }
  }
  if (!transactionSupport) {
    // Standalone MongoDB (e.g. mongodb-memory-server in tests): run without a session.
    return await operation(null);
  }

  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await operation(session);
    });
    if (consumeProductCacheInvalidation(session)) await invalidateProductCaches();
    return result;
  } finally {
    await session.endSession();
  }
};

export const resetTransactionSupportForTests = () => {
  transactionSupport = undefined;
};

export const withRequiredTransaction = async (operation) => {
  const connection = mongoose.connection;
  if (connection.readyState !== 1 || !connection.db) {
    throw new AppError("MongoDB is not connected", 503);
  }
  let hello;
  try {
    hello = await connection.db.admin().command({ hello: 1 });
  } catch {
    hello = null;
  }
  if (!supportsTransactions(hello)) {
    throw new AppError(
      "Atomic commercial-document operations require MongoDB replica-set or sharded transactions. Standalone MongoDB is not supported.",
      503,
    );
  }
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await operation(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
};
