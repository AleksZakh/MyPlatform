import ExcelJS from 'exceljs'
import { Writable } from 'node:stream'
import type { Prisma, PrismaClient } from '@prisma/client'
import { labels, prefix, type Axis } from '~~/shared/lab-reviewed-documents/concrete'
import type { HandbookKind } from '~~/shared/lab-handbook-export'
import { manufacturerBlockingReceiptWhere, manufacturerUsageInclude } from './manufacturer-usage'

export interface HandbookScope {
  kind: HandbookKind
  locations: boolean
  materialSources: boolean
}

type DB = Prisma.TransactionClient
type Value = string | number | null | undefined
type Column = [label: string, width: number]
type Writer = ExcelJS.stream.xlsx.WorkbookWriter
const batch = 500
const status = (removed: Date | null) => (removed ? 'Удалена' : 'Действует')
const active = (v: boolean) => (v ? 'Действует' : 'Неактивна')
const yes = (v: boolean) => (v ? 'Да' : 'Нет')
const date = (d: Date | null) => d?.toISOString().slice(0, 10).split('-').reverse().join('.') ?? null
const identity: Column = ['ID', 12]
const note: Column = ['Примечание', 46]
const state: Column = ['Статус', 18]
const removal: Column[] = [state, ['Дата удаления', 19]]
const common = { id: true, name: true, note: true, deletedAt: true } as const

// Each next query starts after the last key, never after a growing OFFSET.
async function pages<T>(fetch: (last: T | undefined) => Promise<T[]>, visit: (row: T) => void) {
  let last: T | undefined
  for (;;) {
    const rows = await fetch(last)
    for (const row of rows) visit(row)
    if (rows.length < batch) break
    last = rows[rows.length - 1]
  }
}

function byId<T extends { id: number }>(
  fetch: (args: { orderBy: { id: 'asc' }; take: number; where: { id?: { gt: number } } }) => Promise<T[]>,
  visit: (row: T) => void,
) {
  return pages<T>(
    (last) => fetch({ orderBy: { id: 'asc' }, take: batch, where: last ? { id: { gt: last.id } } : {} }),
    visit,
  )
}

// Row objects are committed immediately. Only the compressed file is retained.
class Book {
  private chunks: Buffer[] = []
  private sink = new Writable({
    write: (chunk, _encoding, done) => {
      this.chunks.push(chunk)
      done()
    },
  })
  private writer: Writer = new ExcelJS.stream.xlsx.WorkbookWriter({
    stream: this.sink,
    useSharedStrings: false,
    useStyles: true,
  })
  private sheet?: ExcelJS.Worksheet
  private count = 0
  private part = 0
  private name = ''
  private columns: Column[] = []
  private overflow?: ExcelJS.Worksheet
  private overflowCount = 0
  readonly totals: Record<string, number> = {}

  constructor() {
    this.writer.creator = 'Space · УЛК'
  }

