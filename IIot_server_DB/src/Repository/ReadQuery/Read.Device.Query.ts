import { db } from '../../Infra/connect_db.js';

interface HardwareQueryParams {
    nameColumn: 'T1.device_name' | 'T1.cam_name';
    is_delete: boolean;
    status?: string | undefined;
    group_id?: number | undefined;
    search?: string | undefined;
    device_type?: string | undefined;
    limit: number;
    offset: number;
}

/** สร้าง WHERE + values พร้อม LIMIT/OFFSET สำหรับ query แต่ละตาราง */
function buildHardwareFilter(params: HardwareQueryParams) {
    const conditions = ['T1.is_delete = $1'];
    const values: any[] = [params.is_delete];

    if (params.device_type) {
        values.push(params.device_type);
        conditions.push(`LOWER(T1.device_type) = LOWER($${values.length})`);
    }

    if (params.status === 'true' || params.status === 'false') {
        values.push(params.status === 'true');
        conditions.push(`T1.status = $${values.length}`);
    }

    if (params.group_id && !Number.isNaN(params.group_id)) {
        values.push(params.group_id);
        conditions.push(`T1.group_id = $${values.length}`);
    }

    if (params.search) {
        values.push(`%${params.search}%`);
        const ref = `$${values.length}`;
        conditions.push(
            `(${params.nameColumn} ILIKE ${ref} OR T1.mac ILIKE ${ref} OR T1.ip ILIKE ${ref} OR T1.local ILIKE ${ref} OR T3.group_name ILIKE ${ref})`
        );
    }

    values.push(params.limit, params.offset);

    return {
        whereClause: `WHERE ${conditions.join(' AND ')}`,
        limitClause: `LIMIT $${values.length - 1} OFFSET $${values.length}`,
        values,
    };
}

async function fetchDevices(params: Omit<HardwareQueryParams, 'nameColumn'>) {
    const filter = buildHardwareFilter({ ...params, nameColumn: 'T1.device_name' });
    const sql = `
        SELECT
            T1.*,
            T2.first_name,
            T2.first_name AS by_user_name,
            T3.group_name
        FROM device_info AS T1
        LEFT JOIN users AS T2 ON T1.by_user_id = T2.user_id AND T2.is_delete = FALSE
        LEFT JOIN device_group AS T3 ON T1.group_id = T3.group_id AND T3.is_delete = FALSE
        ${filter.whereClause}
        ORDER BY T1.last_active_at DESC NULLS LAST, T1.created_at DESC, T1.device_id DESC
        ${filter.limitClause};
    `;
    const result = await db!.query(sql, filter.values);
    for (const row of result.rows) row.kind = 'device';
    return result.rows;
}

async function fetchIPCams(params: Omit<HardwareQueryParams, 'nameColumn' | 'device_type'>) {
    const filter = buildHardwareFilter({ ...params, nameColumn: 'T1.cam_name' });
    // ไม่เลือก cam_password เพื่อความปลอดภัย
    const sql = `
        SELECT
            T1.ip_cam_id, T1.cam_name, T1.mac, T1.group_id, T1.by_user_id, T1.ip,
            T1.onvif_url, T1.keep_alive_port, T1.rtsp_url, T1.snapshot_url, T1.cam_username,
            T1.local, T1.status, T1.up_time, T1.last_active_at, T1.created_at, T1.is_delete, T1.auth, T1.stream_protocal,
            T2.first_name,
            T2.first_name AS by_user_name,
            T3.group_name
        FROM ip_camera AS T1
        LEFT JOIN users AS T2 ON T1.by_user_id = T2.user_id AND T2.is_delete = FALSE
        LEFT JOIN device_group AS T3 ON T1.group_id = T3.group_id AND T3.is_delete = FALSE
        ${filter.whereClause}
        ORDER BY T1.last_active_at DESC NULLS LAST, T1.created_at DESC, T1.ip_cam_id DESC
        ${filter.limitClause};
    `;
    const result = await db!.query(sql, filter.values);
    for (const row of result.rows) row.kind = 'ip_cam';
    return result.rows;
}

function toTimestamp(value: string | Date | null | undefined): number {
    return value ? new Date(value).getTime() : -1;
}

function compareByLastSeen(a: any, b: any): number {
    const lastSeenDiff = toTimestamp(b.last_active_at) - toTimestamp(a.last_active_at);
    if (lastSeenDiff !== 0) return lastSeenDiff;

    const createdDiff = toTimestamp(b.created_at) - toTimestamp(a.created_at);
    if (createdDiff !== 0) return createdDiff;

    if (a.kind !== b.kind) return a.kind < b.kind ? -1 : 1;
    return Number(b.device_id ?? b.ip_cam_id) - Number(a.device_id ?? a.ip_cam_id);
}

export const getDeviceFilteredPage = async (
    page: number,
    limit: number,
    device_type?: string,
    status?: string,
    group_id?: number,
    search?: string,
    is_delete: boolean = false
) => {
    if (!db) return { success: false, status: 500, error: 'Database not connected' };

    const requestedType = device_type?.trim().toLowerCase();
    const offset = (page - 1) * limit;
    const baseFilter = { is_delete, status, group_id, search };

    try {
        if (requestedType === 'ip_cam') {
            const rows = await fetchIPCams({ ...baseFilter, limit, offset });
            return { success: true, status: 200, data: rows };
        }

        if (requestedType) {
            const rows = await fetchDevices({ ...baseFilter, device_type, limit, offset });
            return { success: true, status: 200, data: rows };
        }

        const [deviceRows, camRows] = await Promise.all([
            fetchDevices({ ...baseFilter, limit: page * limit, offset: 0 }),
            fetchIPCams({ ...baseFilter, limit: page * limit, offset: 0 }),
        ]);

        const merged = [...deviceRows, ...camRows]
            .sort(compareByLastSeen)
            .slice(offset, offset + limit);

        return { success: true, status: 200, data: merged };
    } catch (error) {
        console.error('❌ Database in getDeviceFilteredPage:', error);
        return { success: false, status: 500, error: 'Failed to get filtered devices' };
    }
};
