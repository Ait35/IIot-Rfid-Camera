import { Request, Response } from 'express';
import Service from '../service/helper_func.js';
import { getData } from '../Repository/ReadQuery/helper.Read.Query.js';
import { updateData } from '../Repository/updataQuery.js';

export const Auth_reqConnect = async (req: Request, res: Response) => {
    console.log('----- API action: authMiddleware -----');
    let api_key  = req.headers.authorization;
    const { mac, ip, subnet, gate_way } = req.body;

    console.log('mac :', mac);
    if (!mac) {
        return res.status(401).json({ message: 'Unauthorized: ไม่พบ MAC' });
    }
    if (!api_key) {
        return res.status(401).json({ message: 'Unauthorized: ไม่พบ API Key' });
    }
    if (api_key.startsWith('Bearer ')) {
        api_key = api_key.split(' ')[1] as string;
    }
    console.log('API Key :', api_key);

    try{
        //prefix : string, cacheKey : string, DBtable : string , DBcolumn : string
        const result = await Service.executeRead('ReqConnect', async () => {
            const device_data = await getData('device_info', ['device_id', 'group_id', 'mac'], ['key_api', 'is_delete'], [api_key, false]);
            if (!device_data.data) {
                return null;
            }
            const mqttdata = await getData('mqtt', ['*'], ['group_id', 'is_delete'], [device_data.data.group_id, false]);

            return {
                ...(mqttdata.data ? mqttdata.data : null),
                device_id: device_data.data.device_id ? device_data.data.device_id : null,
                mac: device_data.data.mac ? device_data.data.mac : null
            };
        });

        if(!result.success){
            console.log(result.error );
            return res.status(result.status).json({ message:'Unauthorized' });
        }
        if((result as any).data === null){
            console.log('Key Api not match to device');
            return res.status(401).json({ message: 'Unauthorized: Key Api not match to device' });
        }

        if((result as any).data.mac !== mac){
            console.log('Key Api not match to device mac');
            return res.status(401).json({ message: 'Unauthorized: Key Api not match to device' });
        }

        // อัปเดตข้อมูล Network (ip, subnet, gate_way) ของบอร์ดลงตาราง device_info เมื่อเชื่อมต่อสำเร็จ
        const networkUpdate: Record<string, any> = {
            ...(ip && { ip }),
            ...(subnet && { subnet }),
            ...(gate_way && { gate_way }),
            last_active_at: 'now()'
        };
        if (Object.keys(networkUpdate).length > 1) {
            await updateData('device_info', 'device_id', Number((result as any).data.device_id), true, networkUpdate);
            console.log(`✅ Updated network info for device_id ${(result as any).data.device_id}:`, { ip, subnet, gate_way });
        }

        console.log("device id :" + (result as any).data.device_id + " mac :" + (result as any).data.mac);
        console.log("topic :" + (result as any).data.topic);
        console.log("✅ connect success");
        return res.status(200).json({...result});
    } catch (error) {

        console.error('Middleware Auth Error:', error);
        return res.status(500).json({ message: 'Internal Server Error' });
    }finally{
        console.log("====================================================");
    }
};

// SELECT T1.device_info, T2.mqtt FROM device_info AS T1
// LEFT JOIN mqtt AS T2 ON T1.group_id = T2.group_id AND T2.is_delete = FALSE
// WHERE T1.is_delete = FALSE
// ORDER BY T1.${sort_by} ${upperOrder}
// LIMIT 1 
// OFFSET 0
// `;
// SELECT  T1.*, T2.* FROM device_info AS T1
// LEFT JOIN mqtt AS T2 ON T1.group_id = T2.group_id AND T2.is_delete = FALSE
// WHERE T1.is_delete = FALSE AND T1.key_api =dev_a24c4a0430db08459faa0194eb51946dc73f500b8f31ab4a9fb858ede783c9e1
// ORDER BY T1.device_id DESC 
// LIMIT 1 
// OFFSET 0;