import { WebSocket } from 'ws';
import { spawn, ChildProcessWithoutNullStreams } from 'child_process';
import { getData } from '../../Repository/ReadQuery/helper.Read.Query.js';

interface StreamRoom {
    ffmpeg: ChildProcessWithoutNullStreams;
    clients: Set<WebSocket>;
}

const Ws_Lobby = new Map<number, StreamRoom>();

export async function joinCameraStream(camId: number, ws: WebSocket) {
    try {
        let room = Ws_Lobby.get(camId);

        if (!room) {
            const res = await getData(
                'ip_camera',
                ['rtsp_url', 'cam_username', 'cam_password' , 'stream_protocal'],
                ['ip_cam_id', 'is_delete'],
                [camId, false]
            );
            const cam = Array.isArray(res.data) ? res.data[0] : res.data;
            if (!cam?.rtsp_url) {
                if (ws.readyState === WebSocket.OPEN) ws.close(1008, 'Camera not found');
                return;
            }

            let rtspUrlStr: string;
            try {
                const RtspUrl = new URL(cam.rtsp_url);
                if (cam.cam_username) RtspUrl.username = cam.cam_username;
                if (cam.cam_password) RtspUrl.password = cam.cam_password;
                rtspUrlStr = RtspUrl.toString();
            } catch {
                console.error(`❌ [WS cam ${camId}] Invalid RTSP URL:`, cam.rtsp_url);
                if (ws.readyState === WebSocket.OPEN) ws.close(1008, 'Invalid RTSP URL');
                return;
            }

            const transport = cam.stream_protocal === 'udp' ? 'udp' : 'tcp';

            const ffmpeg = spawn('ffmpeg', [
                '-loglevel', 'error', 
                '-rtsp_transport', transport,
                '-user_agent', 'LibVLC/3.0.18',
                '-analyzeduration', '10000000',
                '-probesize', '10000000',
                '-i', rtspUrlStr,
            '-f', 'mpegts',              // Format สำหรับ JSMpeg
            '-codec:v', 'mpeg1video',    // แปลงทุก Codec (H.264/H.265/MJPEG) -> MPEG1
            '-b:v', '1000k',             // Bitrate ภาพ (ปรับเพิ่ม/ลดได้)
            '-bf', '0',                  // ปิด B-frame เพื่อลดดีเลย์
            '-an',                       // ตัดเสียงทิ้ง
            '-'                          // ส่งข้อมูลออกทาง stdout
        ]);
        const clients = new Set<WebSocket>(); // Set() คือสร้าง array ที่ไม่เก็บค่าซ้ำ แต่ใช้เพราะความง่ายและความเร็วตอนลบออก
        room = { ffmpeg, clients}; 
        Ws_Lobby.set(camId, room);

        // กรณี client ปิดการเชื่อมต่อไประหว่างรอ query DB
        if (ws.readyState !== WebSocket.OPEN) {
            ffmpeg.kill('SIGKILL');
            Ws_Lobby.delete(camId);
            return;
        }

        // ส่งภาพไปให้ทุกคนในห้อง
        ffmpeg.stdout.on('data', (chunk: Buffer) => {
            for (const client of clients) {
                if (client.readyState === WebSocket.OPEN) client.send(chunk);
            }
        });
        ffmpeg.stderr.on('data', (data: Buffer) => {
            console.error(`[FFmpeg cam ${camId}]:`, data.toString());
        });

        ffmpeg.on('error', (err) => {
            console.error(`❌ [FFmpeg cam ${camId}] spawn error:`, err.message);
            for (const client of clients) {
                if (client.readyState === WebSocket.OPEN) client.close(1011, 'Stream error');
            }
            Ws_Lobby.delete(camId);
        });

        ffmpeg.on('close', () => {
            for (const client of clients) {
                if (client.readyState === WebSocket.OPEN) client.close();
            }
            Ws_Lobby.delete(camId);
        });
    }

    if (ws.readyState === WebSocket.OPEN) {
        room.clients.add(ws);
    }
    } catch (error) {
        console.error(`❌ [WS cam ${camId}] joinCameraStream error:`, error);
        if (ws.readyState === WebSocket.OPEN) ws.close(1011, 'Internal stream error');
    }
}
//ส่งกล้องที่ user ดู และ ws ที่เขาใช้อยู่มาเข้านี้ 
export function leaveCameraStream(camId: number, ws: WebSocket) {
    const room = Ws_Lobby.get(camId);
    if (!room) return;

    room.clients.delete(ws); //เรียก pobberty delete มาลบ ws ออกจาก set
    // ถ้าคนดูออกหมดแล้ว -> ปิด ffmpeg ทันที
    if (room.clients.size === 0) {
        room.ffmpeg.kill('SIGKILL');
        Ws_Lobby.delete(camId);
    }
}