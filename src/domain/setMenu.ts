import type { BillLine } from '../types.ts'

export type Course = 'starter' | 'main' | 'dessert'

/** Un plat éligible à la formule, à l'unité : l'appelant déplie les quantités. */
export type EligibleDish = { course: Course; priceCents: number }

const THREE_COURSES = { label: 'Formule entrée + plat + dessert', priceCents: 2400 }
const STARTER_MAIN = { label: 'Formule entrée + plat', priceCents: 1900 }
const MAIN_DESSERT = { label: 'Formule plat + dessert', priceCents: 1900 }

type Part = { count: number; gain: number }
type Split = { threeCourses: Part; starterMain: Part; mainDessert: Part }

/** Les prix d'une course, du plus cher au moins cher. */
function pricesOf(dishes: EligibleDish[], course: Course): number[] {
  return dishes
    .filter((dish) => dish.course === course)
    .map((dish) => dish.priceCents)
    .sort((x, y) => y - x)
}

function sum(prices: number[], from: number, to: number): number {
  return prices.slice(from, to).reduce((total, price) => total + price, 0)
}

const parts = (split: Split) => [split.threeCourses, split.starterMain, split.mainDessert]
const gainOf = (split: Split) => parts(split).reduce((total, part) => total + part.gain, 0)
const countOf = (split: Split) => parts(split).reduce((total, part) => total + part.count, 0)

/** Plus de gain ; à gain égal, moins de formules ; puis la préférence trois plats > entrée + plat > plat + dessert. */
function isBetter(candidate: Split, best: Split): boolean {
  if (gainOf(candidate) !== gainOf(best)) return gainOf(candidate) > gainOf(best)
  if (countOf(candidate) !== countOf(best)) return countOf(candidate) < countOf(best)
  if (candidate.threeCourses.count !== best.threeCourses.count) return candidate.threeCourses.count > best.threeCourses.count
  return candidate.starterMain.count > best.starterMain.count
}

/**
 * Les lignes de remise des formules de l'ardoise, avec la combinaison la plus favorable au client.
 * Chaque formule prend un plat ; les plats les plus chers vont d'abord aux formules à trois plats,
 * puis entrée + plat, puis plat + dessert. Aucune formule sans gain.
 */
export function setMenuDiscounts(dishes: EligibleDish[]): BillLine[] {
  const starters = pricesOf(dishes, 'starter')
  const mains = pricesOf(dishes, 'main')
  const desserts = pricesOf(dishes, 'dessert')

  const none = { count: 0, gain: 0 }
  let best: Split = { threeCourses: none, starterMain: none, mainDessert: none }
  for (let a = 0; a <= Math.min(mains.length, starters.length, desserts.length); a++) {
    for (let b = 0; a + b <= Math.min(mains.length, starters.length); b++) {
      for (let c = 0; a + b + c <= mains.length && a + c <= desserts.length; c++) {
        const candidate: Split = {
          threeCourses: {
            count: a,
            gain: sum(starters, 0, a) + sum(mains, 0, a) + sum(desserts, 0, a) - a * THREE_COURSES.priceCents,
          },
          starterMain: {
            count: b,
            gain: sum(starters, a, a + b) + sum(mains, a, a + b) - b * STARTER_MAIN.priceCents,
          },
          mainDessert: {
            count: c,
            gain: sum(mains, a + b, a + b + c) + sum(desserts, a, a + c) - c * MAIN_DESSERT.priceCents,
          },
        }
        if (isBetter(candidate, best)) best = candidate
      }
    }
  }

  return [
    { menu: THREE_COURSES, part: best.threeCourses },
    { menu: STARTER_MAIN, part: best.starterMain },
    { menu: MAIN_DESSERT, part: best.mainDessert },
  ]
    .filter(({ part }) => part.count > 0)
    .map(({ menu, part }) => ({ label: menu.label, quantity: part.count, amount: -part.gain }))
}
