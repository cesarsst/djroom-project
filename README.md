# Multiplayer Game Platform

A real-time multiplayer game built with Vue 3, Phaser 3, Node.js, and Colyseus with **horizontal scaling** support.

## 📋 Project Overview

This project consists of a multiplayer game where users can interact in real-time. The host can create a room and everyone plays together across horizontally scaled instances.

### Features

- ✨ Create and join game rooms
- 🎮 Real-time multiplayer gameplay using Phaser 3
- 🔄 Player synchronization via WebSocket (Colyseus)
- 🎨 Clean and responsive UI
- 💻 TypeScript for type safety
- 🚀 **Horizontal scaling with Nginx load balancer**
- 📊 **Redis-based distributed coordination**
- 🔍 **Health monitoring and metrics**
- 🐳 **Docker support for easy deployment**

## 🏗️ Architecture

```
multiplayer-game/
├── frontend/           # Vue 3 + Vite + Phaser 3
├── backend/            # Node.js + Express + Colyseus + Mediasoup
├── docs/               # Documentation
│   └── HORIZONTAL_SCALING.md  # Scaling architecture guide
├── nginx.conf          # Nginx load balancer config (local)
├── nginx-docker.conf   # Nginx load balancer config (Docker)
├── docker-compose.yml  # Docker orchestration
├── start-all.sh        # Start complete system (local)
├── stop-all.sh         # Stop complete system
└── README.md           # This file
```

### Horizontal Scaling Architecture

```
Client → Nginx (Port 3000) → Backend Instances (3001, 3002, 3003) → Redis
```

- **Nginx**: Load balancer with `least_conn` strategy
- **Backend Instances**: 3 independent Colyseus servers
- **Redis**: Distributed coordination and presence management

See [HORIZONTAL_SCALING.md](docs/HORIZONTAL_SCALING.md) for detailed architecture.

## 🚀 Technologies

### Frontend

- **Vue 3** (v3.5.12) - Progressive JavaScript framework
- **Vite** (v5.4.10) - Fast build tool
- **Phaser 3** (v3.87.0) - HTML5 game framework
- **Colyseus Client** (v0.15.26) - WebSocket game client
- **TypeScript** (v5.6.3) - Type-safe JavaScript
- **Vue Router** (v4.4.5) - Official Vue.js router
- **Pinia** (v2.2.6) - Vue state management

### Backend

- **Node.js** - JavaScript runtime
- **Express** (v4.21.1) - Web framework
- **Colyseus** (v0.15.22) - Multiplayer game server
- **Mediasoup** (v3.14.14) - WebRTC SFU
- **TypeScript** (v5.6.3) - Type-safe JavaScript
- **Redis** (ioredis v5.3.0) - Distributed coordination
- **NanoID** (v3.3.7) - Unique ID generation

### Infrastructure

- **Nginx** - Load balancer with least_conn strategy
- **Docker** - Containerization
- **Docker Compose** - Multi-container orchestration

## 📦 Installation

### Prerequisites

- Node.js (v18 or higher recommended)
- npm or yarn
- Redis (for distributed coordination)
- Nginx (for load balancing - optional for single instance)
- Docker & Docker Compose (optional, for containerized deployment)

### Install Redis

**macOS**:

```bash
brew install redis
brew services start redis
```

**Ubuntu/Debian**:

```bash
sudo apt update
sudo apt install redis-server
sudo systemctl start redis
```

