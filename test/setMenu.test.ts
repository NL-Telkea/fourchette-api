import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setMenuDiscounts } from '../src/domain/setMenu.ts'
import type { EligibleDish } from '../src/domain/setMenu.ts'

const S = (priceCents: number): EligibleDish => ({ course: 'starter', priceCents })
const M = (priceCents: number): EligibleDish => ({ course: 'main', priceCents })
const D = (priceCents: number): EligibleDish => ({ course: 'dessert', priceCents })

const SMD = 'Formule entrée + plat + dessert'
const SM = 'Formule entrée + plat'
const MD = 'Formule plat + dessert'

test('no dish, no set menu', () => {
  assert.deepEqual(setMenuDiscounts([]), [])
})

test('table 5: salad, blanquette, fondant make one three-course set menu', () => {
  assert.deepEqual(setMenuDiscounts([S(750), S(850), M(1600), D(850)]), [{ label: SMD, quantity: 1, amount: -900 }])
})

test('table 2: two main + dessert set menus', () => {
  assert.deepEqual(setMenuDiscounts([M(1550), M(1700), D(800), D(800)]), [{ label: MD, quantity: 2, amount: -1050 }])
})

test('table 6: on a tie, the three-course set menu wins', () => {
  assert.deepEqual(setMenuDiscounts([S(500), M(1600), M(1100), D(800), D(750)]), [
    { label: SMD, quantity: 1, amount: -500 },
  ])
})

test('table 1: soup, croque, tatin', () => {
  assert.deepEqual(setMenuDiscounts([S(750), S(750), M(1100), D(800)]), [{ label: SMD, quantity: 1, amount: -250 }])
})

test('no set menu without a gain', () => {
  assert.deepEqual(setMenuDiscounts([M(1100), D(800)]), [])
})

test('no main, no set menu', () => {
  assert.deepEqual(setMenuDiscounts([S(850), D(850)]), [])
})

test('starter + main', () => {
  assert.deepEqual(setMenuDiscounts([S(850), M(1600)]), [{ label: SM, quantity: 1, amount: -550 }])
})

test('two kinds of set menu, in label order', () => {
  assert.deepEqual(setMenuDiscounts([S(850), M(1600), M(1700), D(850)]), [
    { label: SM, quantity: 1, amount: -650 },
    { label: MD, quantity: 1, amount: -550 },
  ])
})

test('a huge order is computed at once (297 dishes per course)', () => {
  const dishes = Array.from({ length: 297 }, () => [S(850), M(1600), D(850)]).flat()
  const start = performance.now()
  const lines = setMenuDiscounts(dishes)
  assert.ok(performance.now() - start < 1000,`calcul trop lent : ${Math.round(performance.now() - start)} ms`)
  assert.deepEqual(lines, [{ label: SMD, quantity: 297, amount: -297 * 900 }])
})

test('a table of four: one line, quantity 4', () => {
  const dishes = [1, 2, 3, 4].flatMap(() => [S(850), M(1600), D(850)])
  assert.deepEqual(setMenuDiscounts(dishes), [{ label: SMD, quantity: 4, amount: -3600 }])
})
