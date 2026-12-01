<template>
  <UModal
    :fullscreen="expanded"
    class="custom-modal"
    :ui="{
      content:
        expanded ? 'space-record-window lab-record-window w-screen max-w-none h-dvh max-h-dvh bg-gray-100 flex flex-col' : 'space-record-window lab-record-window sm:max-w-3xl md:max-w-4xl lg:max-w-5xl xl:max-w-6xl w-full max-h-[94vh] bg-gray-100 flex flex-col',
      body: 'flex-1 min-h-0 overflow-auto',
      header: 'shrink-0',
      footer: 'shrink-0',
    }"
  >
    <template #header>
      <div class="flex items-center justify-between w-full" >
        <div class="flex items-center gap-3" >
          <div class="text-2xl text-blue-500" >
            <Icon name="streamline-freehand-color:book-bookmark" size="28" />
          </div>
          <div>
            <h3 class="text-lg font-semibold text-gray-900 dark:text-white" > Просмотр записи — Акт № {{ data?.samplingActNumber || '—' }} </h3>
            <p class="text-sm text-gray-500 dark:text-gray-400" > Просмотр данных записи </p>
          </div>
        </div>
        <UButton variant="outline" color="neutral" :aria-label="expanded ? 'Свернуть окно' : 'Развернуть окно'" :aria-pressed="expanded" @click="expanded = !expanded">{{ expanded ? 'Свернуть' : 'Развернуть' }}</UButton>
        <UButton
          variant="ghost"
          color="neutral"
          icon="i-heroicons-x-mark-20-solid"
          class="rounded-full hover:bg-gray-100 transition-colors"
          @click="emit('close')"
        />
      </div>
    </template>


    <template #body>
      <div
        v-if="loading"
        class="py-16 text-center text-gray-500"
      >
        Загрузка записи...
      </div>


      <div
        v-else-if="!data"
        class="py-16 text-center text-gray-500"
      >
        Не удалось загрузить запись
      </div>


      <div
        v-else
        class="flex flex-col w-full bg-white"
      >
        <div
          class="flex parent"
        >
          <!-- ================================= -->
          <!-- ОТБОР ПРОБ -->
          <!-- ================================= -->
          <fieldset
            class="border-2 border-gray-200 mx-4 px-2 py-1 rounded-md bg-white/80"
          >
            <legend
              class="text-xl font-normal px-2 flex items-center gap-2"
            >
              <Icon
                name="streamline-freehand-color:business-product-supplier-1"
                size="24"
              />
              Отбор проб
            </legend>


            <div
              class="flex flex-col gap-y-3 p-2"
            >
              <InfoValue
                label="ПЛП"
                :value="
                  data.plp?.name
                "
              />

              <InfoValue
                label="Наименование объекта"
                :value="
                  data.testLocation
                    ?.testObject
                    ?.name
                "
              />

              <InfoValue
                label="Номер акта отбора проб"
                :value="data.samplingActNumber"
                mono
              />

              <FileValue
                label="Документ отбора проб"
                :path="data.samplingDocumentPath"
                @open="
                  fileViewerOpen
                "
              />
              <ShareButton v-if="data.samplingDocumentPath && data.id" kind="lab-sampling-file" :id="data.id" icon-only/>

              <InfoValue
                label="Дата отбора проб"
                :value="
                  formatDate(
                    data.samplingDate,
                  )
                "
              />

              <InfoValue
                label="Место отбора проб"
                :value="
                  data.testLocation?.name
                "
              />

              <InfoValue
                label="Лицо, предоставившее пробу"
                :value="
                  data.inspector?.name
                "
              />

              <InfoValue
                label="Примечание"
                :value="
                  data.note
                "
                multiline
              />
            </div>
          </fieldset>


          <!-- ================================= -->
          <!-- ПОСТУПЛЕНИЕ МАТЕРИАЛА -->
          <!-- ================================= -->
          <fieldset
            class="border-2 border-gray-200 mx-4 px-2 py-1 rounded-md bg-white/80"
          >
            <legend
              class="text-xl font-normal px-2 flex items-center gap-2"
            >
              <Icon
                name="streamline-freehand-color:module-building-blocks"
              />
              Поступление материала
            </legend>


            <div
              class="flex flex-col gap-y-3 p-2"
            >
              <InfoValue
                label="Материал"
                :value="
                  data.receiptMaterial
                    ?.material
                    ?.name
                "
              />

              <InfoValue
                label="Дата поступления"
                :value="
                  formatDate(
                    data.receiptMaterial
                      ?.receiptDate,
                  )
                "
              />

              <InfoValue
                label="Дата документа о качестве"
                :value="
                  formatDate(
                    data.receiptMaterial
                      ?.qualityDocumentDate,
                  )
                "
              />

              <FileValue
                label="Документ о качестве"
                :path="
                  data.receiptMaterial
                    ?.qualityDocumentPath
                "
                @open="
                  fileViewerOpen
                "
              />
              <ShareButton v-if="data.receiptMaterial?.qualityDocumentPath && data.id" kind="lab-quality-file" :id="data.id" icon-only/>

              <InfoValue
                label="Номер документа о качестве"
                :value="
                  data.receiptMaterial
                    ?.qualityDocumentNumber
                "
                mono
              />

              <InfoValue
                label="Предприятие-изготовитель"
                :value="
                  data.receiptMaterial
                    ?.manufacturer
                    ?.name
                "
              />

              <InfoValue
                label="Примечание"
                :value="
                  data.receiptMaterial
                    ?.note
                "
                multiline
              />
            </div>
          </fieldset>


          <!-- ================================= -->
          <!-- ПРОТОКОЛ -->
          <!-- ================================= -->
          <fieldset
            class="border-2 border-gray-200 mx-4 px-2 py-1 rounded-md bg-white/80"
          >
            <legend
              class="text-xl font-normal px-2 flex items-center gap-2"
            >
              <Icon
                name="streamline-freehand-color:task-list-pen"
              />
              Протокол испытаний
            </legend>


            <div
              v-if="data.testProtocol"
              class="flex flex-col gap-y-3 p-2"
            >
              <InfoValue
                label="Дата протокола"
                :value="
                  formatDate(
                    data.testProtocol
                      .protocolDate,
                  )
                "
              />

              <FileValue
                label="Документ протокола"
                :path="
                  data.testProtocol
                    .protocolDocumentPath
                "
                @open="
                  fileViewerOpen
                "
              />
              <ShareButton v-if="data.testProtocol?.protocolDocumentPath && data.id" kind="lab-protocol-file" :id="data.id" icon-only/>

              <div
                class="flex flex-col"
              >
                <label
                  class="text-xs font-medium text-gray-400 uppercase tracking-wider"
                >
                  Результат испытаний
                </label>

                <div
                  class="mt-1"
                >
                  <span
                    class="inline-flex items-center gap-1 px-3 py-1 rounded-full text-md font-medium"
                    :class="
                      getResultBadgeClass(
                        data.testProtocol
                          .testResult,
                      )
                    "
                  >
                    <span
                      class="w-2 h-2 rounded-full"
                      :class="
                        getResultDotClass(
                          data.testProtocol
                            .testResult,
                        )
                      "
                    />

                    {{
                      data.testProtocol
                        .testResult ||
                      '—'
                    }}
                  </span>
                </div>
              </div>

              <InfoValue
                label="Номер протокола"
                :value="
                  data.testProtocol
                    .protocolNumber
                "
                mono
              />

              <InfoValue
                label="Примечание"
                :value="
                  data.testProtocol
                    .note
                "
                multiline
              />
            </div>


            <div
              v-else
              class="p-4 text-gray-400"
            >
              Протокол пока не создан.
            </div>
          </fieldset>
        </div>


        <div
          class="text-gray-400 p-2 flex justify-center gap-16"
        >
          <div
            class="flex items-center gap-2"
          >
            <span
              class="text-xs"
            >
              Создано:
            </span>

            <span
              class="text-sm text-gray-600"
            >
              {{
                authorInfo?.shortName ||
                data.authorEmail ||
                '—'
              }}
              {{
                formatDateTime(
                  data.createdAt,
                )
              }}
            </span>
          </div>


          <div
            class="flex items-center gap-2"
          >
            <span
              class="text-xs"
            >
              Обновлено:
            </span>

            <span
              class="text-sm text-gray-600"
            >
              {{
                editorInfo?.shortName ||
                data.editorEmail ||
                '—'
              }}
              {{
                formatDateTime(
                  data.editedAt,
                )
              }}
            </span>
          </div>
        </div>
      </div>
      <fieldset v-if="storageAttachments.length" class="border border-gray-200 rounded-md m-4 p-3">
        <legend>Дополнительные документы</legend>
        <div v-for="file in storageAttachments" :key="file.id" class="flex items-center gap-2"><a :href="file.url" target="_blank" rel="noopener noreferrer" class="block text-blue-600 my-2">{{ file.name }}</a><ShareButton kind="lab-attachment" :id="file.id" icon-only/></div>
      </fieldset>
      <p v-if="storageAttachmentError" class="m-4 text-red-600" role="alert">{{ storageAttachmentError }}</p>
    </template>


    <template #footer>
      <div
        class="flex w-full gap-4 justify-end pt-2"
      >
        <ShareButton v-if="data?.id" kind="lab-record" :id="data.id"/>
        <UButton
          type="button"
          variant="outline"
          color="neutral"
          label="Закрыть"
          @click="emit('close')"
        />

        <UButton
          v-if="data"
          type="button"
          color="neutral"
          variant="outline"
          label="✏️ Редактировать"
          @click="handleEdit"
        />
      </div>
    </template>
  </UModal>
