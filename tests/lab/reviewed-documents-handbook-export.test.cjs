const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')
const ExcelJS = require('exceljs')
const read = (p) => fs.readFileSync(p, 'utf8')
function load(path, imports = {}) {
  const mod = { exports: {} }
  const js = ts.transpileModule(read(path), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText
  new Function('require', 'exports', 'module', js)((k) => imports[k] ?? require(k), mod.exports, mod)
  return mod.exports
}
const shared = load('shared/lab-handbook-export.ts')
const root = 'server/services/lab/'
const excel = load(root + 'handbook-workbook.ts', {
  './manufacturer-usage': load(root + 'manufacturer-usage.ts'),
  '~~/shared/lab-reviewed-documents/concrete': load('shared/lab-reviewed-documents/concrete.ts'),
})
async function make(db, kind, opts = {}) {
  const file = await excel.handbookWorkbook(
    {
      $transaction: async (fn, settings) => {
        assert.equal(settings.isolationLevel, 'RepeatableRead')
        return fn(db)
      },
    },
    { kind, locations: false, materialSources: false, ...opts },
  )
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(file.buffer)
  return wb.worksheets
}
function table(rows) {
  return {
    findMany: async ({ where = {}, take, orderBy }) => {
      assert.deepEqual(orderBy, { id: 'asc' })
      assert(!('deletedAt' in where))
      assert(!('isActive' in where))
      assert(!('search' in where))
      return rows.filter((r) => !where.id || r.id > where.id.gt).slice(0, take)
    },
  }
}
test('all eight tabs and restricted variants use the same single-click download', () => {
  const path = 'app/components/lab/'
  for (const [file, kind] of Object.entries({
    PlpForm: 'plp',
    MaterialsForm: 'materials',
    ManufacturersForm: 'manufacturers',
    ObjectsForm: 'objects',
    'reviewed-documents/SharedHandbookSection': 'reviewObjects',
    'reviewed-documents/ConcreteCatalog': 'concrete',
    'reviewed-documents/Organizations': 'organizations',
  }))
    assert.ok(read(path + file + '.vue').includes('<HandbookExport kind="' + kind + '"'))
  assert.match(read(path + 'ObjectsForm.vue'), /<HandbookExport kind="locations"/)
  assert.match(read(path + 'reviewed-documents/Dictionaries.vue'), /<HandbookExport [^>]*:kind="kind"/)
  assert.match(read(path + 'HandbookExport.vue'), /response\.headers\.get\('content-type'\)/)
  assert.match(read(path + 'HandbookExport.vue'), /if \(busy.value\) return/)
  for (const k of ['contracts', 'layers', 'types', 'counterparties']) assert(shared.isHandbookKind(k))
  for (const k of ['__proto__', 'constructor', 'toString', ['objects'], 'users', null])
    assert(!shared.isHandbookKind(k))
  assert.match(shared.handbookFilename('types', new Date('2026-12-21T22:30:00Z')), /22\.12\.2026\.xlsx$/)
})
test('complete export includes deleted rows after the former registry limit, with literal text', async () => {
  const rows = Array.from({ length: 2081 }, (_, i) => ({
    id: i * 3 + 1,
    name: '000' + i,
    note: '=A1',
    _count: { receipts: 2 },
    deletedAt: i === 2080 ? new Date('2026-12-19') : null,
  }))
  const [sheet] = await make({ material: table(rows) }, 'materials')
  assert.equal(sheet.rowCount, 2082)
  assert.equal(sheet.getRow(2082).getCell(5).value, 'Удалена')
  assert.equal(sheet.getRow(2082).getCell(6).value, '19.12.2026')
  assert.equal(sheet.getRow(2).getCell(2).value, '0000')
  assert.equal(sheet.getRow(2).getCell(3).value, '=A1')
  assert.equal(sheet.getRow(2).getCell(3).type, ExcelJS.ValueType.String)
  assert.equal(sheet.views[0].ySplit, 1)
  assert.equal(sheet.autoFilter, 'A1:F2082')
  assert.equal(new Set(sheet.getColumn(1).values.slice(2)).size, rows.length)
})
test('empty directory still gives a workbook with headers', async () => {
  const [s] = await make({ labReviewConstructionLayer: table([]) }, 'layers')
  assert.equal(s.rowCount, 1)
  assert.equal(s.getRow(1).getCell(3).value, 'Статус')
})
test('long text is preserved without splitting UTF-16 surrogate pairs or adding records', async () => {
  const note = 'Я'.repeat(32766) + '🚧конец'
  const [s, extra] = await make(
    { plp: table([{ id: 1, name: 'А', note, deletedAt: null, _count: { samplingTests: 0 } }]) },
    'plp',
  )
  assert.equal(s.rowCount, 2)
  assert.equal(s.getCell('C2').value + extra.getCell('E2').value, note)
  assert.equal(extra.getCell('C2').value, 'Примечание')
})
test('inactive items and numeric concrete values preserve both frost methods', async () => {
  const [s] = await make(
    {
      rrdConcreteValue: {
        findMany: async () =>
          ['B', 'P', 'F1', 'F2', 'W'].map((axis, i) => ({
            axis,
            id: i + 1,
            value: [3.5, 4, 300, 300, 8][i],
            isActive: i !== 3,
          })),
      },
    },
    'concrete',
  )
  assert.equal(s.getCell('C2').value, 3.5)
  assert.equal(s.getCell('D4').value, 'F₁ 300')
  assert.equal(s.getCell('D5').value, 'F₂ 300')
  assert.equal(s.getCell('E5').value, 'Неактивна')
})
test('every export is authorized server-side before loading data, with restricted additional sheets', async () => {
  let denied = new Set(),
    requests = [],
    audit = [],
    usage = []
  const handler = load('server/api/lab/handbook/export.get.ts', {
    h3: {
      defineEventHandler: (f) => f,
      getQuery: (e) => e.query,
      setHeader: () => {},
      createError: (x) => Object.assign(Error(), x),
    },
    '~~/shared/lab-handbook-export': shared,
    '~~/shared/lab-reviewed-documents/catalog': load('shared/lab-reviewed-documents/catalog.ts'),
    '~~/server/utils/prisma': {
      prisma: { $transaction: (f) => f({ usageEvent: { create: async (x) => usage.push(x) } }) },
    },
    '~~/server/services/access-control.service': {
      requirePermission: async (e, k, a) => {
        if (denied.has(k) || denied.has(k + ':' + a)) throw Object.assign(Error(), { statusCode: 403 })
        e.context.usageActor = { id: 11 }
      },
    },
    '~~/server/services/usage-owner': { isStatisticsOwner: () => false },
    '~~/server/utils/auditLog': { writeAuditEvent: async (x) => audit.push(x) },
    '~~/server/services/lab/handbook-workbook': {
      handbookWorkbook: async (db, scope) => {
        requests.push(scope)
        return { buffer: Buffer.from('PK'), totals: { test: 12 } }
      },
    },
  }).default
  const invoke = (kind, revoke = false) =>
    handler({
      context: { externalSessionRevoked: revoke },
      query: {
        kind,
        pageSize: 1,
        search: 'filter',
        role: 'contractor',
        locations: true,
        materialSources: true,
      },
    })
  const reject = (k, status = 403, revoked) =>
    assert.rejects(invoke(k, revoked), (e) => e.statusCode === status)
  await reject('plp', 401, true)
  await reject('__proto__', 400)
  for (const [kind, key] of Object.entries({
    plp: 'lab.plps',
    materials: 'lab.materials',
    organizations: 'lab.manufacturers',
    objects: 'lab.test-objects',
    locations: 'lab.test-locations',
    reviewObjects: 'lab.reviewed-documents:CREATE',
    concrete: 'lab.reviewed-documents.dictionaries',
    contracts: 'lab.reviewed-documents',
  })) {
    denied = new Set([key])
    await reject(kind)
  }
  assert.equal(requests.length, 0)
  denied = new Set(['lab.test-locations', 'lab.receipt-materials'])
  for (const kind of ['materials', 'objects']) {
    await invoke(kind)
    assert.deepEqual(requests.at(-1), { kind, locations: false, materialSources: false })
    assert.equal(audit.at(-1).action, 'EXPORT')
  }
})
