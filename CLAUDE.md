# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This is a horizontally-scalable multiplayer game platform built with Vue 3, Phaser 3, and Colyseus. The system supports real-time multiplayer gameplay, distributed across multiple backend instances coordinated via Redis and load-balanced through Nginx.

## Development Commands

### Installation

```bash
# Install all dependencies (root + frontend + backend)
npm run install:all

# Or install individually
npm install                 # Root dependencies
cd frontend && npm install  # Frontend
cd backend && npm install   # Backend
```

### Development - Single Instance

```bash
# Run both frontend and backend together
npm run dev

# Or run separately
npm run dev:frontend  # Vue dev server on port 5173
npm run dev:backend   # Colyseus server on port 3000
```

### Development - Multi-Instance with Load Balancing

```bash
# Start complete system (Redis + 3 instances + Nginx)
./start-all.sh
# Access via http://localhost:3000 (load balancer)

# Stop everything
./stop-all.sh

# Run 3 instances in parallel (without Nginx)
npm run dev:cluster

# Run individual instances
npm run dev:instance1  # Port 3001
npm run dev:instance2  # Port 3002
npm run dev:instance3  # Port 3003
```

### Building

```bash
npm run build              # Build both frontend and backend
npm run build:frontend     # Build only frontend
npm run build:backend      # Build only backend + copy scene JSON files
```

### Docker

```bash
npm run docker:up          # Start all services
npm run docker:down        # Stop all services
npm run docker:logs        # View logs
npm run docker:rebuild     # Rebuild and restart
```

### Testing & Monitoring

```bash
# Health checks
curl http://localhost:3000/health        # Load balancer
curl http://localhost:3001/health        # Instance 1
curl http://localhost:3002/health        # Instance 2

# Cluster metrics
curl http://localhost:3000/metrics | jq

# Instance info
curl http://localhost:3001/instance | jq

# Debug Redis state
curl http://localhost:3000/debug/redis | jq

# View logs (when using start-all.sh)
tail -f logs/instance-1.log
tail -f logs/instance-*.log  # All instances
```

## Architecture

### Horizontal Scaling Architecture

```
Client → Nginx (Port 3000) → Backend Instances (3001, 3002, 3003) → Redis
```

- **Nginx**: Load balancer using `least_conn` strategy with automatic failover
- **Backend Instances**: Independent Colyseus servers (3 by default, can scale to more)
- **Redis**: Distributed coordination, room registration, instance presence, and metrics

### Key Components

**Frontend (`frontend/`)**
- Vue 3 + TypeScript + Vite
- Phaser 3 for game rendering (`src/game/GameScene.ts`)
- Pinia stores for state management (`src/stores/gameStore.ts`)
- Composables pattern for reusable logic (`src/composables/`)
  - `useRoomConnection.ts` - Colyseus room connection management
  - `useGameLifecycle.ts` - Game initialization and cleanup

**Backend (`backend/`)**
- Node.js + Express + TypeScript
- Colyseus for multiplayer state synchronization (`src/rooms/GameRoom.ts`)
- Redis coordination layer (`src/services/RedisCoordinator.ts`)
- Room routing middleware (`src/middleware/RoomRoutingMiddleware.ts`)
- Schema definitions for game state (`src/rooms/schema/GameState.ts`)
- Scene data stored as JSON (`src/rooms/scenes/*.json`)

**Infrastructure**
- Nginx configuration: `nginx.conf` (local), `nginx-docker.conf` (Docker)
- Docker orchestration: `docker-compose.yml`
- Shell scripts for orchestration: `start-all.sh`, `stop-all.sh`, `start-instances.sh`, etc.

## Core Workflows

### Room Creation and Joining

1. **Host creates room**: Frontend calls `client.create('game_room')` → Colyseus creates GameRoom → Room registers with Redis → Returns room ID
2. **Guest joins room**: Frontend calls `client.joinById(roomId)` → Middleware queries Redis for room's instance → Redirects to correct instance → Client connects

### State Synchronization

