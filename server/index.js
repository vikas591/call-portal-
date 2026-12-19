require('dotenv').config();

const crypto = require('node:crypto');
const path = require('node:path');
const express = require('express');
const cors = require('cors');
const { createClient } = require('@supabase/supabase-js');
const { createServer } = require('node:http');
const { Server } = require('socket.io');

const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!supabaseUrl || !supabaseKey) {
  throw new Error('Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in your .env before starting the server.');
}

const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, { cors: { origin: true } });
const online = new Map();
const calls = new Map();
const activeCallsBySocket = new Map();

app.use(cors());
app.use(express.json({ limit: '16kb' }));

function normalizeRollNumber(value) {
  if (typeof value !== 'string') return '';
  return value.trim().toUpperCase();
}

function validateProfile(name, rollNumber) {
  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 60) {
    return 'Name must be between 2 and 60 characters.';
  }
  if (!/^[A-Z0-9][A-Z0-9._/-]{0,31}$/.test(rollNumber)) {
    return 'Enter a valid roll number (up to 32 letters, numbers, dots, underscores, slashes, or hyphens).';
  }
  return null;
}

function publicProfile(row) {
  return { name: row.name, rollNumber: row.roll_number };
}

function sendDatabaseError(response, error, action) {
  console.error(`Supabase ${action} failed:`, error.message);
  response.status(500).json({ error: 'The profile service is temporarily unavailable.' });
}

app.post('/api/register', async (request, response) => {
  const name = typeof request.body.name === 'string' ? request.body.name.trim() : '';
  const rollNumber = normalizeRollNumber(request.body.rollNumber);
  const validationError = validateProfile(name, rollNumber);
  if (validationError) return response.status(400).json({ error: validationError });

  const { data, error } = await supabase
    .from('profiles')
    .insert({ name, roll_number: rollNumber })
    .select('name, roll_number')
    .single();

  if (error?.code === '23505') {
    return response.status(409).json({ error: 'That roll number is already registered. Log in instead.' });
  }
  if (error) return sendDatabaseError(response, error, 'registration');
  return response.status(201).json({ profile: publicProfile(data) });
});

app.post('/api/login', async (request, response) => {
  const rollNumber = normalizeRollNumber(request.body.rollNumber);
  if (!/^[A-Z0-9][A-Z0-9._/-]{0,31}$/.test(rollNumber)) {
    return response.status(400).json({ error: 'Enter a valid roll number.' });
  }
  const { data, error } = await supabase
    .from('profiles')
    .select('name, roll_number')
    .eq('roll_number', rollNumber)
    .maybeSingle();

  if (error) return sendDatabaseError(response, error, 'login');
  if (!data) return response.status(404).json({ error: 'No account found for that roll number. Create an account first.' });
  return response.json({ profile: publicProfile(data) });
});

app.get('/api/users/:rollNumber', async (request, response) => {
  const rollNumber = normalizeRollNumber(request.params.rollNumber);
  if (!/^[A-Z0-9][A-Z0-9._/-]{0,31}$/.test(rollNumber)) {
    return response.status(400).json({ error: 'Enter a valid roll number.' });
  }
  const { data, error } = await supabase
    .from('profiles')
    .select('name, roll_number')
    .eq('roll_number', rollNumber)
    .maybeSingle();

  if (error) return sendDatabaseError(response, error, 'profile lookup');
  if (!data) return response.status(404).json({ error: 'No registered person has that roll number.' });
  return response.json({ profile: publicProfile(data) });
});

function onlineProfiles() {
  return [...online.values()].map(({ name, rollNumber }) => ({ name, rollNumber }));
}

function broadcastPresence() {
  io.emit('presence:update', onlineProfiles());
}

function finishCall(callId, reason, notifySocketId) {
  const call = calls.get(callId);
  if (!call) return;
  if (call.timeoutId) clearTimeout(call.timeoutId);
  const otherSocketId = call.callerSocketId === notifySocketId ? call.calleeSocketId : call.callerSocketId;
  const notifyingSocket = io.sockets.sockets.get(notifySocketId);
  const otherSocket = io.sockets.sockets.get(otherSocketId);
  if (notifyingSocket) notifyingSocket.emit('call:ended', { callId, reason });
  if (otherSocket) otherSocket.emit('call:ended', { callId, reason });
  activeCallsBySocket.delete(call.callerSocketId);
  activeCallsBySocket.delete(call.calleeSocketId);
  calls.delete(callId);
}

