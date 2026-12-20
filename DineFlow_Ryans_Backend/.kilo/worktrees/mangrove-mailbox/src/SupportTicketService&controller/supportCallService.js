import mongoose from "mongoose";
import AppError from "../utils/AppError.js";
import SupportAgentPresence from "../model/SupportAgentPresence.js";
import SupportCall from "../model/SupportCall.js";
import { createCustomerHandoff } from "./supportTicketService.js";
import { appendVoiceTranscript, isGeminiLiveConfigured } from "./voiceAgentService.js";

const PRESENCE_TTL_MS = 45_000;
const RING_TIMEOUT_MS = 30_000;
const CALL_RETENTION_MS = 2 * 60 * 60 * 1000;

const isCustomer = (actor) => actor && typeof actor.isCustomer === "function" && actor.isCustomer();
const isEmployee = (actor) => actor && typeof actor.isEmployee === "function" && actor.isEmployee();

const safeCall = (call, actor) => ({
  _id: call._id,
  mode: call.mode,
  status: call.status,
  assignedTo: call.assignedTo,
  offer: call.offer,
  answer: call.answer,
  remoteCandidates: (call.iceCandidates || [])
    .filter((entry) => String(entry.from) !== String(actor._id))
    .map((entry) => entry.candidate),
  transcript: call.mode === "ai" ? call.transcript : [],
  createdAt: call.createdAt,
  ringExpiresAt: call.ringExpiresAt,
});

const releaseAgent = async (call) => {
  if (!call.assignedTo) return;
  await SupportAgentPresence.updateOne(
    { agent: call.assignedTo, activeCall: call._id },
    { $set: { activeCall: null } }
  );
};

const releaseStaleAgentCalls = async (cutoff) => {
  const stalePresence = await SupportAgentPresence.find({
    activeCall: { $ne: null },
    lastSeenAt: { $lt: cutoff },
  }).select("agent activeCall");
  for (const presence of stalePresence) {
    await SupportCall.updateOne(
      { _id: presence.activeCall, status: { $in: ["ringing", "active"] } },
      { $set: { status: "ended", ringExpiresAt: null } }
    );
    await SupportAgentPresence.updateOne(
      { _id: presence._id, activeCall: presence.activeCall },
      { $set: { activeCall: null, isAvailable: false } }
    );
  }
};

const expireCallIfNeeded = async (call) => {
  if (call.status !== "ringing" || !call.ringExpiresAt || call.ringExpiresAt > new Date()) return call;
  const fallbackToAi = call.aiProcessingConsentAt && isGeminiLiveConfigured();
  const update = fallbackToAi
    ? { mode: "ai", status: "ai", assignedTo: null, ringExpiresAt: null }
    : { status: "missed", assignedTo: null, ringExpiresAt: null };
  const updated = await SupportCall.findOneAndUpdate(
    { _id: call._id, status: "ringing", ringExpiresAt: { $lte: new Date() } },
    { $set: update },
    { returnDocument: "after" }
  );
  if (updated && call.assignedTo) await releaseAgent(call);
  return updated || SupportCall.findById(call._id);
};

const expireRingingCalls = async () => {
  const expiredCalls = await SupportCall.find({
    status: "ringing",
    ringExpiresAt: { $lte: new Date() },
  });
  for (const call of expiredCalls) await expireCallIfNeeded(call);
};

const createAiCall = async (actor, consent) => {
  if (!consent) throw new AppError("AI voice processing consent is required when no employee is available.", 428);
  if (!isGeminiLiveConfigured()) {
    throw new AppError("AI voice support is not configured. Please contact support by chat.", 503);
  }
  const now = new Date();
  return SupportCall.create({
    customer: actor._id,
    mode: "ai",
    status: "ai",
    aiProcessingConsentAt: now,
    expiresAt: new Date(now.getTime() + CALL_RETENTION_MS),
  });
};

export const updateAgentPresence = async (actor, isAvailable) => {
  if (!isEmployee(actor)) throw new AppError("Support employee access only.", 403);
  if (typeof isAvailable !== "boolean") throw new AppError("isAvailable must be true or false.", 400);
  await expireRingingCalls();
  await releaseStaleAgentCalls(new Date(Date.now() - PRESENCE_TTL_MS));
  return SupportAgentPresence.findOneAndUpdate(
    { agent: actor._id },
    { $set: { isAvailable, lastSeenAt: new Date() } },
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
  ).select("isAvailable activeCall lastSeenAt");
};

