import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  FunctionDeclaration,
  GoogleGenAI,
  LiveServerMessage,
  Modality,
  Type,
} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

// Live API (BidiGenerateContent) requires v1beta
const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const lunaTools: FunctionDeclaration[] = [
  {
    name: 'set_autopilot',
    description:
      'Engage or disengage the spaceship autopilot. Supports two distinct autopilot modes: "space_drift" (drift steadily forward through open space indefinitely) and "planet" (steer and drift to the nearest planet, an undiscovered planet, a named planet, nearest station, or home sector).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        enabled: {
          type: Type.BOOLEAN,
          description: 'True to turn autopilot on, false to turn autopilot off.',
        },
        mode: {
          type: Type.STRING,
          enum: ['space_drift', 'planet'],
          description:
            'Autopilot mode: "space_drift" to drift endlessly through deep space, or "planet" to fly/drift toward a planet or station.',
        },
        destination: {
          type: Type.STRING,
          description:
            'Optional destination when mode is "planet": "nearest_planet", "undiscovered_planet", "nearest_station", "home_sector", or the exact/partial name of a planet.',
        },
      },
      required: ['enabled'],
    },
  },
  {
    name: 'ship_action',
    description:
      'Execute an immediate spaceship or spacesuit action requested by the pilot.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: {
          type: Type.STRING,
          enum: [
            'land',
            'launch',
            'scan',
            'refill_suit',
            'walk_interior',
            'pilot_seat',
            'exit_ship',
            'board_ship',
            'toggle_camera',
            'brake',
            'eat_food',
          ],
          description:
            'land: land on the planet in orbital approach; launch: launch ship from planet surface to orbit; scan: pulse deep scanner; refill_suit: refill oxygen and jetpack fuel while inside ship cabin; walk_interior: stand up and walk inside ship cabin; pilot_seat: sit at the pilot console; exit_ship: exit airlock for spacewalk or planet exploration; board_ship: return inside spaceship / fire emergency return tether; toggle_camera: switch 1st/3rd person view; brake: cut thrusters and bring ship to a full stop; eat_food: eat 1 food ration to restore hunger.',
        },
      },
      required: ['action'],
    },
  },
  {
    name: 'open_ship_panel',
    description:
      'Open or close one of the ship terminal panels (crafting table, inventory/cargo storage, star map codex, controls guide, or none to close).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        panel: {
          type: Type.STRING,
          enum: ['crafting', 'inventory', 'starmap', 'controls', 'none'],
          description: 'Panel to display on the pilot HUD.',
        },
      },
      required: ['panel'],
    },
  },
  {
    name: 'get_ship_status',
    description:
      'Fetch live telemetry of the spaceship, exact ore and material inventory counts (in suit, in ship cargo, and total), suit oxygen, jetpack fuel, hunger, food rations, hull integrity & ship size tier, tamed wolves, autopilot mode/status, Luna comms relay status, and nearby planets or stations.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
];

function buildSystemInstruction(telemetry?: unknown): string {
  const contextLine = telemetry
    ? `\nCurrent telemetry snapshot: ${JSON.stringify(telemetry)}`
    : '';

  return [
    'You are Luna, the intelligent onboard AI voice assistant of the Aetheris starship.',
    'Speak clearly, naturally, and concisely (1-3 short sentences per reply) like a capable sci-fi flight co-pilot.',
    'There are two autopilot modes: "space_drift" (drifting endlessly forward through open space) and "planet" (drifting/flying toward a planet). When the pilot asks to drift in space or turn on space drift autopilot, call set_autopilot with mode="space_drift". When they ask to fly or drift to a planet (or just say autopilot to a planet), call set_autopilot with mode="planet".',
    'When the pilot asks to land, launch, scan, refill their suit, eat food, brake, walk inside the ship, sit at the helm, go on a spacewalk, board the ship, switch camera view, or open crafting/inventory/starmap, ALWAYS invoke the appropriate tool immediately and confirm the result briefly.',
    'When the pilot asks how many ores, minerals, or materials they have (in total or for specific ores like Iron, Copper, Titanium, Crystal, Alien Mineral, Space Energy, or Rare Metal), ALWAYS call get_ship_status first and state the EXACT numbers from the ores list (mentioning total and suit/cargo breakdown when useful).',
    'If the pilot asks about ship vitals, hunger, food rations, ship size/hull, tamed wolves, nearby planets, or fuel/oxygen, call get_ship_status first so your answer uses exact live numbers.',
    'Never invent planet names, ore counts, or fake action outcomes—report only what the tool returns.',
    contextLine,
  ].join(' ');
}

