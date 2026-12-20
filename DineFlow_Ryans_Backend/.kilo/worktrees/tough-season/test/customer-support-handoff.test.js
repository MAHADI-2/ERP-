import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { createServer } from "node:http";
import supertest from "supertest";
import app from "../src/app.js";
import { connectTestMongo } from "./helpers/memoryMongo.js";
import { redis, isRedisAvailable } from "../src/utils/redisClient.js";
import { queue } from "../src/QueueService/queueService.js";
import User from "../src/model/User.js";
import SupportTicket from "../src/model/SupportTicket.js";
import SupportAgentPresence from "../src/model/SupportAgentPresence.js";
import SupportCall from "../src/model/SupportCall.js";
import Notification from "../src/model/Notification.js";

const originalGeminiKey = process.env.GEMINI_API_KEY;

test.after(async () => {
  if (originalGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
  else process.env.GEMINI_API_KEY = originalGeminiKey;
  if (server) await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
  if (isRedisAvailable && redis) await redis.quit();
  if (queue) await queue.close();
});

const PASSWORD = "StrongPass123!";
let mongod;
let server;
let request;
let customer;
let otherCustomer;
let supportAgent;
let otherSupportAgent;
let customerToken;
let otherCustomerToken;
let supportToken;
let otherSupportToken;

const createUser = (role, label) => User.create({
  name: label,
  email: `${label.toLowerCase().replace(/[^a-z]/g, "")}${Date.now()}${Math.random().toString(36).slice(2)}@example.com`,
  phone: "+8801700000000",
  password: PASSWORD,
  role,
  isVerified: true,
  status: "active",
  isBlocked: false,
});

const login = async (user) => {
  const response = await request.post("/api/v1/auth/login").send({ email: user.email, password: PASSWORD });
  assert.equal(response.status, 200, JSON.stringify(response.body));
  return response.body.data.token;
};

test("customer support handoff setup", async () => {
  process.env.RESEND_API_KEY = "";
  process.env.DISABLE_RATE_LIMIT = "true";
  mongod = await connectTestMongo(mongoose);
  server = createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  request = supertest(server);

  customer = await createUser("user", "Customer");
  otherCustomer = await createUser("user", "Other Customer");
  supportAgent = await createUser("customer-support-agent", "Support Agent");
  otherSupportAgent = await createUser("customer-support-agent", "Other Support Agent");
  customerToken = await login(customer);
  otherCustomerToken = await login(otherCustomer);
  supportToken = await login(supportAgent);
  otherSupportToken = await login(otherSupportAgent);
});

test("customer handoff creates an owned ticket and hides internal notes", async () => {
  const createResponse = await request.post("/api/v1/customer-support/tickets")
    .set("Authorization", `Bearer ${customerToken}`)
    .send({
      customer: otherCustomer._id,
      subject: "Delivery update",
      message: "আমার অর্ডার কোথায়?",
      description: "কাস্টমার: আমার অর্ডার কোথায়?\nসহকারী: একজন কর্মী সাহায্য করবেন।",
      category: "delivery",
    });

  assert.equal(createResponse.status, 201, JSON.stringify(createResponse.body));
  const ticketId = createResponse.body.data._id;
  assert.equal(createResponse.body.data.customerNotes[0].from, "customer");
  assert.equal(createResponse.body.data.customerNotes[0].note, "আমার অর্ডার কোথায়?");
  assert.equal(Object.hasOwn(createResponse.body.data, "internalNotes"), false);
  assert.equal(String((await SupportTicket.findById(ticketId)).customer), String(customer._id));
  const supportNotification = await Notification.findOne({
    user: supportAgent._id,
    relatedId: ticketId,
  });
  assert.equal(supportNotification?.title, "নতুন Human Support অনুরোধ");

  await SupportTicket.updateOne({ _id: ticketId }, {
    $push: { internalNotes: { note: "Staff-only investigation note", addedBy: supportAgent._id, addedAt: new Date() } },
  });
  const listResponse = await request.get("/api/v1/customer-support/tickets")
    .set("Authorization", `Bearer ${customerToken}`);
  assert.equal(listResponse.status, 200, JSON.stringify(listResponse.body));
  assert.equal(listResponse.body.data.length, 1);
  assert.equal(JSON.stringify(listResponse.body.data).includes("Staff-only investigation note"), false);
});

test("customers cannot read or reply to another customer's ticket", async () => {
  const ticket = await SupportTicket.findOne({ customer: customer._id });
  const legacyReadResponse = await request.get(`/api/v1/support-tickets/${ticket._id}`)
    .set("Authorization", `Bearer ${otherCustomerToken}`);
  assert.equal(legacyReadResponse.status, 403, JSON.stringify(legacyReadResponse.body));

  const readResponse = await request.get(`/api/v1/customer-support/tickets/${ticket._id}`)
    .set("Authorization", `Bearer ${otherCustomerToken}`);
  assert.equal(readResponse.status, 404, JSON.stringify(readResponse.body));

  const messageResponse = await request.post(`/api/v1/customer-support/tickets/${ticket._id}/messages`)
    .set("Authorization", `Bearer ${otherCustomerToken}`)
    .send({ message: "আমি অন্য কাস্টমারের টিকিটে লিখছি" });
  assert.equal(messageResponse.status, 404, JSON.stringify(messageResponse.body));
});

test("support agent replies are visible in the customer's ticket thread", async () => {
  const ticket = await SupportTicket.findOne({ customer: customer._id });
  const replyResponse = await request.post(`/api/v1/support-tickets/${ticket._id}/customer-notes`)
    .set("Authorization", `Bearer ${supportToken}`)
    .send({ note: "আপনার অর্ডারের অবস্থা যাচাই করছি।" });
  assert.equal(replyResponse.status, 200, JSON.stringify(replyResponse.body));
  assert.equal(replyResponse.body.data.status, "waiting-customer");
  assert.equal(String(replyResponse.body.data.assignedTo), String(supportAgent._id));

  const threadResponse = await request.get(`/api/v1/customer-support/tickets/${ticket._id}`)
    .set("Authorization", `Bearer ${customerToken}`);
  assert.equal(threadResponse.status, 200, JSON.stringify(threadResponse.body));
  assert.equal(threadResponse.body.data.customerNotes.length, 2);
  assert.equal(threadResponse.body.data.customerNotes[1].from, "support");
  assert.equal(threadResponse.body.data.customerNotes[1].note, "আপনার অর্ডারের অবস্থা যাচাই করছি।");
  assert.equal(Object.hasOwn(threadResponse.body.data, "internalNotes"), false);

  const customerReply = await request.post(`/api/v1/customer-support/tickets/${ticket._id}/messages`)
    .set("Authorization", `Bearer ${customerToken}`)
    .send({ message: "ধন্যবাদ, আরও একটি প্রশ্ন আছে।" });
  assert.equal(customerReply.status, 200, JSON.stringify(customerReply.body));
  assert.equal(customerReply.body.data.status, "in-progress");
  assert.equal(customerReply.body.data.customerNotes.at(-1).from, "customer");

  await SupportTicket.updateOne({ _id: ticket._id }, { $set: { status: "resolved" } });
  const reopenedReply = await request.post(`/api/v1/customer-support/tickets/${ticket._id}/messages`)
    .set("Authorization", `Bearer ${customerToken}`)
    .send({ message: "সমাধানটি নিয়ে আরেকটি বিষয় জানতে চাই।" });
  assert.equal(reopenedReply.status, 200, JSON.stringify(reopenedReply.body));
  assert.equal(reopenedReply.body.data.status, "reopened");
});

test("support calls reserve available agents, isolate signaling, and release on end", async () => {
  await request.put("/api/v1/staff/support-calls/presence")
    .set("Authorization", `Bearer ${supportToken}`)
    .send({ isAvailable: true })
    .expect(200);
  const presenceResponse = await request.get("/api/v1/staff/support-calls/presence")
    .set("Authorization", `Bearer ${supportToken}`);
  assert.equal(presenceResponse.status, 200, JSON.stringify(presenceResponse.body));
  assert.equal(presenceResponse.body.data.isAvailable, true);

  const createResponse = await request.post("/api/v1/customer-support/calls")
    .set("Authorization", `Bearer ${customerToken}`)
    .send({ aiProcessingConsent: false });
  assert.equal(createResponse.status, 201, JSON.stringify(createResponse.body));
  const callId = createResponse.body.data._id;
  assert.equal(createResponse.body.data.mode, "human");
  assert.equal(createResponse.body.data.status, "ringing");

  const unauthorizedRead = await request.get(`/api/v1/customer-support/calls/${callId}`)
    .set("Authorization", `Bearer ${otherCustomerToken}`);
  assert.equal(unauthorizedRead.status, 404);
  const otherAgentRead = await request.get(`/api/v1/staff/support-calls/${callId}`)
    .set("Authorization", `Bearer ${otherSupportToken}`);
  assert.equal(otherAgentRead.status, 404);

  const offer = { type: "offer", sdp: "v=0\r\ns=-\r\n" };
  const offerResponse = await request.post(`/api/v1/customer-support/calls/${callId}/offer`)
    .set("Authorization", `Bearer ${customerToken}`)
    .send({ description: offer });
  assert.equal(offerResponse.status, 200, JSON.stringify(offerResponse.body));

  const queueResponse = await request.get("/api/v1/staff/support-calls/incoming")
    .set("Authorization", `Bearer ${supportToken}`);
  assert.equal(queueResponse.status, 200, JSON.stringify(queueResponse.body));
  assert.equal(queueResponse.body.data.some((call) => call._id === callId), true);

  const acceptResponse = await request.patch(`/api/v1/staff/support-calls/${callId}/accept`)
    .set("Authorization", `Bearer ${supportToken}`);
  assert.equal(acceptResponse.status, 200, JSON.stringify(acceptResponse.body));
  assert.equal(acceptResponse.body.data.status, "active");

  const answerResponse = await request.post(`/api/v1/staff/support-calls/${callId}/answer`)
    .set("Authorization", `Bearer ${supportToken}`)
    .send({ description: { type: "answer", sdp: "v=0\r\ns=-\r\n" } });
  assert.equal(answerResponse.status, 200, JSON.stringify(answerResponse.body));

  const candidate = { candidate: "candidate:1 1 UDP 2122252543 192.0.2.1 54400 typ host", sdpMid: "0", sdpMLineIndex: 0 };
  await request.post(`/api/v1/staff/support-calls/${callId}/ice-candidate`)
    .set("Authorization", `Bearer ${supportToken}`)
    .send({ candidate })
    .expect(200);
  const customerCallResponse = await request.get(`/api/v1/customer-support/calls/${callId}`)
    .set("Authorization", `Bearer ${customerToken}`);
  assert.equal(customerCallResponse.status, 200, JSON.stringify(customerCallResponse.body));
  assert.deepEqual(customerCallResponse.body.data.remoteCandidates, [candidate]);

  const endResponse = await request.patch(`/api/v1/staff/support-calls/${callId}/end`)
    .set("Authorization", `Bearer ${supportToken}`);
  assert.equal(endResponse.status, 200, JSON.stringify(endResponse.body));
  assert.equal(endResponse.body.data.status, "ended");
  const presence = await SupportAgentPresence.findOne({ agent: supportAgent._id });
  assert.equal(presence.activeCall, null);
});

test("busy fallback requires AI consent and creates a ticket from an AI call", async () => {
  await request.put("/api/v1/staff/support-calls/presence")
    .set("Authorization", `Bearer ${supportToken}`)
    .send({ isAvailable: false })
    .expect(200);
  delete process.env.GEMINI_API_KEY;

  const consentRequired = await request.post("/api/v1/customer-support/calls")
    .set("Authorization", `Bearer ${customerToken}`)
    .send({ aiProcessingConsent: false });
  assert.equal(consentRequired.status, 428, JSON.stringify(consentRequired.body));

  const unconfigured = await request.post("/api/v1/customer-support/calls")
    .set("Authorization", `Bearer ${customerToken}`)
    .send({ aiProcessingConsent: true });
  assert.equal(unconfigured.status, 503, JSON.stringify(unconfigured.body));

  process.env.GEMINI_API_KEY = "test-gemini-key";
  const createResponse = await request.post("/api/v1/customer-support/calls")
    .set("Authorization", `Bearer ${customerToken}`)
    .send({ aiProcessingConsent: true });
  assert.equal(createResponse.status, 201, JSON.stringify(createResponse.body));
  assert.equal(createResponse.body.data.mode, "ai");
  assert.equal(createResponse.body.data.status, "ai");

  const handoffResponse = await request.post(`/api/v1/customer-support/calls/${createResponse.body.data._id}/handoff`)
    .set("Authorization", `Bearer ${customerToken}`)
    .send({ entries: [
      { role: "customer", text: "এই ল্যাপটপে কি ৩২ জিবি RAM যোগ করা যাবে?" },
      { role: "assistant", text: "আমি নিশ্চিত তথ্য পাচ্ছি না, মানব সাপোর্টে পাঠাচ্ছি।" },
    ] });
  assert.equal(handoffResponse.status, 201, JSON.stringify(handoffResponse.body));
  assert.match(handoffResponse.body.data.subject, /এই ল্যাপটপে কি ৩২ জিবি RAM যোগ করা যাবে/);
  assert.equal(handoffResponse.body.data.customerNotes[0].note, "এই ল্যাপটপে কি ৩২ জিবি RAM যোগ করা যাবে?");
  const supportTicket = await SupportTicket.findById(handoffResponse.body.data._id);
  assert.match(supportTicket.description, /Customer: এই ল্যাপটপে কি ৩২ জিবি RAM যোগ করা যাবে\?/);
  assert.match(supportTicket.description, /AI: আমি নিশ্চিত তথ্য পাচ্ছি না/);
  const supportQueue = await request.get("/api/v1/support-tickets?limit=100")
    .set("Authorization", `Bearer ${supportToken}`);
  assert.equal(supportQueue.status, 200, JSON.stringify(supportQueue.body));
  assert.equal(supportQueue.body.data.items.some((ticket) => ticket._id === String(supportTicket._id)), true);

  const endedCall = await SupportCall.findById(createResponse.body.data._id);
  assert.equal(endedCall.status, "ended");
  assert.equal(endedCall.transcript.length, 2);
});

test("an unanswered human call switches to AI only when consent and provider are configured", async () => {
  process.env.GEMINI_API_KEY = "test-gemini-key";
  await request.put("/api/v1/staff/support-calls/presence")
    .set("Authorization", `Bearer ${supportToken}`)
    .send({ isAvailable: true })
    .expect(200);
  const createResponse = await request.post("/api/v1/customer-support/calls")
    .set("Authorization", `Bearer ${customerToken}`)
    .send({ aiProcessingConsent: true });
  assert.equal(createResponse.status, 201, JSON.stringify(createResponse.body));
  assert.equal(createResponse.body.data.mode, "human");
  const ringTimeoutMs = new Date(createResponse.body.data.ringExpiresAt).getTime() - Date.now();
  assert.ok(ringTimeoutMs >= 29_000 && ringTimeoutMs <= 30_500);

  await SupportCall.updateOne(
    { _id: createResponse.body.data._id },
    { $set: { ringExpiresAt: new Date(Date.now() - 1000) } }
  );
  const fallbackResponse = await request.get(`/api/v1/customer-support/calls/${createResponse.body.data._id}`)
    .set("Authorization", `Bearer ${customerToken}`);
  assert.equal(fallbackResponse.status, 200, JSON.stringify(fallbackResponse.body));
  assert.equal(fallbackResponse.body.data.mode, "ai");
  assert.equal(fallbackResponse.body.data.status, "ai");
  assert.equal(await SupportCall.findById(createResponse.body.data._id).then((call) => call.assignedTo), null);
});

test("support desk can initiate phone and WhatsApp customer contact", async () => {
  const ticket = await SupportTicket.findOne({ customer: customer._id }).sort({ createdAt: -1 });
  await SupportTicket.updateOne(
    { _id: ticket._id },
    { $set: { customerPhone: "+8801312537604" } }
  );

  const phoneResponse = await request.post(`/api/v1/support-tickets/${ticket._id}/contact`)
    .set("Authorization", `Bearer ${supportToken}`)
    .send({ channel: "phone" });
  assert.equal(phoneResponse.status, 200, JSON.stringify(phoneResponse.body));
  assert.equal(phoneResponse.body.data.phone, "+8801312537604");
  assert.equal(phoneResponse.body.data.contactUrl, "tel:+8801312537604");

  const whatsappResponse = await request.post(`/api/v1/support-tickets/${ticket._id}/contact`)
    .set("Authorization", `Bearer ${supportToken}`)
    .send({ channel: "whatsapp" });
  assert.equal(whatsappResponse.status, 200, JSON.stringify(whatsappResponse.body));
  assert.match(whatsappResponse.body.data.contactUrl, /^https:\/\/wa\.me\/8801312537604/);
  assert.equal(whatsappResponse.body.data.sent, false);

  const smsResponse = await request.post(`/api/v1/support-tickets/${ticket._id}/contact`)
    .set("Authorization", `Bearer ${supportToken}`)
    .send({ channel: "sms" });
  assert.equal(smsResponse.status, 503, JSON.stringify(smsResponse.body));
});

test("Gemini voice sessions and transcripts are scoped to the active customer's call", async () => {
  const call = await SupportCall.create({
    customer: customer._id,
    mode: "ai",
    status: "ai",
    aiProcessingConsentAt: new Date(),
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
  });
  delete process.env.GEMINI_API_KEY;

  const missingConfig = await request.post(`/api/v1/customer-support/calls/${call._id}/gemini-session`)
    .set("Authorization", `Bearer ${customerToken}`);
  assert.equal(missingConfig.status, 503, JSON.stringify(missingConfig.body));

  const otherCustomerSession = await request.post(`/api/v1/customer-support/calls/${call._id}/gemini-session`)
    .set("Authorization", `Bearer ${otherCustomerToken}`);
  assert.equal(otherCustomerSession.status, 404, JSON.stringify(otherCustomerSession.body));

  const transcriptResponse = await request.post(`/api/v1/customer-support/calls/${call._id}/transcript`)
    .set("Authorization", `Bearer ${customerToken}`)
    .send({ entries: [
      { role: "customer", text: "আমার অর্ডারের অবস্থা কী?" },
      { role: "assistant", text: "আপনার অর্ডারের তথ্য দেখে বলছি।" },
    ] });
  assert.equal(transcriptResponse.status, 200, JSON.stringify(transcriptResponse.body));
  assert.equal(transcriptResponse.body.data.saved, 2);
  const savedCall = await SupportCall.findById(call._id);
  assert.deepEqual(savedCall.transcript.map(({ role, language }) => ({ role, language })), [
    { role: "customer", language: "bn-BD" },
    { role: "assistant", language: "bn-BD" },
  ]);

  const invalidTranscript = await request.post(`/api/v1/customer-support/calls/${call._id}/transcript`)
    .set("Authorization", `Bearer ${customerToken}`)
    .send({ entries: [{ role: "system", text: "not a valid transcript role" }] });
  assert.equal(invalidTranscript.status, 400, JSON.stringify(invalidTranscript.body));

  const otherCustomerTranscript = await request.post(`/api/v1/customer-support/calls/${call._id}/transcript`)
    .set("Authorization", `Bearer ${otherCustomerToken}`)
    .send({ entries: [{ role: "customer", text: "private" }] });
  assert.equal(otherCustomerTranscript.status, 404, JSON.stringify(otherCustomerTranscript.body));
});
