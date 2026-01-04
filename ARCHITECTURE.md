# Arquitetura da Aplicação - Colyseus e WebRTC Streaming

## Visão Geral

Esta aplicação implementa um sistema multiplayer em tempo real usando **Colyseus** para sincronização de estado de jogo e **Mediasoup** (WebRTC) para streaming de áudio/vídeo do host para os participantes (guests).

---

## 1. Fluxo de Inicialização da Sala Colyseus

### 1.1 Diagrama de Sequência - Criação/Entrada na Sala

```mermaid
sequenceDiagram
    participant User as Usuário
    participant GV as GameView.vue
    participant GS as GameStore
    participant CC as Colyseus Client
    participant CS as Colyseus Server
    participant GR as GameRoom
    participant MM as MediasoupManager

    User->>GV: Acessa /game/:roomId?
    activate GV
    
    GV->>GV: onMounted()
    GV->>GS: connectToRoom(roomId?)
    activate GS
    
    alt Criar nova sala (sem roomId)
        GS->>CC: client.create('game_room')
        CC->>CS: Criar sala
        CS->>GR: onCreate()
        GR->>MM: initialize()
        MM->>MM: createWorker() + createRouter()
        MM-->>GR: Router criado
        GR->>GR: setState(new GameState())
        GR->>GR: Configurar handlers de mensagens
        GR-->>CS: Sala criada
        CS-->>CC: Room object
        GS->>GS: isHost = true
    else Entrar em sala existente (com roomId)
        GS->>CC: client.joinById(roomId)
        CC->>CS: Entrar na sala
        CS->>GR: onJoin(client)
        GR->>GR: Criar Player
        GR->>GR: state.players.set(sessionId, player)
        GR-->>CS: Broadcast 'player_joined'
        CS-->>CC: Room object
        GS->>GS: isHost = false
    end
    
    CC-->>GS: room
    GS->>GS: roomId = room.id
    GS->>GS: Criar WebRTCService
    GS->>GS: webRTCService.setRoom(room)
    GS->>GS: Configurar listeners de estado
    
    alt Guest (não é host)
        GS->>GS: setTimeout(() => initializeConsumer(), 500ms)
        Note over GS: Delay para garantir setup do WebRTC
    end
    
    GS-->>GV: Conexão estabelecida
    GV->>GV: initGame(gameContainer, gameStore)
    
    alt Guest
        GV->>GV: setupWebRTCTrackListener()
        GV->>GV: window.addEventListener('webrtc-track')
    end
    
    GV->>GV: Escutar mensagens 'host_streaming'
    deactivate GS
    deactivate GV
```

### 1.2 Explicação Detalhada - Inicialização

#### **Passo 1: Montagem do Componente GameView**
- O usuário navega para `/game` (nova sala) ou `/game/:roomId` (sala existente)
- Vue.js executa o hook `onMounted()` do componente GameView.vue
- O `roomId` é extraído dos parâmetros da rota

#### **Passo 2: Conexão com Colyseus**
No `gameStore.ts`, a função `connectToRoom()` é chamada:

```typescript
const connectToRoom = async (existingRoomId?: string) => {
  if (existingRoomId) {
    // Entrar em sala existente
    room.value = await client.joinById(existingRoomId);
  } else {
    // Criar nova sala
    room.value = await client.create('game_room');
    isHost.value = true;
  }
  roomId.value = room.value.id;
}
```

#### **Passo 3: Servidor Colyseus - GameRoom**
No backend (`GameRoom.ts`):

**onCreate()**: Executado quando uma sala é criada
- Inicializa o estado do jogo: `setState(new GameState())`
- Cria e inicializa o `MediasoupManager` (worker + router do Mediasoup)
- Configura handlers de mensagens para movimentação de jogadores e WebRTC

**onJoin()**: Executado quando um cliente entra na sala
- Primeiro jogador se torna o host
- Cria objeto `Player` e adiciona ao estado
- Envia broadcast `player_joined` para todos os clientes
- Se já existem producers de mídia, notifica o novo cliente

