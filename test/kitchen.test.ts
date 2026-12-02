import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Hono } from 'hono'
import type { Ticket } from '../contract/ticket.ts'
import type { Order } from '../src/types.ts'
import { emptyApp, serviceApp, call } from '../test-utils/app.ts'

type ErrorBody = { error: string }

const TICKETS = '/api/kitchen/tickets'

function advance(app: Hono, id: number | string) {
  return call<Ticket | ErrorBody>(app, 'POST', `${TICKETS}/${id}/advance`)
}

async function sendOrder(app: Hono, table: number, lines: [dishId: number, quantity: number, note?: string][]): Promise<number> {
  const order = (await call<Order>(app, 'POST', '/api/orders', { table })).body
  for (const [dishId, quantity, note] of lines) {
    await call(app, 'POST', `/api/orders/${order.id}/lines`, { dishId, quantity, note })
  }
  await call(app, 'POST', `/api/orders/${order.id}/send`)
  return order.id
}

test('the service: 11 tickets to do, dispatch no. 5 (drinks only) has none', async () => {
  const { status, body } = await call<Ticket[]>(serviceApp(), 'GET', TICKETS)
  assert.equal(status, 200)
  assert.deepEqual(body.map((ticket) => ticket.number), [1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 12])
  assert.ok(body.every((ticket) => ticket.status === 'todo' && ticket.id === ticket.number))
})

test('ticket no. 1 keeps the dishes, not the two glasses of red', async () => {
  const { body } = await call<Ticket[]>(serviceApp(), 'GET', TICKETS)
  const first = body[0]
  assert.equal(first?.table, 6)
  assert.deepEqual(first?.lines.map(({ dish, quantity, note }) => ({ dish, quantity, note })), [
    { dish: 'Œuf mayonnaise « valeur sûre »', quantity: 1, note: null },
    { dish: 'Foie gras « premium »', quantity: 1, note: null },
  ])
})

test('ticket no. 6 carries the note « sans oignon »', async () => {
  const { body } = await call<Ticket[]>(serviceApp(), 'GET', TICKETS)
  const sixth = body.find((ticket) => ticket.number === 6)
  assert.equal(sixth?.table, 1)
  assert.deepEqual(sixth?.lines.map(({ dish, note }) => [dish, note]), [
    ['Entrecôte-frites « hors budget »', 'sans oignon'],
    ['Croque-monsieur « MVP »', null],
  ])
})

test('a new dispatch from the till arrives to do, with its table and lines', async () => {
  const app = emptyApp()
  await sendOrder(app, 3, [[7, 1], [10, 2, 'sans crème']])
  const { body } = await call<Ticket[]>(app, 'GET', TICKETS)
  assert.equal(body.length, 1)
  const ticket = body[0]
  assert.deepEqual({ id: ticket?.id, number: ticket?.number, table: ticket?.table, status: ticket?.status }, {
    id: 1,
    number: 1,
    table: 3,
    status: 'todo',
  })
  assert.deepEqual(ticket?.lines.map(({ dish, quantity, note }) => ({ dish, quantity, note })), [
    { dish: 'Blanquette de veau « legacy »', quantity: 1, note: null },
    { dish: 'Tarte Tatin « best-seller »', quantity: 2, note: 'sans crème' },
  ])
  assert.ok(ticket?.lines.every((line) => Number.isInteger(line.id)))
})

test('drinks stay off the kitchen screen', async () => {
  const app = emptyApp()
  await sendOrder(app, 1, [[14, 2], [16, 1]])
  await sendOrder(app, 2, [[5, 1], [13, 1]])
  const { body } = await call<Ticket[]>(app, 'GET', TICKETS)
  assert.deepEqual(body.map((ticket) => [ticket.number, ticket.lines.map((line) => line.dish)]), [
    [2, ['Entrecôte-frites « hors budget »']],
  ])
})

test('a line cancelled after dispatch leaves the ticket; a fully cancelled ticket disappears', async () => {
  const app = emptyApp()
  const id = await sendOrder(app, 1, [[5, 1], [7, 1]])
  await call(app, 'DELETE', `/api/orders/${id}/lines/1`)
  const partial = (await call<Ticket[]>(app, 'GET', TICKETS)).body
  assert.deepEqual(partial[0]?.lines.map((line) => line.dish), ['Blanquette de veau « legacy »'])
  await call(app, 'DELETE', `/api/orders/${id}/lines/2`)
  assert.deepEqual((await call<Ticket[]>(app, 'GET', TICKETS)).body, [])
  const response = await advance(app, 1)
  assert.equal(response.status, 404)
  assert.deepEqual(response.body, { error: 'Ticket inconnu' })
})

test('advance: to do, in progress, ready, then 409 without change', async () => {
  const app = emptyApp()
  await sendOrder(app, 4, [[9, 1]])
  const first = await advance(app, 1)
  assert.equal(first.status, 200)
  assert.equal((first.body as Ticket).status, 'in-progress')
  const second = await advance(app, 1)
  assert.equal(second.status, 200)
  assert.equal((second.body as Ticket).status, 'ready')
  assert.equal((await call<Ticket[]>(app, 'GET', TICKETS)).body[0]?.status, 'ready')
  const third = await advance(app, 1)
  assert.equal(third.status, 409)
  assert.deepEqual(third.body, { error: 'Ticket déjà prêt' })
  assert.equal((await call<Ticket[]>(app, 'GET', TICKETS)).body[0]?.status, 'ready')
})

test('advancing one ticket leaves the others alone', async () => {
  const app = serviceApp()
  await advance(app, 3)
  const { body } = await call<Ticket[]>(app, 'GET', TICKETS)
  assert.deepEqual(body.filter((ticket) => ticket.status !== 'todo').map((ticket) => [ticket.number, ticket.status]), [
    [3, 'in-progress'],
  ])
})

test('advance an unknown, drinks-only or non-numeric ticket: 404', async () => {
  const app = serviceApp()
  for (const id of [99, 5, 'abc', 0]) {
    const response = await advance(app, id)
    assert.equal(response.status, 404, `ticket ${id}`)
    assert.deepEqual(response.body, { error: 'Ticket inconnu' }, `ticket ${id}`)
  }
})

test('tickets stay in number order beyond 10 dispatches', async () => {
  const app = emptyApp()
  const order = (await call<Order>(app, 'POST', '/api/orders', { table: 1 })).body
  for (let i = 0; i < 11; i++) {
    await call(app, 'POST', `/api/orders/${order.id}/lines`, { dishId: 5, quantity: 1 })
    await call(app, 'POST', `/api/orders/${order.id}/send`)
  }
  const { body } = await call<Ticket[]>(app, 'GET', TICKETS)
  assert.deepEqual(body.map((ticket) => ticket.number), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
})
