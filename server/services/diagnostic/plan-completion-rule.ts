import type { DiagnosticContractWork } from '@prisma/client';
import { diagnosticWorkStatus } from '../../../shared/utils/diagnostic-contract-table';

type WorkState = Pick<DiagnosticContractWork, 'status' | 'factFinish' | 'autoCompleteHours'>;

export const completionFields = { status: true, factFinish: true, autoCompleteHours: true } as const;

export function planCompletionBlock(work: WorkState): string | null {
  const status = diagnosticWorkStatus(work.status).key;
  if (work.factFinish !== null || status === 'completed') return 'Работа уже завершена.';
  if (work.autoCompleteHours !== null && status !== 'in_progress')
    return 'Включено автозавершение. Вручную эту работу можно завершить в статусе «Выполняется».';
  return null;
}
