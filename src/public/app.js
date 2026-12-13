;(() => {
  const storageKey = 'kusuriso:preferences:v1'
  const fallbackImage = '/medicine-placeholder.svg'
  const maxCompareItems = 3
  const defaults = {
    favorites: [],
    recent: [],
    compare: [],
    view: 'grid',
    filter: 'all',
    theme: 'light',
    scrollPositions: {},
  }
  const grid = document.querySelector('[data-medicine-grid]')
  const originalCards = grid ? [...grid.querySelectorAll('[data-medicine-card]')] : []
  const knownMedicineNames = new Map()
  let savedRequest = 0
  let recentRequest = 0
  let compareRequest = 0
  let compareNoticeTimer = 0
  let lastModalTrigger = null
  let restoreInitialScroll = null

  function normalizeText(value) {
    return String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase()
      .trim()
  }

  function categoryIllustrationUrl(category) {
    const normalized = normalizeText(category)
    if (!normalized) return fallbackImage
    const rules = [
      [/khang viem|nsaid/, '/illustrations/antiinflammatory.svg'],
      [/giam dau|ha sot/, '/illustrations/analgesic.svg'],
      [/khang sinh|nhiem khuan/, '/illustrations/antibiotic.svg'],
      [/tieu hoa|da day|ruot/, '/illustrations/digestive.svg'],
      [/di ung|ho hap|histamine/, '/illustrations/respiratory.svg'],
      [/tim mach|huyet ap|mo mau/, '/illustrations/cardio.svg'],
      [/vitamin|khoang chat/, '/illustrations/vitamin.svg'],
      [/da lieu|noi tiet|tieu duong|dai thao duong|tuyen giap/, '/illustrations/endocrine.svg'],
    ]
    for (const [pattern, path] of rules) {
      if (pattern.test(normalized)) return path
    }
    return fallbackImage
  }

  function loadPreferences() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || '{}')
      const value = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}
      const scrollPositions =
        value.scrollPositions && typeof value.scrollPositions === 'object' && !Array.isArray(value.scrollPositions)
          ? Object.fromEntries(
              Object.entries(value.scrollPositions)
                .filter(
                  ([key, position]) =>
                    typeof key === 'string' && Number.isFinite(Number(position)) && Number(position) >= 0,
                )
                .slice(-24),
            )
          : {}

      return {
        favorites: [
          ...new Set(Array.isArray(value.favorites) ? value.favorites.filter((item) => typeof item === 'string') : []),
        ].slice(0, 500),
        recent: [
          ...new Set(Array.isArray(value.recent) ? value.recent.filter((item) => typeof item === 'string') : []),
        ].slice(0, 8),
        compare: [
          ...new Set(Array.isArray(value.compare) ? value.compare.filter((item) => typeof item === 'string') : []),
        ].slice(0, maxCompareItems),
        view: value.view === 'list' ? 'list' : 'grid',
        filter: value.filter === 'saved' ? 'saved' : 'all',
        theme: value.theme === 'dark' ? 'dark' : 'light',
        scrollPositions,
      }
    } catch {
      return { ...defaults, scrollPositions: {} }
    }
  }

  const preferences = loadPreferences()

  function collectKnownNames() {
    document.querySelectorAll('[data-slug][data-name]').forEach((element) => {
      const slug = element.dataset.slug
      const name = element.dataset.name
      if (slug && name) knownMedicineNames.set(slug, name)
    })
  }
  collectKnownNames()

  function applyTheme() {
    const isDark = preferences.theme === 'dark'
    document.documentElement.dataset.theme = isDark ? 'dark' : 'light'
    const themeMeta = document.querySelector('meta[name="theme-color"]')
    if (themeMeta) themeMeta.setAttribute('content', isDark ? '#0b1215' : '#f7f9f8')

    document.querySelectorAll('[data-theme-toggle]').forEach((button) => {
      button.setAttribute('aria-pressed', String(isDark))
      button.setAttribute('aria-label', isDark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối')
      const icon = button.querySelector('[data-theme-icon]')
      const label = button.querySelector('[data-theme-label]')
      if (icon) icon.textContent = isDark ? '☀' : '◐'
      if (label) label.textContent = isDark ? 'Sáng' : 'Tối'
    })
  }
  applyTheme()

  document.addEventListener(
    'error',
    (event) => {
      if (event.target instanceof HTMLImageElement && !event.target.src.endsWith(fallbackImage)) {
        event.target.src = fallbackImage
      }
    },
    true,
  )

  function savePreferences() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(preferences))
    } catch {
      // Keep the page usable when browser storage is unavailable or full.
    }
  }

  function refreshFavoriteButtons() {
    document.querySelectorAll('[data-favorite-toggle]').forEach((button) => {
      const saved = preferences.favorites.includes(button.dataset.slug)
      button.setAttribute('aria-pressed', String(saved))
      button.setAttribute('aria-label', `${saved ? 'Bỏ lưu' : 'Lưu'} ${button.dataset.name}`)
      button.title = saved ? 'Bỏ lưu thuốc' : 'Lưu thuốc'
      const icon = button.querySelector('span')
      if (icon) icon.textContent = saved ? '★' : '☆'
    })

    const count = document.querySelector('[data-saved-count]')
    if (count) count.textContent = String(preferences.favorites.length)
  }

  function setCompareNotice(message) {
    window.clearTimeout(compareNoticeTimer)
    document.querySelectorAll('[data-compare-notice]').forEach((notice) => {
      notice.textContent = message
      notice.hidden = !message
    })
    if (message) {
      compareNoticeTimer = window.setTimeout(() => setCompareNotice(''), 3500)
    }
  }

  function refreshCompareUI() {
    document.querySelectorAll('[data-compare-toggle]').forEach((button) => {
      const slug = button.dataset.slug || ''
      const name = button.dataset.name || slug
      const selected = preferences.compare.includes(slug)
      button.setAttribute('aria-pressed', String(selected))
      button.classList.toggle('is-selected', selected)
      button.setAttribute('aria-label', `${selected ? 'Bỏ so sánh' : 'So sánh'} ${name}`)
      button.textContent = selected ? '✓ Đang so sánh' : '+ So sánh'
    })

    const dock = document.querySelector('[data-compare-dock]')
    if (!dock) return

    const countBadge = dock.querySelector('[data-compare-count]')
    const chipsWrap = dock.querySelector('[data-compare-chips]')
    const hint = dock.querySelector('[data-compare-hint]')
    const openBtn = dock.querySelector('[data-compare-open]')

    const count = preferences.compare.length
    dock.hidden = count === 0
    if (countBadge) countBadge.textContent = `${count}/${maxCompareItems}`

    if (chipsWrap) {
      chipsWrap.replaceChildren()
      for (const slug of preferences.compare) {
        const chip = document.createElement('span')
        chip.className = 'compare-chip'
        const label = document.createElement('span')
        label.textContent = knownMedicineNames.get(slug) || slug
        const remove = document.createElement('button')
        remove.type = 'button'
        remove.className = 'compare-chip-remove'
        remove.dataset.compareRemove = slug
        remove.setAttribute('aria-label', `Bỏ ${knownMedicineNames.get(slug) || slug} khỏi so sánh`)
        remove.textContent = '×'
        chip.append(label, remove)
        chipsWrap.append(chip)
      }
    }

    if (hint) {
      hint.textContent =
        count < 2 ? 'Chọn thêm ít nhất 1 thuốc để so sánh' : `Sẵn sàng so sánh ${count} thuốc song song`
    }
    if (openBtn instanceof HTMLButtonElement) {
      openBtn.disabled = count < 2
    }
  }

  function safeImageUrl(value, category = '') {
    if (typeof value !== 'string' || !value.trim()) return categoryIllustrationUrl(category)
    try {
      const url = new URL(value, location.origin)
      return ['http:', 'https:'].includes(url.protocol) ? url.href : categoryIllustrationUrl(category)
    } catch {
      return categoryIllustrationUrl(category)
    }
  }

  function createMedicineCard(medicine) {
    const slug = String(medicine.slug || '')
    const name = String(medicine.name || 'Thuốc chưa có tên')
    const category = String(medicine.category || 'Chưa phân nhóm')
    knownMedicineNames.set(slug, name)
    const detailUrl = `/thuoc/${encodeURIComponent(slug)}`
    const card = document.createElement('article')
    card.className = 'medicine-card'
    card.dataset.medicineCard = ''
    card.dataset.slug = slug

    const imageWrap = document.createElement('div')
    imageWrap.className = 'card-image-wrap'
    const imageLink = document.createElement('a')
    imageLink.className = 'card-image-link'
    imageLink.href = detailUrl
    imageLink.tabIndex = -1
    imageLink.setAttribute('aria-hidden', 'true')
    const image = document.createElement('img')
    image.className = 'card-image'
    image.src = safeImageUrl(medicine.image_url, category)
    image.alt = ''
    image.width = 640
    image.height = 400
    image.loading = 'lazy'
    imageLink.append(image)

    const categoryLabel = document.createElement('span')
    categoryLabel.className = 'card-category'
    categoryLabel.textContent = category
    const favoriteButton = document.createElement('button')
    favoriteButton.className = 'favorite-toggle'
    favoriteButton.type = 'button'
    favoriteButton.dataset.favoriteToggle = ''
    favoriteButton.dataset.slug = slug
    favoriteButton.dataset.name = name
    favoriteButton.setAttribute('aria-pressed', 'true')
    favoriteButton.setAttribute('aria-label', `Bỏ lưu ${name}`)
    favoriteButton.title = 'Bỏ lưu thuốc'
    const favoriteIcon = document.createElement('span')
    favoriteIcon.setAttribute('aria-hidden', 'true')
    favoriteIcon.textContent = '★'
    favoriteButton.append(favoriteIcon)
    imageWrap.append(imageLink, categoryLabel, favoriteButton)

    const content = document.createElement('div')
    content.className = 'card-content'
    const contentLink = document.createElement('a')
    contentLink.className = 'card-content-link'
    contentLink.href = detailUrl
    if (medicine.is_demo) {
      const demo = document.createElement('span')
      demo.className = 'demo-label'
      demo.textContent = 'Nội dung minh họa'
      contentLink.append(demo)
    }
    const nameRow = document.createElement('div')
    nameRow.className = 'card-name-row'
    const heading = document.createElement('h3')
    heading.textContent = name
    const arrow = document.createElement('span')
    arrow.className = 'card-arrow'
    arrow.setAttribute('aria-hidden', 'true')
    arrow.textContent = '↗'
    nameRow.append(heading, arrow)

    const summary = document.createElement('p')
    summary.className = 'card-summary'
    summary.textContent = String(medicine.summary || '')
    contentLink.append(nameRow)

    if (medicine.generic_name && medicine.generic_name !== name) {
      const generic = document.createElement('p')
      generic.className = 'generic-name'
      generic.textContent = String(medicine.generic_name)
      contentLink.append(generic)
    }
    contentLink.append(summary)

    const brands = Array.isArray(medicine.brands) ? medicine.brands.filter((brand) => typeof brand === 'string') : []
    if (brands.length) {
      const brandList = document.createElement('p')
      brandList.className = 'brand-list'
      brandList.textContent = `Thường gặp: ${brands.join(' · ')}`
      contentLink.append(brandList)
    }

    const footer = document.createElement('div')
    footer.className = 'card-footer'
    const readMore = document.createElement('a')
    readMore.className = 'read-more'
    readMore.href = detailUrl
    readMore.textContent = 'Xem thông tin'

    const compareButton = document.createElement('button')
    compareButton.className = 'compare-toggle'
    compareButton.type = 'button'
    compareButton.dataset.compareToggle = ''
    compareButton.dataset.slug = slug
    compareButton.dataset.name = name
    const isCompared = preferences.compare.includes(slug)
    compareButton.setAttribute('aria-pressed', String(isCompared))
    compareButton.setAttribute('aria-label', `${isCompared ? 'Bỏ so sánh' : 'So sánh'} ${name}`)
    compareButton.textContent = isCompared ? '✓ Đang so sánh' : '+ So sánh'

    footer.append(readMore, compareButton)
    content.append(contentLink, footer)
    card.append(imageWrap, content)
    return card
  }

  function setSavedStatus(message, showRetry = false) {
    const status = document.querySelector('[data-saved-status]')
    if (!status) return
    status.hidden = !message
    const text = status.querySelector('[data-saved-status-text]')
    const retry = status.querySelector('[data-retry-saved]')
    if (text) text.textContent = message
    if (retry) retry.hidden = !showRetry
  }

  async function renderSavedItems() {
    if (!grid) return
    const request = ++savedRequest
    const noResults = document.querySelector('[data-no-results]')
    const noSaved = document.querySelector('[data-no-saved]')
    const resultCount = document.querySelector('[data-result-count]')
    const retryButton = document.querySelector('[data-retry-saved]')
    if (noResults) noResults.hidden = true
    if (noSaved) noSaved.hidden = true
    if (retryButton) retryButton.hidden = true
    grid.replaceChildren()
    grid.setAttribute('aria-busy', 'true')

    if (!preferences.favorites.length) {
      grid.removeAttribute('aria-busy')
      setSavedStatus('')
      if (noSaved) noSaved.hidden = false
      if (resultCount) resultCount.textContent = '0 mục đã lưu'
      restoreInitialScroll?.()
      return
    }

    setSavedStatus('Đang tải các mục đã lưu...')
    if (resultCount) resultCount.textContent = 'Đang tải...'

    try {
      const slugs = preferences.favorites.map((slug) => encodeURIComponent(slug)).join(',')
      const response = await fetch(`/api/medicines/by-slug?slugs=${slugs}`, { headers: { Accept: 'application/json' } })
      if (!response.ok) throw new Error('Không thể tải thư viện đã lưu.')
      const medicines = await response.json()
      if (request !== savedRequest) return

      const cards = Array.isArray(medicines) ? medicines.map(createMedicineCard) : []
      grid.replaceChildren(...cards)
      setSavedStatus('')
      if (noSaved) noSaved.hidden = cards.length > 0
      if (resultCount) resultCount.textContent = `${cards.length} mục đã lưu`
      refreshFavoriteButtons()
      refreshCompareUI()
      restoreInitialScroll?.()
    } catch {
      if (request !== savedRequest) return
      setSavedStatus('Không tải được thư viện đã lưu. Vui lòng thử lại.', true)
      if (resultCount) resultCount.textContent = `${preferences.favorites.length} mục đã lưu`
      restoreInitialScroll?.()
    } finally {
      if (request === savedRequest) grid.removeAttribute('aria-busy')
    }
  }

  function refreshLibrary() {
    if (!grid) return

    const noResults = document.querySelector('[data-no-results]')
    const noSaved = document.querySelector('[data-no-saved]')
    const resultCount = document.querySelector('[data-result-count]')
    const pagination = document.querySelector('[data-pagination]')
    if (pagination) pagination.hidden = preferences.filter === 'saved'

    if (preferences.filter === 'saved') {
      renderSavedItems()
    } else {
      savedRequest += 1
      grid.removeAttribute('aria-busy')
      grid.replaceChildren(...originalCards)
      originalCards.forEach((card) => {
        card.hidden = false
      })
      setSavedStatus('')
      if (noSaved) noSaved.hidden = true
      if (noResults) noResults.hidden = originalCards.length > 0
      if (resultCount) resultCount.textContent = `${originalCards.length} mục thông tin`
    }

    grid.classList.toggle('is-list', preferences.view === 'list')
    document.querySelectorAll('[data-view-mode]').forEach((button) => {
      const selected = button.dataset.viewMode === preferences.view
      button.classList.toggle('is-active', selected)
      button.setAttribute('aria-pressed', String(selected))
    })
    document.querySelectorAll('[data-library-filter]').forEach((button) => {
      const selected = button.dataset.libraryFilter === preferences.filter
      button.classList.toggle('is-active', selected)
      button.setAttribute('aria-pressed', String(selected))
    })
  }

  async function renderRecentItems() {
    const section = document.querySelector('[data-recent-section]')
    const list = document.querySelector('[data-recent-list]')
    if (!section || !list) return
    const request = ++recentRequest
    if (!preferences.recent.length) {
      list.replaceChildren()
      section.hidden = true
      return
    }

    const slugs = preferences.recent.map((slug) => encodeURIComponent(slug)).join(',')
    let medicines = []
    try {
      const response = await fetch(`/api/medicines/by-slug?slugs=${slugs}`, {
        headers: { Accept: 'application/json' },
      })
      if (response.ok) {
        const data = await response.json()
        if (Array.isArray(data)) medicines = data
      }
    } catch {
      medicines = []
    }
    if (request !== recentRequest) return

    list.replaceChildren()
    for (const medicine of medicines) {
      if (!medicine || !medicine.slug) continue
      knownMedicineNames.set(medicine.slug, String(medicine.name || ''))
      const link = document.createElement('a')
      link.className = 'recent-card'
      link.href = `/thuoc/${encodeURIComponent(medicine.slug)}`

      const image = document.createElement('img')
      image.src = safeImageUrl(medicine.image_url, medicine.category)
      image.alt = ''
      image.loading = 'lazy'

      const copy = document.createElement('span')
      copy.className = 'recent-copy'
      const name = document.createElement('strong')
      name.textContent = String(medicine.name || '')
      const category = document.createElement('span')
      category.textContent = String(medicine.category || '')
      copy.append(name, category)
      link.append(image, copy)
      list.append(link)
    }
    section.hidden = list.childElementCount === 0
    refreshCompareUI()
  }

  function buildComparisonTable(medicines) {
    const scrollWrap = document.createElement('div')
    scrollWrap.className = 'compare-table-scroll'

    const table = document.createElement('table')
    table.className = 'compare-table'

    const thead = document.createElement('thead')
    const headRow = document.createElement('tr')
    const corner = document.createElement('th')
    corner.scope = 'col'
    corner.textContent = 'Tiêu chí lâm sàng'
    headRow.append(corner)

    for (const med of medicines) {
      const th = document.createElement('th')
      th.scope = 'col'
      const titleLink = document.createElement('a')
      titleLink.className = 'compare-med-link'
      titleLink.href = `/thuoc/${encodeURIComponent(med.slug)}`
      titleLink.textContent = String(med.name || '')
      const cat = document.createElement('span')
      cat.className = 'compare-med-cat'
      cat.textContent = String(med.category || '')
      th.append(titleLink, cat)
      headRow.append(th)
    }
    thead.append(headRow)

    const fields = [
      { label: 'Hoạt chất', value: (med) => med.generic_name || med.name || '—' },
      {
        label: 'Tên thương mại',
        value: (med) => (Array.isArray(med.brands) && med.brands.length ? med.brands.join(' · ') : '—'),
      },
      { label: 'Tổng quan', value: (med) => med.summary || '—' },
      { label: 'Công dụng', value: (med) => med.uses || '—' },
      { label: 'Cách dùng', value: (med) => med.directions || '—' },
      { label: 'Tác dụng phụ', value: (med) => med.side_effects || '—', tone: 'caution' },
      { label: 'Thận trọng', value: (med) => med.warnings || '—', tone: 'warning' },
    ]

    const tbody = document.createElement('tbody')
    for (const field of fields) {
      const row = document.createElement('tr')
      if (field.tone) row.className = `compare-row-${field.tone}`
      const rowHead = document.createElement('th')
      rowHead.scope = 'row'
      rowHead.textContent = field.label
      row.append(rowHead)

      for (const med of medicines) {
        const td = document.createElement('td')
        td.textContent = String(field.value(med))
        row.append(td)
      }
      tbody.append(row)
    }

    table.append(thead, tbody)
    scrollWrap.append(table)
    return scrollWrap
  }

  async function openCompareModal(triggerElement) {
    const modal = document.querySelector('[data-compare-modal]')
    const body = document.querySelector('[data-compare-body]')
    const panel = document.querySelector('[data-compare-panel]')
    if (!modal || !body || preferences.compare.length < 2) return

    lastModalTrigger = triggerElement || document.activeElement
    modal.hidden = false
    document.body.classList.add('has-modal')
    if (panel instanceof HTMLElement) panel.focus()

    body.replaceChildren()
    const loading = document.createElement('p')
    loading.className = 'compare-loading'
    loading.textContent = 'Đang tải dữ liệu so sánh...'
    body.append(loading)

    const request = ++compareRequest
    try {
      const slugs = preferences.compare.map((slug) => encodeURIComponent(slug)).join(',')
      const response = await fetch(`/api/medicines/by-slug?slugs=${slugs}`, { headers: { Accept: 'application/json' } })
      if (!response.ok) throw new Error('Không thể tải dữ liệu so sánh.')
      const medicines = await response.json()
      if (request !== compareRequest) return

      if (!Array.isArray(medicines) || medicines.length < 2) {
        const empty = document.createElement('p')
        empty.className = 'compare-loading'
        empty.textContent = 'Không đủ dữ liệu để so sánh. Vui lòng chọn lại ít nhất 2 thuốc.'
        body.replaceChildren(empty)
        return
      }
      for (const med of medicines) {
        if (med.slug && med.name) knownMedicineNames.set(med.slug, med.name)
      }
      refreshCompareUI()
      body.replaceChildren(buildComparisonTable(medicines))
    } catch {
      if (request !== compareRequest) return
      const err = document.createElement('p')
      err.className = 'compare-loading'
      err.textContent = 'Không thể tải dữ liệu so sánh. Vui lòng thử lại.'
      body.replaceChildren(err)
    }
  }

  function closeCompareModal() {
    const modal = document.querySelector('[data-compare-modal]')
    if (!modal || modal.hidden) return
    modal.hidden = true
    document.body.classList.remove('has-modal')
    if (lastModalTrigger instanceof HTMLElement) lastModalTrigger.focus()
    lastModalTrigger = null
  }

  function isEditableTarget(target) {
    if (!(target instanceof HTMLElement)) return false
    const tag = target.tagName
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
  }

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      closeCompareModal()
      return
    }

    const isCmdK = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k'
    const isSlash =
      event.key === '/' && !event.metaKey && !event.ctrlKey && !event.altKey && !isEditableTarget(event.target)
    if (!isCmdK && !isSlash) return

    const searchInput = document.querySelector('#medicine-search')
    if (searchInput instanceof HTMLInputElement) {
      event.preventDefault()
      searchInput.focus()
      searchInput.select()
      return
    }

    if (document.body.dataset.page === 'detail') {
      event.preventDefault()
      window.location.href = '/#search'
    }
  })

  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null

    if (target?.closest('[data-theme-toggle]')) {
      preferences.theme = preferences.theme === 'dark' ? 'light' : 'dark'
      savePreferences()
      applyTheme()
      return
    }

    const favoriteButton = target?.closest('[data-favorite-toggle]')
    if (favoriteButton) {
      const slug = favoriteButton.dataset.slug
      if (!slug) return
      preferences.favorites = preferences.favorites.includes(slug)
        ? preferences.favorites.filter((item) => item !== slug)
        : [slug, ...preferences.favorites].slice(0, 500)
      savePreferences()
      refreshFavoriteButtons()
      refreshLibrary()
      return
    }

    const compareButton = target?.closest('[data-compare-toggle]')
    if (compareButton) {
      const slug = compareButton.dataset.slug
      const name = compareButton.dataset.name
      if (!slug) return
      if (name) knownMedicineNames.set(slug, name)
      if (preferences.compare.includes(slug)) {
        preferences.compare = preferences.compare.filter((item) => item !== slug)
        setCompareNotice('')
      } else if (preferences.compare.length >= maxCompareItems) {
        setCompareNotice(`Chỉ chọn tối đa ${maxCompareItems} thuốc để so sánh cùng lúc.`)
        return
      } else {
        preferences.compare = [...preferences.compare, slug]
        setCompareNotice('')
      }
      savePreferences()
      refreshCompareUI()
      return
    }

    const removeCompare = target?.closest('[data-compare-remove]')
    if (removeCompare) {
      const slug = removeCompare.dataset.compareRemove
      preferences.compare = preferences.compare.filter((item) => item !== slug)
      setCompareNotice('')
      savePreferences()
      refreshCompareUI()
      return
    }

    if (target?.closest('[data-compare-clear]')) {
      preferences.compare = []
      setCompareNotice('')
      savePreferences()
      refreshCompareUI()
      return
    }

    const openCompare = target?.closest('[data-compare-open]')
    if (openCompare) {
      openCompareModal(openCompare)
      return
    }

    if (target?.closest('[data-compare-close]')) {
      closeCompareModal()
      return
    }

    if (target?.closest('[data-print-page]')) {
      window.print()
      return
    }

    const copyBtn = target?.closest('[data-copy-generic]')
    if (copyBtn instanceof HTMLButtonElement) {
      const value = copyBtn.dataset.copyValue || ''
      if (!value) return
      const originalLabel = copyBtn.dataset.originalLabel || copyBtn.textContent || 'Sao chép hoạt chất'
      copyBtn.dataset.originalLabel = originalLabel
      navigator.clipboard?.writeText(value).then(
        () => {
          copyBtn.textContent = '✓ Đã sao chép'
          window.setTimeout(() => {
            copyBtn.textContent = originalLabel
          }, 1800)
        },
        () => {
          copyBtn.textContent = originalLabel
        },
      )
      return
    }

    const filterButton = target?.closest('[data-library-filter]')
    if (filterButton) {
      preferences.filter = filterButton.dataset.libraryFilter === 'saved' ? 'saved' : 'all'
      savePreferences()
      refreshLibrary()
      return
    }

    const viewButton = target?.closest('[data-view-mode]')
    if (viewButton) {
      preferences.view = viewButton.dataset.viewMode === 'list' ? 'list' : 'grid'
      savePreferences()
      refreshLibrary()
      return
    }

    if (target?.closest('[data-retry-saved]')) {
      renderSavedItems()
      return
    }

    if (target?.closest('[data-clear-history]')) {
      preferences.recent = []
      savePreferences()
      recentRequest += 1
      const section = document.querySelector('[data-recent-section]')
      if (section) section.hidden = true
    }
  })

  document.querySelector('[data-category-filter]')?.addEventListener('change', (event) => {
    event.currentTarget.form?.requestSubmit()
  })

  const adminFilter = document.querySelector('[data-admin-filter]')
  if (adminFilter instanceof HTMLInputElement) {
    const rows = [...document.querySelectorAll('.medicine-table tbody tr')]
    const countBadge = document.querySelector('[data-admin-visible-count]')
    const emptyFilter = document.querySelector('[data-admin-empty-filter]')

    adminFilter.addEventListener('input', () => {
      const term = normalizeText(adminFilter.value)
      let visibleCount = 0
      for (const row of rows) {
        const matches = !term || normalizeText(row.textContent).includes(term)
        row.hidden = !matches
        if (matches) visibleCount += 1
      }
      if (countBadge) countBadge.textContent = String(visibleCount)
      if (emptyFilter) emptyFilter.hidden = visibleCount > 0 || rows.length === 0
    })
  }

  document.querySelectorAll('[data-delete-name]').forEach((form) => {
    form.addEventListener('submit', (event) => {
      if (!confirm(`Xóa ${form.dataset.deleteName} khỏi thư viện?`)) event.preventDefault()
    })
  })
  document.querySelector('#form-error')?.focus()

  window.addEventListener('storage', (event) => {
    if (event.key && event.key !== storageKey) return
    Object.assign(preferences, loadPreferences())
    applyTheme()
    refreshFavoriteButtons()
    refreshCompareUI()
    refreshLibrary()
    if (document.body.dataset.page === 'home') renderRecentItems()
  })

  refreshFavoriteButtons()
  refreshCompareUI()
  refreshLibrary()

  if (document.body.dataset.page === 'detail') {
    const slug = document.body.dataset.medicineSlug
    if (slug) {
      preferences.recent = [slug, ...preferences.recent.filter((item) => item !== slug)].slice(0, 8)
      savePreferences()
    }

    const tocLinks = [...document.querySelectorAll('.toc-link')]
    const sections = tocLinks
      .map((link) => {
        const id = link.getAttribute('href')?.replace(/^#/, '')
        return id ? document.getElementById(id) : null
      })
      .filter(Boolean)

    if ('IntersectionObserver' in window && sections.length) {
      const setActiveToc = (id) => {
        tocLinks.forEach((link) => {
          link.classList.toggle('is-active', link.getAttribute('href') === `#${id}`)
        })
      }
      setActiveToc(sections[0].id)
      const observer = new IntersectionObserver(
        (entries) => {
          const visible = entries.find((entry) => entry.isIntersecting)
          if (visible?.target?.id) setActiveToc(visible.target.id)
        },
        { rootMargin: '-20% 0px -65% 0px', threshold: 0 },
      )
      sections.forEach((section) => observer.observe(section))
    }
  }

  if (document.body.dataset.page === 'home') {
    renderRecentItems()

    if (location.hash === '#search') {
      const searchInput = document.querySelector('#medicine-search')
      if (searchInput instanceof HTMLInputElement) searchInput.focus()
    }

    const scrollKey = `${location.pathname}${location.search}`
    const navigation = performance.getEntriesByType('navigation')[0]
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual'

    const shouldRestoreScroll = (navigation?.type === 'reload' || navigation?.type === 'back_forward') && !location.hash
    let restoredScroll = false
    restoreInitialScroll = () => {
      if (!shouldRestoreScroll || restoredScroll) return
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const savedY = Number(preferences.scrollPositions[scrollKey])
          if (Number.isFinite(savedY) && savedY > 0) window.scrollTo(0, savedY)
          restoredScroll = true
        }),
      )
    }

    if (preferences.filter !== 'saved' || !preferences.favorites.length) restoreInitialScroll()

    let scrollTimer = 0
    const saveScroll = () => {
      preferences.scrollPositions[scrollKey] = window.scrollY
      const keys = Object.keys(preferences.scrollPositions)
      for (const oldKey of keys.slice(0, Math.max(0, keys.length - 24))) {
        delete preferences.scrollPositions[oldKey]
      }
      savePreferences()
    }

    window.addEventListener(
      'scroll',
      () => {
        window.clearTimeout(scrollTimer)
        scrollTimer = window.setTimeout(saveScroll, 180)
      },
      { passive: true },
    )
    window.addEventListener('pagehide', () => {
      window.clearTimeout(scrollTimer)
      saveScroll()
    })
  }
})()