io.use(async (socket, next) => {
  const rollNumber = normalizeRollNumber(socket.handshake.auth?.rollNumber);
  if (!rollNumber) return next(new Error('A roll number is required.'));
  const { data, error } = await supabase
    .from('profiles')
    .select('name, roll_number')
    .eq('roll_number', rollNumber)
    .maybeSingle();
  if (error) {
    console.error('Supabase socket profile lookup failed:', error.message);
    return next(new Error('Could not verify your profile.'));
  }
  if (!data) return next(new Error('No registered profile found.'));
  socket.data.profile = publicProfile(data);
  return next();
});

io.on('connection', (socket) => {
  const profile = socket.data.profile;
  const previous = online.get(profile.rollNumber);
  if (previous) {
    const previousSocket = io.sockets.sockets.get(previous.socketId);
    if (previousSocket) previousSocket.disconnect(true);
  }
  online.set(profile.rollNumber, { ...profile, socketId: socket.id });
  socket.emit('presence:update', onlineProfiles());
  broadcastPresence();

  socket.on('call:request', ({ targetRollNumber } = {}) => {
    const target = online.get(normalizeRollNumber(targetRollNumber));
    if (!target || target.rollNumber === profile.rollNumber) {
      socket.emit('call:error', { error: 'That person is not online. Check the roll number and try again.' });
      return;
    }
    if (activeCallsBySocket.has(socket.id) || activeCallsBySocket.has(target.socketId)) {
      socket.emit('call:error', { error: 'You or that person is already in a call.' });
      return;
    }
    const callId = crypto.randomUUID();
    const call = { callId, callerSocketId: socket.id, calleeSocketId: target.socketId, accepted: false, timeoutId: null };
    calls.set(callId, call);
    activeCallsBySocket.set(socket.id, callId);
    activeCallsBySocket.set(target.socketId, callId);
    call.timeoutId = setTimeout(() => finishCall(callId, 'missed', call.calleeSocketId), 30_000);
    socket.emit('call:outgoing', { callId, callee: { name: target.name, rollNumber: target.rollNumber } });
    io.to(target.socketId).emit('call:incoming', { callId, caller: profile });
  });

  socket.on('call:accept', ({ callId } = {}) => {
    const call = calls.get(callId);
    if (!call || call.calleeSocketId !== socket.id || call.accepted) return;
    call.accepted = true;
    clearTimeout(call.timeoutId);
    call.timeoutId = null;
    const accepted = { callId };
    io.to(call.callerSocketId).emit('call:accepted', accepted);
    io.to(call.calleeSocketId).emit('call:accepted', accepted);
  });

  socket.on('call:offer', ({ callId, offer } = {}) => {
    const call = calls.get(callId);
    if (!call || call.callerSocketId !== socket.id || !offer) return;
    io.to(call.calleeSocketId).emit('call:offer', { callId, offer });
  });

  socket.on('call:answer', ({ callId, answer } = {}) => {
    const call = calls.get(callId);
    if (!call || call.calleeSocketId !== socket.id || !answer) return;
    io.to(call.callerSocketId).emit('call:answer', { callId, answer });
  });

  socket.on('call:ice', ({ callId, candidate } = {}) => {
    const call = calls.get(callId);
    if (!call || !candidate) return;
    const targetSocketId = call.callerSocketId === socket.id
      ? call.calleeSocketId
      : call.calleeSocketId === socket.id ? call.callerSocketId : null;
    if (targetSocketId) io.to(targetSocketId).emit('call:ice', { callId, candidate });
  });

  socket.on('call:end', ({ callId } = {}) => {
    const call = calls.get(callId);
    if (call && (call.callerSocketId === socket.id || call.calleeSocketId === socket.id)) {
      finishCall(callId, 'ended', socket.id);
    }
  });

  socket.on('call:reject', ({ callId } = {}) => {
    const call = calls.get(callId);
    if (call && call.calleeSocketId === socket.id) {
      finishCall(callId, 'rejected', socket.id);
    }
  });

  socket.on('disconnect', () => {
    if (online.get(profile.rollNumber)?.socketId === socket.id) {
      online.delete(profile.rollNumber);
      broadcastPresence();
    }
    const callId = activeCallsBySocket.get(socket.id);
    if (callId) finishCall(callId, 'connection_lost', socket.id);
  });
});

const clientDist = path.join(__dirname, '..', 'client', 'dist');
app.use(express.static(clientDist));
app.get('*', (request, response, next) => {
  if (request.path.startsWith('/api/')) return next();
  return response.sendFile(path.join(clientDist, 'index.html'), (error) => {
    if (error) next();
  });
});

const port = Number(process.env.PORT) || 3000;
httpServer.listen(port, () => {
  console.log(`Rollcall server listening on http://localhost:${port}`);
});