#### **Passo 4: Inicialização do WebRTC Service**
De volta ao frontend (`gameStore.ts`):
- `webRTCService.setRoom(room)`: Associa a sala Colyseus ao serviço WebRTC
- Configura message handlers para mensagens Mediasoup
- Se for guest: agenda `initializeConsumer()` para preparar recebimento de stream

#### **Passo 5: Configuração do GameView**
- Inicializa o Phaser game (canvas de jogo)
- Se for guest: configura listener para eventos `webrtc-track` (recebimento de mídia)
- Escuta mensagens `host_streaming` para saber quando o host inicia/para stream

---

## 2. Fluxo de Streaming WebRTC

### 2.1 Diagrama de Sequência - Iniciar Stream (Host)

```mermaid
sequenceDiagram
    participant Host as Host (GameView)
    participant GS as GameStore
    participant WS as WebRTCService
    participant Room as Colyseus Room
    participant Server as GameRoom Server
    participant MM as MediasoupManager
    participant Guests as Guests

    Host->>Host: Clica "Start Stream"
    Host->>Host: getUserMedia({video, audio})
    activate Host
    Host->>Host: Obtém MediaStream
    Host->>Host: localVideoElement.srcObject = stream
    
    Host->>GS: startStream(stream)
    activate GS
    GS->>WS: initializeAsProducer(stream)
    activate WS
    
    Note over WS: 1. Obter RTP Capabilities
    WS->>Room: send('getRouterRtpCapabilities')
    Room->>Server: Message received
    Server->>MM: router.rtpCapabilities
    MM-->>Server: rtpCapabilities
    Server->>Room: send('routerRtpCapabilities', caps)
    Room-->>WS: routerRtpCapabilities
    WS->>WS: device.load({routerRtpCapabilities})
    
    Note over WS: 2. Criar Producer Transport
    WS->>Room: send('createProducerTransport')
    Room->>Server: Message received
    Server->>MM: createWebRtcTransport()
    MM-->>Server: Transport criado
    Server->>Server: producerTransport = transport
    Server->>Room: send('producerTransportCreated', params)
    Room-->>WS: producerTransportCreated
    WS->>WS: device.createSendTransport(params)
    WS->>WS: Configurar evento 'connect'
    WS->>WS: Configurar evento 'produce'
    
    Note over WS: 3. Produzir Vídeo
    WS->>WS: producerTransport.produce({track: videoTrack})
    WS->>WS: Evento 'connect' disparado
    WS->>Room: send('connectProducerTransport', {dtlsParameters})
    Room->>Server: Message received
    Server->>Server: producerTransport.connect(dtlsParameters)
    Server->>Room: send('producerTransportConnected')
    
    WS->>WS: Evento 'produce' disparado
    WS->>Room: send('produce', {kind, rtpParameters})
    Room->>Server: Message received
    Server->>Server: producer = producerTransport.produce()
    Server->>Server: producers.set(producer.id, producer)
    Server->>Room: send('produced', {id, kind})
    Room-->>WS: produced
    WS->>WS: Producer criado
    
    Note over WS: 4. Produzir Áudio (mesmo processo)
    WS->>WS: producerTransport.produce({track: audioTrack})
    Note over WS: ... repete conectar e produzir
    
    deactivate WS
    GS->>Room: send('start_stream')
    Room->>Server: Message received
    Server->>Guests: broadcast('host_streaming', {streaming: true})
    deactivate GS
    
    Guests->>Guests: Recebe 'host_streaming'
    Guests->>Guests: isReceivingStream = true
    deactivate Host
```

### 2.2 Diagrama de Sequência - Consumir Stream (Guest)

