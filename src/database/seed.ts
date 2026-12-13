import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import { pool } from './database.js'
import { resolveDatabaseAssetDir } from './migrations.js'

const seedMedicineSchema = z.object({
  id: z.string().uuid(),
  slug: z.string().min(1),
  name: z.string().min(1),
  genericName: z.string(),
  brands: z.array(z.string()),
  category: z.string().min(1),
  summary: z.string().min(1),
  description: z.string().min(1),
  uses: z.string().min(1),
  directions: z.string().min(1),
  sideEffects: z.string().min(1),
  warnings: z.string().min(1),
  imageUrl: z.string().nullable(),
  featured: z.boolean(),
})

const seedMedicinesSchema = z.array(seedMedicineSchema)

export type SeedMedicine = z.infer<typeof seedMedicineSchema>

export async function loadSeedMedicines(seedsDir?: string): Promise<SeedMedicine[]> {
  const directory = seedsDir ?? resolveDatabaseAssetDir('seeds')
  const raw = await readFile(path.join(directory, 'demo-medicines.json'), 'utf8')
  return seedMedicinesSchema.parse(JSON.parse(raw))
}

export async function seedDatabase(seedsDir?: string): Promise<void> {
  const medicines = await loadSeedMedicines(seedsDir)
  for (const medicine of medicines) {
    await pool.query(
      `INSERT INTO medicines (
        id, slug, name, generic_name, brands, category, summary, description,
        uses, directions, side_effects, warnings, image_url, featured, is_demo
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, true)
      ON CONFLICT (slug) DO UPDATE SET
        name = EXCLUDED.name,
        generic_name = EXCLUDED.generic_name,
        brands = EXCLUDED.brands,
        category = EXCLUDED.category,
        summary = EXCLUDED.summary,
        description = EXCLUDED.description,
        uses = EXCLUDED.uses,
        directions = EXCLUDED.directions,
        side_effects = EXCLUDED.side_effects,
        warnings = EXCLUDED.warnings,
        image_url = COALESCE(medicines.image_url, EXCLUDED.image_url),
        featured = EXCLUDED.featured,
        updated_at = now()
      WHERE medicines.is_demo = true`,
      [
        medicine.id,
        medicine.slug,
        medicine.name,
        medicine.genericName,
        medicine.brands,
        medicine.category,
        medicine.summary,
        medicine.description,
        medicine.uses,
        medicine.directions,
        medicine.sideEffects,
        medicine.warnings,
        medicine.imageUrl,
        medicine.featured,
      ],
    )
  }
}
