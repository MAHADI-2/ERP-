import { useEffect, useRef, useState } from "react";
import { Mic, PhoneOff, RefreshCw } from "lucide-react";
import API from "../services/api";
import { addRemoteIceCandidates, createSupportPeerConnection, stopAudioStream } from "../utils/supportCallRtc";

const errorMessage = (error) => error.response?.data?.message || error.message || "কল সংযোগ করা যায়নি।";

export default function StaffVoiceCall({ callId, onEnded }) {
  const [status, setStatus] = useState("কাস্টমারের সাথে সংযোগ হচ্ছে…");
  const [error, setError] = useState("");
  const peerRef = useRef(null);
  const localStreamRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const seenCandidatesRef = useRef(new Set());
  const pollTimerRef = useRef(null);
  const stoppedRef = useRef(false);

  useEffect(() => {
    let active = true;
    stoppedRef.current = false;
    const remoteAudioElement = remoteAudioRef.current;
    const connect = async () => {
      try {
        let currentCall;
        for (let attempt = 0; attempt < 20 && active && !currentCall?.offer; attempt += 1) {
          const response = await API.get(`/staff/support-calls/${callId}`);
          currentCall = response.data?.data;
          if (!currentCall?.offer) await new Promise((resolve) => window.setTimeout(resolve, 750));
        }
        if (!active) return;
        if (!currentCall?.offer) throw new Error("কাস্টমারের অডিও অফার পাওয়া যায়নি।");

        const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        if (!active) {
          stopAudioStream(stream);
          return;
        }
        localStreamRef.current = stream;
        const peer = createSupportPeerConnection({
          callId,
          role: "agent",
          onRemoteStream: (remoteStream) => {
            if (active && remoteAudioElement) remoteAudioElement.srcObject = remoteStream;
          },
          onError: setError,
        });
        peerRef.current = peer;
        stream.getAudioTracks().forEach((track) => peer.addTrack(track, stream));
        await peer.setRemoteDescription(currentCall.offer);
        await addRemoteIceCandidates(peer, currentCall.remoteCandidates, seenCandidatesRef.current);
        const answer = await peer.createAnswer();
        await peer.setLocalDescription(answer);
        await API.post(`/staff/support-calls/${callId}/answer`, { description: peer.localDescription });
        setStatus("কাস্টমারের সাথে কথা বলুন");

        const poll = async () => {
          try {
            const response = await API.get(`/staff/support-calls/${callId}`);
            const latest = response.data?.data;
            if (latest.status === "ended" || latest.status === "missed") {
              stoppedRef.current = true;
              setStatus("কলটি শেষ হয়েছে");
              onEnded();
              return;
            }
            await addRemoteIceCandidates(peer, latest.remoteCandidates, seenCandidatesRef.current);
            if (active && !stoppedRef.current) pollTimerRef.current = window.setTimeout(poll, 1000);
          } catch (requestError) {
            setError(errorMessage(requestError));
            if (active && !stoppedRef.current) pollTimerRef.current = window.setTimeout(poll, 2500);
          }
        };
        pollTimerRef.current = window.setTimeout(poll, 1000);
      } catch (requestError) {
        if (active) setError(errorMessage(requestError));
      }
    };
    connect();
    return () => {
      active = false;
      stoppedRef.current = true;
      if (pollTimerRef.current) window.clearTimeout(pollTimerRef.current);
      peerRef.current?.close();
      peerRef.current = null;
      stopAudioStream(localStreamRef.current);
      localStreamRef.current = null;
      if (remoteAudioElement) remoteAudioElement.srcObject = null;
    };
  }, [callId, onEnded]);

  const endCall = async () => {
    try {
      await API.patch(`/staff/support-calls/${callId}/end`);
      onEnded();
    } catch (requestError) {
      setError(errorMessage(requestError));
    }
  };

  return (
    <section className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold text-emerald-950">লাইভ কাস্টমার কল</h3>
          <p className="mt-1 flex items-center gap-1 text-xs text-emerald-800"><Mic className="h-3 w-3" />{status}</p>
        </div>
        <button type="button" onClick={endCall} className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700"><PhoneOff className="h-3.5 w-3.5" />কল শেষ</button>
      </div>
      <audio ref={remoteAudioRef} autoPlay controls className="mt-3 w-full" />
      {error && <p role="alert" className="mt-3 rounded-lg bg-rose-50 p-2 text-xs text-rose-700">{error}</p>}
      {!error && status.includes("সংযোগ") && <RefreshCw className="mt-2 h-4 w-4 animate-spin text-emerald-700" />}
      <p className="mt-3 text-[11px] text-slate-600">এই কলে অডিও AI provider-এ পাঠানো হয় না। কাস্টমার AI fallback-এ সম্মতি দিলে এবং কোনো কর্মী না ধরলে আলাদা করে Google speech service ব্যবহৃত হবে।</p>
    </section>
  );
}
