import type {
  Worker,
  Router,
  WebRtcTransport,
  Producer,
  Consumer,
  RtpCapabilities,
  RtpParameters,
  DtlsParameters,
  IceCandidate,
  IceParameters,
  MediaKind,
} from "mediasoup/node/lib/types";

// Re-export mediasoup types
export type {
  Worker,
  Router,
  WebRtcTransport,
  Producer,
  Consumer,
  RtpCapabilities,
  RtpParameters,
  DtlsParameters,
  IceCandidate,
  IceParameters,
  MediaKind,
};

// Room state
export interface RoomState {
  roomId: string;
  router: Router;
  producerTransport: WebRtcTransport | null;
  consumerTransports: Map<string, WebRtcTransport>;
  producers: Map<string, Producer>;
  consumers: Map<string, Consumer>;
  hostSessionId: string | null;
}

// Client connection
export interface ClientConnection {
  sessionId: string;
  roomId: string | null;
  isHost: boolean;
  rtpCapabilities: RtpCapabilities | null;
}

// WebSocket message types
export type MessageType =
  // Connection
  | "join-as-producer"
  | "join-as-consumer"
  // Router
  | "get-router-capabilities"
  | "router-capabilities"
  // Transport
  | "create-producer-transport"
  | "create-consumer-transport"
  | "transport-created"
  | "connect-transport"
  | "transport-connected"
  // Producer
  | "produce"
  | "producer-created"
  | "stop-producing"
  | "stop-all-producing"
  | "all-producers-stopped"
  | "producer-closed"
  | "new-producer"
  | "get-producers"
  | "producers-list"
  // Consumer
  | "consume"
  | "consumer-created"
  | "resume-consumer"
  | "consumer-resumed"
  // Errors
  | "error";

export interface BaseMessage {
  type: MessageType;
  data?: unknown;
}

// Host messages
export interface JoinAsProducerMessage extends BaseMessage {
  type: "join-as-producer";
  data: {
    roomId: string;
    sessionId: string;
  };
}

export interface GetRouterCapabilitiesMessage extends BaseMessage {
  type: "get-router-capabilities";
  data: {
    roomId: string;
  };
}

export interface CreateProducerTransportMessage extends BaseMessage {
  type: "create-producer-transport";
  data: {
    roomId: string;
  };
}

export interface ConnectTransportMessage extends BaseMessage {
  type: "connect-transport";
  data: {
    transportId: string;
    dtlsParameters: DtlsParameters;
  };
}

export interface ProduceMessage extends BaseMessage {
  type: "produce";
  data: {
    transportId: string;
    kind: MediaKind;
    rtpParameters: RtpParameters;
  };
}

export interface StopProducingMessage extends BaseMessage {
  type: "stop-producing";
  data: {
    producerId: string;
  };
}

export interface StopAllProducingMessage extends BaseMessage {
  type: "stop-all-producing";
  data?: Record<string, never>;
}

export interface GetProducersMessage extends BaseMessage {
  type: "get-producers";
  data?: {
    roomId?: string;
  };
}

// Viewer messages
export interface JoinAsConsumerMessage extends BaseMessage {
  type: "join-as-consumer";
  data: {
    roomId: string;
    sessionId: string;
    rtpCapabilities: RtpCapabilities;
  };
}

export interface CreateConsumerTransportMessage extends BaseMessage {
  type: "create-consumer-transport";
  data: {
    roomId: string;
  };
}

export interface ConsumeMessage extends BaseMessage {
  type: "consume";
  data: {
    transportId: string;
    producerId: string;
    rtpCapabilities: RtpCapabilities;
  };
}

export interface ResumeConsumerMessage extends BaseMessage {
  type: "resume-consumer";
  data: {
    consumerId: string;
  };
}

// Server response messages
export interface RouterCapabilitiesMessage extends BaseMessage {
  type: "router-capabilities";
  data: {
    rtpCapabilities: RtpCapabilities;
  };
}

export interface TransportCreatedMessage extends BaseMessage {
  type: "transport-created";
  data: {
    id: string;
    iceParameters: IceParameters;
    iceCandidates: IceCandidate[];
    dtlsParameters: DtlsParameters;
  };
}

export interface ProducerCreatedMessage extends BaseMessage {
  type: "producer-created";
  data: {
    producerId: string;
    kind: MediaKind;
  };
}

export interface NewProducerMessage extends BaseMessage {
  type: "new-producer";
  data: {
    producerId: string;
    kind: MediaKind;
  };
}

export interface ProducersListMessage extends BaseMessage {
  type: "producers-list";
  data: {
    producerIds: string[];
  };
}

export interface ConsumerCreatedMessage extends BaseMessage {
  type: "consumer-created";
  data: {
    consumerId: string;
    producerId: string;
    kind: MediaKind;
    rtpParameters: RtpParameters;
  };
}

export interface ProducerClosedMessage extends BaseMessage {
  type: "producer-closed";
  data: {
    producerId: string;
  };
}

export interface ErrorMessage extends BaseMessage {
  type: "error";
  data: {
    message: string;
    code?: string;
  };
}

// Union type for all messages
export type WebSocketMessage =
  | JoinAsProducerMessage
  | JoinAsConsumerMessage
  | GetRouterCapabilitiesMessage
  | CreateProducerTransportMessage
  | CreateConsumerTransportMessage
  | ConnectTransportMessage
  | ProduceMessage
  | StopProducingMessage
  | StopAllProducingMessage
  | GetProducersMessage
  | ConsumeMessage
  | ResumeConsumerMessage
  | RouterCapabilitiesMessage
  | TransportCreatedMessage
  | ProducerCreatedMessage
  | NewProducerMessage
  | ProducersListMessage
  | ConsumerCreatedMessage
  | ProducerClosedMessage
  | ErrorMessage;
