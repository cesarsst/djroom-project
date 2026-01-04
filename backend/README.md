# Backend - Multiplayer Game Server

Backend server for the multiplayer game with real-time audio/video streaming.

## Technologies

- Node.js
- Express
- TypeScript
- Colyseus (WebSocket game server)
- Mediasoup (WebRTC streaming)

## Installation

```bash
npm install
```

## Development

```bash
npm run dev
```

## Build

```bash
npm run build
```

## Production

```bash
npm start
```

## Environment Variables

Create a `.env` file in the backend directory:

```
PORT=3000
```

## API Endpoints

- `GET /` - Server status
- `GET /health` - Health check
- WebSocket connection for game room at `/`
