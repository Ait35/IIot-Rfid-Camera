import dotenv from 'dotenv';
dotenv.config();

import express from 'express';
import http from 'http';
import cors from 'cors';
import { connect_DB } from './Infra/connect_db.js';
import redis from './Infra/Redis/connect_redis.js';
import { initMqtt } from './Infra/Mqtt.infra.js';
import { dispatch_message } from './service/Message.Mqtt.Service/dispatch.js';
import Router from './Router/Export_router.js';
import { setupWebSocket } from './Infra/WebSocket.js';
import path from 'path';
import { fileURLToPath } from 'url';
import * as fs from 'fs';

import { MainProcess } from './service/IP_CamService/processIP_Cam.js';
import { getData } from "./Repository/ReadQuery/helper.Read.Query.js"

async function startServer() {
  try {
    await connect_DB();
    console.log('--- Database Connected ---');

    await redis.connect();
    console.log('✅ Connected to Redis');

    await initMqtt.connect();

    initMqtt.callbackMessage(dispatch_message);

  } catch (error) {
    console.error('😵 Error starting the server:', error);
    process.exit(1); 
  }
}
let totalGroup = 0;
let indexGroup = 0;
let listGroup = [] as number[] //กันเจอ soft delete
// export const global = {
//   totalGroup : 0,
//   indexGroup : 0,
//   listGroup : [] as number[] //กันเจอ soft delete
// };

export const updataTatalGroup = async(transaction? : any) => {
    const result = transaction? 
      await getData("device_group", ["group_id"], ["is_delete"], [false], transaction, "group_id ASC"):
      await getData("device_group", ["group_id"], ["is_delete"], [false], null, "group_id ASC")

    if(result.success && result.data){
      //ตรวจว่าเป็น array ไหม ถ้าไม่ใช่ กรณีมีข้อมูล 1 ตัว ก้จับมันใส่ [result.data] ซะ กล่ยเป็น array
      const rows = Array.isArray(result.data) ? result.data : [result.data];
      totalGroup = rows.length;
      
      // เคลียร์และสร้าง listGroup ใหม่ ไม่ให้ข้อมูลเก่าเบิ้ลซ้ำ
      listGroup = rows.map((item: any) => +(item.group_id));
    }else{
      totalGroup = 0;
      listGroup = [];
    }
    console.log ("maxGroup : " , totalGroup)
    console.log("active listGroup :", listGroup);
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
// และให้ไปดึง IP จริงๆ ของ User จาก Header (เช่น X-Forwarded-For) มาใส่ใน req.ip
//app.set('trust proxy', 1); // เลข 1 คือจำนวนชั้นของ Proxy (ส่วนใหญ่เป็น 1 ถ้าใช้ Cloudflare หรือ Nginx)

app.use(cors());
app.use(express.json());
// เปิดให้ Frontend เข้าถึงไฟล์รูปภาพผ่าน URL /uploads/...
app.use('/uploads', express.static(path.join(__dirname, '../public/uploadsImg')));
// เปิดให้ Frontend เข้าถึงไฟล์ static เว็บแอป (HTML, CSS, JS, Fonts, Images)
app.use(express.static(path.join(__dirname, '../public')));

app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
        const duration = Date.now() - start;
        console.log(`⏱️ [${req.method}] ${req.originalUrl} - ${duration}ms (Status: ${res.statusCode})`);
    });
    next();
});

app.use(Router);

// รองรับ SPA Client Routing (เมื่อเปิด URL โดยตรง)
app.get(['/', '/login', '/signin', '/dashboard'], (_req, res) => {
    res.sendFile(path.join(__dirname, '../public/index.html'));
});

await startServer();

const server = http.createServer(app);
setupWebSocket(server);

server.listen(process.env.PORT, () => {
  console.log('--- Server is running on port', process.env.PORT, '---');
});
console.log("==============================================");

//สร้างโฟรเดอรืสำรหับเก้บรูปภาพเวลารันครั้งแรก
const uploadDir = path.join(__dirname, '../public/uploadsImg');
if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
}
const KEEP_ALIVE_INTERVAL_MS = 60_000; // เช็คสถานะกล้องทุก 1 นาที
const CAMERA_CHUNK_SIZE = 30;          // เช็คพร้อมกันชุดละ 30 ตัว

async function runKeepAliveLoop() {
  try {
    await MainProcess.checkAllCamAlive(CAMERA_CHUNK_SIZE);
  } catch (error) {
    console.error('❌ [KeepAlive] loop error:', error);
  } finally {
    setTimeout(runKeepAliveLoop, KEEP_ALIVE_INTERVAL_MS);
  }
}

runKeepAliveLoop();