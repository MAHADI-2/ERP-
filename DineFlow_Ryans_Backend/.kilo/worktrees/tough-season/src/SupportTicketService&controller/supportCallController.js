import catchAsync from "../utils/catchAsync.js";
import {
  acceptAgentSupportCall,
  addAgentIceCandidate,
  addCustomerIceCandidate,
  createCustomerSupportCall,
  endSupportCall,
  getAgentIncomingCalls,
  getAgentSupportCall,
  getCustomerSupportCall,
  getAgentPresence,
  handoffAiCallToTicket,
  saveAgentAnswer,
  saveCustomerOffer,
  updateAgentPresence,
} from "./supportCallService.js";
import { appendVoiceTranscript, createGeminiLiveToken } from "./voiceAgentService.js";

export const createCustomerCall = catchAsync(async (req, res) => {
  const data = await createCustomerSupportCall(req.user, req.body?.aiProcessingConsent);
  res.status(201).json({ status: "success", data });
});

export const getCustomerCall = catchAsync(async (req, res) => {
  const data = await getCustomerSupportCall(req.params.id, req.user);
  res.json({ status: "success", data });
});

export const submitCustomerOffer = catchAsync(async (req, res) => {
  const data = await saveCustomerOffer(req.params.id, req.body?.description, req.user);
  res.json({ status: "success", data });
});

export const submitCustomerIceCandidate = catchAsync(async (req, res) => {
  const data = await addCustomerIceCandidate(req.params.id, req.body?.candidate, req.user);
  res.json({ status: "success", data });
});

export const endCustomerCall = catchAsync(async (req, res) => {
  const data = await endSupportCall(req.params.id, req.user);
  res.json({ status: "success", data });
});

export const getGeminiLiveSession = catchAsync(async (req, res) => {
  const data = await createGeminiLiveToken(req.params.id, req.user);
  res.json({ status: "success", data });
});

export const saveVoiceTranscript = catchAsync(async (req, res) => {
  const data = await appendVoiceTranscript(req.params.id, req.body?.entries, req.user);
  res.json({ status: "success", data });
});

export const handoffVoiceCall = catchAsync(async (req, res) => {
  const data = await handoffAiCallToTicket(req.params.id, req.user, req, req.body?.entries || []);
  res.status(201).json({ status: "success", data });
});

export const getPresence = catchAsync(async (req, res) => {
  const data = await getAgentPresence(req.user);
  res.json({ status: "success", data });
});

export const setPresence = catchAsync(async (req, res) => {
  const data = await updateAgentPresence(req.user, req.body?.isAvailable);
  res.json({ status: "success", data });
});

export const getIncomingCalls = catchAsync(async (req, res) => {
  const data = await getAgentIncomingCalls(req.user);
  res.json({ status: "success", data });
});

export const getAgentCall = catchAsync(async (req, res) => {
  const data = await getAgentSupportCall(req.params.id, req.user);
  res.json({ status: "success", data });
});

export const acceptCall = catchAsync(async (req, res) => {
  const data = await acceptAgentSupportCall(req.params.id, req.user);
  res.json({ status: "success", data });
});

export const submitAgentAnswer = catchAsync(async (req, res) => {
  const data = await saveAgentAnswer(req.params.id, req.body?.description, req.user);
  res.json({ status: "success", data });
});

export const submitAgentIceCandidate = catchAsync(async (req, res) => {
  const data = await addAgentIceCandidate(req.params.id, req.body?.candidate, req.user);
  res.json({ status: "success", data });
});

export const endAgentCall = catchAsync(async (req, res) => {
  const data = await endSupportCall(req.params.id, req.user);
  res.json({ status: "success", data });
});