export const getAgentPresence = async (actor) => {
  if (!isEmployee(actor)) throw new AppError("Support employee access only.", 403);
  await expireRingingCalls();
  await releaseStaleAgentCalls(new Date(Date.now() - PRESENCE_TTL_MS));
  const presence = await SupportAgentPresence.findOne({ agent: actor._id }).select("isAvailable activeCall lastSeenAt");
  const heartbeatFresh = Boolean(
    presence?.lastSeenAt
    && Date.now() - new Date(presence.lastSeenAt).getTime() <= PRESENCE_TTL_MS
  );
  return {
    isAvailable: Boolean(presence?.isAvailable && heartbeatFresh),
    busy: Boolean(presence?.activeCall),
    activeCall: presence?.activeCall || null,
    lastSeenAt: presence?.lastSeenAt || null,
  };
};

export const createCustomerSupportCall = async (actor, aiConsent) => {
  if (!isCustomer(actor)) throw new AppError("Customer account required to start a support call.", 403);
  if (typeof aiConsent !== "boolean") throw new AppError("AI voice processing consent is required.", 400);

  await expireRingingCalls();
  const cutoff = new Date(Date.now() - PRESENCE_TTL_MS);
  await releaseStaleAgentCalls(cutoff);
  const availableAgents = await SupportAgentPresence.find({
    isAvailable: true,
    activeCall: null,
    lastSeenAt: { $gte: cutoff },
  }).sort({ lastSeenAt: 1 }).select("agent");

  for (const presence of availableAgents) {
    const now = new Date();
    const call = await SupportCall.create({
      customer: actor._id,
      assignedTo: presence.agent,
      mode: "human",
      status: "ringing",
      aiProcessingConsentAt: aiConsent ? now : null,
      ringExpiresAt: new Date(now.getTime() + RING_TIMEOUT_MS),
      expiresAt: new Date(now.getTime() + CALL_RETENTION_MS),
    });
    const reserved = await SupportAgentPresence.findOneAndUpdate(
      { agent: presence.agent, isAvailable: true, activeCall: null, lastSeenAt: { $gte: cutoff } },
      { $set: { activeCall: call._id, lastSeenAt: now } },
      { returnDocument: "after" }
    );
    if (reserved) return safeCall(call, actor);
    await SupportCall.deleteOne({ _id: call._id, status: "ringing" });
  }

  return safeCall(await createAiCall(actor, aiConsent), actor);
};

const loadCustomerCall = async (callId, actor) => {
  if (!mongoose.isValidObjectId(callId)) throw new AppError("Support call not found.", 404);
  if (!isCustomer(actor)) throw new AppError("Customer account required.", 403);
  let call = await SupportCall.findOne({ _id: callId, customer: actor._id });
  if (!call) throw new AppError("Support call not found.", 404);
  call = await expireCallIfNeeded(call);
  if (call.status === "active" && call.assignedTo) {
    const presence = await SupportAgentPresence.findOne({
      agent: call.assignedTo,
      activeCall: call._id,
    }).select("lastSeenAt");
    if (!presence?.lastSeenAt || Date.now() - new Date(presence.lastSeenAt).getTime() > PRESENCE_TTL_MS) {
      const ended = await SupportCall.findOneAndUpdate(
        { _id: call._id, status: "active" },
        { $set: { status: "ended" } },
        { returnDocument: "after" }
      );
      if (ended) await releaseAgent(ended);
      call = ended || await SupportCall.findById(call._id) || call;
    }
  }
  return call;
};

const loadAgentCall = async (callId, actor) => {
  if (!mongoose.isValidObjectId(callId)) throw new AppError("Support call not found.", 404);
  if (!isEmployee(actor)) throw new AppError("Support employee access only.", 403);
  const call = await SupportCall.findOne({ _id: callId, assignedTo: actor._id, mode: "human" });
  if (!call) throw new AppError("Support call not found.", 404);
  return call;
};

export const getCustomerSupportCall = async (callId, actor) => {
  const call = await loadCustomerCall(callId, actor);
  return safeCall(call, actor);
};

export const getAgentIncomingCalls = async (actor) => {
  if (!isEmployee(actor)) throw new AppError("Support employee access only.", 403);
  await expireRingingCalls();
  await releaseStaleAgentCalls(new Date(Date.now() - PRESENCE_TTL_MS));
  const calls = await SupportCall.find({
    assignedTo: actor._id,
    mode: "human",
    status: "ringing",
    ringExpiresAt: { $gt: new Date() },
  })
    .populate("customer", "name")
    .sort({ createdAt: 1 });
  return calls.map((call) => ({
    ...safeCall(call, actor),
    customer: { _id: call.customer?._id, name: call.customer?.name || "Customer" },
  }));
};

export const getAgentSupportCall = async (callId, actor) => {
  const call = await loadAgentCall(callId, actor);
  await SupportAgentPresence.updateOne({ agent: actor._id }, { $set: { lastSeenAt: new Date() } });
  return safeCall(call, actor);
};

