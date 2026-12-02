import type { BillLine } from '../types.ts'

export type Course = 'starter' | 'main' | 'dessert'

/** Un plat éligible à la formule, à l'unité : l'appelant déplie les quantités. */
export type EligibleDish = { course: Course; priceCents: number }

const THREE_COURSES = { label: 'Formule entrée + plat + dessert', priceCents: 2400 }
const STARTER_MAIN = { label: 'Formule entrée + plat', priceCents: 1900 }
const MAIN_DESSERT = { label: 'Formule plat + dessert', priceCents: 1900 }

/** Les prix d'une course, du plus cher au moins cher, en sommes cumulées : sum(from, to) en temps constant. */
function pricesOf(dishes: EligibleDish[], course: Course): { count: number; sum: (from: number, to: number) => number } {
  const prices = dishes
    .filter((dish) => dish.course === course)
    .map((dish) => dish.priceCents)
    .sort((x, y) => y - x)
  const prefix = [0]
  let running = 0
  for (const price of prices) prefix.push((running += price))
  // Les bornes restent dans [0, count] : le `?? 0` ne sert qu'au typage (noUncheckedIndexedAccess).
  return { count: prices.length, sum: (from, to) => (prefix[to] ?? 0) - (prefix[from] ?? 0) }
}

/**
 * Les lignes de remise des formules de l'ardoise, avec la combinaison la plus favorable au client.
 * Chaque formule prend exactement un plat principal ; on énumère le nombre de formules de chaque sorte
 * (a trois plats, b entrée + plat, c plat + dessert), les plats les plus chers allant d'abord aux formules
 * à trois plats, puis entrée + plat, puis plat + dessert. Aucune formule sans gain ; à gain égal, le moins
 * de formules, puis a, puis b le plus grand.
 */
export function setMenuDiscounts(dishes: EligibleDish[]): BillLine[] {
  const starters = pricesOf(dishes, 'starter')
  const mains = pricesOf(dishes, 'main')
  const desserts = pricesOf(dishes, 'dessert')

  const gains = (a: number, b: number, c: number) => ({
    threeCourses:
      starters.sum(0, a) + mains.sum(0, a) + desserts.sum(0, a) - a * THREE_COURSES.priceCents,
    starterMain: starters.sum(a, a + b) + mains.sum(a, a + b) - b * STARTER_MAIN.priceCents,
    mainDessert: mains.sum(a + b, a + b + c) + desserts.sum(a, a + c) - c * MAIN_DESSERT.priceCents,
  })

  let best = { a: 0, b: 0, c: 0, gain: 0 }
  for (let a = 0; a <= Math.min(mains.count, starters.count, desserts.count); a++) {
    for (let b = 0; a + b <= Math.min(mains.count, starters.count); b++) {
      for (let c = 0; a + b + c <= mains.count && a + c <= desserts.count; c++) {
        const { threeCourses, starterMain, mainDessert } = gains(a, b, c)
        const gain = threeCourses + starterMain + mainDessert
        const fewer = a + b + c - (best.a + best.b + best.c)
        const better =
          gain > best.gain ||
          (gain === best.gain && (fewer < 0 || (fewer === 0 && (a > best.a || (a === best.a && b > best.b)))))
        if (better) best = { a, b, c, gain }
      }
    }
  }

  const split = gains(best.a, best.b, best.c)
  return [
    { menu: THREE_COURSES, quantity: best.a, gain: split.threeCourses },
    { menu: STARTER_MAIN, quantity: best.b, gain: split.starterMain },
    { menu: MAIN_DESSERT, quantity: best.c, gain: split.mainDessert },
  ]
    .filter((line) => line.quantity > 0)
    .map((line) => ({ label: line.menu.label, quantity: line.quantity, amount: -line.gain }))
}
