import Service from '../helper_func.js';
import { Query } from '../../Repository/helperQuery.js';
import { updateData } from '../../Repository/updataQuery.js';
import { UpdateTagInput } from '../../schemas/tag.schema.js';
import { QueryRedis, CACHE_TTL } from '../../Infra/Redis/cache.js';

export const Map_tagWrite = {
    async update_map_tag(inputData: UpdateTagInput, by_user_id: string, ip_address: string, userAgent: string) {
        console.log('----- action: update map_tag service -----');
        const { epc_id, is_delete, ...updatePayload } = inputData;
        const req = {
            ...updatePayload,
            by_user_id: by_user_id
        };

        return await Service.executeWithLog(
            'update_Map_tag service',
            'map_tag',
            'UPDATE',
            by_user_id,
            async (transaction) => {
                let result;

                if (is_delete !== undefined && is_delete === true ) {
                    result = await Query.set_Default(
                        'map_tag', 'epc_id', [epc_id], ['is_delete'], [true],
                        [], [], ['epc_id', 'epc', 'is_delete', 'created_at'], transaction
                    );
                if (result.data?.[0]?.epc) {
                    await QueryRedis.delCache(result.data[0].epc, 'epc');
                }

                } else if (is_delete !== undefined && is_delete === false) {
                    result = await Query.Tran_SetDelete('map_tag', 'epc_id', epc_id, is_delete, transaction);
                    await QueryRedis.setCache(result.data.epc, 'epc', result.data, CACHE_TTL.EPC());

                } else {
                    result = await updateData('map_tag', 'epc_id', epc_id, true, req, transaction);
                    if (result?.data?.epc) {
                        await QueryRedis.setCache(result.data.epc, 'epc', result.data, CACHE_TTL.EPC());
                    }
                }
     
                return {
                    result,
                    recordId: epc_id, // ส่ง ID กลับไปให้ Helper ทำ Log
                    logPayload: { ...inputData, ip_address, user_agent: userAgent }
                };
            }
        );
    }
};
