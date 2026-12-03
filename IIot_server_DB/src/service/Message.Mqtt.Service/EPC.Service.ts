import { InsertData } from '../../Repository/insertQuery/helper.insert.Query.js';
import Service from '../helper_func.js';
import { PoolClient } from 'pg';
import { QueryRedis, CACHE_TTL } from '../../Infra/Redis/cache.js';
import { ActivityLogService } from '../../Repository/Activity_Log/ActivityQuery.js';
import { insertOrUpdateMapTag } from '../../Repository/insertQuery/insert.tag.Query.js';

export const insertEcpAndEcpLog = async ( payload: any, dataOJB:any ,logOJB : any) => {
        try{
        console.log("----- InsertRfidLog chack Cache -----");
        const result = await Service.ChackCacheAndSave('epc', dataOJB.epc, 'map_tag', 'epc', true, undefined, CACHE_TTL.EPC());
        
        if(result.success){
            // console.log('----- Data in found in DB or cache -----');
            return await Service.executeWithLog('Insert log_rfid', 'log_rfid', 'INSERT', null ,
                async (transaction: PoolClient)=>{
                    //เอา ecp id ที่เจอใน cache โดยที่ไม่ต้องลง DB เพื่อไปดูว่า ecp นี้ id, tag อะไร
                    //แต่ถ้าไม่เจอใน cache จะต้องลง DB ใน ChackCacheAndSave มีการหาใน DB อยู่แล้ว แล้ว save ลง cache ไปเลย
                    logOJB.epc_id = result.data.epc_id;
                    const insert_log= await InsertData('log_rfid', logOJB, transaction);
                    await QueryRedis.setCache(insert_log.data.log_id , 'log_rfid', insert_log.data, CACHE_TTL.LOG_RFID());

                    return {
                        result: insert_log,
                        recordId: insert_log.data.log_id , // ส่ง ID กลับไปให้ Helper ทำ Log
                        logPayload: { 
                            device_id: payload.device_id,
                            ip_address: payload.ip, 
                            mac_address: payload.mac
                        }
                    };
                }
            );
        }  
        //กรณีที่ epc ไม่พบใน cache, DB มันจะ insert ecp
        // console.log('----- Data not found in DB or cache -----');
        return await Service.executeWithLog('Insert map_Tag', 'map_tag', 'INSERT', null , 
            async (transaction: PoolClient)=>{
                // ใช้ ON CONFLICT (epc) DO UPDATE เพื่อกัน error 23505 (transaction abort)
                // และถ้าเป็นบัตรที่เคยลบ จะกู้คืนเป็น is_delete = FALSE 
                const res_query = await insertOrUpdateMapTag(dataOJB, transaction);

                logOJB.epc_id = res_query.data.epc_id;
                const insert_log = await InsertData('log_rfid', logOJB, transaction);
                console.log('✅ Insert log_rfid Successful!');
                //set Cache ทั้ง ecp และ log_rfid เพราะ epc สำหรับรับจาก esp32 ,ส่วน log ต้อง backend รับ log_id และรูปจาก cam ในการ insert img ทำให้ทั้ง 2 ไม่ต้องเข้า DB
                await QueryRedis.setCache(dataOJB.epc, 'epc', res_query.data, CACHE_TTL.EPC());
                await QueryRedis.setCache(insert_log.data.log_id, 'log_rfid', insert_log.data, CACHE_TTL.LOG_RFID());

                res_query.data.log_id = insert_log.data.log_id;
                await ActivityLogService.Insert_logAction(null, 'INSERT', 'log_rfid', insert_log.data.log_id, {
                    device_id: payload.device_id,
                    ip_address: payload.ip, 
                    mac_address: payload.mac
                }, transaction);

                return {
                    result: res_query,
                    recordId: res_query.data.epc_id, // ส่ง ID กลับไปให้ Helper ทำ Log
                    logPayload: { 
                        device_id: payload.device_id,
                        ip_address: payload.ip, 
                        mac_address: payload.mac
                    }
                };
            });
    }catch(error: any){
        console.error('Error occurred while checking cache or fetching data from database:', error);
    }
}