</template>


<script setup lang="ts">
import ShareButton from '~/components/common/ShareButton.vue';
import '~/assets/css/lab-record-fields.css'
const { expanded } = useRecordWindow();
import {
  defineComponent,
  h,
  onMounted,
  ref,
  resolveComponent,
} from 'vue'

import type { PropType } from 'vue'

import fViewerModal from '~/components/lab/FileViewerModal.vue'

import type {
  IncomingControlRecord,
} from '~/composables/useLabDataLoader'


type DetailResponse = {
  success: boolean
  data: IncomingControlRecord
}

const pdfIcon = 'vscode-icons:file-type-pdf2';
// const jpgIcon = 'streamline-ultimate-color:image-file-jpg';
const webpIcon = 'vscode-icons:file-type-webp';
const imgIcon = 'streamline-ultimate-color:picture-sun';
const xlsIcon = 'vscode-icons:file-type-excel2';
const docIcon = 'vscode-icons:file-type-word';



const props =
  defineProps<{
    record:
      Partial<IncomingControlRecord> & {
        action?: string
      }
  }>()


const emit =
  defineEmits<{
    close: []
    edit: [id: number]
  }>()


const loading =
  ref(false)

const data =
  ref<IncomingControlRecord | null>(
    null,
  )

const authorInfo =
  ref<any>(null)

