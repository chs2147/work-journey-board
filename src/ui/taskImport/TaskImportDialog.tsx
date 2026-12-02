// 업무 가져오기 창(improve-v28-spec 4-6, 시안 A 2단): 왼쪽 글(붙여넣기·내 템플릿) ↔ 오른쪽 미리보기(읽기만).
// 키보드만으로 끝까지 — Ctrl+Enter = [업무 추가], Esc = 닫기.
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  blankTaskTemplate,
  draftFromRaw,
  formatTaskTemplate,
  parseTaskTemplate,
  taskTemplatePrompt,
  TASK_TEMPLATES_MAX,
  type TaskTemplate,
} from "../../domain/taskTemplate";
import { shortDateLabel } from "../../domain/week";
import { uuidv7 } from "../../data/ids";
import { STR } from "../../shared/strings";
import { reportError, toast, useBoard } from "../board/boardStore";
import { isComposingKey } from "../board/helpers";
import { useAppStore } from "../common/appStore";
import { closeTaskImport, runTaskImport, sameJournal, useTaskImport } from "./taskImportStore";
import styles from "./TaskImportDialog.module.css";

const T = STR.taskImport;
const FILE_MAX = 1024 * 1024;

export function TaskImportDialog() {
  const repo = useTaskImport((s) => s.repo);
  const today = useBoard((s) => s.today);
  const [text, setText] = useState("");
  const [tab, setTab] = useState<"paste" | "mine">("paste");
  const [mode, setMode] = useState<"new" | "existing">("existing");
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState<string[]>([]);
  const [mine, setMine] = useState<TaskTemplate[]>([]);
  const [mineName, setMineName] = useState("");
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const returnFocus = useRef(document.activeElement as HTMLElement | null);

  useEffect(() => {
    const back = returnFocus.current;
    areaRef.current?.focus();
    return () => {
      if (back?.isConnected) back.focus();
    };
  }, []);
  useEffect(() => {
    if (!repo) return;
    let live = true;
    void Promise.all([repo.listCategories(), repo.getSettings()])
      .then(([{ categories, periods }, s]) => {
        if (!live) return;
        setActive(
          categories
            .filter((c) => periods.some((p) => p.categoryId === c.id && p.endDate === null))
            .map((c) => c.name.toLocaleLowerCase()),
        );
        setMine(s.ui.taskTemplates);
      })
      .catch(reportError);
    return () => {
      live = false;
    };
  }, [repo]);

  const result = useMemo(() => parseTaskTemplate(text, today), [text, today]);
  const plan = result.plan;
  const exists = !!plan && active.includes(plan.name.toLocaleLowerCase());
  const effMode = exists ? mode : "new";
  const canAdd = !busy && result.kind === "template" && !!plan && !result.problem;

  const copy = async (value: string, done: string) => {
    try {
      await useAppStore.getState().platform?.writeClipboard(value);
      toast(done);
    } catch (e) {
      reportError(e);
    }
  };
  /** .md·.txt 파일 읽기(웹 표준 파일 선택·끌어 놓기 — 읽기만, 새 Rust 명령 없음) */
  const readFile = async (file: File | undefined) => {
    if (!file) return;
    if (!/\.(md|markdown|txt)$/i.test(file.name)) return toast(T.fileType);
    if (file.size > FILE_MAX) return toast(T.fileTooBig);
    try {
      setText(await file.text());
      setTab("paste");
      requestAnimationFrame(() => areaRef.current?.focus());
    } catch (e) {
      reportError(e);
    }
  };
  const draft = () => {
    if (!text.trim()) {
      setText(blankTaskTemplate(today));
      return;
    }
    if (result.kind === "raw") setText(formatTaskTemplate(draftFromRaw(text, today)));
    areaRef.current?.focus();
  };
  const add = async () => {
    if (!canAdd || !plan) return;
    setBusy(true);
    const r = await runTaskImport(plan, effMode);
    setBusy(false);
    if (r) closeTaskImport();
  };
  const saveMine = async (list: TaskTemplate[]) => {
    if (!sameJournal(repo)) return toast(T.journalChanged);
    const s = await repo.updateSettings({ ui: { taskTemplates: list } });
    setMine(s.ui.taskTemplates);
  };
  const addMine = () => {
    const name = mineName.trim();
    if (!name || !text.trim()) return;
    if (mine.length >= TASK_TEMPLATES_MAX) return toast(T.mineFull);
    void saveMine([...mine, { id: uuidv7(), name, body: text }])
      .then(() => {
        toast(T.mineSaved(name));
        setMineName("");
      })
      .catch(reportError);
  };

  return createPortal(
    <div
      className={styles.backdrop}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (isComposingKey(e)) return;
        if (e.key === "Escape" && !busy) {
          e.preventDefault();
          closeTaskImport();
        } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          void add();
        } else if (e.key === "Tab") {
          const els = [
            ...dialogRef.current!.querySelectorAll<HTMLElement>(
              "button:not(:disabled), input:not(:disabled), textarea:not(:disabled)",
            ),
          ];
          if (e.shiftKey && document.activeElement === els[0]) {
            e.preventDefault();
            els.at(-1)?.focus();
          } else if (!e.shiftKey && document.activeElement === els.at(-1)) {
            e.preventDefault();
            els[0]?.focus();
          }
        }
      }}
    >
      <div
        ref={dialogRef}
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="task-import-title"
        data-testid="task-import"
      >
        <header className={styles.head}>
          <h2 id="task-import-title">{T.title}</h2>
          <button
            type="button"
            className={styles.x}
            aria-label={T.close}
            disabled={busy}
            onClick={closeTaskImport}
          >
            ×
          </button>
        </header>
        <div className={styles.body}>
          <section className={styles.left}>
            <div className={styles.tabs} role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={tab === "paste"}
                data-testid="task-import-tab-paste"
                onClick={() => setTab("paste")}
              >
                {T.tabPaste}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "mine"}
                data-testid="task-import-tab-mine"
                onClick={() => setTab("mine")}
              >
                {T.tabMine(mine.length)}
              </button>
            </div>
            {tab === "paste" ? (
              <>
                <textarea
                  ref={areaRef}
                  className={styles.area}
                  aria-label={T.textLabel}
                  placeholder={T.placeholder}
                  spellCheck={false}
                  value={text}
                  disabled={busy}
                  data-testid="task-import-text"
                  onChange={(e) => setText(e.target.value)}
                  onDragOver={(e) => {
                    if (e.dataTransfer.types.includes("Files")) {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = "copy";
                    }
                  }}
                  onDrop={(e) => {
                    if (!e.dataTransfer.files.length) return;
                    e.preventDefault();
                    void readFile(e.dataTransfer.files[0]);
                  }}
                />
                <input
                  ref={fileRef}
                  type="file"
                  accept=".md,.markdown,.txt,text/markdown,text/plain"
                  hidden
                  data-testid="task-import-file"
                  onChange={(e) => {
                    void readFile(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
                <div className={styles.row}>
                  <button
                    type="button"
                    data-testid="task-import-open-file"
                    onClick={() => fileRef.current?.click()}
                  >
                    {T.openFile}
                  </button>
                  <button
                    type="button"
                    data-testid="task-import-copy-template"
                    onClick={() => void copy(blankTaskTemplate(today), T.copied)}
                  >
                    {T.copyTemplate}
                  </button>
                  <button
                    type="button"
                    data-testid="task-import-copy-prompt"
                    onClick={() => void copy(taskTemplatePrompt(today), T.promptCopied)}
                  >
                    {T.copyPrompt}
                  </button>
                  <button
                    type="button"
                    data-testid="task-import-draft"
                    disabled={busy || result.kind === "template"}
                    onClick={draft}
                  >
                    {T.draft}
                  </button>
                </div>
              </>
            ) : (
              <div className={styles.mine} data-testid="task-import-mine">
                {!mine.length && <p className={styles.muted}>{T.mineEmpty}</p>}
                <ul>
                  {mine.map((m) => (
                    <li key={m.id}>
                      <span>{m.name}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setText(m.body);
                          setTab("paste");
                          requestAnimationFrame(() => areaRef.current?.focus());
                        }}
                      >
                        {T.mineUse}
                      </button>
                      <button
                        type="button"
                        aria-label={T.mineDelete(m.name)}
                        onClick={() => void saveMine(mine.filter((x) => x.id !== m.id)).catch(reportError)}
                      >
                        🗑
                      </button>
                    </li>
                  ))}
                </ul>
                <div className={styles.row}>
                  <input
                    aria-label={T.mineName}
                    placeholder={T.mineName}
                    maxLength={30}
                    value={mineName}
                    data-testid="task-import-mine-name"
                    onChange={(e) => setMineName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !isComposingKey(e)) {
                        e.preventDefault();
                        addMine();
                      }
                    }}
                  />
                  <button
                    type="button"
                    data-testid="task-import-mine-save"
                    disabled={!mineName.trim() || !text.trim()}
                    title={T.saveMine}
                    onClick={addMine}
                  >
                    {T.mineSave}
                  </button>
                </div>
              </div>
            )}
          </section>
          <section className={styles.right} aria-label={T.preview} data-testid="task-import-preview">
            <p className={styles.label}>{T.preview}</p>
            {result.kind === "empty" && <p className={styles.muted}>{T.previewEmpty}</p>}
            {result.kind === "raw" && <p className={styles.muted}>{T.previewRaw}</p>}
            {plan && (
              <>
                <div className={styles.band}>
                  <b data-testid="task-import-name">{plan.name || "—"}</b>
                  {exists ? (
                    <span className={styles.seg} role="radiogroup" aria-label={T.title}>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={effMode === "new"}
                        data-testid="task-import-mode-new"
                        onClick={() => setMode("new")}
                      >
                        {T.newTask}
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={effMode === "existing"}
                        data-testid="task-import-mode-existing"
                        onClick={() => setMode("existing")}
                      >
                        {T.addTo}
                      </button>
                    </span>
                  ) : (
                    <span className={styles.pill}>{T.newTask}</span>
                  )}
                </div>
                <dl className={styles.kv}>
                  <dt>{T.startDate}</dt>
                  <dd>{plan.startDate}</dd>
                  {plan.tags.length > 0 && (
                    <>
                      <dt>{T.tags}</dt>
                      <dd>{plan.tags.map((t) => `#${t}`).join(" ")}</dd>
                    </>
                  )}
                </dl>
                <p className={styles.label}>
                  {plan.items.length ? T.items(plan.items.length, shortDateLabel(plan.startDate)) : T.noItems}
                </p>
                {plan.items.length > 0 && (
                  <ul className={styles.items} data-testid="task-import-items">
                    {plan.items.map((it, i) => (
                      <li key={i} className={it.depth ? styles.sub : undefined}>
                        {it.depth ? (
                          <span aria-hidden="true">·</span>
                        ) : (
                          it.flagged && <span className={styles.star}>★</span>
                        )}
                        <span className={styles.itemText}>{it.text}</span>
                        {it.dueDate && (
                          <span className={styles.due}>⏳ {it.dueDate.slice(5).replace("-", "/")}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {plan.original && (
                  <>
                    <p className={styles.obj}>
                      📝 {T.note(`${plan.name} ${plan.startDate.slice(5).replace("-", "/")}`)}
                    </p>
                    <blockquote className={styles.excerpt} data-testid="task-import-original">
                      {plan.original.length > 240 ? `${plan.original.slice(0, 240)}…` : plan.original}
                    </blockquote>
                  </>
                )}
                {plan.links.length > 0 && (
                  <p className={styles.obj}>🔗 {T.links(plan.links.length, plan.links[0]!.title)}</p>
                )}
                {(result.problem || result.warnings.length > 0) && (
                  <div className={styles.warn} role="status" data-testid="task-import-warn">
                    {result.problem && <strong>{result.problem}</strong>}
                    {result.warnings.map((w) => (
                      <div key={w}>{w}</div>
                    ))}
                  </div>
                )}
              </>
            )}
          </section>
        </div>
        <footer className={styles.foot}>
          <button type="button" disabled={busy} onClick={closeTaskImport}>
            {T.cancel}
          </button>
          <button
            type="button"
            className={styles.primary}
            disabled={!canAdd}
            data-testid="task-import-add"
            title="Ctrl+Enter"
            onClick={() => void add()}
          >
            {busy ? T.adding : T.add}
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
