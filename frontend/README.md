# Frontend - Multiplayer Game

Frontend application for the multiplayer game experience, focused on Colyseus-powered real-time gameplay.

## Technologies

- Vue 3
- Vite
- TypeScript
- Phaser 3
- Colyseus Client

## Installation

```bash
npm install
```

## Development

```bash
npm run dev
```

The app will run on http://localhost:5173

## Build

```bash
npm run build
```

## Features

- Create or join game rooms
- Real-time multiplayer gameplay with Phaser 3
- Player synchronization via WebSocket
- Responsive UI design

## Project Structure

```
src/
├── assets/         # Static assets and styles
├── game/           # Phaser game logic
├── stores/         # Pinia stores
├── views/          # Vue components/views
├── router/         # Vue Router configuration
├── App.vue         # Root component
└── main.ts         # Application entry point
```

## Environment Variables

Create a `.env` file in the frontend directory:

```
VITE_API_URL=http://localhost:3000
```
