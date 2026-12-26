import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

type SkinId = 'classic' | 'tamarin' | 'explorer' | 'ninja' | 'royal' | 'lemur';

interface PlayerConn {
  id: string;
  name: string;
  skin: SkinId;
  ws: WebSocket;
  roomId: string | null;
  distance: number;
  y: number;
  finished: boolean;
  finishTimeSec: number | null;
}

interface RaceRoom {
  roomId: string;
  seed: number;
  targetMeters: number;
  status: 'waiting' | 'countdown' | 'racing' | 'finished';
  countdownEndsAt: number | null;
  raceStartedAt: number | null;
  winnerId: string | null;
  players: Map<string, PlayerConn>;
  createdAt: number;
  isPublicQuickMatch: boolean;
  countdownTimer?: NodeJS.Timeout;
}

const rooms = new Map<string, RaceRoom>();
const conns = new Map<WebSocket, PlayerConn>();

const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function makeRoomId(): string {
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return String(Date.now()).slice(-4);
}

function makeSeed(): number {
  return Math.floor(Math.random() * 1_000_000_000) + 1;
}

function sanitizeName(raw: unknown): string {
  if (typeof raw !== 'string') return 'Runner';
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 20);
  return cleaned.length > 0 ? cleaned : 'Runner';
}

function sanitizeSkin(raw: unknown): SkinId {
  const allowed: SkinId[] = ['classic', 'tamarin', 'explorer', 'ninja', 'royal', 'lemur'];
  return allowed.includes(raw as SkinId) ? (raw as SkinId) : 'classic';
}

function serializeRoom(room: RaceRoom) {
  return {
    roomId: room.roomId,
    seed: room.seed,
    targetMeters: room.targetMeters,
    status: room.status,
    countdownEndsAt: room.countdownEndsAt,
    winnerId: room.winnerId,
    players: Array.from(room.players.values()).map((p) => ({
      id: p.id,
      name: p.name,
      skin: p.skin,
      distance: p.distance,
      y: p.y,
      finished: p.finished,
      finishTimeSec: p.finishTimeSec,
    })),
  };
}

function broadcastRoom(room: RaceRoom, payload: unknown) {
  const msg = JSON.stringify(payload);
  for (const player of room.players.values()) {
    if (player.ws.readyState === WebSocket.OPEN) {
      player.ws.send(msg);
    }
  }
}

