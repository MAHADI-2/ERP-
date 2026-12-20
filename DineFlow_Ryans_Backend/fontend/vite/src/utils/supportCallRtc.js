import API from "../services/api";

const ICE_SERVERS = [{ urls: "stun:stun.l.google.com:19302" }];

export const createSupportPeerConnection = ({ callId, role, onRemoteStream, onError }) => {
  if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === "undefined") {
    throw new Error("এই ব্রাউজারে নিরাপদ অডিও কল সমর্থিত নয়।");
  }
  const peer = new RTCPeerConnection({ iceServers: ICE_SERVERS });
  const candidatePath = role === "agent"
    ? `/staff/support-calls/${callId}/ice-candidate`
    : `/customer-support/calls/${callId}/ice-candidate`;

  peer.ontrack = (event) => {
    const stream = event.streams?.[0];
    if (stream) onRemoteStream(stream);
  };
  peer.onicecandidate = (event) => {
    if (!event.candidate) return;
    API.post(candidatePath, { candidate: event.candidate.toJSON() })
      .catch((error) => onError(error.response?.data?.message || error.message || "কলের নেটওয়ার্ক সংযোগ পাঠানো যায়নি।"));
  };
  peer.onconnectionstatechange = () => {
    if (peer.connectionState === "failed") {
      onError("কলের নেটওয়ার্ক সংযোগ ব্যর্থ হয়েছে। আবার চেষ্টা করুন বা কাস্টমার সাপোর্টে বার্তা দিন।");
    }
  };
  return peer;
};

export const addRemoteIceCandidates = async (peer, candidates, seenCandidates) => {
  if (!peer.remoteDescription) return;
  for (const candidate of candidates || []) {
    const key = `${candidate.candidate}|${candidate.sdpMid}|${candidate.sdpMLineIndex}`;
    if (seenCandidates.has(key)) continue;
    await peer.addIceCandidate(candidate);
    seenCandidates.add(key);
  }
};

export const stopAudioStream = (stream) => {
  stream?.getTracks?.().forEach((track) => track.stop());
};
