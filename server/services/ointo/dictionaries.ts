import { Prisma } from '@prisma/client';
import { createError, getQuery, getRouterParam, readBody, setHeader, type H3Event } from 'h3';
import { prisma } from '../../utils/prisma';
import { writeAuditEvent, buildCreateAuditDelta, computeAuditDelta } from '../../utils/auditLog';
import { requirePermission } from '../access-control.service';
import { OINTO_DICTIONARIES_RESOURCE as RESOURCE, type OintoDictionaryKind, type OintoDictionaryInput, type OintoDictionaryRow } from '../../../shared/ointo-dictionaries';
import { OintoInputError, dictionaryKind, parseDictionaryInput, parseDictionaryQuery, positiveId, assertLocationParent } from './dictionary-input';

// Identifiers are selected only from this server-owned allowlist, never from request strings.
const config = {
  catalog: { table: 'ointo_catalog_items', entity: 'OintoCatalogItem', fields: ['shortName','typeId','unitId','trackingMode','manufacturerId','model'] },
  types: { table: 'ointo_asset_types', entity: 'OintoAssetType', fields: [] },
  units: { table: 'ointo_units', entity: 'OintoUnit', fields: ['symbol','decimalPlaces'] },
  statuses: { table: 'ointo_asset_statuses', entity: 'OintoAssetStatus', fields: [] },
  territories: { table: 'ointo_territories', entity: 'OintoTerritory', fields: [] },
  orgDepartments: { table: 'ointo_org_departments', entity: 'OintoOrgDepartment', fields: [] },
  locations: { table: 'ointo_locations', entity: 'OintoLocation', fields: ['kind','parentId'] },
  maintenance: { table: 'ointo_maintenance_types', entity: 'OintoMaintenanceType', fields: [] },
} as const;
const table = (kind: OintoDictionaryKind) => Prisma.raw(`"${config[kind].table}"`);
const col = (name: string) => Prisma.raw(`"${name}"`);
const PAGE_SIZE = 50;
const conflict = (message: string): never => { throw createError({ statusCode: 409, message }); };
const bad = (message: string): never => { throw createError({ statusCode: 400, message }); };
const notFound = (): never => { throw createError({ statusCode: 404, message: 'Запись не найдена.' }); };
function handleError(error: unknown): never {
  if (error instanceof OintoInputError) return bad(error.message);
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    const pg = String(error.meta?.code || '');
    if (error.code === 'P2002' || pg === '23505') return conflict('Такой код или название уже существует.');
    if (error.code === 'P2003' || pg === '23503') return conflict('Связанная запись изменилась или отсутствует.');
    if (pg === '23514') return bad('Данные нарушают ограничение справочника.');
    if (error.code === 'P2034' || pg === '40001' || pg === '40P01') return conflict('Данные изменились одновременно. Обновите справочник.');
  }
  throw error;
}
async function authorize(event: H3Event, action: 'VIEW'|'CREATE'|'UPDATE') {
  setHeader(event,'Cache-Control','private, no-store');
  await requirePermission(event,'ointo.section','VIEW');
  const permission = await requirePermission(event,RESOURCE,'VIEW');
  return action === 'VIEW' ? permission : requirePermission(event,RESOURCE,action);
}
function joins(kind: OintoDictionaryKind) {
  if (kind === 'catalog') return Prisma.sql` LEFT JOIN "ointo_asset_types" t ON t.id = d."typeId" LEFT JOIN "ointo_units" u ON u.id = d."unitId" LEFT JOIN "manufacturers" m ON m.id = d."manufacturerId"`;
  if (kind === 'locations') return Prisma.sql` LEFT JOIN "ointo_locations" p ON p.id = d."parentId"`;
  return Prisma.empty;
}
function labels(kind: OintoDictionaryKind) {
  if (kind === 'catalog') return Prisma.sql`, t.name AS "typeName", u.name AS "unitName", m.name AS "manufacturerName"`;
  if (kind === 'locations') return Prisma.sql`, p.name AS "parentName"`;
  return Prisma.empty;
}
async function one(db: Prisma.TransactionClient, kind: OintoDictionaryKind, id: number) {
  const rows = await db.$queryRaw<OintoDictionaryRow[]>`SELECT d.* ${labels(kind)} FROM ${table(kind)} d ${joins(kind)} WHERE d.id = ${id}`;
  return rows[0] || null;
}
export async function listDictionaries(event: H3Event) {
  await authorize(event,'VIEW');
  try {
    const kind = dictionaryKind(getRouterParam(event,'kind'));
    const { q, page, archived } = parseDictionaryQuery(getQuery(event));
    const textCondition = kind === 'catalog' ? Prisma.sql` OR strpos(lower(coalesce(d."shortName",'')), lower(${q})) > 0 OR strpos(lower(coalesce(d.model,'')), lower(${q})) > 0 OR strpos(lower(coalesce(m.name,'')), lower(${q})) > 0` : Prisma.empty;
    const searchName = kind==='orgDepartments'||kind==='territories' ? Prisma.sql`CASE WHEN btrim(d.name) ~ '^[Оо][Ии][Нн][Тт][Оо]$' THEN 'ОИТО' WHEN d.code IN ('LEGACY-DEPT-329844F06CE314A0CC383D7F','LEGACY-TERR-329844F06CE314A0CC383D7F') AND btrim(d.name) ~ '^[Оо][Ии][Тт][Оо]$' THEN 'ОИТО (архив, уточнить)' ELSE d.name END` : Prisma.sql`d.name`;
    const where = Prisma.sql`WHERE (${archived} OR d."isActive") AND (${q} = '' OR strpos(lower(${searchName}),lower(${q})) > 0 OR strpos(lower(d.code),lower(${q})) > 0 ${textCondition})`;
    return await prisma.$transaction(async tx => {
      const [count] = await tx.$queryRaw<{total: bigint}[]>`SELECT count(*) AS total FROM ${table(kind)} d ${joins(kind)} ${where}`;
      const data = await tx.$queryRaw<OintoDictionaryRow[]>`SELECT d.* ${labels(kind)} FROM ${table(kind)} d ${joins(kind)} ${where} ORDER BY d.name, d.id LIMIT ${PAGE_SIZE} OFFSET ${(page-1)*PAGE_SIZE}`;
      return { data, total: Number(count?.total || 0), page, pageSize: PAGE_SIZE };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  } catch (e) { return handleError(e); }
}
export async function listManufacturers(event: H3Event) {
  await authorize(event,'VIEW');
  // The existing laboratory directory is not exposed to users without its existing VIEW grant.
  await requirePermission(event,'lab.manufacturers','VIEW');
  try {
    const {q,page} = parseDictionaryQuery(getQuery(event));
    const where: Prisma.ManufacturerWhereInput = { deletedAt: null, ...(q ? { name: { contains:q, mode:'insensitive' } } : {}) };
    const [total, data] = await prisma.$transaction([prisma.manufacturer.count({where}),prisma.manufacturer.findMany({where, select:{id:true,name:true}, orderBy:[{name:'asc'},{id:'asc'}], skip:(page-1)*PAGE_SIZE, take:PAGE_SIZE})]);
    return { data: data.map(d => ({...d,isActive:true})), total, page, pageSize:PAGE_SIZE };
  } catch(e) { return handleError(e); }
}
async function reference(db: Prisma.TransactionClient, kind: OintoDictionaryKind, id: number, allowArchived: boolean) {
  const row = await one(db,kind,id);
  if (!row) return bad('Связанная запись не найдена.');
  if (!row.isActive && !allowArchived) return conflict('Выберите действующую запись справочника.');
  return row;
}
async function validateRefs(db: Prisma.TransactionClient, kind: OintoDictionaryKind, data: OintoDictionaryInput, before: OintoDictionaryRow | null) {
  if (before && data.code !== before.code) bad('Код существующей записи менять нельзя.');
  if (kind === 'catalog') {
    if (before && (data.unitId !== before.unitId || data.trackingMode !== before.trackingMode)) bad('Единицу измерения и способ учёта менять нельзя. Создайте новую номенклатурную позицию.');
    await reference(db,'types',data.typeId!,!data.isActive && before?.typeId === data.typeId);
    const unit = await reference(db,'units',data.unitId!,!data.isActive && before?.unitId === data.unitId);
    if (data.trackingMode === 'SERIAL' && unit.decimalPlaces !== 0) bad('Для поштучного учёта нужна единица без дробного количества.');
    if (data.manufacturerId !== null && data.manufacturerId !== undefined) {
      const manufacturers = await db.$queryRaw<{id:number;deletedAt:Date|null}[]>`SELECT id,"deletedAt" FROM "manufacturers" WHERE id = ${data.manufacturerId} FOR SHARE`;
      const manufacturer = manufacturers[0];
      if (!manufacturer || (manufacturer.deletedAt && before?.manufacturerId !== data.manufacturerId)) bad('Производитель отсутствует или архивирован.');
    }
  }
  if (kind === 'units' && before && data.decimalPlaces !== before.decimalPlaces) bad('Точность существующей единицы измерения менять нельзя.');
  if (kind === 'locations') {
    const parentId = data.parentId ?? null;
    if (parentId !== null) await reference(db,'locations',parentId,!data.isActive && before?.parentId === parentId);
    const parents = await db.$queryRaw<{id:number;parentId:number|null}[]>`SELECT id,"parentId" FROM "ointo_locations"`;
    assertLocationParent(before?.id ?? null,parentId,new Map(parents.map(x=>[x.id,x.parentId])));
  }
  if (before && !data.isActive && before.isActive) {
    if (kind === 'units' || kind === 'types') {
      const fk = kind === 'units' ? 'unitId' : 'typeId';
      const [row] = await db.$queryRaw<{total:bigint}[]>`SELECT count(*) AS total FROM "ointo_catalog_items" WHERE ${col(fk)} = ${before.id} AND "isActive"`;
      if (row && Number(row.total) > 0) conflict('Справочник используется действующей номенклатурой.');
    }
    if (kind === 'locations') {
      const [row] = await db.$queryRaw<{total:bigint}[]>`SELECT count(*) AS total FROM "ointo_locations" WHERE "parentId" = ${before.id} AND "isActive"`;
      if (row && Number(row.total) > 0) conflict('Сначала архивируйте действующие дочерние места хранения.');
    }
  }
}
export async function saveDictionary(event: H3Event, edit: boolean) {
  const permission = await authorize(event,edit?'UPDATE':'CREATE');
  try {
    const kind = dictionaryKind(getRouterParam(event,'kind'));
    const routeId = getRouterParam(event,'id');
    const id = edit ? positiveId(routeId && /^\d+$/.test(routeId) ? Number(routeId) : NaN) : null;
    const data = parseDictionaryInput(kind,await readBody<unknown>(event),edit);
    // Setting or changing a manufacturer needs the current directory VIEW grant.
    // Check a supplied non-null reference before entering the write transaction.
    // Unchanged references can be retained even if the directory is not visible to this user.
    if (kind === 'catalog' && data.manufacturerId != null) {
      const old = id === null ? null : await one(prisma,kind,id);
      if (!old || old.manufacturerId !== data.manufacturerId) await requirePermission(event,'lab.manufacturers','VIEW');
    }
    return await prisma.$transaction(async tx => {
      // Shared dictionary lock prevents concurrent cycle checks and archive/reference races.
      await tx.$queryRaw`SELECT 1::int AS locked FROM pg_advisory_xact_lock(17542205::bigint)`;
      const before = id === null ? null : await one(tx,kind,id);
      if (id !== null && !before) return notFound();
      if (before && before.version !== data.version) return conflict('Запись уже изменена другим пользователем. Обновите данные.');
      await validateRefs(tx,kind,data,before);
      const fields = ['code','name','isActive',...config[kind].fields];
      const values = fields.map(k => (data as unknown as Record<string, string|number|boolean|null|undefined>)[k] ?? null);
      const columns = fields.map(col);
      let saved: {id:number} | undefined;
      if (before) {
        const sets = fields.map((k,i)=>Prisma.sql`${col(k)} = ${values[i]}`);
        [saved] = await tx.$queryRaw<{id:number}[]>`UPDATE ${table(kind)} SET ${Prisma.join(sets)}, "version" = "version" + 1, "updatedAt" = CURRENT_TIMESTAMP WHERE id = ${before.id} AND "version" = ${before.version} RETURNING id`;
      } else {
        [saved] = await tx.$queryRaw<{id:number}[]>`INSERT INTO ${table(kind)} (${Prisma.join(columns)}) VALUES (${Prisma.join(values.map(v=>Prisma.sql`${v}`))}) RETURNING id`;
      }
      if (!saved) return conflict('Запись изменилась. Повторите операцию.');
      const after = await one(tx,kind,saved.id);
      if (!after) throw new Error('OINTO: saved record missing');
      const snapshot = (r: OintoDictionaryRow) => Object.fromEntries(fields.map(k=>[k,(r as unknown as Record<string,unknown>)[k]]));
      await writeAuditEvent({event,db:tx,category:'DATA',result:'SUCCESS',action:before?'UPDATE':'CREATE',resourceKey:RESOURCE,entityType:config[kind].entity,entityId:after.id,actorUserId:permission.userId,actorLogin:permission.login,note:`ОИТО: ${before ? (data.isActive ? 'изменение' : 'архивирование') : 'создание'} — ${after.name}`,changes:before?computeAuditDelta(snapshot(before),snapshot(after)):buildCreateAuditDelta(snapshot(after),fields)});
      return {data:after};
    }, {timeout:15000,maxWait:5000});
  } catch(e) { return handleError(e); }
}
