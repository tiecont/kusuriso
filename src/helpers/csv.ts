import type { Medicine } from '../models/medicine.model.js'

const FORMULA_PREFIX_PATTERN = /^[=+\-@\t\r]/

/**
 * Escape a single CSV cell value according to RFC 4180 while neutralizing spreadsheet
 * formula injection prefixes (=, +, -, @, tab, carriage return).
 */
export function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value)
  const neutralized = FORMULA_PREFIX_PATTERN.test(raw) ? `'${raw}` : raw
  if (/[",\r\n]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`
  }
  return neutralized
}

const CSV_HEADERS = [
  'Slug',
  'Tên thuốc',
  'Hoạt chất',
  'Tên thương mại',
  'Nhóm thuốc',
  'Giới thiệu ngắn',
  'Thuốc này là gì?',
  'Công dụng thường gặp',
  'Cách dùng và liều dùng',
  'Tác dụng không mong muốn',
  'Thận trọng',
  'Nổi bật',
  'Nội dung minh họa',
  'Cập nhật',
]

/** Serialize medicine records to UTF-8 BOM CSV with formula-injection protection. */
export function buildMedicinesCsv(medicines: Medicine[]): string {
  const headerLine = CSV_HEADERS.map((header) => escapeCsvCell(header)).join(',')
  const rows = medicines.map((medicine) =>
    [
      medicine.slug,
      medicine.name,
      medicine.generic_name,
      medicine.brands.join('; '),
      medicine.category,
      medicine.summary,
      medicine.description,
      medicine.uses,
      medicine.directions,
      medicine.side_effects,
      medicine.warnings,
      medicine.featured ? 'Có' : 'Không',
      medicine.is_demo ? 'Có' : 'Không',
      medicine.updated_at instanceof Date ? medicine.updated_at.toISOString() : String(medicine.updated_at),
    ]
      .map((cell) => escapeCsvCell(cell))
      .join(','),
  )

  return `\uFEFF${[headerLine, ...rows].join('\r\n')}\r\n`
}
