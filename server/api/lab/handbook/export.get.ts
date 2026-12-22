import { randomUUID } from 'node:crypto'
import { createError, defineEventHandler, getQuery, setHeader, type H3Event } from 'h3'
import { prisma } from '~~/server/utils/prisma'
import { requirePermission } from '~~/server/services/access-control.service'
import { writeAuditEvent } from '~~/server/utils/auditLog'
import { isStatisticsOwner } from '~~/server/services/usage-owner'
import { handbookWorkbook } from '~~/server/services/lab/handbook-workbook'
import {
  REVIEWED_DOCUMENTS_RESOURCE as RRD,
  REVIEWED_DOCUMENTS_DICTIONARIES_RESOURCE as DICT,
} from '~~/shared/lab-reviewed-documents/catalog'
import {
  handbookTitles,
  isHandbookKind,
  handbookFilename,
  xlsxType,
  type HandbookKind,
} from '~~/shared/lab-handbook-export'

// Match each screen in SharedHandbookSection, including its restricted fallbacks.
const resources: Record<HandbookKind, string[]> = {
  plp: ['lab.plps'],
  materials: ['lab.materials'],
  manufacturers: ['lab.manufacturers'],
  objects: ['lab.test-objects'],
  locations: ['lab.test-locations', 'lab.test-objects'],
  organizations: [DICT, RRD, 'lab.manufacturers'],
  counterparties: [DICT, RRD],
  reviewObjects: [RRD],
  contracts: [DICT, RRD],
  layers: [DICT, RRD],
  types: [DICT, RRD],
  concrete: [DICT, RRD],
}
async function optionalView(event: H3Event, resource: string) {
  try {
    await requirePermission(event, resource, 'VIEW', { auditDenial: false })
    return true
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode === 403) return false
    throw error
  }
}

export default defineEventHandler(async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store')
  setHeader(event, 'X-Content-Type-Options', 'nosniff')
  if (event.context.externalSessionRevoked) throw createError({ statusCode: 401 })
  const { kind } = getQuery(event)
  if (!isHandbookKind(kind))
    throw createError({ statusCode: 400, data: { message: 'Неизвестный справочник УЛК.' } })
  for (const resource of resources[kind]) await requirePermission(event, resource, 'VIEW')
  if (kind === 'reviewObjects') await requirePermission(event, RRD, 'CREATE')
  const locations = kind === 'objects' && (await optionalView(event, 'lab.test-locations'))
  const materialSources =
    kind === 'materials' &&
    (await optionalView(event, 'lab.manufacturers')) &&
    (await optionalView(event, 'lab.receipt-materials'))
  const actor = event.context.usageActor
  if (!actor?.id) throw createError({ statusCode: 401 })
  const resourceKey = resources[kind][0]!
  const name = handbookTitles[kind]
  try {
    // Search, page, page size, role, object ID and concrete axis are intentionally ignored.
    const { buffer, totals } = await handbookWorkbook(prisma, { kind, locations, materialSources })
    const counts = Object.entries(totals)
      .map(([sheet, count]) => sheet + ' — ' + count)
      .join(', ')
    await prisma.$transaction(
      async (db) => {
        await writeAuditEvent({
          event,
          db,
          category: 'DATA',
          action: 'EXPORT',
          result: 'SUCCESS',
          resourceKey,
          note: 'Экспорт справочника УЛК «' + name + '» в Excel. ' + counts + '.',
          actorUserId: actor.id,
          actorLogin: actor.login,
          actorEmail: actor.email,
          actorAuthType: actor.authType,
        })
        if (process.env.SPACE_STATISTICS_ENABLED !== '0' && !isStatisticsOwner(actor)) {
          await db.usageEvent.create({
            data: {
              id: randomUUID(),
              actorId: actor.id,
              kind: 'CLICK',
              target:
                resourceKey === DICT || resourceKey === RRD ? 'rrd.dictionary.export' : 'lab.handbook.export',
              source: 'SERVER',
            },
          })
        }
      },
      { maxWait: 5000, timeout: 15000 },
    )
    const file = encodeURIComponent(handbookFilename(kind))
    setHeader(event, 'Content-Type', xlsxType)
    setHeader(
      event,
      'Content-Disposition',
      `attachment; filename="Space-ULK-${kind}.xlsx"; filename*=UTF-8''${file}`,
    )
    return buffer
  } catch (error) {
    const code = (error as { code?: string })?.code
    const busy = ['P2024', 'P2028', 'P2037'].includes(code || '')
    console.warn('[ULK Excel]', { kind, code: code || 'export_failed' })
    throw createError({
      statusCode: busy ? 503 : 500,
      data: {
        message: busy
          ? 'База данных занята. Повторите попытку позже.'
          : 'Не удалось подготовить книгу Excel. Повторите попытку.',
      },
    })
  }
})