function send(ws: WebSocket, payload: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function startRoomCountdown(room: RaceRoom) {
  if (room.status === 'countdown' || room.status === 'racing') return;
  if (room.countdownTimer) clearTimeout(room.countdownTimer);
  room.status = 'countdown';
  room.winnerId = null;
  room.countdownEndsAt = Date.now() + 3200;
  for (const p of room.players.values()) {
    p.distance = 0;
    p.y = 430;
    p.finished = false;
    p.finishTimeSec = null;
  }
  broadcastRoom(room, { type: 'room:state', room: serializeRoom(room) });

  room.countdownTimer = setTimeout(() => {
    room.status = 'racing';
    room.raceStartedAt = Date.now();
    room.countdownEndsAt = null;
    broadcastRoom(room, { type: 'room:state', room: serializeRoom(room) });
  }, 3200);
}

function leaveCurrentRoom(conn: PlayerConn) {
  if (!conn.roomId) return;
  const room = rooms.get(conn.roomId);
  conn.roomId = null;
  if (!room) return;
  room.players.delete(conn.id);
  if (room.players.size === 0) {
    if (room.countdownTimer) clearTimeout(room.countdownTimer);
    rooms.delete(room.roomId);
  } else {
    if (room.status === 'countdown') {
      if (room.countdownTimer) clearTimeout(room.countdownTimer);
      room.status = 'waiting';
      room.countdownEndsAt = null;
    }
    broadcastRoom(room, { type: 'room:state', room: serializeRoom(room) });
  }
}

async function main() {
  const app = express();
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, activeRooms: rooms.size });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws/race' });

  wss.on('connection', (ws) => {
    const conn: PlayerConn = {
      id: `p_${Math.random().toString(36).slice(2, 10)}`,
      name: 'Runner',
      skin: 'classic',
      ws,
      roomId: null,
      distance: 0,
      y: 430,
      finished: false,
      finishTimeSec: null,
    };
    conns.set(ws, conn);
    send(ws, { type: 'welcome', playerId: conn.id });

    ws.on('message', (raw) => {
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(String(raw));
      } catch {
        return;
      }
      const type = String(data.type || '');

      if (type === 'room:create') {
        leaveCurrentRoom(conn);
        conn.name = sanitizeName(data.name);
        conn.skin = sanitizeSkin(data.skin);
        const requestedTarget = Number(data.targetMeters);
        const targetMeters = [500, 800, 1200].includes(requestedTarget) ? requestedTarget : 500;
        const roomId = makeRoomId();
        const room: RaceRoom = {
          roomId,
          seed: makeSeed(),
          targetMeters,
          status: 'waiting',
          countdownEndsAt: null,
          raceStartedAt: null,
          winnerId: null,
          players: new Map([[conn.id, conn]]),
          createdAt: Date.now(),
          isPublicQuickMatch: false,
        };
        rooms.set(roomId, room);
        conn.roomId = roomId;
        send(ws, { type: 'room:state', room: serializeRoom(room) });
        return;
      }

      if (type === 'room:join') {
        const roomId = String(data.roomId || '')
          .trim()
          .toUpperCase()
          .slice(0, 8);
        const room = rooms.get(roomId);
        if (!room) {
          send(ws, { type: 'room:error', message: `Room ${roomId} not found.` });
          return;
        }
        if (room.players.size >= 2 && !room.players.has(conn.id)) {
          send(ws, { type: 'room:error', message: `Room ${roomId} is already full.` });
          return;
        }
        leaveCurrentRoom(conn);
        conn.name = sanitizeName(data.name);
        conn.skin = sanitizeSkin(data.skin);
        conn.distance = 0;
        conn.y = 430;
        conn.finished = false;
        conn.finishTimeSec = null;
        room.players.set(conn.id, conn);
        conn.roomId = roomId;
        broadcastRoom(room, { type: 'room:state', room: serializeRoom(room) });
        if (room.players.size === 2 && room.status === 'waiting') {
          startRoomCountdown(room);
        }
        return;
      }

      if (type === 'room:quick_match') {
        leaveCurrentRoom(conn);
        conn.name = sanitizeName(data.name);
        conn.skin = sanitizeSkin(data.skin);
        const waiting = Array.from(rooms.values()).find(
          (r) => r.isPublicQuickMatch && r.status === 'waiting' && r.players.size === 1
        );
        if (waiting) {
          waiting.players.set(conn.id, conn);
          conn.roomId = waiting.roomId;
          broadcastRoom(waiting, { type: 'room:state', room: serializeRoom(waiting) });
          startRoomCountdown(waiting);
        } else {
          const roomId = makeRoomId();
          const room: RaceRoom = {
            roomId,
            seed: makeSeed(),
            targetMeters: 500,
            status: 'waiting',
            countdownEndsAt: null,
            raceStartedAt: null,
            winnerId: null,
            players: new Map([[conn.id, conn]]),
            createdAt: Date.now(),
            isPublicQuickMatch: true,
          };
          rooms.set(roomId, room);
          conn.roomId = roomId;
          send(ws, { type: 'room:state', room: serializeRoom(room) });
        }
        return;
      }

      if (type === 'room:start' && conn.roomId) {
        const room = rooms.get(conn.roomId);
        if (room && room.players.size >= 1) {
          startRoomCountdown(room);
        }
        return;
      }

      if (type === 'room:rematch' && conn.roomId) {
        const room = rooms.get(conn.roomId);
        if (room) {
          room.seed = makeSeed();
          room.status = 'waiting';
          room.winnerId = null;
          if (room.players.size >= 2) {
            startRoomCountdown(room);
          } else {
            broadcastRoom(room, { type: 'room:state', room: serializeRoom(room) });
          }
        }
        return;
      }

      if (type === 'race:progress' && conn.roomId) {
        const room = rooms.get(conn.roomId);
        if (!room || room.status !== 'racing') return;
        const dist = Number(data.distance);
        const y = Number(data.y);
        if (Number.isFinite(dist)) conn.distance = Math.max(0, Math.min(10000, dist));
        if (Number.isFinite(y)) conn.y = Math.max(-200, Math.min(900, y));
        broadcastRoom(room, {
          type: 'race:tick',
          playerId: conn.id,
          distance: conn.distance,
          y: conn.y,
        });
        return;
      }

      if (type === 'race:finish' && conn.roomId) {
        const room = rooms.get(conn.roomId);
        if (!room || (room.status !== 'racing' && room.status !== 'finished')) return;
        if (conn.finished) return;
        conn.finished = true;
        conn.distance = Math.max(conn.distance, room.targetMeters);
        const elapsed = room.raceStartedAt ? (Date.now() - room.raceStartedAt) / 1000 : Number(data.timeSec) || 0;
        conn.finishTimeSec = Math.round(elapsed * 100) / 100;
        if (!room.winnerId) {
          room.winnerId = conn.id;
        }
        room.status = 'finished';
        broadcastRoom(room, { type: 'room:state', room: serializeRoom(room) });
        return;
      }

      if (type === 'room:leave') {
        leaveCurrentRoom(conn);
      }
    });

    ws.on('close', () => {
      leaveCurrentRoom(conn);
      conns.delete(ws);
    });
  });

  // Periodic stale room cleanup
  setInterval(() => {
    const now = Date.now();
    for (const [id, room] of rooms.entries()) {
      if (now - room.createdAt > 15 * 60 * 1000) {
        if (room.countdownTimer) clearTimeout(room.countdownTimer);
        rooms.delete(id);
      }
    }
  }, 60_000).unref();

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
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

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Canopy Rush server listening on http://localhost:${PORT}`);
  });
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
