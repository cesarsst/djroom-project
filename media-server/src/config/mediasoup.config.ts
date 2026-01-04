import os from 'os';
import type { WorkerSettings, RouterOptions, WebRtcTransportOptions } from 'mediasoup/node/lib/types';

// Get the announced IP - use the environment variable or try to detect local IP
function getAnnouncedIp(): string {
  if (process.env.ANNOUNCED_IP && process.env.ANNOUNCED_IP !== '127.0.0.1') {
    return process.env.ANNOUNCED_IP;
  }

  // Try to get the local network IP (for Docker host access)
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    const netInterface = interfaces[name];
    if (!netInterface) continue;

    for (const iface of netInterface) {
      // Skip internal and non-IPv4 addresses
      if (iface.internal || iface.family !== 'IPv4') continue;
      // Skip Docker bridge network IPs (172.x.x.x) - we need the host IP
      if (iface.address.startsWith('172.')) continue;

      console.log(`[MediasoupConfig] Detected network IP: ${iface.address} on interface ${name}`);
      return iface.address;
    }
  }

  // Fallback to localhost
  console.log('[MediasoupConfig] No external IP found, using 127.0.0.1');
  return '127.0.0.1';
}

const announcedIp = getAnnouncedIp();
const rtcMinPort = parseInt(process.env.RTC_MIN_PORT || '10000', 10);
const rtcMaxPort = parseInt(process.env.RTC_MAX_PORT || '10100', 10);

console.log(`[MediasoupConfig] Using announced IP: ${announcedIp}`);

// Number of workers (default: number of CPU cores)
const numWorkers = parseInt(process.env.NUM_WORKERS || '0', 10) || os.cpus().length;

export const config = {
  // Number of mediasoup workers to create
  numWorkers,

  // Worker settings
  worker: {
    rtcMinPort,
    rtcMaxPort,
    logLevel: 'warn',
    logTags: [
      'info',
      'ice',
      'dtls',
      'rtp',
      'srtp',
      'rtcp',
    ],
  } as WorkerSettings,

  // Router media codecs
  router: {
    mediaCodecs: [
      {
        kind: 'audio',
        mimeType: 'audio/opus',
        clockRate: 48000,
        channels: 2,
      },
      {
        kind: 'video',
        mimeType: 'video/VP8',
        clockRate: 90000,
        parameters: {
          'x-google-start-bitrate': 1000,
        },
      },
      {
        kind: 'video',
        mimeType: 'video/VP9',
        clockRate: 90000,
        parameters: {
          'profile-id': 2,
          'x-google-start-bitrate': 1000,
        },
      },
      {
        kind: 'video',
        mimeType: 'video/h264',
        clockRate: 90000,
        parameters: {
          'packetization-mode': 1,
          'profile-level-id': '4d0032',
          'level-asymmetry-allowed': 1,
          'x-google-start-bitrate': 1000,
        },
      },
      {
        kind: 'video',
        mimeType: 'video/h264',
        clockRate: 90000,
        parameters: {
          'packetization-mode': 1,
          'profile-level-id': '42e01f',
          'level-asymmetry-allowed': 1,
          'x-google-start-bitrate': 1000,
        },
      },
    ],
  } as RouterOptions,

  // WebRTC transport options
  webRtcTransport: {
    listenIps: [
      {
        ip: '0.0.0.0',
        announcedIp,
      },
    ],
    enableUdp: true,
    enableTcp: true,
    preferUdp: true,
    initialAvailableOutgoingBitrate: 1000000,
    minimumAvailableOutgoingBitrate: 600000,
    maxSctpMessageSize: 262144,
    maxIncomingBitrate: 1500000,
  } as WebRtcTransportOptions,
};

export default config;
