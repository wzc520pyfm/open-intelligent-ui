import { useCallback, useMemo, useRef, useState } from "react"
import type { ToolEvent } from "@open-intelligent-ui/core"
import { IntelligentUI, type IntelligentUIHandle } from "@open-intelligent-ui/react"
import "@open-intelligent-ui/react/styles.css"
import { type ChatMessage, type CheckedReply, checkReply, demoReply, liveReply } from "./chat"
import { createTicketTools } from "./tools"

type Turn =
  | { id: number; role: "user"; text: string }
  | { id: number; role: "assistant"; text: string; streaming: boolean; ok?: boolean; issues?: CheckedReply["issues"] }

let nextId = 1

export function App() {
  const [input, setInput] = useState("Give me a place to work the support queue.")
  const [turns, setTurns] = useState<Turn[]>(() => {
    const checked = demoReply()
    nextId = 3
    return [
      { id: 1, role: "user", text: "Give me a place to work the support queue." },
      {
        id: 2,
        role: "assistant",
        text: checked.text,
        streaming: false,
        ok: checked.ok,
        issues: checked.issues,
      },
    ]
  })
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState("Demo workbench needs no API key. Live needs VITE_OPENAI_API_KEY.")
  const [failReads, setFailReads] = useState(false)
  const [failWrites, setFailWrites] = useState(false)
  const failReadsRef = useRef(failReads)
  const failWritesRef = useRef(failWrites)
  failReadsRef.current = failReads
  failWritesRef.current = failWrites
  const surface = useRef<IntelligentUIHandle>(null)

  const tools = useMemo(
    () =>
      createTicketTools({
        failReads: () => failReadsRef.current,
        failWrites: () => failWritesRef.current,
      }),
    []
  )

  const patchAssistant = useCallback((id: number, patch: Partial<Extract<Turn, { role: "assistant" }>>) => {
    setTurns((prev) => prev.map((turn) => (turn.id === id && turn.role === "assistant" ? { ...turn, ...patch } : turn)))
  }, [])

  const runDemo = () => {
    const user: Turn = { id: nextId++, role: "user", text: input.trim() || "Show the support workbench." }
    const checked = demoReply()
    const assistant: Turn = {
      id: nextId++,
      role: "assistant",
      text: checked.text,
      streaming: false,
      ok: checked.ok,
      issues: checked.issues,
    }
    setTurns([user, assistant])
    setStatus(checked.ok ? "Demo workbench checked clean." : `Demo reply has ${checked.issues.length} issue(s).`)
  }

  const runLive = async () => {
    const question = input.trim()
    if (!question || busy) return
    setBusy(true)
    const user: Turn = { id: nextId++, role: "user", text: question }
    const assistantId = nextId++
    setTurns((prev) => [...prev, user, { id: assistantId, role: "assistant", text: "", streaming: true }])
    setStatus("Calling the model…")
    setInput("")

    const history: ChatMessage[] = []
    for (const turn of [...turns, user]) {
      if (turn.role === "user") history.push({ role: "user", content: turn.text })
      if (turn.role === "assistant" && turn.text) history.push({ role: "assistant", content: turn.text })
    }

    try {
      const checked = await liveReply(history, (text) => {
        patchAssistant(assistantId, { text: checkReply(text).text, streaming: true })
      })
      patchAssistant(assistantId, {
        text: checked.text,
        streaming: false,
        ok: checked.ok,
        issues: checked.issues,
      })
      setStatus(
        checked.ok
          ? "Live reply checked clean."
          : `Live reply still has ${checked.issues.filter((i) => i.severity === "error").length} error(s) after repair.`
      )
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      patchAssistant(assistantId, { text: "", streaming: false, ok: false })
      setStatus(message)
    } finally {
      setBusy(false)
    }
  }

  const onTool = (event: ToolEvent) => {
    if (event.status === "error") {
      setStatus(`${event.kind === "read" ? "Read" : "Write"} failed: ${event.error}`)
    } else if (event.status === "done" && event.kind === "write") {
      setStatus(`Wrote through ${event.tool}.`)
    } else if (event.status === "done" && event.kind === "read") {
      setStatus("Queue loaded.")
    }
  }

  return (
    <div className="app">
      <header>
        <h1>Open Intelligent UI workbench</h1>
        <p>
          Register host tools, describe them in the prompt, pass the same names to <code>checkMarkup</code>, and
          give the functions to <code>&lt;IntelligentUI tools&gt;</code>. The surface reads with{" "}
          <code>&lt;query&gt;</code> and writes with <code>call()</code>.
        </p>
      </header>

      <div className="composer">
        <textarea
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="Ask for an interface…"
          disabled={busy}
        />
        <div className="actions">
          <button type="button" onClick={runDemo} disabled={busy}>
            Demo reply
          </button>
          <button type="button" className="secondary" onClick={runLive} disabled={busy}>
            Live
          </button>
        </div>
      </div>

      <div className="fails">
        <label>
          <input
            type="checkbox"
            checked={failReads}
            onChange={(event) => {
              setFailReads(event.target.checked)
              queueMicrotask(() => surface.current?.refetch())
            }}
          />
          Fail reads
        </label>
        <label>
          <input type="checkbox" checked={failWrites} onChange={(event) => setFailWrites(event.target.checked)} />
          Fail writes
        </label>
      </div>

      <p className="status">{status}</p>

      {turns.map((turn) => (
        <div className="turn" key={turn.id}>
          <div className="role">{turn.role}</div>
          {turn.role === "user" ? (
            <div>{turn.text}</div>
          ) : (
            <>
              <IntelligentUI
                ref={turn.id === turns.filter((item) => item.role === "assistant").at(-1)?.id ? surface : undefined}
                source={turn.text}
                streaming={turn.streaming}
                tools={tools}
                onTool={onTool}
                onAction={(action) => {
                  if (action.type === "send") {
                    setInput(action.text)
                    setStatus(`send(): ${action.text}`)
                  }
                  return undefined
                }}
                onWarning={(message) => console.warn(message)}
              />
              {turn.ok === false && turn.issues && turn.issues.length > 0 ? (
                <pre className="issues">{turn.issues.map((issue) => `${issue.severity}: ${issue.message}`).join("\n")}</pre>
              ) : null}
            </>
          )}
        </div>
      ))}
    </div>
  )
}
