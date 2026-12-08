// Saytın şriftləri: admin "Görünüş" bölməsindən başlıq və mətn üçün ayrıca seçir.
// Açarlar server/src/site.js → FONTS ilə eyni olmalıdır. Hamısı ə, ğ, ş, ı və rus hərflərini dəstəkləyir (standart Fredoka istisna).
// css — Google Fonts ünvanındakı hissə; standart ikisi src/index.css-də yüklənir.
export const FONTS = {
  fredoka: { name: 'Fredoka', note: 'Standart — yumru və şən' },
  inter: { name: 'Inter', note: 'Standart — sadə və rahat oxunan' },
  nunito: { name: 'Nunito', note: 'Yumşaq, mehriban', css: 'Nunito:wght@400;500;600;700;800' },
  comfortaa: { name: 'Comfortaa', note: 'Dairəvi, müasir', css: 'Comfortaa:wght@400;500;600;700' },
  shantell: { name: 'Shantell Sans', note: 'Markerlə yazılmış kimi', css: 'Shantell+Sans:wght@400;500;600;700;800' },
  playpen: { name: 'Playpen Sans', note: 'Dəftər yazısı, uşaqsayağı', css: 'Playpen+Sans:wght@400;500;600;700;800' },
  balsamiq: { name: 'Balsamiq Sans', note: 'Komiks üslubu', css: 'Balsamiq+Sans:wght@400;700' },
  pangolin: { name: 'Pangolin', note: 'Əl yazısı, oyunbaz', css: 'Pangolin' },
  alternates: { name: 'Montserrat Alternates', note: 'Qıvrım hərfli, zərif', css: 'Montserrat+Alternates:wght@400;500;600;700;800' },
  unbounded: { name: 'Unbounded', note: 'Enli, cəsarətli', css: 'Unbounded:wght@400;500;600;700;800' },
  pacifico: { name: 'Pacifico', note: 'Retro, naxışlı', css: 'Pacifico' },
}

export const DEFAULT_FONTS = { display: 'fredoka', body: 'inter' }
// Enli və naxışlı şriftlər uzun mətndə çətin oxunur — yalnız başlıq üçün
export const FONT_CHOICES = {
  display: Object.keys(FONTS).filter((k) => k !== 'inter'),
  body: Object.keys(FONTS).filter((k) => !['unbounded', 'pacifico'].includes(k)),
}

export const fontFamily = (key) => `'${FONTS[key].name}', 'Fredoka', sans-serif`

const loaded = new Set()
export function loadFonts(keys) {
  for (const key of keys) {
    const css = FONTS[key]?.css
    if (!css || loaded.has(key)) continue
    loaded.add(key)
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = `https://fonts.googleapis.com/css2?family=${css}&display=swap`
    document.head.append(link)
  }
}

const STORAGE_KEY = 'dirdir.fonts'

function apply(fonts) {
  loadFonts([fonts.display, fonts.body])
  for (const role of ['display', 'body']) {
    const key = fonts[role]
    // Standart şrift src/index.css-dəki dəyərdən gəlir
    if (key === DEFAULT_FONTS[role] || !FONTS[key]) document.documentElement.style.removeProperty(`--font-${role}`)
    else document.documentElement.style.setProperty(`--font-${role}`, fontFamily(key))
  }
}

export function applyFonts(fonts) {
  apply(fonts)
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(fonts))
  } catch {}
}

// Server cavab verənə qədər son dəfə görünən şrift göstərilir (yazılar gözün qabağında dəyişməsin)
export function applySavedFonts() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY))
    if (saved) apply(saved)
  } catch {}
}
