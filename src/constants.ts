import type { Kind } from './rules'

export const kinds: Kind[] = ['milk', 'jam', 'oats', 'cola', 'chips', 'tea']
export const labels: Record<Kind, string> = {
  milk: '牛奶',
  jam: '草莓酱',
  oats: '麦片',
  cola: '可乐',
  chips: '薯片',
  tea: '绿茶',
}
export const colors: Record<Kind, string> = {
  milk: '#3193ec',
  jam: '#ee5680',
  oats: '#ff9a17',
  cola: '#f44539',
  chips: '#9154d8',
  tea: '#20ac71',
}
export const shelfScale = 0.86
export const rowPitch = 1.41
