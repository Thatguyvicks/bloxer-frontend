import { Server as SocketServer, type Socket } from 'socket.io';
import type { Server as HttpServer } from 'node:http';
import { verifyAccessToken } from '../utils/jwt.js';
import { User } from '../models/User.js';

let io: SocketServer | null = null;

export function initNotificationSocket(server: HttpServer, corsOrigin: string): SocketServer {
  io = new SocketServer(server, {
    path: '/realtime/notifications',
    cors: { origin: corsOrigin, credentials: true },
    transports: ['websocket', 'polling'],
  });

  io.use(async (socket, next) => {
    try {
      const token = (socket.handshake.auth?.token as string | undefined) ?? '';
      const claims = verifyAccessToken(token);
      const user = await User.findById(claims.sub).select('status username');
      if (!user || user.status !== 'active') return next(new Error('unauthorized'));
      socket.data.userId = String(user._id);
      socket.data.username = user.username;
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket: Socket) => {
    const userId = socket.data.userId as string;
    void socket.join(`user:${userId}`);
    void User.updateOne({ _id: userId }, { $set: { lastSeenAt: new Date() } }).catch(() => undefined);
    socket.on('presence:heartbeat', () => {
      void User.updateOne({ _id: userId }, { $set: { lastSeenAt: new Date() } }).catch(() => undefined);
    });
    socket.on('disconnect', () => {
      void User.updateOne({ _id: userId }, { $set: { lastSeenAt: new Date() } }).catch(() => undefined);
    });
  });

  return io;
}

export function notifyUser(userId: string, event: string, payload: unknown): void {
  io?.to(`user:${userId}`).emit(event, payload);
}

export function getNotificationIo(): SocketServer | null {
  return io;
}

export async function closeNotificationSocket(): Promise<void> {
  if (io) {
    await io.close();
    io = null;
  }
}