const editorInfo =
  ref<any>(null)


const overlay =
  useOverlay()

const modalFViewer =
  overlay.create(
    fViewerModal,
  )


const InfoValue =
  defineComponent({
    props: {
      label: {
        type: String,
        required: true,
      },

      value: {
        type: [
          String,
          Number,
        ] as PropType<string | number | null>,
        default: null,
      },

      mono: {
        type: Boolean,
        default: false,
      },

      multiline: {
        type: Boolean,
        default: false,
      },
    },

    setup(componentProps) {
      return () =>
        h(
          'div',
          {
            class:
              'flex flex-col',
          },
          [
            h(
              'label',
              {
                class:
                  'text-xs font-medium text-gray-400 uppercase tracking-wider',
              },
              componentProps.label,
            ),

            h(
              'div',
              {
                class: [
                  'lab-record-value mt-1 px-2 shadow-sm rounded-sm text-lg text-gray-800 min-w-0 break-words bg-gray-50',

                  componentProps.mono
                    ? 'font-mono'
                    : '',

                  componentProps.multiline
                    ? 'whitespace-pre-wrap max-h-24 overflow-y-auto p-2'
                    : '',
                ],
              },
              componentProps.value ??
                '—',
            ),
          ],
        )
    },
  })


const FileValue =
  defineComponent({
    emits: ['open',],

    props: {
      label: {
        type: String,
        required: true,
      },

      path: {
        type: String as PropType<string | null>,
        default: null,
      },
    },

    setup(
      componentProps,
      {
        emit:
          emitComponent,
      },
    ) {
      return () =>
        h(
          'div',
          {
            class:
              'flex flex-col',
          },
          [
            h(
              'label',
              {
                class:
                  'text-xs font-medium text-gray-400 uppercase tracking-wider',
              },
              componentProps.label,
            ),

            componentProps.path
              ? h(
                  resolveComponent(
                    'UButton',
                  ),
                  {
                    variant:
                      'ghost',
                    color:
                      'info',
                    size:
                      'sm',
                    type: 'button',
                    title: getFileName(componentProps.path!),
                    'aria-label': `Открыть ${componentProps.label}: ${getFileName(componentProps.path!)}`,
                    class: 'lab-record-value mt-1 p-2 w-fit rounded-md focus-visible:outline-2 focus-visible:outline-blue-500',
                    onClick:
                      () =>
                        emitComponent(
                          'open',
                          componentProps.path,
                        ),
                  },
                  {
                    default: () => h(resolveComponent('Icon'), {
                      name: getFileIcon(componentProps.path!),
                      size: '32',
                      'aria-hidden': 'true',
                    }),
                  },
                )
              : h(
                  'span',
                  {
                    class:
                      'lab-record-value text-md text-gray-400 mt-1 rounded-sm',
                  },
                  '—',
                ),
          ],
        )
    },
  })


