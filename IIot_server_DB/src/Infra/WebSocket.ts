import { Server as HttpServer } from 'http';
import { WebSocketServer } from 'ws';
import HelperService from '../service/helper_func.js';
import { QueryRedis } from './Redis/cache.js';
import { joinCameraStream, leaveCameraStream } from '../service/IP_CamService/wsStream.service.js';

async function isValidToken(token: string | null): Promise<boolean> {
    if (!token) return false;
    try {
        const decoded = HelperService.verifyToken(token) as any;
        const session = await QueryRedis.getCache(String(decoded.user_id), 'session');
        return Boolean(session.data && session.data.token === token);
    } catch {
        return false;
    }
}

export function setupWebSocket(server: HttpServer) {
    const wss = new WebSocketServer({ noServer: true });

    // ดักคำขอต่อ WebSocket ที่ /ws/ip_cam/:id?token=...
    server.on('upgrade', async (req, socket, head) => {
        try {
            const url = new URL(req.url || '', `http://${req.headers.host}`);//ดึง url
            // ดึง camId จาก URL
            const match = url.pathname.match(/^\/ws\/ip_cam\/(\d+)$/);
            if (!match) return socket.destroy();

            if (!await isValidToken(url.searchParams.get('token'))) {
                socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
                return socket.destroy();
            }

            const camId = Number(match[1]);
            // แปลง HTTP ธรรมดาให้กลายเป็น WebSocket แล้วเริ่มสตรีมตรงนี้เลย
            wss.handleUpgrade(req, socket, head, (ws) => {
                joinCameraStream(camId, ws);
                console.log('✅ code 101 Switching Protocols success');

                // รับคำสั่งหมุนกล้อง (PTZ) ตรงนี้ได้
                ws.on('message', (msg) => {
                    // console.log('PTZ cmd:', msg.toString());
                });

                ws.on('close', () => {
                    leaveCameraStream(camId, ws);
                });
            });
        } catch {
            socket.destroy();
        }
    });
}