  start(name: string, columns: Column[]) {
    this.close()
    this.name = name
    this.columns = columns
    this.totals[name] = 0
    this.part = 0
    this.open()
  }
  private open() {
    this.count = 0
    const name = ++this.part === 1 ? this.name : this.name.slice(0, 25) + ' ' + this.part
    const s = this.writer.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] })
    this.sheet = s
    s.columns = this.columns.map(([header, width]) => ({ header, width }))
    this.header(s)
  }
  private header(s: ExcelJS.Worksheet) {
    const row = s.getRow(1)
    row.font = { name: 'Calibri', bold: true, size: 11, color: { argb: 'FFFFFFFF' } }
    row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF234B72' } }
    row.alignment = { wrapText: true, vertical: 'middle', horizontal: 'left', indent: 1 }
    row.height = 34
    row.commit()
  }
  private finishOverflow() {
    if (!this.overflow) return
    const lastRow = 2 + ((this.overflowCount - 1) % 1048575)
    this.overflow.autoFilter = 'A1:E' + lastRow
    this.overflow.commit()
  }
  private close() {
    if (!this.sheet) return
    this.sheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: this.count + 1, column: this.columns.length },
    }
    this.sheet.commit()
    this.sheet = undefined
  }
  add(values: Value[]) {
    if (!this.sheet || values.length !== this.columns.length) throw new Error('Invalid handbook row')
    // Excel reserves the first row for headers and accepts up to 32,767 UTF-16 units per cell.
    if (this.count === 1048575) {
      this.close()
      this.open()
    }
    const full = values.map((v, i) => {
      if (typeof v !== 'string' || v.length <= 32767) return v
      let start = 0,
        part = 0,
        first = ''
      while (start < v.length) {
        let end = Math.min(start + 32767, v.length)
        if (end < v.length && /[\uD800-\uDBFF]/.test(v.charAt(end - 1))) end--
        const fragment = v.slice(start, end)
        if (++part === 1) first = fragment
        else {
          if (!this.overflow || this.overflowCount % 1048575 === 0) {
            this.finishOverflow()
            this.overflow = this.writer.addWorksheet(
              'Продолжения ' + (1 + Math.floor(this.overflowCount / 1048575)),
              { views: [{ state: 'frozen', ySplit: 1 }] },
            )
            this.overflow.columns = ['Лист', 'Строка Excel', 'Поле', 'Часть', 'Продолжение текста'].map(
              (header, n) => ({ header, width: [28, 18, 32, 10, 86][n] }),
            )
            this.header(this.overflow)
          }
          this.overflow.addRow([this.sheet!.name, this.count + 2, this.columns[i]![0], part, fragment]).commit()
          this.overflowCount++
        }
        start = end
      }
      return first
    })
    const row = this.sheet!.addRow(full)
    row.alignment = { wrapText: true, vertical: 'top' }
    const height = full.reduce<number>((h, value, i) => {
      if (typeof value !== 'string') return h
      const width = Math.max(8, Math.floor(this.columns[i]![1] * 0.88))
      return Math.max(
        h,
        value.split(/\r?\n/).reduce((n, line) => n + Math.max(1, Math.ceil(line.length / width)), 0),
      )
    }, 1)
    row.height = Math.min(390, 16 * height + 5)
    if (this.count % 2) row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0F6FB' } }
    const column = this.columns.findIndex((c) => c[0] === 'Статус')
    if (column >= 0 && ['Удалена', 'Неактивна'].includes(String(values[column]))) {
      row.getCell(column + 1).font = {
        bold: true,
        color: { argb: values[column] === 'Удалена' ? 'FFAE3033' : 'FF916009' },
      }
    }
    row.commit()
    this.count++
    this.totals[this.name] = (this.totals[this.name] || 0) + 1
  }
  async finish() {
    this.close()
    this.finishOverflow()
    await this.writer.commit()
    return Buffer.concat(this.chunks)
  }
  discard() {
    this.sink.destroy()
    this.chunks = []
  }
}

async function locations(db: DB, book: Book) {
  book.start('Места отбора проб', [
    identity,
    ['ID объекта', 14],
    ['Объект', 52],
    ['Статус объекта', 19],
    ['Место отбора', 50],
    note,
    ['Актов отбора', 16],
    ...removal,
  ])
  await byId(
    (args) =>
      db.testLocation.findMany({
        ...args,
        select: {
          ...common,
          testObject: { select: { id: true, name: true, deletedAt: true } },
          _count: { select: { samplingTests: { where: { deletedAt: null } } } },
        },
      }),
    (r) =>
      book.add([
        r.id,
        r.testObject.id,
        r.testObject.name,
        status(r.testObject.deletedAt),
        r.name,
        r.note,
        r._count.samplingTests,
        status(r.deletedAt),
        date(r.deletedAt),
      ]),
  )
}

