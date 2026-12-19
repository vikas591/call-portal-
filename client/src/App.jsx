import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';

const SESSION_KEY = 'rollcall-profile';

function cleanRollNumber(value) {
  return value.trim().toUpperCase();
}

async function submitProfile(mode, form) {
  const response = await fetch(`/api/${mode}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: form.name,
      rollNumber: cleanRollNumber(form.rollNumber),
    }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Something went wrong.');
  return result.profile;
}

function AuthPage({ onLogin }) {
  const [mode, setMode] = useState('register');
  const [name, setName] = useState('');
  const [rollNumber, setRollNumber] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const profile = await submitProfile(mode, { name, rollNumber });
      onLogin(profile);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <div className="auth-visual">
        <div className="visual-orbit orbit-one" />
        <div className="visual-orbit orbit-two" />
        <div className="visual-orbit orbit-three" />
        <div className="visual-center">
          <div className="sound-bars"><i /><i /><i /><i /><i /></div>
          <span>ROLLCALL</span>
        </div>
        <p className="visual-caption">A little closer, wherever you are.</p>
        <div className="floating-note note-top"><span className="note-dot" /> Live campus calls</div>
        <div className="floating-note note-bottom"><span>◉</span> Just your roll number</div>
      </div>

      <section className="auth-panel">
        <div className="auth-content">
          <a className="brand" href="/" aria-label="Rollcall home">
            <span className="brand-mark"><i /><i /><i /></span>
            <span>rollcall<span className="brand-period">.</span></span>
          </a>
          <div className="auth-heading">
            <p className="eyebrow">YOUR CAMPUS, ON THE LINE</p>
            <h1>{mode === 'register' ? <>Say hello<span className="accent">.</span></> : <>Welcome<br />back<span className="accent">.</span></>}</h1>
            <p className="subheading">
              {mode === 'register'
                ? 'Create your profile and start a voice call with anyone on campus.'
                : 'Sign in with your roll number to reconnect.'}
            </p>
          </div>

          <div className="auth-tabs" role="tablist" aria-label="Account options">
            <button type="button" className={mode === 'register' ? 'selected' : ''} onClick={() => { setMode('register'); setError(''); }}>Create account</button>
            <button type="button" className={mode === 'login' ? 'selected' : ''} onClick={() => { setMode('login'); setError(''); }}>Log in</button>
          </div>

          <form className="auth-form" onSubmit={handleSubmit}>
            {mode === 'register' && (
              <label>
                <span>Your name</span>
                <input value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Alex Morgan" autoComplete="name" maxLength={60} required />
              </label>
            )}
            <label>
              <span>Roll number</span>
              <input value={rollNumber} onChange={(event) => setRollNumber(event.target.value)} placeholder="e.g. 24CS103" autoComplete="username" maxLength={32} required />
            </label>
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="primary-button auth-submit" type="submit" disabled={busy}>
              {busy ? 'One moment…' : mode === 'register' ? 'Create my account' : 'Continue with roll number'}
              {!busy && <span aria-hidden="true">↗</span>}
            </button>
          </form>

          <p className="auth-legal">By continuing, you agree to use Rollcall respectfully and only contact people you know.</p>
          <div className="auth-footer"><span className="secure-dot" /> Built for real-time voice, made for campus.</div>
        </div>
      </section>
    </main>
  );
}

function Avatar({ name, size = 'normal', online = false }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
  return (
    <span className={`avatar avatar-${size}`}>
      {initials || '?'}
      {online && <i className="avatar-presence" />}
    </span>
  );
}

function CallIcon({ name }) {
  if (name === 'microphone') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="9" y="2" width="6" height="12" rx="3" />
        <path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-3 0h6" />
      </svg>
    );
  }
  if (name === 'speaker') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M3 9v6h4l5 4V5L7 9H3Zm13-1a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7.2 3.5 10 7.3 8.3 9.4a14.8 14.8 0 0 0 6.3 6.3l2.1-1.7 3.8 2.8-.9 3.5a2 2 0 0 1-2.2 1.5A18.8 18.8 0 0 1 2.2 6.3a2 2 0 0 1 1.5-2.2l3.5-.6Z" />
    </svg>
  );
}

function CallCard({ call, incoming, onAccept, onDecline, onHangup, onEnableAudio, audioPlaybackBlocked, callStatus, callStartedAt, error, localAudioRef, remoteAudioRef, muted, speakerOn, onToggleMute, onToggleSpeaker }) {
  const peer = incoming?.caller || call?.peer;
  const status = incoming ? 'Incoming call' : callStatus;
  const connected = status === 'Connected · live audio';
  const timerActive = connected || status === 'Reconnecting…';
  const [callSeconds, setCallSeconds] = useState(0);

  useEffect(() => {
    if (!timerActive) {
      setCallSeconds(0);
      return undefined;
    }
    const startedAt = callStartedAt ?? performance.now();
    const updateDuration = () => setCallSeconds(Math.floor((performance.now() - startedAt) / 1000));
    updateDuration();
    const intervalId = window.setInterval(updateDuration, 1000);
    document.addEventListener('visibilitychange', updateDuration);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', updateDuration);
    };
  }, [timerActive, callStartedAt]);

  if (!peer) return null;
  const durationLabel = `${String(Math.floor(callSeconds / 60)).padStart(2, '0')}:${String(callSeconds % 60).padStart(2, '0')}`;
  const callHeading = incoming
    ? 'INCOMING CALL'
    : connected ? 'LIVE AUDIO CALL' : status === 'Calling…' ? 'CALLING' : 'CONNECTING CALL';

  return (
    <div className="call-backdrop" role="presentation">
      <section className={`call-card ${incoming ? 'incoming-card' : ''}`} role="dialog" aria-modal="true" aria-label={incoming ? 'Incoming call' : 'Audio call'}>
        <div className="call-card-top">
          <span className={`call-status-dot ${incoming || !connected ? 'ringing' : ''}`} />
          <span>{callHeading}</span>
          <button type="button" className="icon-button close-call" onClick={incoming ? onDecline : onHangup} aria-label="Close call">×</button>
        </div>
        <div className={`call-avatar-wrap ${incoming ? 'is-ringing' : ''}`}>
          <div className="call-ripple ripple-one" />
          <div className="call-ripple ripple-two" />
          <Avatar name={peer.name} size="large" online={!incoming} />
        </div>
        <h2>{peer.name}</h2>
        <p className="call-roll">ROLL NO. <strong>{peer.rollNumber}</strong></p>
        <div className="call-status-label">{incoming ? 'is calling you' : connected ? durationLabel : status || 'Connecting…'}</div>
        {error && <p className="call-error" role="alert">{error}</p>}
        {!incoming && audioPlaybackBlocked && (
          <button type="button" className="enable-audio-button" onClick={onEnableAudio}>
            <CallIcon name="speaker" /> Tap to enable incoming audio
          </button>
        )}
        {!incoming && (
          <div className="audio-bars" aria-label={connected ? 'Audio call in progress' : 'Connecting audio call'}>
            {Array.from({ length: 19 }, (_, index) => <i key={index} style={{ '--bar-index': index }} />)}
          </div>
        )}
        {incoming ? (
          <div className="call-actions">
            <button type="button" className="round-action decline-action" onClick={onDecline} aria-label="Decline call"><CallIcon name="phone" /></button>
            <button type="button" className="round-action accept-action" onClick={onAccept} aria-label="Accept call"><CallIcon name="phone" /></button>
            <small>Decline</small><small>Answer</small>
          </div>
        ) : (
          <div className="call-controls">
            <button type="button" className={`control-button ${muted ? 'control-active' : ''}`} onClick={onToggleMute} aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}>
              {muted ? <span className="muted-icon">⊘</span> : <CallIcon name="microphone" />}{muted ? 'Unmute' : 'Mute'}
            </button>
            <button type="button" className="hangup-button" onClick={onHangup} aria-label="End call"><CallIcon name="phone" /></button>
            <button type="button" className={`control-button ${speakerOn ? 'control-active' : ''}`} onClick={onToggleSpeaker} aria-label={speakerOn ? 'Turn speaker off' : 'Turn speaker on'}>
              <CallIcon name="speaker" />{speakerOn ? 'Speaker on' : 'Speaker'}
            </button>
          </div>
        )}
        {!incoming && <p className="call-audio-tip">Echo reduction is enabled where supported. Headphones give the clearest sound.</p>}
        <audio ref={remoteAudioRef} autoPlay playsInline />
        <audio ref={localAudioRef} muted autoPlay playsInline />
      </section>
    </div>
  );
}

function App() {
  const [profile, setProfile] = useState(() => {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY)); } catch { return null; }
  });
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [search, setSearch] = useState('');
  const [lookup, setLookup] = useState(null);
  const [lookupError, setLookupError] = useState('');
  const [activeCall, setActiveCall] = useState(null);
  const [incomingCall, setIncomingCall] = useState(null);
  const [callStatus, setCallStatus] = useState('');
  const [callStartedAt, setCallStartedAt] = useState(null);
  const [callError, setCallError] = useState('');
  const [audioPlaybackBlocked, setAudioPlaybackBlocked] = useState(false);
  const [muted, setMuted] = useState(false);
  const [speakerOn, setSpeakerOn] = useState(false);
  const socketRef = useRef(null);
  const peerRef = useRef(null);
  const callToneRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const localAudioRef = useRef(null);
  const remoteStreamRef = useRef(null);
  const permittedOutputIdsRef = useRef(new Set());
  const speakerSwitchPendingRef = useRef(false);
  const activeCallRef = useRef(null);
  const incomingCallRef = useRef(null);
  const pendingIceRef = useRef([]);
  const acceptedCallRef = useRef(null);

  const updateProfile = useCallback((nextProfile) => {
    localStorage.setItem(SESSION_KEY, JSON.stringify(nextProfile));
    setProfile(nextProfile);
  }, []);

  const stopCallingTone = useCallback(() => {
    const tone = callToneRef.current;
    if (!tone) return;
    callToneRef.current = null;
    window.clearInterval(tone.intervalId);
    if (tone.context.state !== 'closed') {
      tone.context.close().catch((error) => console.warn('Could not close the call tone audio context:', error));
    }
  }, []);

  const startCallingTone = useCallback(() => {
    stopCallingTone();
    const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextConstructor) return;

    try {
      const context = new AudioContextConstructor();
      const tone = { context, intervalId: null };
      callToneRef.current = tone;

      const playRingBurst = () => {
        const startAt = context.currentTime;
        [440, 480].forEach((frequency) => {
          const oscillator = context.createOscillator();
          const gain = context.createGain();
          oscillator.frequency.setValueAtTime(frequency, startAt);
          gain.gain.setValueAtTime(0.0001, startAt);
          gain.gain.linearRampToValueAtTime(0.025, startAt + 0.08);
          gain.gain.setValueAtTime(0.025, startAt + 0.78);
          gain.gain.linearRampToValueAtTime(0.0001, startAt + 1.05);
          oscillator.connect(gain);
          gain.connect(context.destination);
          oscillator.onended = () => {
            oscillator.disconnect();
            gain.disconnect();
          };
          oscillator.start(startAt);
          oscillator.stop(startAt + 1.06);
        });
      };

      context.resume().then(() => {
        if (callToneRef.current !== tone) return;
        playRingBurst();
        tone.intervalId = window.setInterval(playRingBurst, 4000);
      }).catch((error) => {
        console.warn('Could not start the outgoing call tone:', error);
        if (callToneRef.current === tone) {
          setCallError('Your browser blocked the call tone. The call can still continue.');
          stopCallingTone();
        }
      });
    } catch (error) {
      console.warn('Could not create the outgoing call tone:', error);
    }
  }, [stopCallingTone]);

  const clearCallMedia = useCallback(() => {
    stopCallingTone();
    const peer = peerRef.current;
    if (peer) {
      peer.ontrack = null;
      peer.onicecandidate = null;
      peer.localStream?.getTracks().forEach((track) => track.stop());
      peer.close();
      peerRef.current = null;
    }
    if (localAudioRef.current) localAudioRef.current.srcObject = null;
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = null;
      if (typeof remoteAudioRef.current.setSinkId === 'function') {
        remoteAudioRef.current.setSinkId('default').catch((error) => {
          console.warn('Could not restore the default audio output:', error);
        });
      }
    }
    remoteStreamRef.current = null;
    pendingIceRef.current = [];
    acceptedCallRef.current = null;
    activeCallRef.current = null;
    incomingCallRef.current = null;
    setActiveCall(null);
    setIncomingCall(null);
    setCallStatus('');
    setCallStartedAt(null);
    setMuted(false);
    setSpeakerOn(false);
    setAudioPlaybackBlocked(false);
  }, [stopCallingTone]);

  const getMediaAndConnection = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Audio calling is not supported in this browser. Try a current browser over HTTPS.');
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: { ideal: true },
        noiseSuppression: { ideal: true },
        autoGainControl: { ideal: true },
        channelCount: { ideal: 1 },
      },
      video: false,
    });
    try {
      const peer = new RTCPeerConnection({
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          ...(import.meta.env.VITE_TURN_URL ? [{
            urls: import.meta.env.VITE_TURN_URL,
            username: import.meta.env.VITE_TURN_USERNAME,
            credential: import.meta.env.VITE_TURN_CREDENTIAL,
          }] : []),
        ],
      });
      peer.localStream = stream;
      stream.getAudioTracks().forEach((track) => {
        track.enabled = true;
        peer.addTrack(track, stream);
      });
      remoteStreamRef.current = new MediaStream();
      peer.ontrack = (event) => {
        const remoteAudio = remoteAudioRef.current;
        if (!remoteAudio) {
          setCallError('The call audio player is unavailable. Please reconnect.');
          return;
        }
        const remoteStream = remoteStreamRef.current;
        if (!remoteStream) return;
        if (!remoteStream.getTracks().some((track) => track.id === event.track.id)) {
          remoteStream.addTrack(event.track);
        }
        remoteAudio.srcObject = remoteStream;
        remoteAudio.volume = 1;
        const playRemoteAudio = () => {
          remoteAudio.play().then(() => {
            setAudioPlaybackBlocked(false);
            setCallError('');
          }).catch(() => {
            setAudioPlaybackBlocked(true);
            setCallError('Audio playback was blocked. Allow sound for this site and reconnect.');
          });
        };
        event.track.onunmute = playRemoteAudio;
        playRemoteAudio();
        setCallStatus('Connected · live audio');
      };
      peer.oniceconnectionstatechange = () => {
        if (peer.iceConnectionState === 'failed') {
          setCallStatus('Call failed');
          setCallError('The audio route could not be established. This network may require TURN relay settings.');
          if (activeCallRef.current?.callId) {
            socketRef.current?.emit('call:end', { callId: activeCallRef.current.callId });
          }
        }
      };
      peer.onicecandidate = (event) => {
        if (event.candidate && activeCallRef.current?.callId) {
          socketRef.current?.emit('call:ice', { callId: activeCallRef.current.callId, candidate: event.candidate });
        }
      };
      peer.onconnectionstatechange = () => {
        if (peer.connectionState === 'connected') {
          setCallStatus('Connected · live audio');
          setCallError('');
        }
        if (peer.connectionState === 'disconnected') {
          setCallStatus('Reconnecting…');
        }
        if (peer.connectionState === 'failed') {
          setCallStatus('Call failed');
          setCallError('Connection failed. Check your network and try again.');
          if (activeCallRef.current?.callId) {
            socketRef.current?.emit('call:end', { callId: activeCallRef.current.callId });
          }
        }
      };
      peerRef.current = peer;
      if (localAudioRef.current) {
        localAudioRef.current.muted = true;
        localAudioRef.current.volume = 0;
        localAudioRef.current.srcObject = stream;
      }
      return peer;
    } catch (error) {
      stream.getTracks().forEach((track) => track.stop());
      throw error;
    }
  }, []);

  const flushPendingIce = useCallback(async (peer) => {
    const pending = pendingIceRef.current;
    pendingIceRef.current = [];
    for (const candidate of pending) await peer.addIceCandidate(candidate);
  }, []);

  useEffect(() => {
    if (!profile) return undefined;
    const socket = io({ auth: { rollNumber: profile.rollNumber } });
    socketRef.current = socket;
    socket.on('connect_error', (error) => {
      setLookupError(error.message || 'Could not connect to the call server.');
    });
    socket.on('presence:update', (users) => setOnlineUsers(users.filter((user) => user.rollNumber !== profile.rollNumber)));
    socket.on('call:outgoing', ({ callId, callee }) => {
      const call = { callId, peer: callee, role: 'caller' };
      activeCallRef.current = call;
      setActiveCall(call);
      setCallStatus('Calling…');
      setCallError('');
    });
    socket.on('call:incoming', (call) => {
      incomingCallRef.current = call;
      setIncomingCall(call);
      setCallError('');
    });
    socket.on('call:accepted', async ({ callId }) => {
      if (activeCallRef.current?.callId !== callId) return;
      if (acceptedCallRef.current === callId) return;
      acceptedCallRef.current = callId;
      setCallStartedAt(performance.now());
      setCallStatus('Connected · live audio');
      setCallError('');
      if (activeCallRef.current.role !== 'caller') return;
      stopCallingTone();
      try {
        if (peerRef.current) return;
        const peer = await getMediaAndConnection();
        const offer = await peer.createOffer();
        await peer.setLocalDescription(offer);
        socket.emit('call:offer', { callId, offer });
      } catch (error) {
        setCallError(error.message || 'Could not start your microphone.');
        socket.emit('call:end', { callId });
      }
    });
    socket.on('call:offer', async ({ callId, offer }) => {
      if (activeCallRef.current?.callId !== callId || activeCallRef.current.role !== 'callee') return;
      try {
        const peer = peerRef.current || await getMediaAndConnection();
        if (peer.remoteDescription?.type === 'offer') return;
        await peer.setRemoteDescription(offer);
        await flushPendingIce(peer);
        const answer = await peer.createAnswer();
        await peer.setLocalDescription(answer);
        socket.emit('call:answer', { callId, answer });
      } catch (error) {
        setCallStatus('Call failed');
        setCallError(error.message || 'Could not connect the audio call.');
        socket.emit('call:end', { callId });
      }
    });
    socket.on('call:answer', async ({ callId, answer }) => {
      if (activeCallRef.current?.callId !== callId || activeCallRef.current.role !== 'caller') return;
      try {
        const peer = peerRef.current;
        if (!peer) throw new Error('Audio connection is not ready.');
        await peer.setRemoteDescription(answer);
        await flushPendingIce(peer);
      } catch (error) {
        setCallStatus('Call failed');
        setCallError(error.message || 'Could not establish the audio connection.');
        socket.emit('call:end', { callId });
      }
    });
    socket.on('call:ice', async ({ callId, candidate }) => {
      if (activeCallRef.current?.callId !== callId) return;
      const peer = peerRef.current;
      if (!peer || !peer.remoteDescription) {
        pendingIceRef.current.push(candidate);
        return;
      }
      try {
        await peer.addIceCandidate(candidate);
      } catch (error) {
        setCallError(error.message || 'Could not complete the network connection.');
      }
    });
    socket.on('call:ended', ({ reason }) => {
      stopCallingTone();
      const endMessages = {
        ended: 'Call ended.',
        rejected: 'The call was declined.',
        missed: 'The call was missed.',
        connection_lost: 'The other person disconnected.',
        failed: 'The call could not be connected.',
      };
      setCallError(endMessages[reason] || 'The call ended.');
      clearCallMedia();
    });
    socket.on('call:error', ({ error }) => {
      stopCallingTone();
      setCallError(error);
    });
    return () => {
      socket.disconnect();
      socketRef.current = null;
      clearCallMedia();
    };
  }, [profile, clearCallMedia, getMediaAndConnection, flushPendingIce, stopCallingTone]);

  async function findByRoll(event) {
    event.preventDefault();
    setLookup(null);
    setLookupError('');
    const rollNumber = cleanRollNumber(search);
    if (!rollNumber) return;
    try {
      const response = await fetch(`/api/users/${encodeURIComponent(rollNumber)}`);
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'No profile found.');
      setLookup(result.profile);
    } catch (error) {
      setLookupError(error.message);
    }
  }

  function startCall(target) {
    if (target.rollNumber === profile.rollNumber) {
      setLookupError('You cannot call your own roll number.');
      return;
    }
    setLookupError('');
    setCallError('');
    startCallingTone();
    socketRef.current?.emit('call:request', { targetRollNumber: target.rollNumber });
  }

  async function acceptCall() {
    const call = incomingCallRef.current;
    if (!call) return;
    const active = { callId: call.callId, peer: call.caller, role: 'callee' };
    activeCallRef.current = active;
    setActiveCall(active);
    setIncomingCall(null);
    incomingCallRef.current = null;
    setCallStatus('Connecting…');
    setCallStartedAt(null);
    try {
      await getMediaAndConnection();
      socketRef.current?.emit('call:accept', { callId: call.callId });
    } catch (error) {
      setCallError(error.message || 'Microphone access is required to answer.');
      socketRef.current?.emit('call:end', { callId: call.callId });
    }
  }

  function hangUp() {
    const callId = activeCallRef.current?.callId || incomingCallRef.current?.callId;
    if (callId) socketRef.current?.emit('call:end', { callId });
    stopCallingTone();
    clearCallMedia();
  }

  function declineCall() {
    const callId = incomingCallRef.current?.callId;
    if (callId) socketRef.current?.emit('call:reject', { callId });
    stopCallingTone();
    clearCallMedia();
  }

  function toggleMute() {
    const stream = peerRef.current?.localStream;
    if (!stream) return;
    const nextMuted = !muted;
    stream.getAudioTracks().forEach((track) => { track.enabled = !nextMuted; });
    setMuted(nextMuted);
  }

  async function toggleSpeaker() {
    const remoteAudio = remoteAudioRef.current;
    if (!remoteAudio || typeof remoteAudio.setSinkId !== 'function' || !navigator.mediaDevices?.enumerateDevices) {
      setCallError('This browser cannot switch audio output devices; audio remains on the system default.');
      return;
    }
    if (speakerSwitchPendingRef.current) return;
    speakerSwitchPendingRef.current = true;

    const nextSpeakerOn = !speakerOn;
    try {
      const outputs = (await navigator.mediaDevices.enumerateDevices())
        .filter((device) => device.kind === 'audiooutput');
      const speakerOutput = outputs.find((device) => /speaker|loudspeaker/i.test(device.label));
      const privateOutput = outputs.find((device) => /earpiece|receiver|handset|headphones?|headset/i.test(device.label));
      let targetOutput = nextSpeakerOn ? speakerOutput : privateOutput;
      let selectedByPrompt = false;

      if (nextSpeakerOn && !targetOutput && typeof navigator.mediaDevices.selectAudioOutput === 'function') {
        targetOutput = await navigator.mediaDevices.selectAudioOutput();
        if (!/speaker|loudspeaker/i.test(targetOutput.label)) {
          setCallError('The selected output is not identified as a speaker; audio remains on the current output.');
          return;
        }
        selectedByPrompt = true;
      }

      if (nextSpeakerOn && !targetOutput) {
        setCallError('A separate speaker output is not exposed by this browser; audio remains on the system default.');
        return;
      }

      let outputDeviceId = targetOutput?.deviceId || 'default';
      if (selectedByPrompt) permittedOutputIdsRef.current.add(outputDeviceId);
      if (outputDeviceId !== 'default'
        && !permittedOutputIdsRef.current.has(outputDeviceId)
        && typeof navigator.mediaDevices.selectAudioOutput === 'function') {
        const selectedOutput = await navigator.mediaDevices.selectAudioOutput({ deviceId: outputDeviceId });
        const expectedLabel = nextSpeakerOn ? /speaker|loudspeaker/i : /earpiece|receiver|handset|headphones?|headset/i;
        if (!expectedLabel.test(selectedOutput.label)) {
          setCallError('The selected output is not identified as the requested audio device.');
          return;
        }
        permittedOutputIdsRef.current.add(outputDeviceId);
        outputDeviceId = selectedOutput.deviceId;
        permittedOutputIdsRef.current.add(outputDeviceId);
      }

      await remoteAudio.setSinkId(outputDeviceId);
      setSpeakerOn(nextSpeakerOn);
      setCallError(!nextSpeakerOn && !privateOutput
        ? 'A private earpiece output is not exposed; audio is using the system default.'
        : '');
    } catch (error) {
      setCallError(error.message || 'Could not change the audio output device.');
    } finally {
      speakerSwitchPendingRef.current = false;
    }
  }

  async function enableCallAudio() {
    const remoteAudio = remoteAudioRef.current;
    if (!remoteAudio?.srcObject) {
      setCallError('The other person’s audio has not arrived yet. Wait a moment and try again.');
      return;
    }
    remoteAudio.muted = false;
    remoteAudio.volume = 1;
    try {
      await remoteAudio.play();
      setAudioPlaybackBlocked(false);
      setCallError('');
    } catch (error) {
      setAudioPlaybackBlocked(true);
      setCallError('Could not play incoming audio. Check this device’s volume and browser sound permission.');
    }
  }

  function logout() {
    socketRef.current?.disconnect();
    clearCallMedia();
    localStorage.removeItem(SESSION_KEY);
    setProfile(null);
    setOnlineUsers([]);
  }

  if (!profile) return <AuthPage onLogin={updateProfile} />;

  const filteredOnline = onlineUsers.filter((user) => (
    `${user.name} ${user.rollNumber}`.toLowerCase().includes(search.trim().toLowerCase())
  ));
  const targetIsOnline = lookup && onlineUsers.some((user) => user.rollNumber === lookup.rollNumber);

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Rollcall home">
          <span className="brand-mark"><i /><i /><i /></span>
          <span>rollcall<span className="brand-period">.</span></span>
        </a>
        <div className="topbar-right">
          <span className="topbar-presence"><i /> {onlineUsers.length} {onlineUsers.length === 1 ? 'person' : 'people'} online</span>
          <div className="profile-menu"><Avatar name={profile.name} /><span><strong>{profile.name}</strong><small>{profile.rollNumber}</small></span></div>
          <button type="button" className="logout-button" onClick={logout}>Log out</button>
        </div>
      </header>

      <section className="dashboard">
        <div className="welcome-row">
          <div>
            <p className="eyebrow"><span className="eyebrow-line" /> CAMPUS LINE IS OPEN</p>
            <h1>Good to hear<br />from you, <span>{profile.name.split(' ')[0]}.</span></h1>
            <p className="welcome-copy">Find someone by roll number and make it a real conversation.</p>
          </div>
          <div className="welcome-graphic" aria-hidden="true">
            <div className="graphic-ring ring-a" /><div className="graphic-ring ring-b" />
            <div className="graphic-core"><span>♪</span></div>
            <span className="graphic-caption">VOICE, WITHOUT THE DISTANCE</span>
          </div>
        </div>

        <div className="dashboard-grid">
          <section className="search-panel">
            <div className="section-heading">
              <div><p className="eyebrow">START A CONVERSATION</p><h2>Who’s on your mind?</h2></div>
              <span className="search-step">01 <i /> 02</span>
            </div>
            <form className="search-form" onSubmit={findByRoll}>
              <label className="search-input-wrap">
                <span className="search-icon">⌕</span>
                <input value={search} onChange={(event) => { setSearch(event.target.value); setLookup(null); setLookupError(''); }} placeholder="Enter their roll number" aria-label="Roll number to call" />
                <span className="input-hint">ROLL NO.</span>
              </label>
              <button className="primary-button find-button" type="submit">Find person <span>↗</span></button>
            </form>
            {lookupError && <p className="inline-error" role="alert">{lookupError}</p>}
            {lookup && (
              <div className="lookup-result">
                <div className="lookup-person"><Avatar name={lookup.name} online={targetIsOnline} /><span><strong>{lookup.name}</strong><small>{lookup.rollNumber}</small></span></div>
                <span className={`availability ${targetIsOnline ? 'available' : ''}`}><i />{targetIsOnline ? 'Available' : 'Offline'}</span>
                <button type="button" className="call-button" onClick={() => startCall(lookup)} disabled={!targetIsOnline}><span>☎</span> Call</button>
              </div>
            )}
            {!lookup && <div className="search-footnote"><span>✳</span> They’ll see your name and roll number when you call.</div>}
          </section>

          <section className="online-panel">
            <div className="section-heading online-heading">
              <div><p className="eyebrow">HERE RIGHT NOW</p><h2>On the line <span className="live-count">{onlineUsers.length}</span></h2></div>
              <span className="live-indicator"><i /> LIVE</span>
            </div>
            {filteredOnline.length ? (
              <ul className="people-list">
                {filteredOnline.slice(0, 6).map((person) => (
                  <li key={person.rollNumber}>
                    <Avatar name={person.name} online />
                    <span className="person-info"><strong>{person.name}</strong><small>{person.rollNumber}</small></span>
                    <button className="quick-call" type="button" aria-label={`Call ${person.name}`} onClick={() => startCall(person)}>↗</button>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="empty-online">
                <span className="empty-icon">◌</span>
                <strong>{search ? 'No matches just yet' : 'It’s quiet for now'}</strong>
                <p>{search ? 'Try another roll number or name.' : 'When someone comes online, they’ll show up here.'}</p>
              </div>
            )}
          </section>
        </div>

        <footer className="dashboard-footer">
          <div className="footer-note"><span className="footer-wave">〰</span><span><strong>Good conversations start with a hello.</strong><small>Use your mic, find your person, and talk it out.</small></span></div>
          <span className="footer-id">YOUR CALL ID <strong>{profile.rollNumber}</strong></span>
        </footer>
      </section>

      {(activeCall || incomingCall) && (
        <CallCard
          call={activeCall}
          incoming={incomingCall}
          onAccept={acceptCall}
          onDecline={declineCall}
          onHangup={hangUp}
          onEnableAudio={enableCallAudio}
          audioPlaybackBlocked={audioPlaybackBlocked}
          callStatus={callStatus}
          callStartedAt={callStartedAt}
          error={callError}
          localAudioRef={localAudioRef}
          remoteAudioRef={remoteAudioRef}
          muted={muted}
          speakerOn={speakerOn}
          onToggleMute={toggleMute}
          onToggleSpeaker={toggleSpeaker}
        />
      )}
      {!activeCall && !incomingCall && callError && (
        <div className="toast-error" role="alert"><span>{callError}</span><button type="button" onClick={() => setCallError('')} aria-label="Dismiss">×</button></div>
      )}
    </main>
  );
}

export default App;
