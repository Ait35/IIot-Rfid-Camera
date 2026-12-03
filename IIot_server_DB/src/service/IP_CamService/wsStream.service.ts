import { WebSocket } from 'ws';
import { spawn, ChildProcessWithoutNullStreams } from 'child_process';
import { getData } from '../../Repository/ReadQuery/helper.Read.Query.js';

interface StreamRoom {
    ffmpeg: ChildProcessWithoutNullStreams | null;
    clients: Set<WebSocket>;
}

const Ws_Lobby = new Map<number, StreamRoom>();

export async function joinCameraStream(camId: number, ws: WebSocket) {
    let existingRoom = Ws_Lobby.get(camId);
    
    if (existingRoom) {
        // มีห้องอยู่แล้ว หรือกำลังสร้างอยู่ -> เข้าไปรอรับภาพในห้องเดียวกันเลย
        if (ws.readyState === WebSocket.OPEN) existingRoom.clients.add(ws);
        return;
    }

    // จองห้องทันที "ก่อน" await DB เพื่อกันคนอื่นเข้ามา spawn ซ้ำ
    const room: StreamRoom = { ffmpeg: null, clients: new Set() };// Set() คือสร้าง array ที่ไม่เก็บค่าซ้ำ แต่ใช้เพราะความง่ายและความเร็วตอนลบออก
    room.clients.add(ws);
    Ws_Lobby.set(camId, room);

    try {
        const res = await getData(
            'ip_camera',
            ['rtsp_url', 'cam_username', 'cam_password' , 'stream_protocal'],
            ['ip_cam_id', 'is_delete'],
            [camId, false]
        );
        // ถ้าระหว่างรอ DB ทุกคนปิดแท็บหนีไปหมดแล้ว -> ยกเลิก ไม่ต้อง spawn ffmpeg
        if (Ws_Lobby.get(camId) !== room || room.clients.size === 0) {
            Ws_Lobby.delete(camId);
            return;
        }

        const cam = Array.isArray(res.data) ? res.data[0] : res.data;
        if (!cam?.rtsp_url) {
            closeRoom(camId, room, 1008, 'Camera not found');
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
            closeRoom(camId, room, 1008, 'Invalid RTSP URL');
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
        room.ffmpeg = ffmpeg;

        // ส่งภาพไปให้ทุกคนในห้อง
        ffmpeg.stdout.on('data', (chunk: Buffer) => {
            for (const client of room.clients) {
                if (client.readyState !== WebSocket.OPEN) continue;
                if (client.bufferedAmount > 1 * 1024 * 1024) continue; // เน็ตช้า -> ข้ามเฟรมนี้ (1 MB กัน RAM บวมถ้าคนดูเน็ตช้า)
                client.send(chunk);
            }
        });

        ffmpeg.stderr.on('data', (data: Buffer) => {
            console.error(`[FFmpeg cam ${camId}]:`, data.toString());
        });

        ffmpeg.on('error', (err) => {
            console.error(`❌ [FFmpeg cam ${camId}] spawn error:`, err.message);
            closeRoom(camId, room, 1011, 'Stream error');
        });

        ffmpeg.on('close', () => {
            closeRoom(camId, room);
        });
    } catch (error) {
        console.error(`❌ [WS cam ${camId}] joinCameraStream error:`, error);
        closeRoom(camId, room, 1011, 'Internal stream error');
    }
}
//ส่งกล้องที่ user ดู และ ws ที่เขาใช้อยู่มาเข้านี้ 
export function leaveCameraStream(camId: number, ws: WebSocket) {
    const room = Ws_Lobby.get(camId);
    if (!room) return;

    room.clients.delete(ws); //เรียก pobberty delete มาลบ ws ออกจาก set
    // ถ้าคนดูออกหมดแล้ว -> ปิด ffmpeg ทันที
    if (room.clients.size === 0) {
        room.ffmpeg?.kill('SIGKILL'); // ใช้ ? เพราะอาจออกไประหว่างรอ DB ทำให้ข้ามบรรทัดนี้ไปเลย
        Ws_Lobby.delete(camId);
    }
}
function closeRoom(camId: number, room: StreamRoom, code?: number, reason?: string) {
    if (Ws_Lobby.get(camId) === room) {
        Ws_Lobby.delete(camId);
    }
    room.ffmpeg?.kill('SIGKILL');
    room.ffmpeg = null;
    for (const client of room.clients) {
        if (client.readyState === WebSocket.OPEN) {
            code ? client.close(code, reason) : client.close();
        }
    }
    room.clients.clear();
}