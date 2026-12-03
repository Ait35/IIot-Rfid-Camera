import { PoolClient } from 'pg';
import { db } from '../../Infra/connect_db.js';

export const getPage = async (
    tableName:string ,
    sort_by: string, 
    order: string,
    page: number, 
    limit: number) => {
        console.log('----- API action: Ready Query -----');
        if (!db) {
            return { success: false, status: 500, error: 'Database not connected' };
        }
        if(!/^[a-zA-Z0-9_]+$/.test(tableName)){
            console.log('ชื่อตัวเลขที่กำหนดไม่ถูกต้อง');
            return { success: false, status: 400, error: 'Invalid table name' };
        }
        if(!/^[a-zA-Z0-9_]+$/.test(sort_by)){
            console.log('ลำดับที่กำหนดไม่ถูกต้อง');
            return { success: false, status: 400, error: 'Invalid order' };
        }

        const upperOrder = order.toUpperCase();
        if (upperOrder !== 'ASC' && upperOrder !== 'DESC') {
            return { success: false, status: 400, error: 'Order must be ASC or DESC' };
        }
        // const offset = (page - 1) * limit;
        const sql = `
            SELECT * FROM ${tableName} 
            WHERE is_delete = FALSE 
            ORDER BY ${sort_by} ${upperOrder}
            LIMIT $1 
            OFFSET $2`;
        try{
            const res = await db.query(sql , [limit , (page - 1) * limit]);
            if(res.rows.length === 0){
                console.log('❌ Not Found');
                return { success: false, status: 404, error: 'Not Found' };
            }

            console.log('----- Query Successful! -----');
            return { success: true, status: 200, data: res.rows };
        } catch (error) {
            console.error('❌ Database in getMqtt:', error);
            return { success: false, status: 500, error: 'Failed to get data Mqtt' };
        }
    }

export const getData = async (
    tableName: string,
    select: string[],
    where: string[],
    value: (string | number | boolean)[],
    transaction?: PoolClient | null,
    order?: string | null
) => {
    if (!db) {
        return { success: false, status: 500, error: 'Database not connected' };
    }
    if (!/^[a-zA-Z0-9_]+$/.test(tableName)) {
        return { success: false, status: 400, error: 'Invalid table name' };
    }
    if (select.length === 0) {
        return { success: false, status: 400, error: 'Invalid select column' };
    }

    let selectClause = '*';
    if (!select.includes('*')) {
        for (let i = 0; i < select.length; i++) {
            if (!/^[a-zA-Z0-9_]+$/.test(select[i] as string)) {
                return { success: false, status: 400, error: 'Invalid select column' };
            }
        }
        selectClause = select.join(', ');
    }

    if (where.length !== value.length) {
        return { success: false, status: 400, error: 'Where and value length mismatch' };
    }

    const conditions: string[] = [];
    for (let i = 0; i < where.length; i++) {
        if (!/^[a-zA-Z0-9_]+$/.test(where[i] as string)) {
            return { success: false, status: 400, error: 'Invalid where column' };
        }
        conditions.push(`${where[i]} = $${i + 1}`);
    }

    let orderClause = '';
    if (order) {
        if (!/^[a-zA-Z0-9_,\s]+$/.test(order)) {
            return { success: false, status: 400, error: 'Invalid order clause' };
        }
        orderClause = ` ORDER BY ${order}`;
    }

    const whereClause = conditions.length > 0 ? ` WHERE ${conditions.join(' AND ')}` : '';
    const sql = `SELECT ${selectClause} FROM ${tableName}${whereClause}${orderClause};`;

    try {
        const result = transaction ? await transaction.query(sql, value) : await db.query(sql, value);

        if (result.rowCount === 0) {
            return { success: true, status: 404, data: null, count: 0 };
        }
        if (result.rowCount != null && result.rowCount > 1) {
            return { success: true, status: 200, data: result.rows, count: result.rowCount };
        }
        return { success: true, status: 200, data: result.rows[0], count: 1 };
    } catch (error) {
        console.error('❌ Database in getData:', error);
        return { success: false, status: 500, error: 'Failed to get data' };
    }
};