function formatDate(
  value:
    | string
    | null
    | undefined,
): string {
  if (!value) {
    return '—'
  }

  const date =
    new Date(value)

  if (
    Number.isNaN(
      date.getTime(),
    )
  ) {
    return value
  }

  return new Intl.DateTimeFormat(
    'ru-RU',
    {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      timeZone: 'UTC',
    },
  ).format(date)
}


function formatDateTime(
  value:
    | string
    | null
    | undefined,
): string {
  if (!value) {
    return ''
  }

  const date =
    new Date(value)

  if (
    Number.isNaN(
      date.getTime(),
    )
  ) {
    return ''
  }

  return date.toLocaleString(
    'ru-RU',
  )
}


function getFileName(path: string): string {
  // Query/hash не относятся к расширению; закодированные имена читаем корректно.
  const pathname = path.split(/[?#]/, 1)[0] || path;
  const name = pathname.replaceAll('\\', '/').split('/').filter(Boolean).at(-1) || pathname;
  try { return decodeURIComponent(name); }
  catch { return name; }
}

function getFileIcon(path: string): string {
  const extension = getFileName(path).split('.').at(-1)?.toLowerCase();
  switch (extension) {
    case 'pdf': return pdfIcon;
    case 'webp': return webpIcon;
    case 'jpg': case 'jpeg': case 'jfif': case 'png': case 'gif':
    case 'bmp': case 'tif': case 'tiff': case 'svg': case 'avif':
      return imgIcon;
    case 'xls': case 'xlsx': case 'xlsm': case 'ods': case 'csv':
      return xlsIcon;
    case 'doc': case 'docx': case 'docm': case 'odt': case 'rtf':
      return docIcon;
    default: return 'heroicons:document';
  }
}


function getResultBadgeClass(
  result:
    | string
    | null
    | undefined,
): string {
  const normalized =
    result
      ?.toLowerCase()
      .trim() ?? ''

  if (
    normalized.includes(
      'не соответствует',
    )
  ) {
    return (
      'bg-red-100 text-red-700'
    )
  }

  if (
    normalized.includes(
      'соответствует',
    )
  ) {
    return (
      'bg-green-100 text-green-700'
    )
  }

  return (
    'bg-gray-100 text-gray-600'
  )
}


function getResultDotClass(
  result:
    | string
    | null
    | undefined,
): string {
  const normalized =
    result
      ?.toLowerCase()
      .trim() ?? ''

  if (
    normalized.includes(
      'не соответствует',
    )
  ) {
    return 'bg-red-500'
  }

  if (
    normalized.includes(
      'соответствует',
    )
  ) {
    return 'bg-green-500'
  }

  return 'bg-gray-400'
}


function handleEdit() {
  if (!data.value) {
    return
  }

  emit(
    'edit',
    data.value.id,
  )

  emit('close')
}


function fileViewerOpen(
  path: string,
) {
  if (!path) {
    return
  }

  modalFViewer.open({
    path,
  })
}


onMounted(
  async () => {
    const recordId =
      props.record.id

    if (!recordId) {
      return
    }

    loading.value = true

    try {
      const response =
        await $fetch<DetailResponse>(
          `/api/incoming-control/${recordId}`,
        )

      data.value =
        response.data


      if (
        data.value.authorEmail
      ) {
        try {
          authorInfo.value =
            await searchUserInAD({
              authorEmail:
                data.value.authorEmail,
            })
        } catch {
          authorInfo.value = null
        }
      }


      if (
        data.value.editorEmail
      ) {
        try {
          editorInfo.value =
            await searchUserInAD({
              authorEmail:
                data.value.editorEmail,
            })
        } catch {
          editorInfo.value = null
        }
      }

    } catch (error) {
      console.error(
        'Ошибка загрузки записи:',
        error,
      )

      data.value = null

    } finally {
      loading.value = false
    }
  },
)
const storageAttachments = ref<{ id: number; name: string; url: string }[]>([])
const storageAttachmentError = ref('')
onMounted(async () => {
  if (!props.record.id) return
  try { storageAttachments.value = await $fetch<{ id: number; name: string; url: string }[]>(`/api/incoming-control/${props.record.id}/attachments` as string) }
  catch { storageAttachmentError.value = 'Не удалось загрузить дополнительные документы.' }
})
</script>


<style scoped>
legend {
  background:
    transparent !important;
}

.parent {
  border-radius: 8px;
  padding: 6px 8px;
}

fieldset {
  transition:
    all 0.2s ease;
}

fieldset:hover {
  border-color: var(--space-line, #94a3b8);
}
</style>
