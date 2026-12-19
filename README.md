# Rollcall

A campus audio-call portal: register with a name and unique roll number, find someone by roll number, and make a real-time browser-to-browser voice call. React and Vite power the client; Express and Socket.IO handle the API, online presence, and WebRTC signaling; Supabase stores profiles.

## Setup

1. Create a Supabase project.
2. In the Supabase SQL editor, run [`supabase/schema.sql`](./supabase/schema.sql).
3. Copy `.env.example` to `.env` and set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`. The supplied `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` variable names are also supported. A publishable key is intended for app use; never use a `service_role` or secret key in this app.
4. Install and start:

   ```sh
   npm install
   npm run dev
   ```

5. Open the Vite URL printed in the terminal. For a production build, run `npm run build` then `npm start`; Express serves the built client on port 3000 by default.

## Hosting

Deploy this as a Node web service, not as a static-only site, because Express also handles Socket.IO signaling and online presence.

- Build command: `npm ci && npm run build`
- Start command: `npm start`
- Required server environment: `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`
- Optional build-time environment for restrictive networks: `VITE_TURN_URL`, `VITE_TURN_USERNAME`, and `VITE_TURN_CREDENTIAL`

Use a host that supports HTTPS and WebSockets. HTTPS is required for microphone access from phones. Keep `.env` out of GitHub; configure environment variables in the hosting provider instead. Run one server instance unless online presence and signaling are moved to shared storage.

Microphone access requires `localhost` or HTTPS. Calls use WebRTC with Google's public STUN service. Some networks require a TURN relay; configure `VITE_TURN_URL`, `VITE_TURN_USERNAME`, and `VITE_TURN_CREDENTIAL` in the build environment. TURN credentials are available to browser clients, so use temporary credentials rather than long-lived secrets.

The app requests browser echo cancellation, noise suppression, and automatic gain control for microphone capture. Browser and device support varies, so these settings cannot guarantee zero echo or network delay; headphones are recommended. If a call connects but audio does not flow both ways, check microphone permission on both devices and configure a TURN relay for networks that block direct peer connections.

The Speaker control only changes the remote audio output device when the browser exposes `HTMLMediaElement.setSinkId()` and grants access to a labeled speaker/earpiece device. Browsers that support `MediaDevices.selectAudioOutput()` may prompt the user for that access. Otherwise, audio stays on the system default and the app reports that device switching is unavailable; browsers do not universally expose smartphone earpiece routing. Hiding or minimizing the page does not itself stop call tracks or close the connection, but background audio can still be restricted by the browser or operating system. Closing the tab ends its signaling connection and notifies the other participant.

## Identity note

This starter follows the requested name-and-roll-number-only flow. A roll number is an identifier, **not proof of identity**: anyone who knows a registered roll number can log in as that person. Do not use this as secure authentication for a public or sensitive deployment. Add institution SSO or a verified one-time code before relying on caller identity.

## Calls and data

- Supabase stores each name and roll number; the roll number is unique.
- Express uses the publishable key; row-level security allows anonymous profile reads and inserts because this version identifies people only by roll number. This is not secure authentication: anyone can enumerate profiles or claim an unregistered roll number.
- Live audio is peer-to-peer through WebRTC. The server relays signaling and online status, not call audio.
- Unanswered incoming calls expire after 30 seconds and are reported as missed to both participants.
- Signaling and active-call state are in memory. A single server instance is assumed; use a shared presence/signaling store before running multiple instances.

# call-portal-
