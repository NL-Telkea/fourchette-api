import type { DatabaseSync } from 'node:sqlite'
import { isRejection } from '../rejection.ts'
import type { Rejection } from '../rejection.ts'
import type { Bill, Category } from '../types.ts'
import { readOrder } from './orders.ts'
import { setMenuDiscounts } from './setMenu.ts'
import type { Course, EligibleDish } from './setMenu.ts'

/** `setMenu` : le plat entre dans la formule de l'ardoise (colonne `dishes.set_menu`). */
export type SlipLine = { dish: string; quantity: number; priceCents: number; category?: Category; setMenu?: boolean }

type SlipRow = { dish: string; quantity: number; price_cents: number; category: Category; set_menu: number }

const isCourse = (category: Category | undefined): category is Course =>
  category === 'starter' || category === 'main' || category === 'dessert'

/** Une unité par plat éligible : une ligne de quantité 2 compte pour deux plats. */
function eligibleDishes(lines: SlipLine[]): EligibleDish[] {
  return lines.flatMap((line) => {
    const course = line.category
    if (line.setMenu !== true || !isCourse(course)) return []
    return Array.from({ length: line.quantity }, () => ({ course, priceCents: line.priceCents }))
  })
}

export function computeSlip(lines: SlipLine[]): Bill {
  const slipLines = [
    ...lines.map((line) => ({
      label: line.dish,
      quantity: line.quantity,
      amount: line.quantity * line.priceCents,
    })),
    ...setMenuDiscounts(eligibleDishes(lines)),
  ]
  let total = 0
  for (const line of slipLines) total += line.amount
  return { lines: slipLines, total }
}

export function readBill(db: DatabaseSync, orderId: number): Bill | Rejection {
  const order = readOrder(db, orderId)
  if (isRejection(order)) return order
  const lines = db
    .prepare(
      `SELECT dishes.name AS dish, lines.quantity, dishes.price_cents, dishes.category, dishes.set_menu
       FROM lines JOIN dishes ON dishes.id = lines.dish_id
       WHERE lines.order_id = ? AND lines.dispatch IS NOT NULL AND lines.cancelled = 0
       ORDER BY lines.id`,
    )
    .all(orderId) as SlipRow[]
  return computeSlip(
    lines.map((line) => ({
      dish: line.dish,
      quantity: line.quantity,
      priceCents: line.price_cents,
      category: line.category,
      setMenu: line.set_menu === 1,
    })),
  )
}
