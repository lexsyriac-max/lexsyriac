import { Noto_Sans_Syriac, Noto_Sans_Syriac_Western } from 'next/font/google'

// Yazı seçimi önizlemesi: Serto = Noto Sans Syriac Western, Estrangelo = Noto Sans Syriac
// (ikisi de SIL Open Font License). Harf konum biçimlerini yazı tipi üretir.
export const sertoFont = Noto_Sans_Syriac_Western({ subsets: ['syriac'], weight: '400', display: 'swap' })
export const estrangeloFont = Noto_Sans_Syriac({ subsets: ['syriac'], weight: '400', display: 'swap' })
