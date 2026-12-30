import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { describe, expect, test } from "vitest"
import { checkMarkup } from "@open-intelligent-ui/core/check"
import { IntelligentUI, preloadUiSdk } from "@open-intelligent-ui/react"
import { createTicketTools } from "../src/tools"

const template = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../../packages/create-open-intelligent-ui/templates/workbench/src"
)
const markup = readFileSync(join(template, "workbench.iui"), "utf8")
const toolNames = ["listTickets", "ticketStats", "createTicket", "updateTicket"]

function text(container: HTMLElement): string {
  const root = container.querySelector(".iui-root")?.cloneNode(true) as HTMLElement
  for (const hidden of root.querySelectorAll("style, .iui-toasts")) hidden.remove()
  return (root.textContent ?? "").replace(/\s+/g, " ").trim()
}

function toolsWith(options: { failReads?: () => boolean; failWrites?: () => boolean } = {}) {
  const tools = createTicketTools(0)
  return {
    listTickets: (input: unknown) => {
      if (options.failReads?.()) throw new Error("Could not load tickets")
      return tools.listTickets(input)
    },
    ticketStats: () => {
      if (options.failReads?.()) throw new Error("Could not load tickets")
      return tools.ticketStats()
    },
    createTicket: (input: unknown) => {
      if (options.failWrites?.()) throw new Error("Could not save the ticket")
      return tools.createTicket(input)
    },
    updateTicket: (input: unknown) => {
      if (options.failWrites?.()) throw new Error("Could not save the ticket")
      return tools.updateTicket(input)
    },
  }
}

async function mount(tools: ReturnType<typeof toolsWith>) {
  const warnings: string[] = []
  await act(async () => {
    await preloadUiSdk()
  })
  const view = render(
    <IntelligentUI source={markup} tools={tools} onWarning={(message) => warnings.push(message)} />
  )
  await waitFor(() => expect(view.container.querySelector(".iui-skeleton")).toBeNull())
  return { ...view, warnings }
}

describe("workbench template path", () => {
  test("the demo markup checks out against the registered tools", () => {
    expect(checkMarkup(markup, { tools: toolNames }).issues).toEqual([])
  })

  test("filters, edits and writes through the host tools", async () => {
    const view = await mount(toolsWith())
    await waitFor(() => expect(text(view.container)).toContain("4 open · 2 urgent"))
    expect(view.container.querySelectorAll(".iui-table tbody tr")).toHaveLength(4)

    fireEvent.click(screen.getByRole("radio", { name: "Pending" }))
    await waitFor(() => expect(view.container.querySelectorAll(".iui-table tbody tr")).toHaveLength(2))
    expect(text(view.container)).toContain("Webhook retries arrive out of order")

    fireEvent.click(screen.getByRole("radio", { name: "Open" }))
    await waitFor(() => expect(view.container.querySelectorAll(".iui-table tbody tr")).toHaveLength(4))

    fireEvent.input(screen.getByLabelText("Search tickets"), { target: { value: "SSO" } })
    await waitFor(() => expect(view.container.querySelectorAll(".iui-table tbody tr")).toHaveLength(1))

    fireEvent.click(screen.getByText("SSO login loops back to the sign-in page"))
    await waitFor(() => expect(screen.getByRole("button", { name: /Solve/ })).not.toBeNull())
    fireEvent.click(screen.getByRole("button", { name: /Solve/ }))
    await waitFor(() => expect(text(view.container)).not.toContain("SSO login loops back to the sign-in page"))
    expect(view.warnings).toEqual([])
  })

  test("a failed read shows the error on the surface", async () => {
    let fail = false
    const view = await mount(toolsWith({ failReads: () => fail }))
    await waitFor(() => expect(text(view.container)).toContain("4 open · 2 urgent"))

    fail = true
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }))
    await waitFor(() => expect(text(view.container)).toContain("Could not load tickets"))
    expect(text(view.container)).toContain("Showing the last tickets that loaded.")
    expect(view.container.querySelectorAll(".iui-table tbody tr").length).toBeGreaterThan(0)
  })

  test("a failed write shows the error and leaves the ticket unchanged", async () => {
    let fail = false
    const view = await mount(toolsWith({ failWrites: () => fail }))
    await waitFor(() => expect(view.container.querySelectorAll(".iui-table tbody tr")).toHaveLength(4))

    fireEvent.click(screen.getByText("SSO login loops back to the sign-in page"))
    await waitFor(() => expect(screen.getByRole("button", { name: /Solve/ })).not.toBeNull())

    fail = true
    fireEvent.click(screen.getByRole("button", { name: /Solve/ }))
    await waitFor(() =>
      expect(view.container.querySelector(".iui-toast")?.textContent).toBe("Could not save the ticket")
    )
    expect(screen.getByRole("button", { name: /Solve/ })).not.toBeNull()
    expect(view.container.querySelectorAll(".iui-table tbody tr")).toHaveLength(4)
  })

  test("a failed first read shows the error in place of the table", async () => {
    const view = await mount(toolsWith({ failReads: () => true }))
    await waitFor(() => expect(text(view.container)).toContain("Could not load tickets"))
    expect(view.container.querySelector(".iui-table")).toBeNull()
  })
})