```mermaid
sequenceDiagram
    participant Guest as Guest (GameView)
    participant GS as GameStore
    participant WS as WebRTCService
    participant Room as Colyseus Room
    participant Server as GameRoom Server
    participant MM as MediasoupManager

    Note over Guest: Executa após conectar (500ms delay)
    Guest->>GS: initializeConsumer() automático
    activate Guest
    GS->>WS: initializeAsConsumer()
    activate WS
    
    Note over WS: 1. Obter RTP Capabilities
    WS->>Room: send('getRouterRtpCapabilities')
    Room->>Server: Message received
    Server->>MM: router.rtpCapabilities
    MM-->>Server: rtpCapabilities
    Server->>Room: send('routerRtpCapabilities', caps)
    Room-->>WS: routerRtpCapabilities
    WS->>WS: device.load({routerRtpCapabilities})
    
    Note over WS: 2. Criar Consumer Transport
    WS->>Room: send('createConsumerTransport')
    Room->>Server: Message received
    Server->>MM: createWebRtcTransport()
    MM-->>Server: Transport criado
    Server->>Server: consumerTransports.set(sessionId, transport)
    Server->>Room: send('consumerTransportCreated', params)
    Room-->>WS: consumerTransportCreated
    WS->>WS: device.createRecvTransport(params)
    WS->>WS: Configurar evento 'connect'
    
    deactivate WS
    deactivate Guest
    
    Note over Server: Quando host produz mídia
    Server->>Room: broadcast('newProducer', {producerId, kind})
    Room->>Guest: newProducer
    activate Guest
    Guest->>WS: Recebe 'newProducer'
    activate WS
    
    Note over WS: 3. Consumir Mídia
    WS->>Room: send('consume', {producerId, rtpCapabilities})
    Room->>Server: Message received
    Server->>MM: router.canConsume()?
    MM-->>Server: true/false
    Server->>Server: consumer = transport.consume({producerId, rtpCapabilities})
    Server->>Server: consumers.set(sessionId, consumer)
    Server->>Room: send('consumed', {id, producerId, kind, rtpParameters})
    Room-->>WS: consumed
    
    WS->>WS: Evento 'connect' disparado (se necessário)
    WS->>Room: send('connectConsumerTransport', {dtlsParameters})
    Room->>Server: Message received
    Server->>Server: consumerTransport.connect(dtlsParameters)
    Server->>Room: send('consumerTransportConnected')
    
    WS->>WS: consumerTransport.consume({id, producerId, kind, rtpParameters})
    WS->>WS: consumer = await consume()
    WS->>WS: consumers.set(consumer.id, consumer)
    WS->>WS: consumer.track.enabled = true
    
    Note over WS: 4. Emitir Track para UI
    WS->>Guest: window.dispatchEvent('webrtc-track', {track, kind})
    deactivate WS
    
    Guest->>Guest: setupWebRTCTrackListener recebe evento
    Guest->>Guest: remoteStream.addTrack(track)
    Guest->>Guest: remoteVideoElement.srcObject = remoteStream
    Guest->>Guest: remoteVideoElement.play()
    Guest->>Guest: isReceivingStream = true
    deactivate Guest
```

### 2.3 Explicação Detalhada - Streaming

#### **PRODUTOR (Host)**

**Fase 1: Obter Mídia do Dispositivo**
```typescript
// GameView.vue - startStreaming()
const stream = await navigator.mediaDevices.getUserMedia({
  video: true,
  audio: true,
});
```

**Fase 2: Inicializar Producer**
```typescript
// gameStore.ts - startStream()
await webRTCService.initializeAsProducer(stream);
```

**Fase 3: Carregar Capacidades do Router**
- Client → Server: `getRouterRtpCapabilities`
- Server → Client: `routerRtpCapabilities`
- Device carrega capacidades: `device.load(rtpCapabilities)`

**Fase 4: Criar Transport de Produção**
- Client → Server: `createProducerTransport`
- Server cria WebRtcTransport via Mediasoup
- Server → Client: `producerTransportCreated` com parâmetros ICE/DTLS
- Client cria `sendTransport`: `device.createSendTransport(params)`

