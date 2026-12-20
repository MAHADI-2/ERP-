import { useEffect, useRef, useState } from "react";
import { Headphones, Mic, MicOff, PhoneOff, UserRound } from "lucide-react";
import API from "../services/api";
import { addRemoteIceCandidates, createSupportPeerConnection, stopAudioStream } from "../utils/supportCallRtc";

const errorMessage = (error, fallback) => {
  if (error.response?.status === 429) {
    return "অনুরোধের সংখ্যা বেশি হয়েছে। এক মিনিট অপেক্ষা করে আবার চেষ্টা করুন।";
  }
  return error.response?.data?.message || error.message || fallback;
};

const isAllowedStoreRoute = (route) => {
  if (typeof route !== "string" || !route.startsWith("/") || route.startsWith("//")) return false;
  const url = new URL(route, window.location.origin);
  if (url.origin !== window.location.origin) return false;
  const pathname = url.pathname;
  if (pathname === "/" && (url.search === "" || url.searchParams.has("search"))) return true;
  if (["/cart", "/wishlist", "/orders", "/profile", "/brands", "/categories", "/all-categories", "/top-categories"].includes(pathname)) return true;
  return [
    /^\/category\/[^/?#]+$/,
    /^\/product\/[^/?#]+$/,
    /^\/related-products\/[^/?#]+$/,
    /^\/brand\/[^/?#]+$/,
    /^\/top-categories\/[^/?#]+$/,
    /^\/system-builder\/[^/?#]+$/,
  ].some((pattern) => pattern.test(pathname));
};

const navigateStoreRoute = (route) => {
  if (!isAllowedStoreRoute(route)) return false;
  window.history.pushState({}, "", route);
  window.dispatchEvent(new PopStateEvent("popstate", { state: window.history.state }));
  return true;
};

const OUTPUT_SAMPLE_RATE = 24000;
const INPUT_SAMPLE_RATE = 16000;

const resample = (input, inputRate, outputRate) => {
  if (inputRate === outputRate) return input;
  const outputLength = Math.floor(input.length * outputRate / inputRate);
  const output = new Float32Array(outputLength);
  const ratio = inputRate / outputRate;
  for (let index = 0; index < outputLength; index += 1) {
    const position = index * ratio;
    const left = Math.floor(position);
    const right = Math.min(left + 1, input.length - 1);
    const fraction = position - left;
    output[index] = input[left] * (1 - fraction) + input[right] * fraction;
  }
  return output;
};

const encodePcm16 = (samples) => {
  const bytes = new Uint8Array(samples.length * 2);
  const view = new DataView(bytes.buffer);
  for (let index = 0; index < samples.length; index += 1) {
    const sample = Math.max(-1, Math.min(1, samples[index]));
    view.setInt16(index * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
  }
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
};

const decodePcm16 = (encoded) => {
  const binary = atob(encoded);
  const samples = new Float32Array(Math.floor(binary.length / 2));
  for (let index = 0; index < samples.length; index += 1) {
    const value = (binary.charCodeAt(index * 2) & 0xff) | (binary.charCodeAt(index * 2 + 1) << 8);
    samples[index] = (value & 0x8000 ? value - 0x10000 : value) / 0x8000;
  }
  return samples;
};

export default function CustomerVoiceCall({ onClose, onTicketCreated }) {
  const [call, setCall] = useState(null);
  const [aiFallbackPrompt, setAiFallbackPrompt] = useState(false);
  const [starting, setStarting] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [aiConnected, setAiConnected] = useState(false);
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [remoteStream, setRemoteStream] = useState(null);
  const [handoffTicketNumber, setHandoffTicketNumber] = useState("");
  const audioTimerRef = useRef(null);
  const peerRef = useRef(null);
  const localCallStreamRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const seenCandidatesRef = useRef(new Set());
  const liveSessionRef = useRef(null);
  const liveTokenDataRef = useRef(null);
  const resumptionHandleRef = useRef(null);
  const reconnectAttemptsRef = useRef(0);
  const reconnectTimerRef = useRef(null);
  const micStreamRef = useRef(null);
  const inputContextRef = useRef(null);
  const inputSourceRef = useRef(null);
  const inputProcessorRef = useRef(null);
  const outputContextRef = useRef(null);
  const playbackSourcesRef = useRef(new Set());
  const playbackTimeRef = useRef(0);
  const transcriptRef = useRef({ customer: "", assistant: "" });
  const transcriptWriteRef = useRef(Promise.resolve());
  const handoffInFlightRef = useRef(false);
  const manualCloseRef = useRef(false);
  const mutedRef = useRef(false);

  useEffect(() => {
    if (remoteAudioRef.current && remoteStream) remoteAudioRef.current.srcObject = remoteStream;
  }, [remoteStream]);

  const stopGeminiMedia = () => {
    if (inputProcessorRef.current) {
      inputProcessorRef.current.onaudioprocess = null;
      inputProcessorRef.current.disconnect();
      inputProcessorRef.current = null;
    }
    inputSourceRef.current?.disconnect();
    inputSourceRef.current = null;
    stopAudioStream(micStreamRef.current);
    micStreamRef.current = null;
    const inputContext = inputContextRef.current;
    inputContextRef.current = null;
    if (inputContext && inputContext.state !== "closed") void inputContext.close();
    for (const source of playbackSourcesRef.current) source.stop();
    playbackSourcesRef.current.clear();
    const outputContext = outputContextRef.current;
    outputContextRef.current = null;
    if (outputContext && outputContext.state !== "closed") void outputContext.close();
  };

  const closeGeminiConnection = () => {
    manualCloseRef.current = true;
    if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
    reconnectTimerRef.current = null;
    liveSessionRef.current?.close();
    liveSessionRef.current = null;
    stopGeminiMedia();
    setAiConnected(false);
  };

  const closeHumanConnection = () => {
    peerRef.current?.close();
    peerRef.current = null;
    stopAudioStream(localCallStreamRef.current);
    localCallStreamRef.current = null;
    setRemoteStream(null);
    seenCandidatesRef.current.clear();
    if (remoteAudioRef.current) remoteAudioRef.current.srcObject = null;
  };

  const transcriptEntries = (pending) => ["customer", "assistant"].flatMap((role) => {
    const text = pending[role].trim().slice(0, 2000);
    return text ? [{
      role,
      text,
      language: /[\u0980-\u09FF]/.test(text) ? "bn-BD" : "en-US",
    }] : [];
  });

  const flushTranscript = (callId) => {
    const pending = transcriptRef.current;
    transcriptRef.current = { customer: "", assistant: "" };
    const entries = transcriptEntries(pending);
    if (!entries.length) return transcriptWriteRef.current;
    const write = transcriptWriteRef.current.then(() =>
      API.post(`/customer-support/calls/${callId}/transcript`, { entries })
    );
    transcriptWriteRef.current = write.catch((requestError) => {
      const current = transcriptRef.current;
      transcriptRef.current = {
        customer: `${pending.customer}${current.customer}`,
        assistant: `${pending.assistant}${current.assistant}`,
      };
      setError(errorMessage(requestError, "কথোপকথনের transcript সংরক্ষণ করা যায়নি।"));
    });
    return transcriptWriteRef.current;
  };

  const queueAudio = (encoded) => {
    if (!encoded) return;
    if (!outputContextRef.current || outputContextRef.current.state === "closed") {
      outputContextRef.current = new AudioContext({ sampleRate: OUTPUT_SAMPLE_RATE });
    }
    const context = outputContextRef.current;
    const samples = decodePcm16(encoded);
    if (!samples.length) return;
    const buffer = context.createBuffer(1, samples.length, OUTPUT_SAMPLE_RATE);
    buffer.copyToChannel(samples, 0);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    const startAt = Math.max(context.currentTime, playbackTimeRef.current);
    source.start(startAt);
    playbackTimeRef.current = startAt + buffer.duration;
    playbackSourcesRef.current.add(source);
    source.onended = () => playbackSourcesRef.current.delete(source);
  };

  const runErpQuestion = async (session, functionCall, callId) => {
    if (functionCall.name === "request_human_support") {
      const ticket = await requestHumanFollowUp(callId);
      if (!ticket) {
        session.sendToolResponse({
          functionResponses: [{
            id: functionCall.id,
            name: functionCall.name,
            response: { success: false, message: "The support request could not be submitted. Tell the customer to use the support-message button." },
          }],
        });
      }
      return;
    }

    if (functionCall.name === "navigate_store") {
      const route = typeof functionCall.args?.route === "string" ? functionCall.args.route.trim() : "";
      const navigated = navigateStoreRoute(route);
      if (navigated) {
        await new Promise((resolve) => window.setTimeout(resolve, 700));
      }
      const pageSummary = navigated
        ? (document.querySelector("main")?.innerText || "").replace(/\s+/g, " ").trim().slice(0, 2500)
        : "";
      session.sendToolResponse({
        functionResponses: [{
          id: functionCall.id,
          name: functionCall.name,
          response: navigated
            ? { success: true, route, message: "The storefront page was opened.", pageSummary }
            : { success: false, error: "The requested route is not allowed." },
        }],
      });
      return;
    }

    const question = typeof functionCall.args?.question === "string" ? functionCall.args.question.trim() : "";
    let response;
    if (functionCall.name !== "query_customer_erp" || !question || question.length > 500) {
      response = { error: "Unsupported or invalid read-only ERP lookup." };
    } else {
      try {
        const result = await API.post("/customer-assistant/chat", { message: question });
        response = { result: result.data?.data || {} };
      } catch (requestError) {
        setError(errorMessage(requestError, "ERP তথ্য যাচাই করা যায়নি।"));
        response = { error: "Verified store information could not be retrieved. Tell the customer and offer human support." };
      }
    }
    session.sendToolResponse({
      functionResponses: [{
        id: functionCall.id,
        name: functionCall.name,
        response,
      }],
    });
  };

  const openLiveSession = async (callId, tokenData, resumeHandle = null) => {
    const { GoogleGenAI } = await import("@google/genai/web");
    const ai = new GoogleGenAI({
      apiKey: tokenData.token,
      httpOptions: { apiVersion: "v1beta" },
    });
    let connectedSession;
    connectedSession = await ai.live.connect({
      model: tokenData.model,
      config: resumeHandle
        ? { ...tokenData.config, sessionResumption: { handle: resumeHandle } }
        : tokenData.config,
      callbacks: {
        onopen: () => {
          setAiConnected(true);
          setStatus("AI সহকারী শুনছে · বাংলা/English");
          setError("");
        },
        onmessage: (message) => {
          if (message.sessionResumptionUpdate?.resumable && message.sessionResumptionUpdate.newHandle) {
            resumptionHandleRef.current = message.sessionResumptionUpdate.newHandle;
          }
          const serverContent = message.serverContent;
          if (serverContent?.interrupted) {
            for (const source of playbackSourcesRef.current) source.stop();
            playbackSourcesRef.current.clear();
            playbackTimeRef.current = 0;
          }
          if (serverContent?.inputTranscription?.text) {
            transcriptRef.current.customer += serverContent.inputTranscription.text;
          }
          if (serverContent?.outputTranscription?.text) {
            transcriptRef.current.assistant += serverContent.outputTranscription.text;
          }
          for (const part of serverContent?.modelTurn?.parts || []) {
            if (part.inlineData?.data) queueAudio(part.inlineData.data);
          }
          for (const functionCall of message.toolCall?.functionCalls || []) {
            void runErpQuestion(liveSessionRef.current || connectedSession, functionCall, callId);
          }
          if (serverContent?.turnComplete) void flushTranscript(callId);
        },
        onerror: (event) => {
          setError(event.message || "AI ভয়েস সংযোগে সমস্যা হয়েছে।");
        },
        onclose: () => {
          if (liveSessionRef.current === connectedSession) liveSessionRef.current = null;
          if (manualCloseRef.current) return;
          setAiConnected(false);
          if (resumptionHandleRef.current && reconnectAttemptsRef.current < 1) {
            reconnectAttemptsRef.current += 1;
            setStatus("নিরাপদ সংযোগ পুনরায় তৈরি হচ্ছে…");
            reconnectTimerRef.current = window.setTimeout(async () => {
              try {
                await openLiveSession(callId, tokenData, resumptionHandleRef.current);
              } catch (requestError) {
                setError(errorMessage(requestError, "AI সংযোগ পুনরায় তৈরি করা যায়নি। আবার সংযোগ দিন।"));
                setStatus("AI সংযোগ বিচ্ছিন্ন");
              }
            }, 1200);
          } else {
            setStatus("AI সংযোগ বিচ্ছিন্ন · আবার সংযোগ দিন");
          }
        },
      },
    });
    liveSessionRef.current = connectedSession;
    return connectedSession;
  };

  const startMicrophone = async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    micStreamRef.current = stream;
    const context = new AudioContext({ sampleRate: INPUT_SAMPLE_RATE });
    inputContextRef.current = context;
    await context.resume();
    const source = context.createMediaStreamSource(stream);
    inputSourceRef.current = source;
    const processor = context.createScriptProcessor(4096, 1, 1);
    inputProcessorRef.current = processor;
    processor.onaudioprocess = (event) => {
      const output = event.outputBuffer.getChannelData(0);
      output.fill(0);
      if (mutedRef.current || !liveSessionRef.current) return;
      const samples = resample(event.inputBuffer.getChannelData(0), event.inputBuffer.sampleRate, INPUT_SAMPLE_RATE);
      liveSessionRef.current.sendRealtimeInput({
        audio: { data: encodePcm16(samples), mimeType: "audio/pcm;rate=16000" },
      });
    };
    source.connect(processor);
    processor.connect(context.destination);
  };

  const connectGemini = async (callId, opening = true) => {
    setError("");
    setStatus("AI সাপোর্ট সহকারীর সাথে সংযোগ হচ্ছে…");
    manualCloseRef.current = false;
    reconnectAttemptsRef.current = 0;
    resumptionHandleRef.current = null;
    try {
      const response = await API.post(`/customer-support/calls/${callId}/gemini-session`);
      const tokenData = response.data?.data;
      if (!tokenData?.token || !tokenData.model || !tokenData.config) {
        throw new Error("AI সাপোর্ট সেশনের তথ্য পাওয়া যায়নি।");
      }
      liveTokenDataRef.current = tokenData;
      const session = await openLiveSession(callId, tokenData);
      if (!micStreamRef.current) await startMicrophone();
      if (opening) {
        session.sendClientContent({
          turns: [{ role: "user", parts: [{ text: tokenData.openingPrompt }] }],
          turnComplete: true,
        });
      }
      setMuted(false);
      mutedRef.current = false;
      micStreamRef.current?.getAudioTracks().forEach((track) => {
        track.enabled = true;
      });
    } catch (requestError) {
      closeGeminiConnection();
      throw requestError;
    }
  };

  const connectToHuman = async (createdCall) => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    localCallStreamRef.current = stream;
    const peer = createSupportPeerConnection({
      callId: createdCall._id,
      role: "customer",
      onRemoteStream: setRemoteStream,
      onError: setError,
    });
    peerRef.current = peer;
    stream.getAudioTracks().forEach((track) => peer.addTrack(track, stream));
    const offer = await peer.createOffer();
    await peer.setLocalDescription(offer);
    await API.post(`/customer-support/calls/${createdCall._id}/offer`, { description: peer.localDescription });
  };

  const finishCall = async (callId = call?._id) => {
    if (audioTimerRef.current) window.clearInterval(audioTimerRef.current);
    closeGeminiConnection();
    closeHumanConnection();
    if (callId) {
      try {
        await API.patch(`/customer-support/calls/${callId}/end`);
      } catch {
        setError("কল শেষ করার অনুরোধ পাঠানো যায়নি; সংযোগ বন্ধ করলেও সার্ভার timeout-এ কলটি শেষ করবে।");
      }
    }
    onClose();
  };

  const startCall = async (consentedToAi = false) => {
    if (starting) return;
    setStarting(true);
    setError("");
    setAiFallbackPrompt(false);
    let createdCallId;
    try {
      const response = await API.post("/customer-support/calls", { aiProcessingConsent: consentedToAi === true });
      const createdCall = response.data?.data;
      if (!createdCall?._id) throw new Error("কল শুরু করার তথ্য পাওয়া যায়নি।");
      createdCallId = createdCall._id;
      setCall(createdCall);
      if (createdCall.mode === "ai") {
        await connectGemini(createdCall._id);
      } else {
        setStatus("দুঃখিত, মানব সাপোর্টে সংযোগের চেষ্টা করা হচ্ছে। অনুগ্রহ করে ৩০ সেকেন্ড অপেক্ষা করুন…");
        await connectToHuman(createdCall);
        const timer = window.setInterval(async () => {
          try {
            const callResponse = await API.get(`/customer-support/calls/${createdCall._id}`);
            const currentCall = callResponse.data?.data;
            setCall(currentCall);
            if (currentCall.status === "active") {
              setStatus("কর্মীর সাথে কথা বলুন");
              if (currentCall.answer && peerRef.current && !peerRef.current.remoteDescription) {
                await peerRef.current.setRemoteDescription(currentCall.answer);
              }
              if (peerRef.current) {
                await addRemoteIceCandidates(peerRef.current, currentCall.remoteCandidates, seenCandidatesRef.current);
              }
            } else if (currentCall.status === "ai") {
              window.clearInterval(timer);
              closeHumanConnection();
              await connectGemini(createdCall._id);
            } else if (["missed", "ended"].includes(currentCall.status)) {
              window.clearInterval(timer);
              closeHumanConnection();
              if (currentCall.status === "missed" && !consentedToAi) {
                setCall(null);
                setAiFallbackPrompt(true);
                setStatus("এই মুহূর্তে কর্মী কল ধরতে পারছেন না।");
                return;
              }
              setStatus("কলটি শেষ হয়েছে");
            }
          } catch (requestError) {
            window.clearInterval(timer);
            setError(errorMessage(requestError, "কলের অবস্থা দেখা যায়নি।"));
          }
        }, 1200);
        audioTimerRef.current = timer;
      }
    } catch (requestError) {
      closeGeminiConnection();
      closeHumanConnection();
      if (!createdCallId && requestError.response?.status === 428 && !consentedToAi) {
        setAiFallbackPrompt(true);
        setStatus("এই মুহূর্তে কোনো সাপোর্ট কর্মী available নেই।");
        return;
      }
      if (createdCallId) {
        try {
          await API.patch(`/customer-support/calls/${createdCallId}/end`);
        } catch {
          setError("কলের সংযোগ তৈরি করা যায়নি এবং সার্ভারকে কল শেষ করার অনুরোধও ব্যর্থ হয়েছে।");
        }
      }
      setError(errorMessage(requestError, "কল শুরু করা যায়নি।"));
    } finally {
      setStarting(false);
    }
  };

  const toggleMicrophone = () => {
    const nextMuted = !mutedRef.current;
    mutedRef.current = nextMuted;
    setMuted(nextMuted);
    micStreamRef.current?.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
    if (nextMuted) liveSessionRef.current?.sendRealtimeInput({ audioStreamEnd: true });
  };

  const requestHumanFollowUp = async (callId = call?._id) => {
    if (!callId || handoffInFlightRef.current) return null;
    handoffInFlightRef.current = true;
    setProcessing(true);
    setError("");
    const wasMuted = mutedRef.current;
    mutedRef.current = true;
    setMuted(true);
    micStreamRef.current?.getAudioTracks().forEach((track) => {
      track.enabled = false;
    });
    try {
      await transcriptWriteRef.current;
      const entries = transcriptEntries(transcriptRef.current);
      const response = await API.post(`/customer-support/calls/${callId}/handoff`, { entries });
      const ticket = response.data?.data;
      transcriptRef.current = { customer: "", assistant: "" };
      closeGeminiConnection();
      onTicketCreated?.(ticket);
      setHandoffTicketNumber(ticket?.ticketNumber || "");
      setCall((current) => current?._id === callId ? { ...current, status: "ended" } : current);
      setStatus(`মানব সহায়তার অনুরোধ পাঠানো হয়েছে · ${ticket?.ticketNumber || "টিকিট তৈরি হয়েছে"}`);
      return ticket;
    } catch (requestError) {
      setError(errorMessage(requestError, "মানব সহায়তার অনুরোধ পাঠানো যায়নি।"));
      mutedRef.current = wasMuted;
      setMuted(wasMuted);
      micStreamRef.current?.getAudioTracks().forEach((track) => {
        track.enabled = !wasMuted;
      });
      return null;
    } finally {
      setProcessing(false);
      handoffInFlightRef.current = false;
    }
  };

  useEffect(() => () => {
    if (audioTimerRef.current) window.clearInterval(audioTimerRef.current);
    closeGeminiConnection();
    closeHumanConnection();
  }, []);

  const reconnectGemini = async () => {
    if (!call?._id || starting) return;
    setStarting(true);
    try {
      await connectGemini(call._id, false);
    } catch (requestError) {
      setError(errorMessage(requestError, "AI সাপোর্টে আবার সংযোগ করা যায়নি।"));
    } finally {
      setStarting(false);
    }
  };

  return (
    <section className="pointer-events-none fixed bottom-4 right-4 z-[70] flex items-end justify-end" role="dialog" aria-modal="false" aria-label="ওয়েব কাস্টমার সাপোর্ট কল">
      <div className="pointer-events-auto flex max-h-[78vh] w-[min(26rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-emerald-100 bg-white shadow-2xl">
        <header className="flex items-center justify-between bg-emerald-800 px-4 py-3 text-white">
          <div className="flex items-center gap-2">
            <Headphones className="h-5 w-5" />
            <div>
              <h2 className="font-semibold">কাস্টমার সাপোর্ট কল</h2>
              <p className="text-xs text-emerald-100">{status || "কর্মী বা AI সহকারীর সাথে কথা বলুন"}</p>
            </div>
          </div>
          <button type="button" onClick={() => finishCall()} aria-label="কল উইন্ডো বন্ধ করুন" className="rounded-full px-2 py-1 text-sm hover:bg-emerald-700">বন্ধ</button>
        </header>

        {!call && aiFallbackPrompt ? (
          <div className="space-y-4 p-5">
            <p className="text-sm leading-6 text-slate-700">এই মুহূর্তে আমাদের মানব সাপোর্ট টিম অন্য গ্রাহকদের সহায়তায় ব্যস্ত। চাইলে আমি নামিতা, ECOM-এর AI সাপোর্ট সহকারী, আপনাকে সাহায্য করতে পারি।</p>
            <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm leading-6 text-slate-700">AI-তে চালিয়ে গেলে সহায়তার জন্য আপনার কথোপকথনের অডিও ও transcript সংরক্ষিত হবে। AI অর্ডার, payment, cancellation বা refund করতে পারবে না।</p>
            <button type="button" onClick={() => startCall(true)} disabled={starting} className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">
              <UserRound className="h-4 w-4" />{starting ? "AI সহায়তা শুরু হচ্ছে…" : "AI সহায়তা চালু করুন"}
            </button>
            <button type="button" onClick={onClose} className="w-full rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">না, এখন নয়</button>
          </div>
        ) : !call ? (
          <div className="space-y-4 p-5">
            <p className="text-sm leading-6 text-slate-700">প্রথমে অনলাইনে থাকা সাপোর্ট কর্মী কল ধরবেন। কর্মী না পেলে AI সহায়তা চালুর আগে আপনার অনুমতি চাওয়া হবে।</p>
            <button type="button" onClick={() => startCall(false)} disabled={starting} className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">
              <UserRound className="h-4 w-4" />{starting ? "কল শুরু হচ্ছে…" : "কাস্টমার সাপোর্টে কল করুন"}
            </button>
          </div>
        ) : call.mode === "human" && call.status !== "ai" ? (
          <div className="space-y-4 p-5">
            <p className="text-center text-sm text-slate-700">{status}</p>
            {call.status === "active" && <audio ref={remoteAudioRef} autoPlay controls className="w-full" />}
            {call.status === "missed" && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">কর্মী কল ধরতে পারেননি। আপনি Customer Support Desk-এ বার্তা পাঠাতে পারেন।</p>}
          </div>
        ) : (
          <>
            <div className="px-4 pt-5 text-center">
              <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
                <Headphones className="h-8 w-8" />
              </div>
              <p className="text-sm font-semibold text-slate-800">AI voice support চালু আছে</p>
              <p className="mt-1 text-xs text-slate-500">কথোপকথনটি নিরাপত্তার জন্য কাস্টমার স্ক্রিনে প্রদর্শন করা হচ্ছে না।</p>
            </div>
            <p className="px-4 text-xs text-slate-500">{status}</p>
            {call.status === "ai" ? <div className="flex flex-wrap gap-2 border-t border-slate-100 p-3">
              {aiConnected ? (
                <button type="button" onClick={toggleMicrophone} className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white ${muted ? "bg-amber-600" : "bg-emerald-700"}`}>
                  {muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}{muted ? "মাইক চালু করুন" : "মাইক বন্ধ করুন"}
                </button>
              ) : (
                <button type="button" onClick={reconnectGemini} disabled={starting} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{starting ? "সংযোগ হচ্ছে…" : "AI-তে আবার সংযোগ দিন"}</button>
              )}
              <button type="button" onClick={() => requestHumanFollowUp()} disabled={processing} className="rounded-lg border border-emerald-200 px-3 py-2 text-sm font-semibold text-emerald-800 disabled:opacity-50">{processing ? "অনুরোধ পাঠানো হচ্ছে…" : "মানব সাপোর্টে প্রশ্ন পাঠান"}</button>
            </div> : <p className="border-t border-slate-100 p-3 text-sm text-emerald-800">আপনার প্রশ্নটি মানব সাপোর্টে পাঠানো হয়েছে। তারা এই টিকিটে উত্তর দেবেন{handoffTicketNumber ? `: ${handoffTicketNumber}` : "।"}</p>}
          </>
        )}

        {error && <p role="alert" className="mx-4 mb-3 rounded-lg bg-rose-50 p-2 text-sm text-rose-700">{error}</p>}
        <footer className="flex justify-end border-t border-slate-100 p-3">
          <button type="button" onClick={() => finishCall()} className="inline-flex items-center gap-2 rounded-lg border border-rose-200 px-3 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-50"><PhoneOff className="h-4 w-4" />কল শেষ করুন</button>
        </footer>
      </div>
    </section>
  );
}