export const acceptAgentSupportCall = async (callId, actor) => {
  let call = await loadAgentCall(callId, actor);
  call = await expireCallIfNeeded(call);
  const accepted = await SupportCall.findOneAndUpdate(
    { _id: call._id, assignedTo: actor._id, mode: "human", status: "ringing" },
    { $set: { status: "active", ringExpiresAt: null } },
    { returnDocument: "after" }
  );
  if (!accepted) throw new AppError("This support call is no longer waiting.", 409);
  await SupportAgentPresence.updateOne({ agent: actor._id, activeCall: call._id }, { $set: { lastSeenAt: new Date() } });
  return safeCall(accepted, actor);
};

const validateRtcDescription = (description) => {
  if (
    !description
    || !["offer", "answer"].includes(description.type)
    || typeof description.sdp !== "string"
    || description.sdp.length > 100_000
  ) {
    throw new AppError("A valid WebRTC session description is required.", 400);
  }
};

export const saveCustomerOffer = async (callId, description, actor) => {
  validateRtcDescription(description);
  const call = await loadCustomerCall(callId, actor);
  if (call.mode !== "human" || !["ringing", "active"].includes(call.status) || description.type !== "offer") {
    throw new AppError("This call cannot accept a WebRTC offer.", 409);
  }
  call.offer = { type: description.type, sdp: description.sdp };
  await call.save();
  return safeCall(call, actor);
};

export const saveAgentAnswer = async (callId, description, actor) => {
  validateRtcDescription(description);
  const call = await loadAgentCall(callId, actor);
  if (call.status !== "active" || description.type !== "answer") {
    throw new AppError("Accept the call before sending a WebRTC answer.", 409);
  }
  call.answer = { type: description.type, sdp: description.sdp };
  await call.save();
  return safeCall(call, actor);
};

const saveIceCandidate = async (call, candidate, actor) => {
  if (!candidate || typeof candidate !== "object" || typeof candidate.candidate !== "string" || candidate.candidate.length > 4096) {
    throw new AppError("A valid ICE candidate is required.", 400);
  }
  if (call.iceCandidates.length >= 300) throw new AppError("Too many ICE candidates for this call.", 413);
  call.iceCandidates.push({ from: actor._id, candidate });
  await call.save();
  return { accepted: true };
};

export const addCustomerIceCandidate = async (callId, candidate, actor) => {
  const call = await loadCustomerCall(callId, actor);
  if (call.mode !== "human" || !["ringing", "active"].includes(call.status)) {
    throw new AppError("This call cannot accept ICE candidates.", 409);
  }
  return saveIceCandidate(call, candidate, actor);
};

export const addAgentIceCandidate = async (callId, candidate, actor) => {
  const call = await loadAgentCall(callId, actor);
  if (call.status !== "active") throw new AppError("Accept the call before sending ICE candidates.", 409);
  return saveIceCandidate(call, candidate, actor);
};

export const endSupportCall = async (callId, actor) => {
  let call;
  if (isCustomer(actor)) {
    call = await loadCustomerCall(callId, actor);
  } else if (isEmployee(actor)) {
    call = await loadAgentCall(callId, actor);
  } else {
    throw new AppError("Support call access denied.", 403);
  }
  if (["ended", "missed"].includes(call.status)) return safeCall(call, actor);
  call.status = "ended";
  call.ringExpiresAt = null;
  await call.save();
  await releaseAgent(call);
  return safeCall(call, actor);
};

export const handoffAiCallToTicket = async (callId, actor, req = null, pendingEntries = []) => {
  if (!Array.isArray(pendingEntries)) throw new AppError("Transcript entries must be an array.", 400);
  if (pendingEntries.length) await appendVoiceTranscript(callId, pendingEntries, actor);
  const call = await loadCustomerCall(callId, actor);
  if (call.mode !== "ai" || call.status !== "ai") throw new AppError("Active AI support call not found.", 404);
  const transcript = call.transcript
    .map((entry) => `${entry.role === "customer" ? "Customer" : "AI"}: ${entry.text}`)
    .join("\n")
    .slice(0, 3900);
  const lastCustomerMessage = [...call.transcript].reverse().find((entry) => entry.role === "customer")?.text;
  const subjectQuestion = (lastCustomerMessage || "customer follow-up").replace(/\s+/g, " ").slice(0, 75);
  const ticket = await createCustomerHandoff({
    subject: `Voice support: ${subjectQuestion}`,
    message: lastCustomerMessage || "Customer requested human support.",
    description: transcript
      ? `Human support requested during an AI voice call.\n\n${transcript}`
      : "Customer requested a follow-up from human support during an AI voice call.",
    category: "general",
  }, actor, req);
  call.status = "ended";
  await call.save();
  return ticket;
};