**Fase 5: Produzir Tracks (Vídeo e Áudio)**
- Client chama `producerTransport.produce({ track })`
- **Evento 'connect'**: Envia `dtlsParameters` para servidor
- **Evento 'produce'**: Envia `rtpParameters` para servidor
- Server cria Producer no Mediasoup
- Server armazena producer e envia confirmação
- Server faz broadcast `newProducer` para outros clientes

**Fase 6: Notificar Início do Stream**
- Client → Server: `start_stream`
- Server → Guests: broadcast `host_streaming: true`

#### **CONSUMIDOR (Guest)**

**Fase 1: Inicialização Automática**
- Após conectar na sala, guest aguarda 500ms
- Chama `initializeConsumer()` automaticamente

**Fase 2: Carregar Capacidades do Router**
- Mesmo processo do producer
- Device carrega `rtpCapabilities`

**Fase 3: Criar Transport de Consumo**
- Client → Server: `createConsumerTransport`
- Server cria WebRtcTransport
- Client cria `recvTransport`: `device.createRecvTransport(params)`

**Fase 4: Aguardar Notificação de Producer**
- Quando host produz mídia, guest recebe `newProducer`
- Ou se já existem producers quando entra na sala

**Fase 5: Consumir Mídia**
- Client → Server: `consume` com `producerId` e suas `rtpCapabilities`
- Server valida com `router.canConsume()`
- Server cria Consumer: `transport.consume({ producerId, rtpCapabilities })`
- Server → Client: `consumed` com parâmetros do consumer

**Fase 6: Criar Consumer Local e Obter Track**
```typescript
// WebRTCService.ts - handleConsumed()
const consumer = await this.consumerTransport.consume({
  id, producerId, kind, rtpParameters
});
consumer.track.enabled = true;

// Emitir evento para UI
window.dispatchEvent(new CustomEvent('webrtc-track', {
  detail: { track: consumer.track, kind }
}));
```

**Fase 7: Renderizar na UI**
```typescript
// GameView.vue - setupWebRTCTrackListener()
window.addEventListener('webrtc-track', (event) => {
  const { track, kind } = event.detail;
  remoteStream.value.addTrack(track);
  remoteVideoElement.value.srcObject = remoteStream.value;
  remoteVideoElement.value.play();
});
```

---

## 3. Arquitetura de Componentes

### 3.1 Diagrama de Componentes

```
┌─────────────────────────────────────────────────────────────┐
│                        FRONTEND                              │
├─────────────────────────────────────────────────────────────┤
│                                                               │
│  ┌────────────────┐                                          │
│  │  GameView.vue  │                                          │
│  │  (UI Component)│                                          │
│  └───────┬────────┘                                          │
│          │                                                    │
│          │ uses                                               │
│          ▼                                                    │
│  ┌────────────────┐         ┌──────────────────┐            │
│  │  gameStore.ts  │◄────────┤ WebRTCService.ts │            │
│  │  (Pinia Store) │  owns   │  (WebRTC Logic)  │            │
│  └───────┬────────┘         └──────────────────┘            │
│          │                                                    │
│          │ uses                                               │
│          ▼                                                    │
│  ┌──────────────────┐                                        │
│  │ Colyseus Client  │                                        │
│  │  (WebSocket)     │                                        │
│  └─────────┬────────┘                                        │
│            │                                                  │
└────────────┼──────────────────────────────────────────────────┘
             │ WebSocket Connection
             │
┌────────────┼──────────────────────────────────────────────────┐
│            ▼                  BACKEND                         │
├─────────────────────────────────────────────────────────────┤
│                                                               │
│  ┌──────────────────┐                                        │
│  │ Colyseus Server  │                                        │
│  └─────────┬────────┘                                        │
│            │                                                  │
│            │ manages                                          │
│            ▼                                                  │
│  ┌──────────────────┐         ┌──────────────────┐          │
│  │   GameRoom.ts    │◄────────┤ MediasoupManager │          │
│  │ (Room Instance)  │  owns   │   (WebRTC SFU)   │          │
│  └─────────┬────────┘         └──────────────────┘          │
│            │                            │                     │
│            │                            │                     │
│  ┌─────────▼────────┐         ┌────────▼─────────┐          │
│  │   GameState.ts   │         │ Mediasoup Worker  │          │
│  │  (Schema/State)  │         │    & Router       │          │
│  └──────────────────┘         └───────────────────┘          │
│                                                               │
└───────────────────────────────────────────────────────────────┘
```

