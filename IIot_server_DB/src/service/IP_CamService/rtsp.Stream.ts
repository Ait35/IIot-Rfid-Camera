// import { getData } from '../../Repository/ReadQuery/helper.Read.Query.js';

// function AddUserPassInUrl(
//     rtspUrl: string,
//     username?: string | null,
//     password?: string | null
// ): string {
//     const parsed = new URL(rtspUrl);
//     if (username) parsed.username = username;
//     if (password) parsed.password = password;
//     return parsed.toString();
// }

// export async function startCameraStream(camId: number, hostname: string) {
//     const MEDIAMTX_API = process.env.MEDIAMTX_API_URL //|| 'http://mediamtx:9997';
//     try {
//         const getdata = await getData(
//             'ip_camera',
//             ['ip_cam_id', 'rtsp_url', 'cam_username', 'cam_password'],
//             ['ip_cam_id', 'is_delete' ,'status'],
//             [camId, false, true],
//             null,
//             'ip_cam_id ASC'
//         );

//         const cam = Array.isArray(getdata.data) ? getdata.data[0] : getdata.data;
//         if (!cam || !cam.rtsp_url) {
//             return { success: false, status: 404, error: 'Camera or RTSP URL not found' };
//         }

//         const rtspUrl = AddUserPassInUrl(cam.rtsp_url, cam.cam_username, cam.cam_password);

//         const pathConfig = {
//             source: rtspUrl,
//             sourceOnDemand: true,             // ดึงภาพจากกล้องเฉพาะตอนมีคนกดดูเท่านั้น
//             sourceOnDemandCloseAfter: '10s',  // ถ้าไม่มีคนดูเกิน 10 วิ ให้ตัดการเชื่อมต่อกล้อง
//             rtspTransport: 'tcp',             // ใช้ TCP เพื่อลดปัญหาภาพแตก/เฟรมหายบน LAN
//         };

//         const pathName = `Stream_IPcam_${cam.ip_cam_id}`;
//         let mtxRes = await fetch(`${MEDIAMTX_API}/v3/config/paths/patch/${pathName}`, {
//             method: 'PATCH',
//             headers: { 'Content-Type': 'application/json' },
//             body: JSON.stringify(pathConfig),
//         });

//         if (!mtxRes.ok) {
//             mtxRes = await fetch(`${MEDIAMTX_API}/v3/config/paths/add/${pathName}`, {
//                 method: 'POST',
//                 headers: { 'Content-Type': 'application/json' },
//                 body: JSON.stringify(pathConfig),
//             });
//         }

//         if (!mtxRes.ok) {
//             const errText = await mtxRes.text();
//             return { success: false, status: 502, error: `MediaMTX error: ${errText}` };
//         }

//         // ส่ง path (Endpoint ของ MediaMTX) ไปให้ Frontend connect
//         const MEDIAMTX_HLS_PORT = process.env.MEDIAMTX_HLS_PORT //|| '8888';
//         const hlsUrl = `http://${hostname}:${MEDIAMTX_HLS_PORT}/${pathName}/index.m3u8`;

//         return {
//             success: true,
//             status: 200,
//             data: { pathName, hlsUrl },
//         };
//     } catch (error: any) {
//         console.error('Stream setup error:', error);
//         return { success: false, status: 500, error: 'Failed to initialize camera stream' };
//     }
// }