async function manufacturers(db: DB, book: Book, linked: boolean) {
  book.start('Производители', [
    identity,
    ['Производитель', 55],
    note,
    ['Поступлений', 17],
    ...removal,
    ...(linked
      ? ([
          ['ID РРД', 12],
          ['Организация РРД', 54],
          ['Связь', 22],
        ] as Column[])
      : []),
  ])
  if (!linked) {
    return byId(
      (args) => db.manufacturer.findMany({ ...args, select: { ...common, ...manufacturerUsageInclude } }),
      (r) => book.add([r.id, r.name, r.note, r._count.receipts, status(r.deletedAt), date(r.deletedAt)]),
    )
  }
  const owner = { id: true, name: true } as const
  await byId(
    (args) =>
      db.manufacturer.findMany({
        ...args,
        select: {
          ...common,
          ...manufacturerUsageInclude,
          reviewedDocumentCounterparty: { select: owner },
          secondaryRrdSource: { select: { organization: { select: owner } } },
        },
      }),
    (r) => {
      const parent = r.reviewedDocumentCounterparty || r.secondaryRrdSource?.organization
      book.add([
        r.id,
        r.name,
        r.note,
        r._count.receipts,
        status(r.deletedAt),
        date(r.deletedAt),
        parent?.id,
        parent?.name,
        r.reviewedDocumentCounterparty ? 'Основная' : parent ? 'Дополнительная' : 'Нет связи с РРД',
      ])
    },
  )
}

async function organizations(db: DB, book: Book, combined: boolean) {
  const roles: Column[] = [
    ['Производитель', 19],
    ['Поставщик', 16],
    ['Подрядчик', 16],
  ]
  const party = {
    id: true,
    name: true,
    isManufacturer: true,
    isSupplier: true,
    isContractor: true,
    isActive: true,
  } as const
  if (!combined) {
    book.start('Организации РРД', [identity, ['Организация', 55], ...roles, state])
    return byId(
      (args) => db.labReviewCounterparty.findMany({ ...args, select: party }),
      (r) =>
        book.add([
          r.id,
          r.name,
          yes(r.isManufacturer),
          yes(r.isSupplier),
          yes(r.isContractor),
          active(r.isActive),
        ]),
    )
  }
  book.start('Организации', [
    ['ID РРД', 12],
    ['Организация', 55],
    ...roles,
    state,
    ['ID производителя ВК', 21],
    note,
    ['Поступлений', 17],
    ['Дата удаления', 19],
  ])
  const source = { note: true, deletedAt: true, ...manufacturerUsageInclude } as const
  await byId(
    (args) =>
      db.labReviewCounterparty.findMany({
        ...args,
        select: {
          ...party,
          manufacturerId: true,
          manufacturer: { select: source },
          secondarySources: {
            orderBy: { manufacturerId: 'asc' },
            select: { manufacturer: { select: source } },
          },
        },
      }),
    (r) => {
      const inputs = [
        ...(r.manufacturer ? [r.manufacturer] : []),
        ...r.secondarySources.map((s) => s.manufacturer),
      ].filter((m) => !m.deletedAt)
      book.add([
        r.id,
        r.name,
        yes(r.isManufacturer),
        yes(r.isSupplier),
        yes(r.isContractor),
        active(r.isActive),
        r.manufacturerId,
        [...new Set(inputs.map((s) => s.note).filter(Boolean))].join('\n'),
        inputs.length ? inputs.reduce((n, s) => n + s._count.receipts, 0) : null,
        null,
      ])
    },
  )
  // Standalone manufacturers have their own ID space. A matching name is not a link.
  await byId(
    (args) =>
      db.manufacturer.findMany({
        ...args,
        where: { ...args.where, reviewedDocumentCounterparty: null, secondaryRrdSource: null },
        select: { ...common, ...manufacturerUsageInclude },
      }),
    (r) =>
      book.add([
        null,
        r.name,
        'Да',
        'Нет',
        'Нет',
        status(r.deletedAt),
        r.id,
        r.note,
        r._count.receipts,
        date(r.deletedAt),
      ]),
  )
  // Include every source, even a deleted one linked to a still-active organization.
  await manufacturers(db, book, true)
}