### 3.2 Responsabilidades dos Componentes

#### **Frontend**

| Componente | Responsabilidade |
|------------|------------------|
| **GameView.vue** | Interface do usuário, gerencia vídeos local/remoto, controles de stream, integração com Phaser |
| **gameStore.ts** | Lógica de negócio, gerencia conexão Colyseus, estado da sala, coordena WebRTC |
| **WebRTCService.ts** | Encapsula toda lógica Mediasoup-client, cria transports, producers e consumers |
| **Colyseus Client** | Comunicação WebSocket com servidor, sincronização de estado |

#### **Backend**

| Componente | Responsabilidade |
|------------|------------------|
| **Colyseus Server** | Gerencia salas, roteamento de mensagens |
| **GameRoom.ts** | Lógica da sala, gerencia players, coordena WebRTC (transports, producers, consumers) |
| **GameState.ts** | Schema do estado compartilhado (players, posições) |
| **MediasoupManager.ts** | Inicializa e gerencia Worker e Router do Mediasoup |
| **Mediasoup Worker/Router** | SFU (Selective Forwarding Unit) para roteamento de mídia WebRTC |

---

## 4. Fluxo de Dados

### 4.1 Estado do Jogo (Colyseus)

```
Host/Guest → gameStore.sendPlayerMove(x, y, vx, vy)
           → room.send('player_move', {x, y, vx, vy})
           → GameRoom.handlePlayerMove()
           → state.players.get(sessionId).update()
           → Colyseus sincroniza estado
           → Todos os clientes recebem atualização
           → UI atualiza posições dos players
```

### 4.2 Mídia WebRTC (Mediasoup)

```
PRODUCER FLOW:
MediaStream → WebRTCService.initializeAsProducer()
           → Criar SendTransport
           → producerTransport.produce(track)
           → Server cria Producer
           → broadcast('newProducer') para guests

CONSUMER FLOW:
Guest recebe 'newProducer'
           → WebRTCService.consumeMedia(producerId)
           → Criar RecvTransport (se necessário)
           → room.send('consume')
           → Server cria Consumer
           → Client recebe 'consumed'
           → consumerTransport.consume()
           → Emite evento 'webrtc-track'
           → GameView adiciona track ao vídeo
```

---

## 5. Mensagens Colyseus

### 5.1 Mensagens do Cliente para Servidor

| Mensagem | Enviado Por | Propósito |
|----------|-------------|-----------|
| `getRouterRtpCapabilities` | Host/Guest | Obter capacidades RTP do router Mediasoup |
| `createProducerTransport` | Host | Criar transport para enviar mídia |
| `connectProducerTransport` | Host | Conectar transport do producer com DTLS |
| `produce` | Host | Produzir track de áudio/vídeo |
| `createConsumerTransport` | Guest | Criar transport para receber mídia |
| `connectConsumerTransport` | Guest | Conectar transport do consumer com DTLS |
| `consume` | Guest | Consumir producer específico |
| `start_stream` | Host | Notificar que iniciou streaming |
| `stop_stream` | Host | Notificar que parou streaming |
| `player_move` | Host/Guest | Atualizar posição do player |

### 5.2 Mensagens do Servidor para Cliente

