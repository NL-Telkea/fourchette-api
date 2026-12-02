import type { BillLine } from '../types.ts'

export type Course = 'starter' | 'main' | 'dessert'

/** Un plat éligible à la formule, à l'unité : l'appelant déplie les quantités. */
export type EligibleDish = { course: Course; priceCents: number }

const THREE_COURSES = { label: 'Formule entrée + plat + dessert', priceCents: 2400 }
const STARTER_MAIN = { label: 'Formule entrée + plat', priceCents: 1900 }
const MAIN_DESSERT = { label: 'Formule plat + dessert', priceCents: 1900 }

/** Sommes cumulées des prix d'une course, du plus cher au moins cher : prefix[n] = somme des n plus chers. */
function prefixSums(dishes: EligibleDish[], course: Course): number[] {
  const prices = dishes
    .filter((dish) => dish.course === course)
    .map((dish) => dish.priceCents)
    .sort((x, y) => y - x)
  const prefix = [0]
  for (const price of prices) prefix.push(prefix[prefix.length - 1] + price)
  return prefix
}

type Split = { counts: [number, number, number]; gains: [number, number, number]; gain: number }

function isBetter(candidate: Split, best: Split): boolean {
  if (candidate.gain !== best.gain) return candidate.gain > best.gain
  const count = (split: Split) => split.counts[0] + split.counts[1] + split.counts[2]
  if (count(candidate) !== count(best)) return count(candidate) < count(best)
  for (let i = 0; i < 3; i++) {
    if (candidate.counts[i] !== best.counts[i]) return candidate.counts[i] > best.counts[i]
  }
  return false
}

/**
 * Les lignes de remise des formules de l'ardoise, avec la combinaison la plus favorable au client.
 * Chaque formule prend un plat ; les plats les plus chers vont d'abord aux formules à trois plats,
 * puis entrée + plat, puis plat + dessert. Aucune formule sans gain.
 */
export function setMenuDiscounts(dishes: EligibleDish[]): BillLine[] {
  const starters = prefixSums(dishes, 'starter')
  const mains = prefixSums(dishes, 'main')
  const desserts = prefixSums(dishes, 'dessert')
  const range = (prefix: number[], from: number, to: number) => prefix[to] - prefix[from]
  const starterCount = starters.length - 1
  const mainCount = mains.length - 1
  const dessertCount = desserts.length - 1

  let best: Split = { counts: [0, 0, 0], gains: [0, 0, 0], gain: 0 }
  for (let a = 0; a <= Math.min(mainCount, starterCount, dessertCount); a++) {
    for (let b = 0; a + b <= Math.min(mainCount, starterCount); b++) {
      for (let c = 0; a + b + c <= mainCount && a + c <= dessertCount; c++) {
        const gains: [number, number, number] = [
          range(starters, 0, a) + range(mains, 0, a) + range(desserts, 0, a) - a * THREE_COURSES.priceCents,
          range(starters, a, a + b) + range(mains, a, a + b) - b * STARTER_MAIN.priceCents,
          range(mains, a + b, a + b + c) + range(desserts, a, a + c) - c * MAIN_DESSERT.priceCents,
        ]
        const candidate: Split = { counts: [a, b, c], gains, gain: gains[0] + gains[1] + gains[2] }
        if (isBetter(candidate, best)) best = candidate
      }
    }
  }

  return [THREE_COURSES, STARTER_MAIN, MAIN_DESSERT]
    .map((menu, i) => ({ label: menu.label, quantity: best.counts[i], amount: -best.gains[i] }))
    .filter((line) => line.quantity > 0)
}
