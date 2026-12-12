export type Medicine = {
  id: string
  slug: string
  name: string
  generic_name: string
  brands: string[]
  category: string
  summary: string
  description: string
  uses: string
  directions: string
  side_effects: string
  warnings: string
  image_url: string | null
  featured: boolean
  is_demo: boolean
  created_at: Date
  updated_at: Date
}

export type MedicineInput = Omit<Medicine, 'id' | 'slug' | 'created_at' | 'updated_at' | 'is_demo'> & {
  slug?: string
}

export type PublicMedicine = {
  slug: string
  name: string
  genericName: string
  brands: string[]
  category: string
  summary: string
  description: string
  uses: string
  directions: string
  sideEffects: string
  warnings: string
  imageUrl: string | null
  featured: boolean
  isDemo: boolean
}
