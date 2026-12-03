import { fetch_data } from '../../External_api/pull_apt.js';
import { db } from '../../Infra/connect_db.js';
import { Query } from '../../Repository/helperQuery.js';
import HelperService from '../helper_func.js';
import { ActivityLogService } from '../../Repository/Activity_Log/ActivityQuery.js';
import { InsertData } from '../../Repository/insertQuery/helper.insert.Query.js';
import { QueryRedis, CACHE_TTL } from '../../Infra/Redis/cache.js';
import { SigninInput } from '../../schemas/auth.schema.js';

interface user_req {
    university_id: string;
    password: string;
    role: string;
    first_name: string;
    last_name: string;
}

export const SigninService = {
    async signin(
        inputData: SigninInput,
        ip: string,
        userAgent: string,
        assignedRole: 'admin' | 'dev' | 'teacher' = 'admin',
        byUserId?: number
    ) {
        console.log('----- API action: signin service -----');
        if (!db) throw new Error('ไม่มีการเชื่อมต่อกับ DB ได้');

        const { university_id, password } = inputData;

        // ดึง api ม.
        const res_api = await fetch_data(university_id);
        if (!res_api.success) {
            console.log('not found university id :', university_id);
            return { success: false, status: 400, error: `Invalid university id: ${university_id}` };
        }
        if (!res_api.data) { 
            console.log('not data from api');
            return { success: false, status: 400, error: 'not data from api' };
        }

        // data จาก api
        const profile = res_api.data;
        if (!profile.role || !profile.first_name || !profile.last_name) {
            console.log('not found role or first name or last name');
            return { success: false, status: 400, error: 'not found role or first name or last name' };
        }
        if (!profile.status || profile.status === 'graduated' || profile.status === 'suspended') {
            console.log('You are not student of university :', university_id);
            return { success: false, status: 400, error: `You are not student of university : ${university_id}` };
        }
        const hashedPassword = await HelperService.createHash(password);
        const req: user_req = {
            university_id,
            password: hashedPassword,
            role: assignedRole, //admin < teacher == dev
            first_name: profile.first_name,
            last_name: profile.last_name,
        };
        const action = 'SIGIN';
        const table = 'Users';
        const transaction = await db.connect();
        try {
            await transaction.query('BEGIN');
            const result = await InsertData(table, req as any, transaction);

            const accessToken = HelperService.genToken(result.data.user_id);
            await Query.Tran_updateToken(result.data.user_id, accessToken, transaction);
            await QueryRedis.setCache(String(result.data.user_id), 'session', { token: accessToken }, CACHE_TTL.SESSION());
            
            console.log(`--- status : ${result.status} ---`);

            await ActivityLogService.Insert_logAction(byUserId ?? result.data.user_id, action, 'User', result.data.user_id, {
                university_id: university_id,
                role_assigned: assignedRole,
                role_at_login: profile.role,
                ip_address: ip,
                user_agent: userAgent
            }, transaction);
            await transaction.query('COMMIT');
            result.data.token = accessToken;

            console.log('----- Add System Log Successful! -----');
            return result;
        } catch (error) {
            await transaction.query('ROLLBACK');
            console.error('❌ Rollback Transaction:', error);
            throw error;
        } finally {
            transaction.release();
        }
    }
};
