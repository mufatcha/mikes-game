/**
 * Voice chat between friends in the same sea: each pair of players with their
 * microphones on gets a direct audio link (WebRTC) set up through the game
 * server, which only passes the setup messages along; the voices themselves
 * go player to player.
 *
 * Push to talk (hold the talk key) or an open mic. Everyone you're linked to
 * is heard, louder the closer they are in the game.
 */
import type { RtcSignal } from "@/shared/wrathwater";
import type { CrewLink } from "./net";

/** A public STUN server, so two players behind home routers can find each other. */
const ICE: RTCConfiguration = { iceServers: [{ urls: "stun:stun.l.google.com:19302" }] };

interface Peer {
  pc: RTCPeerConnection;
  audio: HTMLAudioElement;
  /** Set when their voice is coming through. */
  live: boolean;
  /** How loud they are right now (0..1), for the speaking light. */
  level: number;
  analyser: AnalyserNode | null;
}

export class VoiceChat {
  /** Your microphone is on (you've joined voice). */
  on = false;
  /** Open mic: talking without holding the key. */
  openMic = false;
  private talking = false;
  private mic: MediaStream | null = null;
  private peers = new Map<string, Peer>();
  private ctx: AudioContext | null = null;
  /** Something went wrong (no microphone, permission denied). */
  error: string | null = null;

  constructor(private link: CrewLink) {
    link.onRtc = (from, data) => void this.onSignal(from, data);
  }

  /** Turn your microphone on and connect to everyone else who has theirs on. */
  async start() {
    if (this.on) return true;
    try {
      this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch {
      this.error = "No microphone (or permission was refused), so voice chat is off.";
      return false;
    }
    this.error = null;
    this.on = true;
    this.applyTalking();
    for (const m of this.link.mates) if (m.id !== this.link.id) this.link.send({ t: "rtc", to: m.id, data: { kind: "ready" } });
    return true;
  }

  stop() {
    if (!this.on) return;
    for (const m of this.link.mates) if (m.id !== this.link.id) this.link.send({ t: "rtc", to: m.id, data: { kind: "bye" } });
    for (const id of [...this.peers.keys()]) this.drop(id);
    this.mic?.getTracks().forEach((t) => t.stop());
    this.mic = null;
    this.on = false;
  }

  /** Push to talk: the key's down (or up). */
  setTalking(on: boolean) {
    this.talking = on;
    this.applyTalking();
  }

  setOpenMic(on: boolean) {
    this.openMic = on;
    this.applyTalking();
  }

  /** Whether your voice is going out right now. */
  get transmitting() {
    return this.on && (this.openMic || this.talking);
  }

  private applyTalking() {
    for (const t of this.mic?.getAudioTracks() ?? []) t.enabled = this.transmitting;
  }

  /** Louder the closer they are: full volume within 300, fading to a quarter by 3000. */
  setDistance(id: string, d: number) {
    const p = this.peers.get(id);
    if (p) p.audio.volume = Math.max(0.25, Math.min(1, 1 - (d - 300) / 3600));
  }

  /** Who's talking right now (their voice is loud enough). */
  speaking(id: string) {
    const p = this.peers.get(id);
    if (!p?.analyser) return false;
    const buf = new Uint8Array(p.analyser.fftSize);
    p.analyser.getByteTimeDomainData(buf);
    let peak = 0;
    for (const v of buf) peak = Math.max(peak, Math.abs(v - 128));
    return peak > 10;
  }

  /** Someone left the sea: hang up on them. */
  forget(id: string) {
    this.drop(id);
  }

  close() {
    this.stop();
    this.link.onRtc = null;
    void this.ctx?.close();
  }

  // ---------------------------------------------------------------- connections

  private peer(id: string): Peer {
    let p = this.peers.get(id);
    if (p) return p;
    const pc = new RTCPeerConnection(ICE);
    const audio = new Audio();
    audio.autoplay = true;
    p = { pc, audio, live: false, level: 0, analyser: null };
    const peer = p;
    for (const t of this.mic?.getTracks() ?? []) pc.addTrack(t, this.mic!);
    pc.onicecandidate = (e) => {
      if (e.candidate) this.link.send({ t: "rtc", to: id, data: { kind: "ice", candidate: e.candidate.candidate, mid: e.candidate.sdpMid, line: e.candidate.sdpMLineIndex } });
    };
    pc.ontrack = (e) => {
      const stream = e.streams[0] ?? new MediaStream([e.track]);
      audio.srcObject = stream;
      void audio.play().catch(() => {});
      peer.live = true;
      try {
        this.ctx ??= new AudioContext();
        const a = this.ctx.createAnalyser();
        a.fftSize = 512;
        this.ctx.createMediaStreamSource(stream).connect(a);
        peer.analyser = a;
      } catch {
        // No level meter: voices still play.
      }
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed" || pc.connectionState === "closed") this.drop(id);
    };
    this.peers.set(id, p);
    return p;
  }

  private drop(id: string) {
    const p = this.peers.get(id);
    if (!p) return;
    p.pc.close();
    p.audio.srcObject = null;
    this.peers.delete(id);
  }

  private async onSignal(from: string, data: RtcSignal) {
    if (!this.on) return;
    try {
      switch (data.kind) {
        case "ready": {
          // Both mics on: the player with the smaller id makes the call (so only one side does).
          const have = this.peers.get(from);
          if (have && (have.pc.connectionState === "connected" || have.pc.connectionState === "connecting" || have.pc.connectionState === "new")) break;
          if (have) this.drop(from);
          if ((this.link.id ?? "") < from) {
            const p = this.peer(from);
            const offer = await p.pc.createOffer();
            await p.pc.setLocalDescription(offer);
            this.link.send({ t: "rtc", to: from, data: { kind: "offer", sdp: offer.sdp ?? "" } });
          } else this.link.send({ t: "rtc", to: from, data: { kind: "ready" } });
          break;
        }
        case "offer": {
          const p = this.peer(from);
          await p.pc.setRemoteDescription({ type: "offer", sdp: data.sdp });
          const answer = await p.pc.createAnswer();
          await p.pc.setLocalDescription(answer);
          this.link.send({ t: "rtc", to: from, data: { kind: "answer", sdp: answer.sdp ?? "" } });
          break;
        }
        case "answer":
          await this.peers.get(from)?.pc.setRemoteDescription({ type: "answer", sdp: data.sdp });
          break;
        case "ice":
          await this.peers.get(from)?.pc.addIceCandidate({ candidate: data.candidate, sdpMid: data.mid, sdpMLineIndex: data.line });
          break;
        case "bye":
          this.drop(from);
          break;
      }
    } catch {
      // A failed handshake: that one link just doesn't happen.
    }
  }
}