| Mensagem | Recebido Por | Propósito |
|----------|--------------|-----------|
| `routerRtpCapabilities` | Host/Guest | Enviar capacidades RTP do router |
| `producerTransportCreated` | Host | Enviar parâmetros do transport criado |
| `producerTransportConnected` | Host | Confirmar conexão do transport |
| `produced` | Host | Confirmar criação do producer |
| `consumerTransportCreated` | Guest | Enviar parâmetros do transport criado |
| `consumerTransportConnected` | Guest | Confirmar conexão do transport |
| `consumed` | Guest | Enviar parâmetros do consumer criado |
| `newProducer` | Guests | Notificar que novo producer está disponível |
| `host_streaming` | Guests | Notificar status do streaming do host |
| `player_joined` | Todos | Notificar que novo player entrou |
| `new_host` | Todos | Notificar mudança de host |
| `error` | Cliente específico | Enviar mensagem de erro |

---

## 6. Estados e Transições

### 6.1 Estados do WebRTC Service

```
┌─────────────┐
│ UNINITIALIZED│
└──────┬──────┘
       │
       │ setRoom()
       ▼
┌─────────────┐
│ ROOM_SET    │
└──────┬──────┘
       │
       ├─────────────────────┬─────────────────────┐
       │                     │                     │
       │ initializeAsProducer│ initializeAsConsumer│
       ▼                     ▼                     │
┌─────────────┐       ┌─────────────┐            │
│ LOADING_    │       │ LOADING_    │            │
│ PRODUCER    │       │ CONSUMER    │            │
└──────┬──────┘       └──────┬──────┘            │
       │                     │                     │
       │ device loaded       │ device loaded       │
       ▼                     ▼                     │
┌─────────────┐       ┌─────────────┐            │
│ PRODUCER_   │       │ CONSUMER_   │            │
│ TRANSPORT   │       │ TRANSPORT   │            │
│ CREATED     │       │ CREATED     │            │
└──────┬──────┘       └──────┬──────┘            │
       │                     │                     │
       │ produce()           │ newProducer msg     │
       ▼                     ▼                     │
┌─────────────┐       ┌─────────────┐            │
│ PRODUCING   │       │ CONSUMING   │            │
└──────┬──────┘       └──────┬──────┘            │
       │                     │                     │
       │ stopProducing()     │ stopConsuming()     │
       ▼                     ▼                     │
┌─────────────┐       ┌─────────────┐            │
│ STOPPED     │       │ STOPPED     │            │
└─────────────┘       └─────────────┘            │
                                                   │
       └───────────────────┬───────────────────────┘
                           │
                           │ dispose()
                           ▼
                    ┌─────────────┐
                    │ DISPOSED    │
                    └─────────────┘
```

### 6.2 Estados do GameView

```
┌─────────────┐
│ MOUNTING    │
└──────┬──────┘
       │
       │ connectToRoom()
       ▼
┌─────────────┐
│ CONNECTED   │
└──────┬──────┘
       │
       ├─────────────────────┬─────────────────────┐
       │                     │                     │
       │ isHost = true       │ isHost = false      │
       ▼                     ▼                     │
┌─────────────┐       ┌─────────────┐            │
│ HOST_READY  │       │ GUEST_READY │            │
└──────┬──────┘       └──────┬──────┘            │
       │                     │                     │
       │ Click "Start        │ Aguarda host        │
       │  Stream"            │                     │
       ▼                     │                     │
┌─────────────┐              │                     │
│ REQUESTING  │              │                     │
│ MEDIA       │              │                     │
└──────┬──────┘              │                     │
       │                     │                     │
       │ getUserMedia()      │                     │
       ▼                     │                     │
┌─────────────┐              │                     │
│ STREAMING   │──────────────┤                     │
└──────┬──────┘  broadcast   │                     │
       │         'host_      ▼                     │
       │          streaming' ┌─────────────┐       │
       │                    │ RECEIVING_  │       │
       │                    │ STREAM      │       │
       │                    └──────┬──────┘       │
       │                           │               │
       │ Click "Stop Stream"       │ host stops    │
       ▼                           ▼               │
┌─────────────┐       ┌─────────────┐            │
│ STOPPED     │       │ STREAM_     │            │
│             │       │ ENDED       │            │
└──────┬──────┘       └──────┬──────┘            │
       │                     │                     │
       └─────────────────────┴─────────────────────┘
                           │
                           │ leaveRoom()
                           ▼
                    ┌─────────────┐
                    │ UNMOUNTING  │
                    └─────────────┘
```