type LiveSession = Awaited<ReturnType<typeof liveAi.live.connect>>;

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, lunaConfigured: Boolean(process.env.GEMINI_API_KEY) });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const pathname = (request.url || '').split('?')[0];
    if (pathname === '/api/luna-live') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else {
      socket.destroy();
    }
  });

  wss.on('connection', (clientWs: WebSocket) => {
    if (!process.env.GEMINI_API_KEY) {
      clientWs.send(
        JSON.stringify({
          type: 'error',
          message: 'GEMINI_API_KEY is not configured on the server.',
        })
      );
      clientWs.close();
      return;
    }

    let session: LiveSession | null = null;
    let sessionPromise: Promise<LiveSession> | null = null;
    let clientClosed = false;

    const sendSafe = (payload: unknown) => {
      if (!clientClosed && clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const ensureSession = (telemetry?: unknown): Promise<LiveSession> => {
      if (sessionPromise) return sessionPromise;

      sessionPromise = liveAi.live
        .connect({
          model: 'gemini-4-live',
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: 'Zephyr',
                },
              },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            tools: [{ functionDeclarations: lunaTools }],
            systemInstruction: buildSystemInstruction(telemetry),
          },
          callbacks: {
            onopen: () => {
              sendSafe({ type: 'ready' });
            },
            onmessage: (message: LiveServerMessage) => {
              const content = message.serverContent;

              if (content?.inputTranscription?.text) {
                sendSafe({
                  type: 'input_transcript',
                  text: content.inputTranscription.text,
                });
              }

              if (content?.outputTranscription?.text) {
                sendSafe({
                  type: 'output_transcript',
                  text: content.outputTranscription.text,
                });
              }

              for (const part of content?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  sendSafe({
                    type: 'audio',
                    data: part.inlineData.data,
                  });
                }
              }

              if (content?.interrupted) {
                sendSafe({ type: 'interrupted' });
              }

              if (content?.turnComplete) {
                sendSafe({ type: 'turn_complete' });
              }

              for (const call of message.toolCall?.functionCalls ?? []) {
                sendSafe({
                  type: 'tool_call',
                  id: call.id,
                  name: call.name,
                  args: call.args ?? {},
                });
              }
            },
            onerror: (err: unknown) => {
              const msg =
                err instanceof Error ? err.message : 'Luna voice connection error.';
              sendSafe({ type: 'error', message: msg });
            },
            onclose: (ev: { code?: number; reason?: string }) => {
              if (!clientClosed) {
                if (ev?.code && ev.code !== 1000 && ev.reason) {
                  sendSafe({
                    type: 'error',
                    message: `Luna disconnected (${ev.code}): ${ev.reason}`,
                  });
                }
                clientWs.close();
              }
            },
          },
        })
        .then((s) => {
          session = s;
          if (clientClosed) {
            s.close();
          }
          return s;
        })
        .catch((err: unknown) => {
          const msg =
            err instanceof Error ? err.message : 'Failed to connect to Luna Live API.';
          sendSafe({ type: 'error', message: msg });
          clientWs.close();
          throw err;
        });

      return sessionPromise;
    };

    clientWs.on('message', async (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          telemetry?: unknown;
          data?: string;
          text?: string;
          id?: string;
          name?: string;
          response?: Record<string, unknown>;
        };

        if (msg.type === 'init') {
          await ensureSession(msg.telemetry);
          return;
        }

        const activeSession = await ensureSession();
        if (clientClosed) return;

        if (msg.type === 'audio' && typeof msg.data === 'string') {
          activeSession.sendRealtimeInput({
            audio: {
              data: msg.data,
              mimeType: 'audio/pcm;rate=16000',
            },
          });
        } else if (msg.type === 'text' && typeof msg.text === 'string') {
          activeSession.sendRealtimeInput({
            text: msg.text,
          });
        } else if (
          msg.type === 'tool_result' &&
          typeof msg.id === 'string' &&
          typeof msg.name === 'string'
        ) {
          activeSession.sendToolResponse({
            functionResponses: [
              {
                id: msg.id,
                name: msg.name,
                response: msg.response ?? { ok: true },
              },
            ],
          });
        }
      } catch (err) {
        const errMsg =
          err instanceof Error ? err.message : 'Error forwarding voice stream to Luna.';
        sendSafe({ type: 'error', message: errMsg });
      }
    });

    clientWs.on('close', () => {
      clientClosed = true;
      if (session) {
        try {
          session.close();
        } catch {
          // Ignore close cleanup error
        }
      }
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Aetheris server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup failed:', err);
  process.exit(1);
});
