# Documentacao de Comunicacao do Sistema

Este documento descreve a arquitetura de comunicacao entre os tres componentes principais do sistema: **Frontend**, **Backend** e **Media Server**.

## Indice

1. [Visao Geral da Arquitetura](#visao-geral-da-arquitetura)
2. [Comunicacao Frontend-Backend](#comunicacao-frontend-backend)
3. [Comunicacao Frontend-Media Server](#comunicacao-frontend-media-server)
4. [Comunicacao Backend-Media Server](#comunicacao-backend-media-server)
5. [Coordenacao via Redis](#coordenacao-via-redis)
6. [Variaveis de Ambiente](#variaveis-de-ambiente)
7. [Fluxos de Dados Completos](#fluxos-de-dados-completos)
8. [Dependencias entre Componentes](#dependencias-entre-componentes)

---

## Visao Geral da Arquitetura

```
                                    +------------------+
                                    |     Clients      |
                                    +--------+---------+
                                             |
                    +------------------------+------------------------+
                    |                        |                        |
                    v                        v                        v
           +----------------+       +----------------+       +----------------+
           |    Frontend    |       |    Frontend    |       |    Frontend    |
           |   (Vue 3)      |       |   (Vue 3)      |       |   (Vue 3)      |
           +-------+--------+       +-------+--------+       +-------+--------+
                   |                        |                        |
                   |   WebSocket (Colyseus) |   REST API             |
                   |   + REST Discovery     |                        |
                   |                        |                        |
                   +------------------------+------------------------+
                                            |
                                            v
                                   +-----------------+
                                   |     Nginx       |
                                   | (Load Balancer) |
                                   |   Port 3000     |
                                   +--------+--------+
                                            |
                    +-----------------------+-----------------------+
                    |                       |                       |
                    v                       v                       v
           +----------------+      +----------------+      +----------------+
           |   Backend      |      |   Backend      |      |   Backend      |
           |  Instance 1    |      |  Instance 2    |      |  Instance 3    |
           |   Port 3001    |      |   Port 3002    |      |   Port 3003    |
           +-------+--------+      +-------+--------+      +-------+--------+
                   |                       |                       |
                   +-----------------------+-----------------------+
                                           |
                                           v
                                   +-----------------+
                                   |      Redis      |
                                   | (Coordenacao)   |
                                   |   Port 6379     |
                                   +--------+--------+
                                            |
                                            v
                                   +-----------------+
                                   |  Media Server   |
                                   |  (Mediasoup)    |
                                   |   Port 4000     |
                                   +-----------------+
```

### Protocolos Utilizados

| Comunicacao                    | Protocolo           | Porta         |
|-------------------------------|---------------------|---------------|
| Frontend <-> Backend          | WebSocket (Colyseus)| 3000 (Nginx)  |
| Frontend <-> Backend          | HTTP REST           | 3000 (Nginx)  |
| Frontend <-> Media Server     | WebSocket           | 4000          |
| Frontend <-> Media Server     | WebRTC              | 10000-10100   |
| Backend <-> Media Server      | HTTP REST           | 4000          |
| Backend <-> Redis             | Redis Protocol      | 6379          |
| Media Server <-> Redis        | Redis Protocol      | 6379          |

---

## Comunicacao Frontend-Backend

### Conexao WebSocket (Colyseus)

O frontend se conecta ao backend via Colyseus para sincronizacao de estado em tempo real.

**Configuracao:**
```typescript
// Frontend: src/services/ColyseusClient.ts
const wsUrl = import.meta.env.VITE_WS_URL || 'ws://localhost:3000'
const client = new Colyseus.Client(wsUrl)
```

**Operacoes Principais:**

#### Criar Sala
```typescript
// Host cria nova sala
const room = await client.create("game_room")
```

#### Entrar em Sala Existente
```typescript
// Guest entra em sala pelo ID
const room = await client.joinById(roomId)
```

### Endpoints REST API

Base URL: `http://localhost:3000` (via Nginx)

| Endpoint                      | Metodo | Descricao                          | Resposta                                    |
|------------------------------|--------|-------------------------------------|---------------------------------------------|
| `/api/discover/:roomId`       | GET    | Descobre instancia da sala         | `{url, instance}`                          |
| `/api/discover?roomId=X`      | GET    | Alternativa para descoberta        | `{url, instance}`                          |
| `/api/discover?instanceId=X`  | GET    | Lista salas de uma instancia       | `{instance, rooms}`                        |
| `/api`                        | GET    | Estado completo do cluster         | `{cluster, instances, rooms, metrics}`     |
| `/health`                     | GET    | Health check com metricas          | `{status, cpu, memory, rooms, players}`    |
| `/metrics`                    | GET    | Metricas do cluster                | Estatisticas detalhadas                     |
| `/instance`                   | GET    | Info da instancia atual            | `{instanceId, port, rooms, players}`       |

### Mensagens Colyseus

#### Mensagens do Servidor para Clientes

```typescript
// Novo jogador entrou
room.onMessage("player_joined", (message) => {
  // message: {playerId: string, isHost: boolean}
})

// Novo host definido
room.onMessage("new_host", (message) => {
  // message: {hostId: string}
})
```

#### Mensagens dos Clientes para Servidor

```typescript
// Movimento do jogador
room.send("player_move", {x, y, vx, vy})

// Iniciar streaming
room.send("start_streaming", {})

// Parar streaming
room.send("stop_streaming", {})
```

### Estado Sincronizado (Colyseus Schema)

```typescript
// GameState - Estado principal da sala
{
  players: MapSchema<Player>,      // Jogadores na sala
  sceneryItems: MapSchema<SceneryItem>,  // Itens do cenario
  isStreaming: boolean,            // Se streaming esta ativo
  mediaServiceUrl: string          // URL do media server
}

// Player - Estado de cada jogador
{
  x: number,
  y: number,
  vx: number,
  vy: number,
  isHost: boolean
}
```

---

## Comunicacao Frontend-Media Server

### Conexao WebSocket

O frontend se conecta diretamente ao media server para streaming de audio/video.

**Configuracao:**
```typescript
// URL recebida do estado do GameRoom
const mediaServiceUrl = room.state.mediaServiceUrl
// Exemplo: "ws://localhost:4000"

// Frontend: src/services/MediasoupClient.ts
await mediasoupClient.connect(mediaServiceUrl, roomId, sessionId, isProducer)
```

### Protocolo de Mensagens

#### Mensagens do Frontend para Media Server

| Mensagem                 | Payload                                      | Descricao                         |
|-------------------------|----------------------------------------------|-----------------------------------|
| `join-as-producer`       | `{roomId, sessionId}`                       | Host entra como produtor          |
| `join-as-consumer`       | `{roomId, sessionId, rtpCapabilities}`      | Viewer entra como consumidor      |
| `create-producer-transport` | `{roomId}`                               | Cria transport de envio           |
| `create-consumer-transport` | `{roomId}`                               | Cria transport de recebimento     |
| `connect-transport`      | `{transportId, dtlsParameters}`             | Conecta transport                 |
| `produce`                | `{transportId, kind, rtpParameters}`        | Inicia producao de track          |
| `consume`                | `{transportId, producerId, rtpCapabilities}`| Consome um producer               |
| `resume-consumer`        | `{consumerId}`                              | Resume consumo                    |
| `get-producers`          | `{roomId}`                                  | Lista producers ativos            |
| `stop-producing`         | `{producerId}`                              | Para producao de track            |
| `stop-all-producing`     | `{}`                                        | Para toda producao                |

#### Mensagens do Media Server para Frontend

| Mensagem                 | Payload                                      | Descricao                         |
|-------------------------|----------------------------------------------|-----------------------------------|
| `router-capabilities`    | `{rtpCapabilities}`                         | Capacidades do router             |
| `transport-created`      | `{id, iceParameters, iceCandidates, dtlsParameters}` | Transport criado         |
| `transport-connected`    | `{}`                                        | Transport conectado               |
| `producer-created`       | `{producerId, kind}`                        | Producer criado                   |
| `consumer-created`       | `{consumerId, producerId, kind, rtpParameters}` | Consumer criado               |
| `consumer-resumed`       | `{}`                                        | Consumer resumido                 |
| `producers-list`         | `{producerIds}`                             | Lista de producers                |
| `all-producers-stopped`  | `{producerIds}`                             | Todos producers parados           |
| `error`                  | `{message}`                                 | Erro ocorrido                     |
| `new-producer`           | `{producerId, kind}`                        | Broadcast: novo producer          |
| `producer-closed`        | `{producerId}`                              | Broadcast: producer fechou        |

### WebRTC Data Channel

Apos estabelecer a conexao WebSocket, a comunicacao de midia acontece via WebRTC:

- **ICE Candidates**: Trocados via WebSocket para estabelecer conexao P2P
- **DTLS Parameters**: Usados para conexao segura
- **RTP/RTCP**: Streams de audio/video via portas UDP 10000-10100

---

## Comunicacao Backend-Media Server

### Registro de Sala via HTTP

Quando uma sala e criada no backend, ela e registrada no media server.

**Fluxo:**
```typescript
// Backend: src/rooms/GameRoom.ts
private async registerWithMediaServer() {
  const mediaUrl = process.env.MEDIA_SERVICE_URL || "ws://localhost:4000"
  const url = new URL(mediaUrl)
  const registrationUrl = `http://${url.hostname}:${url.port}/rooms/${this.roomId}/register`

  await fetch(registrationUrl, {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify({roomId: this.roomId, instanceId: this.instanceId})
  })
}
```

### Endpoints do Media Server

| Endpoint                     | Metodo | Descricao                  | Resposta                                   |
|-----------------------------|--------|----------------------------|--------------------------------------------|
| `/rooms/:roomId/register`    | POST   | Registra sala              | `{success, roomId, mediaServerUrl}`       |
| `/rooms/:roomId/unregister`  | POST   | Remove registro da sala    | `{success}`                               |
| `/health`                    | GET    | Health check               | `{status, rooms, producers, consumers}`   |

### Ciclo de Vida da Sala

```
GameRoom.onCreate()
    |
    +---> registerWithMediaServer()
    |         |
    |         +---> POST /rooms/{roomId}/register
    |
    v
GameRoom ativa (sincronizando estado)
    |
    v
GameRoom.onDispose()
    |
    +---> unregisterFromMediaServer()
              |
              +---> POST /rooms/{roomId}/unregister
```

---

## Coordenacao via Redis

Redis atua como fonte unica de verdade para estado distribuido.

### Estrutura de Chaves - Salas

```
rooms:{roomId}:instance        → "instance-1"
rooms:{roomId}:metadata        → Hash {
                                   roomId,
                                   instanceId,
                                   hostSessionId,
                                   playerCount,
                                   isStreaming,
                                   createdAt,
                                   updatedAt
                                 }
rooms:{roomId}:players         → Set [sessionId1, sessionId2, ...]
room:creation:lock:{roomId}    → Lock para criacao atomica
```

### Estrutura de Chaves - Instancias

```
instances:{instanceId}:info          → Hash {
                                        instanceId,
                                        host,
                                        port,
                                        publicUrl,
                                        activeRooms,
                                        totalPlayers,
                                        cpu,
                                        memory,
                                        status
                                      }
instances:{instanceId}:heartbeat     → timestamp
instances:{instanceId}:rooms         → Set [roomId1, roomId2, ...]
```

### Estrutura de Chaves - Media Server

```
media:room:{roomId}            → Hash {
                                   roomId,
                                   mediaServerUrl,
                                   hostSessionId,
                                   isStreaming,
                                   createdAt
                                 }
media:room:{roomId}:consumers  → Set [sessionId1, sessionId2, ...]
```

### Operacoes Redis Principais

#### Backend (RedisCoordinator)

```typescript
// Registrar sala
await redis.hset(`rooms:${roomId}:metadata`, {...})
await redis.set(`rooms:${roomId}:instance`, instanceId)

// Descobrir sala
const instanceId = await redis.get(`rooms:${roomId}:instance`)

// Heartbeat
await redis.set(`instances:${instanceId}:heartbeat`, Date.now())
```

#### Media Server (RedisService)

```typescript
// Registrar host de streaming
await redis.hset(`media:room:${roomId}`, {
  hostSessionId,
  isStreaming: true
})

// Adicionar consumer
await redis.sadd(`media:room:${roomId}:consumers`, sessionId)
```

---

## Variaveis de Ambiente

### Frontend (`frontend/.env`)

```env
# URL do WebSocket (Colyseus via Nginx)
VITE_WS_URL=ws://localhost:3000

# URL da API REST
VITE_API_URL=http://localhost:3000

# Nota: URL do Media Server e recebida dinamicamente via estado do GameRoom
```

### Backend (`backend/.env`)

```env
# Porta do servidor
PORT=3001

# Identificador unico da instancia
INSTANCE_ID=instance-1

# URL do Redis
REDIS_URL=redis://localhost:6379

# URL publica desta instancia
PUBLIC_URL=http://localhost:3001

# URL do Media Server (comunicacao interna)
MEDIA_SERVICE_URL=ws://localhost:4000

# URL do Media Server (enviada para clientes)
PUBLIC_MEDIA_SERVICE_URL=ws://localhost:4000
```

### Media Server (`media-server/.env`)

```env
# Porta do servidor
PORT=4000

# URL do Redis
REDIS_URL=redis://localhost:6379

# IP anunciado para WebRTC
ANNOUNCED_IP=127.0.0.1

# Range de portas RTC
RTC_MIN_PORT=10000
RTC_MAX_PORT=10100

# Numero de workers mediasoup (0 = auto)
NUM_WORKERS=0
```

---

## Fluxos de Dados Completos

### Fluxo 1: Criacao de Sala

```
1. Host clica "Criar Sala"
   |
   v
2. Frontend: gameStore.connectToRoom() [sem roomId]
   |
   v
3. Frontend: Colyseus.Client(ws://localhost:3000).create("game_room")
   |
   v
4. Nginx: Roteia para instancia com menos conexoes
   |
   v
5. Backend Instance: GameRoom.onCreate()
   |
   +---> 5a. Registra sala no Redis
   |          redis.hset("rooms:{roomId}:metadata", {...})
   |          redis.set("rooms:{roomId}:instance", "instance-1")
   |
   +---> 5b. Registra no Media Server
   |          POST http://localhost:4000/rooms/{roomId}/register
   |
   +---> 5c. Define mediaServiceUrl no estado
              state.mediaServiceUrl = "ws://localhost:4000"
   |
   v
6. Frontend: Recebe estado inicial
   |
   +---> Armazena roomId
   +---> Armazena mediaServiceUrl
   +---> Inicia Phaser game
```

### Fluxo 2: Entrada em Sala Existente

```
1. Guest digita Room ID
   |
   v
2. Frontend: gameStore.connectToRoom(roomId)
   |
   v
3. Frontend: GET /api/discover/{roomId}
   |
   v
4. Backend: Consulta Redis
   |          redis.get("rooms:{roomId}:instance")
   |
   v
5. Backend: Retorna {url: "ws://localhost:3002", instance: "instance-2"}
   |
   v
6. Frontend: Conecta diretamente na instancia correta
   |          Colyseus.Client("ws://localhost:3002").joinById(roomId)
   |
   v
7. Backend Instance 2: GameRoom.onJoin(client)
   |
   +---> 7a. Adiciona jogador ao Redis
   |          redis.sadd("rooms:{roomId}:players", sessionId)
   |
   +---> 7b. Atualiza contagem
   |          redis.hset("rooms:{roomId}:metadata", {playerCount})
   |
   +---> 7c. Broadcast para todos
              room.broadcast("player_joined", {playerId, isHost: false})
   |
   v
8. Frontend: Recebe estado completo
   |
   +---> Renderiza jogadores existentes
   +---> Inicia sincronizacao de posicao
```

### Fluxo 3: Host Inicia Streaming

```
1. Host clica "Iniciar Stream"
   |
   v
2. Frontend: streamStore.startStreaming()
   |
   v
3. Frontend: mediaStream.connectAsProducer(mediaServiceUrl, roomId, sessionId)
   |
   v
4. Frontend: Abre WebSocket para ws://localhost:4000
   |
   v
5. Media Server: Aceita conexao
   |
   v
6. Frontend: mediasoupClient.joinAsProducer({roomId, sessionId})
   |
   v
7. Media Server:
   |
   +---> 7a. Verifica sala no Redis
   +---> 7b. Cria/obtem room no mediasoup
   +---> 7c. Retorna {routerCapabilities}
   |
   v
8. Frontend: mediasoupClient.createSendTransport()
   |
   v
9. Media Server: Cria WebRTC transport
   |             Retorna {id, iceParameters, iceCandidates, dtlsParameters}
   |
   v
10. Frontend: Conecta transport + Obtem stream local
    |
    v
11. Frontend: mediasoupClient.produce(videoTrack)
    |          mediasoupClient.produce(audioTrack)
    |
    v
12. Media Server:
    |
    +---> 12a. Cria producers no mediasoup
    +---> 12b. Atualiza Redis: setHostSession(roomId, sessionId)
    +---> 12c. Broadcast: {type: "new-producer", producerId, kind}
    |
    v
13. Frontend: room.send("start_streaming")
    |
    v
14. Backend: GameRoom.handleStartStreaming()
    |
    +---> state.isStreaming = true
    +---> Redis: hset("rooms:{roomId}:metadata", {isStreaming: true})
```

### Fluxo 4: Viewer Assiste Stream

```
1. Viewer ja esta na sala e ve que streaming esta ativo
   |          (state.isStreaming === true)
   |
   v
2. Frontend: streamStore.startWatching()
   |
   v
3. Frontend: mediaStream.connectAsConsumer(mediaServiceUrl, roomId, sessionId)
   |
   v
4. Frontend: Abre WebSocket para ws://localhost:4000
   |
   v
5. Media Server: Aceita conexao
   |
   v
6. Frontend: mediasoupClient.joinAsConsumer(rtpCapabilities)
   |
   v
7. Media Server:
   |
   +---> 7a. Adiciona consumer ao Redis
   |          redis.sadd("media:room:{roomId}:consumers", sessionId)
   +---> 7b. Retorna {routerCapabilities}
   |
   v
8. Frontend: mediasoupClient.createRecvTransport()
   |
   v
9. Media Server: Cria WebRTC transport para consumer
   |             Retorna {id, iceParameters, iceCandidates, dtlsParameters}
   |
   v
10. Frontend: mediasoupClient.getAvailableProducers()
    |
    v
11. Media Server: Retorna lista de producer IDs ativos
    |
    v
12. Para cada producerId:
    |
    +---> Frontend: mediasoupClient.consume(producerId)
    |     |
    |     v
    +---> Media Server: Cria consumer para o producer
    |     |             Retorna {consumerId, kind, rtpParameters}
    |     |
    |     v
    +---> Frontend: mediasoupClient.request("resume-consumer", {consumerId})
    |     |
    |     v
    +---> Frontend: Adiciona track ao remoteStream
    |
    v
13. Frontend: Exibe video no StreamPanel.vue
    |
    v
14. Frontend: Escuta eventos "new-producer"
    |          Quando host adiciona novo track, consome automaticamente
```

---

## Dependencias entre Componentes

### Matriz de Dependencias

```
                    +-----------+-----------+--------------+--------+
                    | Frontend  | Backend   | Media Server | Redis  |
+-------------------+-----------+-----------+--------------+--------+
| Frontend          |     -     |  Depende  |   Depende    |   -    |
| Backend           |     -     |     -     |   Depende    | Depende|
| Media Server      |     -     |     -     |      -       | Depende|
| Redis             |     -     |     -     |      -       |   -    |
+-------------------+-----------+-----------+--------------+--------+
```

### Dependencias Detalhadas

#### Frontend Depende de:

1. **Backend (Colyseus)**
   - Criacao/entrada em salas
   - Sincronizacao de estado do jogo
   - Recebimento da URL do media server
   - Informacoes sobre jogadores

2. **Backend (REST API)**
   - Discovery de instancia para salas existentes
   - Health checks e metricas

3. **Media Server**
   - Streaming de video/audio
   - Conexao WebRTC para producao/consumo

#### Backend Depende de:

1. **Redis**
   - Registro e descoberta de salas
   - Coordenacao entre instancias
   - Armazenamento de metricas
   - Heartbeat de instancias

2. **Media Server**
   - Registro de salas para streaming
   - Notificacao de ciclo de vida da sala

#### Media Server Depende de:

1. **Redis**
   - Rastreamento de hosts de streaming
   - Lista de consumers por sala
   - Estado de streaming

### Ordem de Inicializacao

Para o sistema funcionar corretamente, os componentes devem iniciar nesta ordem:

```
1. Redis
   |
   +---> Deve estar rodando antes de qualquer outro componente
   |
   v
2. Media Server
   |
   +---> Conecta ao Redis
   +---> Aguarda registros de salas
   |
   v
3. Backend Instances (1, 2, 3...)
   |
   +---> Conectam ao Redis
   +---> Registram-se como instancias ativas
   +---> Iniciam heartbeat
   |
   v
4. Nginx (Load Balancer)
   |
   +---> Configura upstream para instancias backend
   |
   v
5. Frontend
   |
   +---> Conecta via Nginx ao backend
   +---> Recebe URL do media server do estado do jogo
```

### Tolerancia a Falhas

| Componente Falho | Impacto                                              | Recuperacao                        |
|-----------------|------------------------------------------------------|-----------------------------------|
| Frontend        | Usuario afetado perde conexao                        | Reconexao automatica              |
| Backend Instance| Jogadores daquela instancia desconectados           | Nginx roteia para outras instancias|
| Media Server    | Streaming para de funcionar                          | Reconexao quando disponivel       |
| Redis           | Sistema inteiro fica indisponivel                    | Requer restart do Redis           |
| Nginx           | Novos clientes nao conseguem conectar               | Conexoes diretas ainda funcionam  |

---

## Bibliotecas e Tecnologias

### Frontend

| Biblioteca          | Versao  | Uso                              |
|--------------------|---------|----------------------------------|
| Vue 3              | 3.x     | Framework UI                     |
| Pinia              | 2.x     | Gerenciamento de estado          |
| Colyseus.js        | 0.15.x  | Cliente multiplayer              |
| mediasoup-client   | 3.x     | Cliente WebRTC                   |
| Phaser 3           | 3.x     | Engine de jogo                   |
| Vite               | 5.x     | Build tool                       |

### Backend

| Biblioteca          | Versao  | Uso                              |
|--------------------|---------|----------------------------------|
| Colyseus           | 0.15.x  | Servidor multiplayer             |
| Express            | 4.x     | Servidor HTTP                    |
| ioredis            | 5.x     | Cliente Redis                    |
| TypeScript         | 5.x     | Linguagem                        |

### Media Server

| Biblioteca          | Versao  | Uso                              |
|--------------------|---------|----------------------------------|
| mediasoup          | 3.x     | Servidor SFU WebRTC              |
| ws                 | 8.x     | Servidor WebSocket               |
| Express            | 4.x     | Servidor HTTP                    |
| ioredis            | 5.x     | Cliente Redis                    |
| TypeScript         | 5.x     | Linguagem                        |

---

## Diagrama de Sequencia - Sessao Completa

```
Frontend(Host)     Frontend(Viewer)     Nginx     Backend     MediaServer     Redis
     |                   |                |           |             |            |
     |--create room----->|                |           |             |            |
     |                   |                |---------->|             |            |
     |                   |                |           |--register-->|            |
     |                   |                |           |             |--save----->|
     |                   |                |           |<--ok--------|            |
     |                   |                |           |--save room-------------->|
     |<--room created----|----------------|-----------|             |            |
     |                   |                |           |             |            |
     |                   |--join room---->|           |             |            |
     |                   |                |--discover>|             |            |
     |                   |                |           |--get--------|----------->|
     |                   |                |           |<------------|--instance--|
     |                   |                |<--url-----|             |            |
     |                   |--connect-------|---------->|             |            |
     |                   |<--joined-------|-----------|             |            |
     |                   |                |           |             |            |
     |--start stream-----|----------------|---------->|             |            |
     |                   |                |           |--update-----|----------->|
     |--connect media----|----------------|-----------|------------>|            |
     |--join producer----|----------------|-----------|------------>|            |
     |                   |                |           |             |--save----->|
     |<--transport-------|----------------|-----------|-------------|            |
     |--produce----------|----------------|-----------|------------>|            |
     |                   |                |           |             |--notify--->|
     |                   |<--new producer-|-----------|-------------|            |
     |                   |                |           |             |            |
     |                   |--connect media-|-----------|------------>|            |
     |                   |--join consumer-|-----------|------------>|            |
     |                   |                |           |             |--save----->|
     |                   |<--transport----|-----------|-------------|            |
     |                   |--consume-------|-----------|------------>|            |
     |                   |<--stream-------|-----------|-------------|            |
     |                   |                |           |             |            |
```

---

## Conclusao

Este sistema utiliza uma arquitetura distribuida com tres camadas principais:

1. **Camada de Jogo (Backend)**: Gerencia estado do jogo, jogadores e sincronizacao via Colyseus
2. **Camada de Midia (Media Server)**: Gerencia streaming de video/audio via mediasoup/WebRTC
3. **Camada de Coordenacao (Redis)**: Mantem estado distribuido e permite descoberta de servicos

A separacao entre backend de jogo e media server permite escalar cada componente independentemente conforme a demanda.