---

## 7. Considerações de Segurança e Performance

### 7.1 Segurança

- **Validação de Host**: Apenas o host pode criar `producerTransport` e produzir mídia
- **Validação de Capacidades**: `router.canConsume()` valida compatibilidade antes de criar consumer
- **DTLS**: Todos os transports usam DTLS para criptografia
- **Announced IP**: Em produção, configurar `PUBLIC_IP` no `MediasoupManager`

### 7.2 Performance

- **Delays Estratégicos**: 
  - 500ms para `initializeConsumer()` em guests
  - 100ms para `consumer.resume()`
  - 1000ms para enviar `newProducer` a novos clientes
  
- **Paused Consumers**: Consumers iniciam pausados e são resumidos após criação
- **UDP Preferido**: `preferUdp: true` para melhor performance
- **Port Range**: `10000-10100` configurado para WebRTC

### 7.3 Logs e Debugging

Todos os componentes implementam logging extensivo:
- `[GameView]` - Eventos de UI
- `[GameStore]` - Lógica de estado
- `[WebRTC]` - Operações WebRTC
- `[Mediasoup]` - Estados de transport
- `[roomId]` - Operações específicas da sala

---

## 8. Troubleshooting Comum

### Problema: Guest não recebe stream

**Possíveis causas:**
1. Consumer transport não criado antes de receber `newProducer`
   - **Solução**: Delay de 500ms no `initializeConsumer()`
2. Track não habilitado
   - **Solução**: `consumer.track.enabled = true`
3. Video element não reproduz
   - **Solução**: Fallback para `muted = true` se autoplay falhar

### Problema: ICE connection failed

**Possíveis causas:**
1. `announcedIp` incorreto no servidor
   - **Solução**: Configurar `PUBLIC_IP` corretamente
2. Portas bloqueadas (10000-10100)
   - **Solução**: Abrir range de portas no firewall
3. Network incompatível (symmetric NAT)
   - **Solução**: Habilitar TURN server

### Problema: Audio/Video dessincronizado

**Possíveis causas:**
1. Consumers não resumidos corretamente
   - **Solução**: Verificar logs de `consumer.resume()`
2. Network congestion
   - **Solução**: Implementar adaptive bitrate

---

## 9. Próximos Passos e Melhorias

### Funcionalidades Potenciais

1. **Múltiplos Produtores**: Permitir guests também transmitirem
2. **Screen Sharing**: Adicionar opção de compartilhar tela
3. **Chat**: Implementar chat de texto via Colyseus
4. **Recording**: Gravar sessões no servidor
5. **Simulcast**: Múltiplas qualidades de vídeo
6. **Reconnection**: Auto-reconexão em caso de queda
7. **Bandwidth Adaptation**: Ajustar qualidade baseado em network
8. **Audio Filters**: Noise suppression, echo cancellation

### Otimizações

1. Implementar `simulcast` para múltiplas qualidades
2. Adicionar métricas de qualidade (RTT, packet loss, jitter)
3. Implementar fallback para áudio-only em conexões ruins
4. Adicionar TURN server para NAT traversal
5. Implementar rate limiting e quotas

---

## Glossário

- **Colyseus**: Framework para multiplayer games com sincronização de estado
- **Mediasoup**: SFU (Selective Forwarding Unit) WebRTC para Node.js
- **Producer**: Endpoint que envia mídia (host)
- **Consumer**: Endpoint que recebe mídia (guest)
- **Transport**: Canal de comunicação WebRTC (send/recv)
- **RTP**: Real-time Transport Protocol
- **DTLS**: Datagram Transport Layer Security
- **ICE**: Interactive Connectivity Establishment
- **SFU**: Selective Forwarding Unit (encaminha pacotes sem processá-los)
- **Worker**: Processo do Mediasoup que processa mídia
- **Router**: Roteador de mídia dentro de um worker
