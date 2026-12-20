import CallSession from "../model/CallSession.js";
import User from "../model/User.js";
import AppError from "../utils/AppError.js";

const participantsFilter = (userId) => ({
  $or: [{ caller: userId }, { receiver: userId }],
});

export const createCall = async ({ callerId, receiverId }) => {
  if (String(callerId) === String(receiverId)) throw new AppError("Cannot call yourself", 400);
  if (!(await User.exists({ _id: receiverId, isBlocked: false }))) {
    throw new AppError("Receiver not found", 404);
  }
  return CallSession.create({
    caller: callerId,
    receiver: receiverId,
    expiresAt: new Date(Date.now() + 30 * 60 * 1000),
  });
};

export const getCall = (id, userId) => CallSession.findOne({ _id: id, ...participantsFilter(userId) });

export const setOffer = async (id, callerId, offer) => {
  const call = await CallSession.findOneAndUpdate(
    { _id: id, caller: callerId, status: { $in: ["waiting", "offered"] } },
    { $set: { offer, status: "offered" } },
    { returnDocument: "after", runValidators: true }
  );
  if (!call && !(await CallSession.exists({ _id: id, caller: callerId }))) throw new AppError("Call not found", 404);
  if (!call) throw new AppError("Call offer is no longer editable", 409);
  return call;
};

export const setAnswer = async (id, receiverId, answer) => {
  const call = await CallSession.findOneAndUpdate(
    { _id: id, receiver: receiverId, status: "offered" },
    { $set: { answer, status: "answered" } },
    { returnDocument: "after", runValidators: true }
  );
  if (!call && !(await CallSession.exists({ _id: id, receiver: receiverId }))) throw new AppError("Call not found", 404);
  if (!call) throw new AppError("Call offer is not awaiting an answer", 409);
  return call;
};

export const addIceCandidate = async (id, userId, candidate) => {
  const call = await CallSession.findOneAndUpdate(
    {
      _id: id,
      ...participantsFilter(userId),
      status: { $in: ["offered", "answered", "active"] },
      $expr: { $lt: [{ $size: { $ifNull: ["$iceCandidates", []] } }, 256] },
    },
    { $push: { iceCandidates: { candidate, at: new Date() } } },
    { returnDocument: "after" }
  );
  if (call) return call;
  const existing = await CallSession.findOne({ _id: id, ...participantsFilter(userId) }).select("iceCandidates status");
  if (!existing) throw new AppError("Call not found", 404);
  if (existing.iceCandidates.length >= 256) throw new AppError("Call candidate limit reached", 409);
  throw new AppError("Call is not accepting candidates", 409);
};

export const setStatus = async (id, userId, status) => {
  const values = {
    accepted: { status: "active" },
    rejected: { status: "rejected", endedAt: new Date() },
    ended: { status: "ended", endedAt: new Date() },
  };
  const call = await CallSession.findOneAndUpdate(
    { _id: id, ...participantsFilter(userId), status: { $nin: ["ended", "rejected"] } },
    { $set: values[status] },
    { returnDocument: "after", runValidators: true }
  );
  if (!call && !(await CallSession.exists({ _id: id, ...participantsFilter(userId) }))) throw new AppError("Call not found", 404);
  if (!call) throw new AppError("Call is already closed", 409);
  return call;
};

export const listCalls = (userId) =>
  CallSession.find(participantsFilter(userId))
    .sort({ createdAt: -1 })
    .limit(100);