**Windows**:
Download from [Redis for Windows](https://github.com/microsoftarchive/redis/releases)

### Install Dependencies

Option 1: Install all at once (root + frontend + backend)

```bash
npm run install:all
```

Option 2: Install separately

```bash
# Root dependencies
npm install

# Frontend dependencies
cd frontend
npm install

# Backend dependencies
cd ../backend
npm install
```

## 🎮 Running the Project

### 🚀 Quick Start - Complete System (Recommended)

Start everything (Redis + 3 Backend Instances + Nginx Load Balancer):

```bash
./start-all.sh
```

This will:

1. ✅ Check if Redis is running
2. ✅ Start 3 backend instances (ports 3001, 3002, 3003)
3. ✅ Start Nginx load balancer (port 3000)
4. ✅ Display health status and logs location

Access the load balancer at: `http://localhost:3000`

Stop everything:

```bash
./stop-all.sh
```

---

### Development Mode - Single Instance

Run both frontend and backend (single instance, no load balancer):

```bash
npm run dev
```

Or run them separately:

**Backend** (Terminal 1):

```bash
npm run dev:backend
# Server runs on http://localhost:3000
```

**Frontend** (Terminal 2):

```bash
npm run dev:frontend
# App runs on http://localhost:5173
```

---

### Development Mode - Multiple Instances

#### Option 1: Using NPM scripts (all in parallel)

```bash
npm run dev:cluster
```

#### Option 2: Individual instances (separate terminals)

```bash
# Terminal 1
npm run dev:instance1  # Port 3001

# Terminal 2
npm run dev:instance2  # Port 3002

# Terminal 3
npm run dev:instance3  # Port 3003
```

Then start Nginx separately:

```bash
./start-nginx.sh
```

---

### Docker Mode (Production-like)

Start all services with Docker Compose:

```bash
docker-compose up -d
# or
npm run docker:up
```

View logs:

```bash
docker-compose logs -f
# or
npm run docker:logs
```

Stop all services:

```bash
docker-compose down
# or
npm run docker:down
```

---

### 📊 Monitoring & Metrics

**Health Check**:

```bash
curl http://localhost:3000/health
```

**Cluster Metrics**:

```bash
curl http://localhost:3000/metrics
```

**Nginx Status**:

```bash
curl http://localhost:3000/nginx_status
```

**Instance Logs** (when using start-all.sh):

```bash
tail -f logs/instance-1.log
tail -f logs/instance-2.log
tail -f logs/instance-3.log

# All at once
tail -f logs/instance-*.log
```

## 🏗️ Building for Production

Build both frontend and backend:

```bash
npm run build
```

Or build separately:

```bash
npm run build:backend
npm run build:frontend
```

## 🎯 How to Use

1. **Start the servers** (backend and frontend)
2. **Open the frontend** in your browser (http://localhost:5173)
3. **Create a room** by clicking "Create Room (Host)"
4. **Share the Room ID** with other players
5. **Other players join** by entering the Room ID
6. **Play the game** - Use arrow keys or WASD to move your character

## 🎨 Game Controls

- **Arrow Keys** or **WASD** - Move your character
- **Mouse** - UI interactions

## 📁 Project Structure

### Frontend

```
frontend/
├── src/
│   ├── assets/         # Styles and static assets
│   ├── game/           # Phaser game logic
│   │   └── GameScene.ts
│   ├── stores/         # Pinia state management
│   │   └── gameStore.ts
│   ├── views/          # Vue components
│   │   ├── HomeView.vue
│   │   └── GameView.vue
│   ├── router/         # Vue Router config
│   ├── App.vue         # Root component
│   └── main.ts         # Entry point
├── package.json
├── tsconfig.json
└── vite.config.ts
```

### Backend

```
backend/
├── src/
│   ├── rooms/          # Colyseus room logic
│   │   ├── GameRoom.ts
│   │   └── schema/
│   │       └── GameState.ts
│   ├── media/          # Mediasoup configuration
│   │   └── MediasoupManager.ts
│   └── index.ts        # Server entry point
├── package.json
└── tsconfig.json
```

## 🔧 Configuration

### Backend Environment Variables

Create a `.env` file in the `backend` directory (see `.env.example`):

```env
# Server Configuration
PORT=3001
INSTANCE_ID=instance-1

# Redis Configuration
REDIS_URL=redis://localhost:6379

# Public URL (for load balancer)
PUBLIC_URL=http://localhost:3000

# Mediasoup (optional)
MEDIASOUP_ANNOUNCED_IP=127.0.0.1
```

### Frontend Environment Variables

Create a `.env` file in the `frontend` directory:

```env
# Connect to load balancer (production)
VITE_API_URL=http://localhost:3000

# Or connect directly to backend (development)
# VITE_API_URL=http://localhost:3001
```

### Nginx Configuration

- **Local**: Edit `nginx.conf`
- **Docker**: Edit `nginx-docker.conf`

Key settings:

- `upstream backend_servers`: List of backend instances
- `least_conn`: Load balancing strategy (routes to instance with fewest active connections)
- `max_fails` and `fail_timeout`: Health check parameters

## 🌐 WebSocket Connection

### Single Instance Mode

Frontend connects directly to backend: `ws://localhost:3000`

### Load Balanced Mode

Frontend connects to Nginx load balancer: `ws://localhost:3000`

- Nginx routes to backend instance with **least active connections**
- Automatic failover if instance goes down
- Health checks every 30 seconds

### Architecture Flow

```
Client → Nginx (3000) → Instance 1 (3001)
                      → Instance 2 (3002)
                      → Instance 3 (3003)
                      ↓
                    Redis (coordination)
```

## 📝 Game Mechanics

- **Player Movement**: Each player controls a colored square that moves around the game canvas
- **Real-time Sync**: Player positions are synchronized across all connected clients
- **Host Privileges**: The first player to join becomes the host
  - Can start/stop audio/video streaming
  - If the host leaves, a new host is assigned automatically
- **Guest Players**: Can join the room and play, watch the host's stream if active

## 🔒 Security Notes

For production deployment:

- ✅ Update `MEDIASOUP_ANNOUNCED_IP` with your server's public IP
- ✅ Use environment variables for sensitive configuration
- ✅ Enable HTTPS/WSS for production (configure Nginx with SSL)
- ✅ Implement authentication and authorization
- ✅ Set up proper CORS policies
- ✅ Configure Redis password: `REDIS_URL=redis://:password@host:6379`
- ✅ Use firewall to restrict port access
- ✅ Enable rate limiting in Nginx
- ✅ Rotate logs and monitor disk usage

## 📈 Scaling

This architecture supports horizontal scaling. To add more instances:

1. **Add instance to Nginx config**:

```nginx
upstream backend_servers {
    least_conn;
    server localhost:3001;
    server localhost:3002;
    server localhost:3003;
    server localhost:3004;  # New instance
}
```

2. **Start new instance**:

```bash
PORT=3004 INSTANCE_ID=instance-4 REDIS_URL=redis://localhost:6379 npm run dev
```

3. **Reload Nginx**:

```bash
nginx -s reload
```

See [HORIZONTAL_SCALING.md](docs/HORIZONTAL_SCALING.md) for detailed scaling guide.

## 🐳 Docker Deployment

The included `docker-compose.yml` sets up:

- ✅ Redis (persistent storage)
- ✅ 3 Backend instances with health checks
- ✅ Nginx load balancer
- ✅ Automatic restart on failure
- ✅ Network isolation

Deploy to production:

```bash
# Update environment variables in docker-compose.yml
# Then start services
docker-compose up -d

# Scale instances (optional)
docker-compose up -d --scale backend=5
```

## 🤝 Contributing

Feel free to contribute to this project by:

- Reporting bugs
- Suggesting new features
- Submitting pull requests

## 📄 License

MIT License

## 🎓 Learning Resources

- [Vue 3 Documentation](https://vuejs.org/)
- [Phaser 3 Documentation](https://photonstorm.github.io/phaser3-docs/)
- [Colyseus Documentation](https://docs.colyseus.io/)
- [Mediasoup Documentation](https://mediasoup.org/documentation/)
- [Nginx Load Balancing](https://nginx.org/en/docs/http/load_balancing.html)
- [Redis Documentation](https://redis.io/documentation)

## 📚 Additional Documentation

- [ARCHITECTURE.md](ARCHITECTURE.md) - Detailed application architecture
- [HORIZONTAL_SCALING.md](docs/HORIZONTAL_SCALING.md) - Scaling and load balancing guide
- [Backend README](backend/README.md) - Backend-specific documentation
- [Frontend README](frontend/README.md) - Frontend-specific documentation

## 🛠️ Available Scripts

```bash
# Install
npm run install:all              # Install all dependencies

# Development - Single Instance
npm run dev                       # Run frontend + backend
npm run dev:frontend             # Run only frontend
npm run dev:backend              # Run only backend

# Development - Multiple Instances
npm run dev:instance1            # Run instance 1 (port 3001)
npm run dev:instance2            # Run instance 2 (port 3002)
npm run dev:instance3            # Run instance 3 (port 3003)
npm run dev:cluster              # Run all 3 instances in parallel

# System Control (Bash scripts)
npm run start:all                # Start complete system (Redis + Instances + Nginx)
npm run stop:all                 # Stop complete system
npm run start:instances          # Start only backend instances
npm run stop:instances           # Stop backend instances
npm run start:nginx              # Start Nginx load balancer

# Docker
npm run docker:up                # Start all services with Docker
npm run docker:down              # Stop all Docker services
npm run docker:logs              # View Docker logs
npm run docker:rebuild           # Rebuild and restart Docker services

# Build
npm run build                    # Build frontend + backend
npm run build:frontend           # Build only frontend
npm run build:backend            # Build only backend
```

---

**Note**: This is a development project focused on learning real-time multiplayer game development with **horizontal scaling** using Nginx load balancing and Redis-based distributed coordination.

## 🎯 Key Features Implemented

✅ Real-time multiplayer with Colyseus  
✅ Horizontal scaling with Nginx load balancer  
✅ Distributed coordination with Redis  
✅ Health monitoring and metrics  
✅ Docker support for easy deployment  
✅ Graceful shutdown and failover  
✅ Multiple instance management scripts

## 🚀 Quick Start Summary

**Single Instance** (simple):

```bash
npm run dev
```

**Multiple Instances with Load Balancer** (production-like):

```bash
./start-all.sh
```

**Docker** (fully containerized):

```bash
docker-compose up -d
```

Access the application at `http://localhost:5173` (frontend) and `http://localhost:3000` (backend/load balancer).

For detailed information, see [HORIZONTAL_SCALING.md](docs/HORIZONTAL_SCALING.md).
