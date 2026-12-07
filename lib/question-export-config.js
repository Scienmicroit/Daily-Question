export const EXPORT_LIMITS = { questions: 500, images: 100, imageBytes: 8 * 1024 ** 2, totalImageBytes: 40 * 1024 ** 2 }

const choices = {
  grouping: ['merged', 'subject'],
  scope: ['all', 'favorite', 'wrong', 'custom'],
  sort: ['wrong-count', 'wrong-rate', 'date-asc', 'date-desc', 'random'],
  content: ['questions', 'answers', 'analysis', 'full'],
  layout: ['continuous', 'separate'],
  format: ['pdf', 'md'],
  blankSize: [30, 60, 90],
}

export const SUBJECTIVE_TYPES = ['solution', 'analysis', 'translation', 'writing', 'shortanswer']
export const METADATA_FIELDS = ['date', 'wrongCount', 'wrongRate']

const strings = (value) => Array.isArray(value)
  ? [...new Set(value.filter((entry) => typeof entry === 'string' && entry))]
  : []

function numberIn(value, min, max, fallback) {
  return Number.isInteger(value) && value >= min && value <= max ? value : fallback
}

export function exportConfig(input = {}, enabled = []) {
  return {
    ...Object.fromEntries(Object.entries(choices).map(([key, values]) =>
      [key, values.includes(input?.[key]) ? input[key] : key === 'blankSize' ? 60 : values[0]])),
    content: choices.content.includes(input?.content) ? input.content : 'full',
    subjects: strings(input?.subjects ?? enabled),
    types: Object.fromEntries(Object.entries(input?.types || {}).map(([key, value]) => [key, strings(value)])),
    selected: strings(input?.selected),
    numbering: input?.numbering !== false,
    metadata: input?.metadata !== false,
    fields: strings(input?.fields).filter((field) => METADATA_FIELDS.includes(field)),
    blank: input?.blank === true,
    blankTypes: strings(input?.blankTypes ?? SUBJECTIVE_TYPES),
    includeExplanation: input?.includeExplanation !== false,
    fontSize: numberIn(input?.fontSize, 10, 16, 12),
    margins: Array.from({ length: 4 }, (_, i) => numberIn(input?.margins?.[i], 12, 30, 18)),
    subjectPage: input?.subjectPage !== false,
    typePage: input?.typePage === true,
    sectionPage: input?.sectionPage !== false,
    footerPage: input?.footerPage !== false,
  }
}
