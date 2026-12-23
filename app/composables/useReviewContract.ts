import { computed, onScopeDispose, ref } from 'vue'
import type { ReviewOption } from '~~/shared/lab-reviewed-documents/create'

type Basis = 'none' | 'contract' | 'letter'
type Match = 'idle' | 'loading' | 'single' | 'multiple' | 'empty' | 'error'
type ContractPage = { rows: ReviewOption[]; hasNext: boolean }
type LoadContracts = (objectId: number, signal: AbortSignal) => Promise<ContractPage>

// Only a new record can infer its basis. Editing and repeating restore the saved snapshot.
export function useReviewContract(isNew: boolean, loadContracts: LoadContracts) {
  const object = ref<ReviewOption | null>(null)
  const contract = ref<ReviewOption | null>(null)
  const basis = ref<Basis>('none')
  const letter = ref('')
  const contractState = ref<Match>('idle')
  const checkingContract = computed(() => contractState.value === 'loading')
  // A contract chosen first limits the first object lookup. A populated object
  // must remain replaceable even when its contract has been filled automatically.
  const contractFilterId = computed(() => isNew && object.value ? undefined : contract.value?.id)
  let active: AbortController | undefined
  let disposed = false

  function cancelLookup() {
    active?.abort()
    active = undefined
    contractState.value = 'idle'
  }
  onScopeDispose(() => {
    disposed = true
    cancelLookup()
  })

  async function findContract() {
    const id = object.value?.id
    if (!isNew || !id || disposed || basis.value === 'letter' || contract.value) return
    cancelLookup()
    const request = new AbortController()
    active = request
    contractState.value = 'loading'
    try {
      const { rows, hasNext } = await loadContracts(id, request.signal)
      if (request !== active || object.value?.id !== id) return
      if (!Array.isArray(rows) || typeof hasNext !== 'boolean') throw new Error('Invalid contract page')
      const single = rows.length === 1 && !hasNext
      const multiple = rows.length > 1 || hasNext
      contract.value = single ? rows[0]! : null
      basis.value = single || multiple ? 'contract' : 'none'
      contractState.value = single ? 'single' : multiple ? 'multiple' : 'empty'
    } catch {
      if (request !== active) return
      // A failed lookup is not evidence that the object has no contracts.
      basis.value = 'contract'
      contractState.value = 'error'
    } finally {
      if (request === active) active = undefined
    }
  }

  function selectObject(next: ReviewOption | null) {
    const previous = object.value
    object.value = next
    if (!isNew || previous?.id === next?.id) return
    cancelLookup()
    if (basis.value === 'letter' || (!previous && contract.value)) return
    contract.value = null
    basis.value = 'none'
    if (next) return findContract()
  }

  function chooseBasis(next: Basis) {
    cancelLookup()
    basis.value = next
    contract.value = null
    letter.value = ''
  }

  function chooseContract(next: ReviewOption | null) {
    cancelLookup()
    contract.value = next
  }

  return { object, contract, basis, letter, contractState, checkingContract, contractFilterId,
    selectObject, chooseBasis, chooseContract, findContract }
}
