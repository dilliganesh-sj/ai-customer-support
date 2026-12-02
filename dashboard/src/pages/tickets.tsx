import { useEffect, useRef, useState } from "react"
import { StatusBadge } from "@/components/ui/status-badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { api } from "@/lib/api"
import { formatDate, type Message, type Ticket } from "@/lib/types"

type TicketsPageProps = {
  /** Preselected ticket id (e.g. from the global search). Re-focuses when it changes. */
  selectedTicketId?: number | null
}

export function TicketsPage({ selectedTicketId }: TicketsPageProps = {}) {
  const [tickets, setTickets] = useState<Ticket[]>([])
  const [selected, setSelected] = useState<Ticket | null>(null)
  const [messages, setMessages] = useState<Message[]>([])

  useEffect(() => {
    api<Ticket[]>("/tickets").then(setTickets)
  }, [])

  async function open(ticket: Ticket) {
    setSelected(ticket)
    setMessages(await api<Message[]>(`/tickets/${ticket.id}/messages`))
  }

  // When the global search picks a ticket, select it as soon as the list loads.
  const openRef = useRef(open)
  openRef.current = open
  useEffect(() => {
    if (selectedTicketId == null) return
    const ticket = tickets.find((t) => t.id === selectedTicketId)
    if (ticket) openRef.current(ticket)
  }, [selectedTicketId, tickets])

  return (
    <div className="grid h-[calc(100vh-100px)] gap-6 lg:grid-cols-3">
      <Card className="col-span-1 overflow-y-auto">
        <CardHeader>
          <CardTitle>Tickets</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Subject</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {tickets.map((ticket) => (
                <TableRow
                  key={ticket.id}
                  onClick={() => open(ticket)}
                  data-state={ticket.id === selected?.id ? "selected" : undefined}
                  className="cursor-pointer hover:bg-muted/50"
                >
                  <TableCell className="max-w-[150px] truncate font-medium">
                    {ticket.subject}
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={ticket.status} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card className="col-span-2 overflow-y-auto">
        <CardHeader>
          <CardTitle>
            {selected ? selected.subject : "Select a ticket"}
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {selected ? (
            <>
              {selected.proposed_action && (
                <div className="rounded-md bg-muted p-4 text-sm">
                  <strong className="block mb-1">AI Proposed Action:</strong>
                  {selected.proposed_action}
                  <div className="mt-2 flex gap-2">
                    <Button size="sm">Approve</Button>
                    <Button size="sm" variant="outline">Reject</Button>
                  </div>
                </div>
              )}
              <div className="space-y-4">
                {messages.map((message) => (
                  <div
                    key={message.id}
                    className={`flex flex-col ${
                      message.direction === "out" ? "items-end" : "items-start"
                    }`}
                  >
                    <div
                      className={`max-w-[80%] rounded-lg p-3 text-sm ${
                        message.direction === "out"
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted"
                      }`}
                    >
                      <p className="mb-1 text-xs opacity-70">
                        {message.from_address} • {formatDate(message.created_at)}
                      </p>
                      <p className="whitespace-pre-wrap">{message.body}</p>
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p className="text-center text-muted-foreground pt-10">
              Select a ticket from the list to view the conversation and take action.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