async function contracts(db: DB, book: Book) {
  book.start('Договоры', [
    identity,
    ['Номер договора', 34],
    ['Наименование', 72],
    state,
    ['Количество объектов', 23],
  ])
  await byId(
    (args) =>
      db.labReviewContract.findMany({
        ...args,
        select: {
          id: true,
          number: true,
          title: true,
          isActive: true,
          _count: { select: { objects: true } },
        },
      }),
    (r) => book.add([r.id, r.number, r.title, active(r.isActive), r._count.objects]),
  )
  book.start('Объекты договоров', [
    ['ID договора', 15],
    ['Номер договора', 34],
    ['ID объекта', 15],
    ['Объект', 70],
    ['Статус объекта', 19],
  ])
  type Link = {
    contractId: number
    objectId: number
    contract: { number: string }
    object: { name: string; deletedAt: Date | null }
  }
  await pages<Link>(
    (last) =>
      db.labReviewContractObject.findMany({
        ...(last
          ? {
              cursor: { contractId_objectId: { contractId: last.contractId, objectId: last.objectId } },
              skip: 1,
            }
          : {}),
        take: batch,
        orderBy: [{ contractId: 'asc' }, { objectId: 'asc' }],
        select: {
          contractId: true,
          objectId: true,
          contract: { select: { number: true } },
          object: { select: { name: true, deletedAt: true } },
        },
      }),
    (r) => book.add([r.contractId, r.contract.number, r.objectId, r.object.name, status(r.object.deletedAt)]),
  )
}

// Manufacturers belong to receipts, not to the material itself. Show each pair separately.
async function materialSources(db: DB, book: Book) {
  book.start('Производители материалов', [
    ['ID материала', 16],
    ['Материал', 48],
    ['ID производителя', 20],
    ['Производитель', 48],
    ['Поступлений', 18],
  ])
  type Pair = { materialId: number; manufacturerId: number | null; _count: { _all: number } }
  let last: Pair | undefined
  for (;;) {
    const group = await db.receiptMaterial.groupBy({
      by: ['materialId', 'manufacturerId'],
      _count: { _all: true },
      where: {
        AND: [
          manufacturerBlockingReceiptWhere,
          { manufacturerId: { not: null } },
          ...(last
            ? [
                {
                  OR: [
                    { materialId: { gt: last.materialId } },
                    { materialId: last.materialId, manufacturerId: { gt: last.manufacturerId! } },
                  ],
                },
              ]
            : []),
        ],
      },
      orderBy: [{ materialId: 'asc' }, { manufacturerId: 'asc' }],
      take: batch,
    })
    if (!group.length) break
    const m = await db.material.findMany({
      where: { id: { in: group.map((g) => g.materialId) } },
      select: { id: true, name: true },
    })
    const p = await db.manufacturer.findMany({
      where: { id: { in: group.map((g) => g.manufacturerId!) } },
      select: { id: true, name: true },
    })
    const names = new Map(m.map((x) => [x.id, x.name])),
      makers = new Map(p.map((x) => [x.id, x.name]))
    for (const g of group)
      book.add([
        g.materialId,
        names.get(g.materialId),
        g.manufacturerId,
        makers.get(g.manufacturerId!),
        g._count._all,
      ])
    if (group.length < batch) break
    last = group[group.length - 1]
  }
}

