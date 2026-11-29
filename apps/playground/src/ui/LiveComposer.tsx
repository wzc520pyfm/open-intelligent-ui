import { Button, InputGroup, Popover, toast } from "@heroui/react"
import { ArrowUp, ChevronLeft, Download, Ellipsis, History, Plus, Share, Square, SquarePen, Upload, X } from "lucide-react"
import { useEffect, useRef, useState, type DragEvent, type RefObject } from "react"
import type { Copy } from "../i18n"
import { shotFromBlob, type Shot } from "../shot"
import type { Lane } from "../studio"
import { Segmented } from "./controls"

/** The Live composer: which lane the message is for, a screenshot, and the ways out of this browser. */
export function LiveComposer(props: {
  copy: Copy
  mode: "demos" | "live"
  width: "phone" | "chat" | "wide"
  lane: Lane
  onLane: (lane: Lane) => void
  draft: string
  onDraft: (value: string) => void
  draftRef: RefObject<HTMLTextAreaElement | null>
  shot: Shot | null
  onShot: (shot: Shot | null) => void
  streaming: boolean
  onSubmit: () => void
  onStop: () => void
  onShare: () => Promise<string>
  onExport: () => void
  onImport: (file: File) => Promise<string>
  onNew: () => void
  chats?: { id: string; title: string; current: boolean }[]
  onOpenChat?: (id: string) => void
  canExport: boolean
}) {
  const { copy } = props
  const fileRef = useRef<HTMLInputElement>(null)
  const importRef = useRef<HTMLInputElement>(null)
  const [menu, setMenu] = useState(false)
  const [history, setHistory] = useState(false)
  const historyTimer = useRef<number | null>(null)
  const historyOpened = useRef(0)
  const shotAttempt = useRef(0)
  const chats = props.chats ?? []

  useEffect(
    () => () => {
      if (historyTimer.current !== null) window.clearTimeout(historyTimer.current)
    },
    []
  )

  const holdHistory = (open: boolean) => {
    if (historyTimer.current !== null) window.clearTimeout(historyTimer.current)
    if (open) {
      historyOpened.current = Date.now()
      setHistory(true)
      return
    }
    historyTimer.current = window.setTimeout(() => setHistory(false), 160)
  }

  const dismissHistory = () => {
    if (historyTimer.current !== null) window.clearTimeout(historyTimer.current)
    setHistory(false)
  }
  const live = props.mode === "live"
  const canSend = Boolean(props.draft.trim() || (live && props.shot))

  const tell = (message: string) => {
    if (!message) return
    if (message.startsWith("http")) {
      toast(message, { timeout: 0 })
      return
    }
    if (message === copy.importFailed || message === copy.shareTooBig) toast.danger(message)
    else toast.success(message)
  }

  const attach = async (blob: Blob) => {
    const attempt = ++shotAttempt.current
    const result = await shotFromBlob(blob)
    if (attempt !== shotAttempt.current) return
    if (!result.ok) {
      toast.danger(result.reason === "type" ? copy.shotType : result.reason === "size" ? copy.shotSize : copy.shotRead)
      return
    }
    props.onShot(result.shot)
  }

  // A conversion still running must not put the picture back after the reader
  // has removed it, started a new chat, or sent the message.
  const cancelShot = () => {
    shotAttempt.current += 1
  }

  const send = () => {
    if (!canSend) return
    cancelShot()
    props.onSubmit()
  }

  const placeholder = live
    ? props.lane === "design"
      ? copy.askDesign
      : copy.askInterface
    : copy.replyAgent

  const onDrop = (event: DragEvent) => {
    if (!live) return
    const file = [...event.dataTransfer.files].find((item) => item.type.startsWith("image/"))
    if (!file) return
    event.preventDefault()
    void attach(file)
  }

  return (
    <form
      className="shrink-0 px-3 pb-3 sm:px-6"
      onSubmit={(event) => {
        event.preventDefault()
        send()
      }}
      onDragOver={(event) => {
        if (!live) return
        if (![...event.dataTransfer.items].some((item) => item.type.startsWith("image/"))) return
        event.preventDefault()
      }}
      onDrop={onDrop}
    >
      <div className="pg-column" data-width={props.width}>
        {live ? (
          <div className="pg-lane-row flex items-center gap-2">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              <Segmented
              label={copy.laneLabel}
              value={props.lane}
              onChange={props.onLane}
              options={[
                { id: "interface", label: copy.laneInterface },
                { id: "design", label: copy.laneDesign },
              ]}
            />
            {props.shot ? (
              <span
                data-pg="shot"
                className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-separator bg-background py-1 pr-1 pl-1"
              >
                <img src={props.shot.preview} alt="" className="size-6 rounded-full object-cover" />
                <span className="text-xs text-muted">{copy.screenshot}</span>
                <Button
                  isIconOnly
                  size="sm"
                  variant="ghost"
                  className="size-6 min-w-6"
                  aria-label={copy.removeShot}
                  onPress={() => {
                    cancelShot()
                    props.onShot(null)
                  }}
                >
                  <X className="size-3" aria-hidden="true" />
                </Button>
              </span>
            ) : null}
            </div>
            <Popover
              isOpen={menu}
              onOpenChange={(open) => {
                setMenu(open)
                if (!open) setHistory(false)
              }}
            >
              <Button
                isIconOnly
                size="sm"
                variant="ghost"
                className="size-8 min-w-8 rounded-full border border-separator"
                aria-label={copy.studioMenu}
                data-pg="studio-menu"
              >
                <Ellipsis className="size-4" aria-hidden="true" />
              </Button>
              <Popover.Content
                placement="top end"
                className="min-w-40"
                shouldCloseOnInteractOutside={(element) => element.closest("[data-pg='history-list']") === null}
              >
                <Popover.Dialog
                  className="flex flex-col gap-0.5 p-1"
                  onPointerMove={(event) => {
                    if (!history) return
                    const rows = event.currentTarget.querySelectorAll<HTMLElement>(
                      "[data-pg='share'], [data-pg='export'], [data-pg='import'], [data-pg='new-chat']"
                    )
                    for (const row of rows) {
                      const box = row.getBoundingClientRect()
                      if (
                        event.clientX >= box.left &&
                        event.clientX <= box.right &&
                        event.clientY >= box.top &&
                        event.clientY <= box.bottom
                      ) {
                        dismissHistory()
                        return
                      }
                    }
                  }}
                >
                  <Button
                    size="sm"
                    variant="ghost"
                    className="w-full justify-start rounded-2xl"
                    data-pg="share"
                    onPointerEnter={dismissHistory}
                    onPress={() => {
                      setMenu(false)
                      void props.onShare().then(tell)
                    }}
                  >
                    <Share className="size-3.5" aria-hidden="true" />
                    {copy.share}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="w-full justify-start rounded-2xl"
                    data-pg="export"
                    isDisabled={!props.canExport}
                    onPointerEnter={dismissHistory}
                    onPress={() => {
                      setMenu(false)
                      props.onExport()
                    }}
                  >
                    <Download className="size-3.5" aria-hidden="true" />
                    {copy.exportStudio}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="w-full justify-start rounded-2xl"
                    data-pg="import"
                    onPointerEnter={dismissHistory}
                    onPress={() => {
                      setMenu(false)
                      importRef.current?.click()
                    }}
                  >
                    <Upload className="size-3.5" aria-hidden="true" />
                    {copy.importStudio}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="w-full justify-start rounded-2xl"
                    data-pg="new-chat"
                    onPointerEnter={dismissHistory}
                    onPress={() => {
                      setMenu(false)
                      cancelShot()
                      props.onNew()
                    }}
                  >
                    <SquarePen className="size-3.5" aria-hidden="true" />
                    {copy.newChat}
                  </Button>
                  <Popover
                    isOpen={history}
                    onOpenChange={(open) => {
                      if (!open && Date.now() - historyOpened.current < 350) return
                      setHistory(open)
                    }}
                  >
                    <Button
                      size="sm"
                      variant="ghost"
                      className="w-full justify-start rounded-2xl"
                      data-pg="history"
                      onPointerEnter={() => holdHistory(true)}
                      onPointerLeave={() => holdHistory(false)}
                      onPress={() => setHistory(true)}
                    >
                      <History className="size-3.5" aria-hidden="true" />
                      {copy.history}
                      <ChevronLeft className="ml-auto size-3.5" aria-hidden="true" />
                    </Button>
                    <Popover.Content placement="left bottom" className="w-56" isNonModal>
                      <Popover.Dialog
                        className="max-h-64 overflow-y-auto p-1"
                        data-pg="history-list"
                        aria-label={copy.history}
                        onPointerEnter={() => holdHistory(true)}
                        onPointerLeave={() => holdHistory(false)}
                      >
                        {chats.length === 0 ? (
                          <p className="px-2 py-1.5 text-xs text-muted">{copy.historyEmpty}</p>
                        ) : (
                          chats.map((chat) => (
                            <Button
                              key={chat.id}
                              size="sm"
                              variant="ghost"
                              className={`w-full justify-start rounded-2xl ${chat.current ? "bg-default" : ""}`}
                              aria-current={chat.current ? "true" : undefined}
                              onPress={() => {
                                setHistory(false)
                                setMenu(false)
                                props.onOpenChat?.(chat.id)
                              }}
                            >
                              <span className="truncate">{chat.title || copy.historyUntitled}</span>
                            </Button>
                          ))
                        )}
                      </Popover.Dialog>
                    </Popover.Content>
                  </Popover>
                </Popover.Dialog>
              </Popover.Content>
            </Popover>
            <input
              ref={importRef}
              type="file"
              accept=".json,.md,.markdown,text/markdown,application/json"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ""
                if (!file) return
                void props.onImport(file).then(tell)
              }}
            />
          </div>
        ) : null}
        <InputGroup
          className={`pg-composer w-full items-end! rounded-3xl border border-separator py-2 pr-2 shadow-sm ${live ? "pl-1.5" : "pl-4"}`}
        >
          {live ? (
            <InputGroup.Prefix>
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  event.target.value = ""
                  if (file) void attach(file)
                }}
              />
              <button
                type="button"
                className="pg-attach"
                aria-label={copy.attachShot}
                disabled={props.streaming}
                onClick={() => fileRef.current?.click()}
              >
                <Plus className="size-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </InputGroup.Prefix>
          ) : null}
          <div className="relative min-h-8 min-w-0 flex-1 self-end">
            {props.draft ? null : (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 z-0 truncate text-base leading-8 text-field-placeholder sm:text-sm"
              >
                {placeholder}
              </span>
            )}
            <InputGroup.TextArea
              ref={props.draftRef}
              rows={1}
              className="relative z-10 block max-h-[calc(2rem*4)] min-h-8 w-full resize-none border-0 bg-transparent p-0 leading-8 shadow-none placeholder:text-transparent focus-visible:ring-0"
              value={props.draft}
              onChange={(event) => props.onDraft(event.target.value)}
              onPaste={(event) => {
                if (!live) return
                const item = [...event.clipboardData.items].find((entry) => entry.type.startsWith("image/"))
                const file = item?.getAsFile()
                if (!file) return
                event.preventDefault()
                void attach(file)
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault()
                  send()
                }
              }}
              placeholder={placeholder}
              aria-label={copy.message}
            />
          </div>
          <InputGroup.Suffix className="items-end! self-end gap-1 p-0!">
            {props.streaming && live ? (
              <Button
                isIconOnly
                size="sm"
                variant="secondary"
                className="size-8 min-w-8 rounded-full"
                aria-label={copy.stop}
                onPress={props.onStop}
              >
                <Square className="size-3" aria-hidden="true" />
              </Button>
            ) : (
              <Button
                isIconOnly
                size="sm"
                type="submit"
                className="size-8 min-w-8 rounded-full"
                aria-label={copy.send}
                isDisabled={!canSend}
              >
                <ArrowUp className="size-3.5" aria-hidden="true" />
              </Button>
            )}
          </InputGroup.Suffix>
        </InputGroup>
      </div>
    </form>
  )
}