export const countData = async (
    tableName:string , 
    has_is_delete:boolean,
    where? : string , 
    value?:string | number) => {
    try{
        console.log('----- API action: Count Data  -----');

        if (!db) {
            return { success: false, status: 500, error: 'Database not connected' };
        }
        if(!/^[a-zA-Z0-9_]+$/.test(tableName)){
            console.log('ชื่อตัวเลขที่กำหนดไม่ถูกต้อง');
            return { success: false, status: 400, error: 'Invalid table name' };
        }
        if (where &&!/^[a-zA-Z0-9_]+$/.test(where)) {
            return { success: false, status: 400, error: 'Invalid where column' };
        }
        let sql = `SELECT COUNT(*) FROM ${tableName} `;
       
        if (where && value && has_is_delete) {
            sql += `WHERE ${where} = $1 AND is_delete = FALSE;`;
        } else if (where && value && !has_is_delete) {
            sql += `WHERE ${where} = $1;`;
        } else if (has_is_delete) {
            sql += `WHERE is_delete = FALSE;`;
        }

        const count =  (value && where)? await db.query(sql, [value]) : await db.query(sql);
        if(!count.rows[0]){  
            return { success: true, status: 404, count: null };
        }
        return { success: true, status: 200, count: Number(count.rows[0].count)};
    }catch(error){
        console.error('❌ Database in countData:', error);
        return { success: false, status: 500, error: 'Failed to count data' };
    }
}
export const get2TablePage = async (
    table1:string ,
    table2:string ,
    SelectT1:string,
    SelectT2:string,
    OnT1:string,
    OnT2:string ,
    sort_by: string, 
    order: string,
    page: number, 
    limit: number,
    t1_IsDelete: boolean,
    t2_IsDelete : boolean) =>
    {
        console.log('----- API action: Ready Query -----');
        if (!db) {
            return { success: false, status: 500, error: 'Database not connected' };
        }

        const ErrorWord = /^[a-zA-Z0-9_*]+$/;
        if(!ErrorWord.test(table1) || !ErrorWord.test(table2)){
            console.log('Table has Error Word');
            return { success: false, status: 400, error: 'Invalid table name' };
        }
        if(!ErrorWord.test(SelectT1) || !ErrorWord.test(SelectT2)){
            console.log('Select has Error Word');
            return { success: false, status: 400, error: 'Invalid Select column' };
        }
        if (!ErrorWord.test(OnT1) || !ErrorWord.test(OnT2)){
            console.log('Join on has Error Word');
            return { success: false, status: 400, error: 'Invalid Join on column' };
        }
        if(!ErrorWord.test(sort_by) || !ErrorWord.test(order)){
            console.log('ลำดับที่กำหนดไม่ถูกต้อง');
            return { success: false, status: 400, error: 'Invalid order or sort' };
        }

        const upperOrder = order.toUpperCase();
        if (upperOrder !== 'ASC' && upperOrder !== 'DESC') {
            return { success: false, status: 400, error: 'Order must be ASC or DESC' };
        }

        const sql = `
            SELECT T1.${SelectT1}, T2.${SelectT2} FROM ${table1} AS T1
            LEFT JOIN ${table2} AS T2 ON T1.${OnT1} = T2.${OnT2} ${t2_IsDelete? `AND T2.is_delete = FALSE` : ``}
            ${t1_IsDelete? `WHERE T1.is_delete = FALSE` : ``}
            ORDER BY T1.${sort_by} ${upperOrder}
            LIMIT $1 
            OFFSET $2
            `;
        //onsole.log(sql);
        try{
            const res = await db.query(sql , [limit , (page - 1) * limit]);
            if(res.rows.length === 0){
                console.log('❌ Not Found');
                return { success: false, status: 404, error: 'Not Found' };
            }

            console.log('----- Query Successful! -----');
            return { success: true, status: 200, data: res.rows };
        } catch (error) {
            console.error('❌ Database in getMqtt:', error);
            return { success: false, status: 500, error: `Failed to get data ${table1}` };
        }
    }