async function populate(db: DB, book: Book, scope: HandbookScope) {
  switch (scope.kind) {
    case 'plp':
      book.start('ПЛП', [identity, ['Название ПЛП', 48], note, ['Актов отбора', 17], ...removal])
      return byId(
        (args) =>
          db.plp.findMany({
            ...args,
            select: {
              ...common,
              _count: { select: { samplingTests: { where: { deletedAt: null } } } },
            },
          }),
        (r) => book.add([r.id, r.name, r.note, r._count.samplingTests, status(r.deletedAt), date(r.deletedAt)]),
      )
    case 'materials':
      book.start('Материалы', [identity, ['Материал', 58], note, ['Поступлений', 17], ...removal])
      await byId(
        (args) => db.material.findMany({ ...args, select: { ...common, ...manufacturerUsageInclude } }),
        (r) => book.add([r.id, r.name, r.note, r._count.receipts, status(r.deletedAt), date(r.deletedAt)]),
      )
      if (scope.materialSources) await materialSources(db, book)
      return
    case 'organizations':
      return organizations(db, book, true)
    case 'counterparties':
      return organizations(db, book, false)
    case 'manufacturers':
      return manufacturers(db, book, false)
    case 'locations':
      return locations(db, book)
    case 'objects':
      book.start('Объекты', [
        identity,
        ['Рабочее название', 52],
        ['Полное название', 78],
        note,
        ['Действующих мест отбора', 22],
        ...removal,
      ])
      await byId(
        (args) =>
          db.testObject.findMany({
            ...args,
            select: {
              ...common,
              fullName: true,
              _count: { select: { locations: { where: { deletedAt: null } } } },
            },
          }),
        (r) =>
          book.add([
            r.id,
            r.name,
            r.fullName,
            r.note,
            r._count.locations,
            status(r.deletedAt),
            date(r.deletedAt),
          ]),
      )
      if (scope.locations) await locations(db, book)
      return
    case 'reviewObjects':
      book.start('Объекты РРД', [identity, ['Объект строительства', 80], state])
      return byId(
        (args) => db.testObject.findMany({ ...args, select: { id: true, name: true, deletedAt: true } }),
        (r) => book.add([r.id, r.name, status(r.deletedAt)]),
      )
    case 'contracts':
      return contracts(db, book)
    case 'layers':
      book.start('Слои и конструктивы', [identity, ['Слой / конструктив', 75], state])
      return byId(
        (args) =>
          db.labReviewConstructionLayer.findMany({ ...args, select: { id: true, name: true, isActive: true } }),
        (r) => book.add([r.id, r.name, active(r.isActive)]),
      )
    case 'types':
      book.start('Коды документов', [identity, ['Код', 22], ['Название документа', 70], state])
      return byId(
        (args) =>
          db.labReviewDocumentType.findMany({
            ...args,
            select: { id: true, code: true, name: true, isActive: true },
          }),
        (r) => book.add([r.id, r.code, r.name, active(r.isActive)]),
      )
    case 'concrete': {
      book.start('Бетонные смеси', [
        identity,
        ['Характеристика', 38],
        ['Значение', 16],
        ['Обозначение', 22],
        state,
      ])
      // The catalog is sorted on both dimensions regardless of the active UI tab.
      type Point = { id: number; axis: string; value: Prisma.Decimal; isActive: boolean }
      return pages<Point>(
        (last) =>
          db.rrdConcreteValue.findMany({
            ...(last ? { cursor: { id: last.id }, skip: 1 } : {}),
            take: batch,
            orderBy: [{ axis: 'asc' }, { value: 'asc' }, { id: 'asc' }],
            select: { id: true, axis: true, value: true, isActive: true },
          }),
        (r) => {
          const axis = r.axis as Axis
          const text = r.value.toString().replace('.', ',')
          book.add([
            r.id,
            labels[axis] ?? axis,
            Number(r.value),
            (prefix[axis] ?? axis) + text,
            active(r.isActive),
          ])
        },
      )
    }
  }
}

export async function handbookWorkbook(client: PrismaClient, scope: HandbookScope) {
  const book = new Book()
  try {
    // All sheets use a consistent snapshot, including links to secondary manufacturers.
    // The ZIP is finalized and the audit saved after releasing the read connection.
    await client.$transaction((db) => populate(db, book, scope), {
      isolationLevel: 'RepeatableRead',
      timeout: 120000,
      maxWait: 5000,
    })
    const buffer = await book.finish()
    return { buffer, totals: book.totals }
  } catch (error) {
    book.discard()
    throw error
  }
}
