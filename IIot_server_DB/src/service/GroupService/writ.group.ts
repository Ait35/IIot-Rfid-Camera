import Service from '../helper_func.js';
import { Query } from '../../Repository/helperQuery.js';
import { InsertData } from '../../Repository/insertQuery/helper.insert.Query.js';
import { updateData } from '../../Repository/updataQuery.js';
import { CreateGroupInput, UpdateGroupInput } from '../../schemas/group.schema.js';
import { getData } from '../../Repository/ReadQuery/helper.Read.Query.js';

let totalGroup = 0;
let listGroup = [] as number[] //กันเจอ soft delete

export const GroupWrite = {
    async updateTotalGroup(transaction? : any) {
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
    },
    async post_group(inputData: CreateGroupInput, by_user_id: string, ip_address: string, userAgent: string) {
        console.log('----- API action: post_group service -----');
        const req = {
            group_name: inputData.group_name,
            by_user_id: by_user_id
        };
        
        return await Service.executeWithLog(
            'post_device group', 'device_group', 'INSERT', by_user_id,
            async (transaction) => {
                const res_query = await InsertData('device_group', req, transaction);
                await this.updateTotalGroup(transaction);
                return {
                    result: res_query,
                    recordId: res_query.data.group_id, // ส่ง ID กลับไปให้ Helper ทำ Log
                    logPayload: { group_name: inputData.group_name, ip_address, user_agent: userAgent }
                };
            }
        );
    },

    async update_group(inputData: UpdateGroupInput, by_user_id: string, ip_address: string, userAgent: string) {
        console.log('----- API action: update_group service -----');
        const { group_id, is_delete, ...updatePayload } = inputData;
        const action = is_delete !== undefined ? (is_delete ? 'DELETE' : 'RESTORE') : 'UPDATE';

        return await Service.executeWithLog(
            'update_device group', 'device_group', action, by_user_id,
            async (transaction) => {
                let result;

                if (is_delete !== undefined) {
                    result = await Query.Tran_SetDelete('device_group', 'group_id', group_id, is_delete, transaction);
                    await this.updateTotalGroup(transaction);
                } else {
                    result = await updateData('device_group', 'group_id', group_id, true, updatePayload, transaction);
                }
     
                return {
                    result,
                    recordId: group_id, // ส่ง ID กลับไปให้ Helper ทำ Log
                    logPayload: { ...inputData, ip_address, user_agent: userAgent }
                };
            }
        );
    }
};
