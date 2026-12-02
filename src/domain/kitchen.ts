import type { DatabaseSync } from 'node:sqlite'
import type { Ticket, TicketStatus } from '../../contract/ticket.ts'
import { isRejection, reject } from '../rejection.ts'
import type { Rejection } from '../rejection.ts'

type TicketRow = {
  number: number
  table_number: number
  status: TicketStatus
  line_id: number
  dish: string
  quantity: number
  note: string | null
}

const NEXT: Record<TicketStatus, TicketStatus | null> = {
  todo: 'in-progress',
  'in-progress': 'ready',
  ready: null,
}

// Un bon cuisine = un envoi, réduit à ses lignes de cuisine non annulées.
// Les boissons (poste bar) n'y figurent pas ; un envoi sans ligne cuisine ne donne pas de bon.
const TICKET_ROWS = `
  SELECT dispatches.number, orders.table_number, dispatches.status,
         lines.id AS line_id, dishes.name AS dish, lines.quantity, lines.note
  FROM dispatches
  JOIN orders ON orders.id = dispatches.order_id
  JOIN lines ON lines.dispatch = dispatches.number AND lines.cancelled = 0
  JOIN dishes ON dishes.id = lines.dish_id
  JOIN categories ON categories.name = dishes.category AND categories.station = 'kitchen'`

function toTickets(rows: TicketRow[]): Ticket[] {
  const tickets: Ticket[] = []
  for (const row of rows) {
    let ticket = tickets.at(-1)
    if (ticket?.number !== row.number) {
      ticket = { id: row.number, number: row.number, table: row.table_number, status: row.status, lines: [] }
      tickets.push(ticket)
    }
    ticket.lines.push({ id: row.line_id, dish: row.dish, quantity: row.quantity, note: row.note })
  }
  return tickets
}

export function listTickets(db: DatabaseSync): Ticket[] {
  const rows = db.prepare(`${TICKET_ROWS} ORDER BY dispatches.number, lines.id`).all() as TicketRow[]
  return toTickets(rows)
}

function readTicket(db: DatabaseSync, id: number): Ticket | Rejection {
  const rows = db.prepare(`${TICKET_ROWS} WHERE dispatches.number = ? ORDER BY lines.id`).all(id) as TicketRow[]
  return toTickets(rows)[0] ?? reject(404, 'Ticket inconnu')
}

export function advanceTicket(db: DatabaseSync, id: number): Ticket | Rejection {
  const ticket = readTicket(db, id)
  if (isRejection(ticket)) return ticket
  const next = NEXT[ticket.status]
  if (next === null) return reject(409, 'Ticket déjà prêt')
  db.prepare('UPDATE dispatches SET status = ? WHERE number = ?').run(next, id)
  return readTicket(db, id)
}