- Player positions synced via Colyseus schema (`GameState.players`)
- Room metadata (player count) stored in Redis
- Instance metrics (CPU, memory, active rooms) updated via heartbeat
- Load balancer uses metrics for intelligent routing

## Important Implementation Details

### Redis Key Structure

```
rooms:{roomId}:instance          # Maps room to instance ID
rooms:{roomId}:metadata          # Room metadata (players, etc.)
rooms:{roomId}:players           # Set of player session IDs
instances:{instanceId}:info      # Instance info (host, port, metrics)
instances:{instanceId}:heartbeat # Last heartbeat timestamp
```

### Environment Variables

**Backend (`backend/.env`)**:
```env
PORT=3001                              # Server port
INSTANCE_ID=instance-1                 # Unique instance identifier
REDIS_URL=redis://localhost:6379       # Redis connection
PUBLIC_URL=http://localhost:3001       # Public-facing URL
```

**Frontend (`frontend/.env`)**:
```env
VITE_API_URL=http://localhost:3000     # Backend URL (load balancer or direct)
VITE_WS_URL=ws://localhost:3000        # WebSocket URL
```

### Graceful Shutdown

Backend implements graceful shutdown on SIGTERM/SIGINT:
1. Stop instance management (Redis heartbeat)
2. Close HTTP server
3. Shutdown Colyseus (disconnect clients gracefully)
4. Close Redis connections
5. Exit process

### Scene Loading

Scene files are JSON located in `backend/src/rooms/scenes/`. The build process copies these to `dist/rooms/scenes/`. Scenes are loaded in `GameRoom.initializeScenery()` and synchronized to clients via Colyseus schema.

## Common Development Tasks

### Adding a New Instance

1. Edit `nginx.conf` to add new upstream server: `server localhost:3004 max_fails=3 fail_timeout=30s;`
2. Reload Nginx: `nginx -s reload`
3. Start instance: `PORT=3004 INSTANCE_ID=instance-4 REDIS_URL=redis://localhost:6379 npm run dev:backend`

### Debugging Connection Issues

- Check Redis: `redis-cli ping` (should return PONG)
- Check instance registration: `redis-cli KEYS "instances:*:info"`
- Check room registration: `redis-cli KEYS "rooms:*:instance"`
- Monitor Redis commands: `redis-cli MONITOR`
- Check Nginx status: `curl http://localhost:3000/nginx_status`

### Working with Colyseus Schema

Schema classes use `@colyseus/schema` decorators. When modifying:
1. Edit schema file (e.g., `backend/src/rooms/schema/GameState.ts`)
2. Rebuild backend: `npm run build:backend`
3. Schema changes are automatically synced to connected clients

### Adding New Composables

Follow the composables pattern in `frontend/src/composables/`:
- Return reactive refs and functions
- Handle cleanup in `onUnmounted` or return cleanup function
- Export from `index.ts` for easy importing

## Troubleshooting

### Port Already in Use

```bash
lsof -i :3000           # Find process using port
lsof -ti:3000 | xargs kill -9  # Kill process
```

### Redis Connection Failed

```bash
# macOS
brew services start redis

# Linux
sudo systemctl start redis

# Check logs
tail -f /usr/local/var/log/redis.log  # macOS
tail -f /var/log/redis/redis-server.log  # Linux
```

### Nginx Won't Start

```bash
nginx -t                # Test configuration
lsof -i :3000           # Check if port is in use
nginx -g "daemon off;"  # Start with verbose logging
```

### Build Errors

Backend build requires scene JSON files to be copied. If scenes are missing:
```bash
cd backend
npm run copy:scenes
```

## Performance Considerations

- **Least Connections**: Nginx routes to instance with fewest active connections
- **Redis Coordination**: Efficient distributed state management
- **Colyseus State Sync**: Optimized binary protocol for state updates

## Reference Documentation

- Full architecture details: `ARCHITECTURE.md`
- Detailed command reference: `QUICKSTART.md`
- Project overview and features: `README.md`
- Backend-specific docs: `backend/README.md`
