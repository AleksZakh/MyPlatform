import type { Prisma } from '@prisma/client'

/**
 * Тот же критерий использования, что в обновлённом справочнике материалов.
 * - Действующий Реестр препятствует удалению, даже если deletedAt поступления
 *   ошибочно заполнен.
 * - Удалённый Реестр не препятствует удалению производителя.
 * - Действующее поступление без Реестра тоже считается использованием.
 */
export const manufacturerBlockingReceiptWhere: Prisma.ReceiptMaterialWhereInput = {
  OR: [
    { samplingTest: { is: { deletedAt: null } } },
    { deletedAt: null, samplingTest: { is: null } },
  ],
};

// Счётчики списка, карточки и DELETE не должны расходиться в определении связи.
export const manufacturerUsageInclude = {
  _count: {
    select: { receipts: { where: manufacturerBlockingReceiptWhere } },
  },
} satisfies Prisma.ManufacturerInclude;

