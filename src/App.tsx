import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as RPointerEvent,
  type ReactNode,
  type TouchEvent,
} from "react";
import { createPortal } from "react-dom";
import { ThinkingOrb } from "thinking-orbs";
import { BorderBeam } from "border-beam";
import { VoiceBeam, useMicrophone } from "voice-glow";
import { VoiceRing, useMicrophone as useRingMic } from "voice-ring";
import * as I from "./icons";

/* ==========================================================
   型・定数
   ========================================================== */
type Msg = { id: number; role: "user" | "assistant"; text: string; seconds?: number; animate?: boolean };
type Chat = { id: number; title: string; messages: Msg[] };
type VoicePhase = "idle" | "listening" | "thinking" | "speaking";
type Anchor = { x: number; y: number; above: boolean };
type MenuItem = { label: string; Icon: typeof I.CopyIcon; fn: () => void; danger?: boolean };
type Handlers = {
  onSend: (t: string) => void;
  onVoice: () => void;
  onMenu: (m: Msg, x: number, y: number) => void;
  onSaveEdit: (id: number, t: string) => void;
  onCancelEdit: () => void;
  onCopy: (t: string) => void;
  onShare: (t: string) => void;
  onRegen: (id: number) => void;
};

const NAV = [
  { label: "自動化", Icon: I.AutomationIcon },
  { label: "ライブラリ", Icon: I.LibraryIcon },
  { label: "プロジェクト", Icon: I.FolderIcon },
  { label: "Bot", Icon: I.BotIcon },
];

const SUGGESTIONS = ["週末のおすすめの過ごし方", "この文章を要約して", "旅行の持ち物リスト"];

const MODELS = [
  { label: "ファスト", desc: "すばやく答えます" },
  { label: "思考", desc: "じっくり考えて答えます" },
  { label: "Pro", desc: "高度な推論を行います" },
];

const ATTACH_ITEMS = [
  { label: "写真を追加", Icon: I.ImageIcon },
  { label: "ファイルを追加", Icon: I.FileIcon },
  { label: "カメラで撮影", Icon: I.CameraIcon },
];

const VOICE_TURNS = [
  { q: "来週末の東京の天気は？", a: "土曜は晴れ、日曜は夕方から雨の見込みです。日曜の外出は午前中がおすすめです。" },
  { q: "午前中におすすめのカフェはある？", a: "代々木公園の近くにある、朝7時から開いている小さなカフェがおすすめです。" },
  { q: "ありがとう、それで決めるね", a: "いいですね。楽しい週末になりますように。" },
];

const CODE_SAMPLE =
  "```env\nAPI_SECRET_KEY=ここに長いランダムな文字列\n```\n\nこの鍵は環境変数に保存し、リポジトリにはコミットしないようにします。";

const seedChats: Chat[] = [
  {
    id: 1,
    title: "明日の東京の天気",
    messages: [
      { id: 1, role: "user", text: "明日の東京の天気を教えて" },
      { id: 2, role: "assistant", text: "明日の東京は晴れ。最高気温は約12℃の見込みです。", seconds: 3 },
    ],
  },
  {
    id: 2,
    title: "APIキーの保存方法",
    messages: [
      { id: 3, role: "user", text: "APIキーを安全に保存したい" },
      { id: 4, role: "assistant", text: CODE_SAMPLE, seconds: 4 },
    ],
  },
  { id: 3, title: "週末の過ごし方", messages: [] },
  { id: 4, title: "文章の要約", messages: [] },
];

const mockReply = (q: string) =>
  `「${q}」について確認しました。\n\nこれはモックの返信です。実際の回答がここに、文字が順番に現れるように表示されます。`;

const copyText = async (t: string) => {
  try {
    await navigator.clipboard.writeText(t);
    return true;
  } catch {
    return false;
  }
};

/* ==========================================================
   小さな部品
   ========================================================== */

function Typewriter({ text, speed = 22, onDone }: { text: string; speed?: number; onDone?: () => void }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (n >= text.length) {
      onDone?.();
      return;
    }
    const t = window.setTimeout(() => setN((x) => x + 1), speed);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n, text, speed]);
  return (
    <span className="pre">
      {text.slice(0, n)}
      {n < text.length && <span className="caret" />}
    </span>
  );
}

/* 長押し（スマホ）と右クリック（PC）を同じ処理にまとめる */
function useLongPress(onLong: (x: number, y: number) => void, ms = 420) {
  const timer = useRef<number | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);
  const clear = () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
  };
  return {
    onPointerDown: (e: RPointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      start.current = { x: e.clientX, y: e.clientY };
      fired.current = false;
      clear();
      timer.current = window.setTimeout(() => {
        timer.current = null;
        fired.current = true;
        if (start.current) onLong(start.current.x, start.current.y);
      }, ms);
    },
    onPointerMove: (e: RPointerEvent) => {
      const s = start.current;
      if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > 8) clear();
    },
    onPointerUp: clear,
    onPointerLeave: clear,
    onPointerCancel: clear,
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault();
      clear();
      if (!fired.current) onLong(e.clientX, e.clientY);
      fired.current = false;
    },
  };
}

/* ドロップダウン：body 直下に描くので、親の overflow で隠れない */
function Popover({
  anchor,
  width = 220,
  onClose,
  className = "",
  children,
}: {
  anchor: Anchor;
  width?: number;
  onClose: () => void;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<CSSProperties>({ visibility: "hidden", left: 0, top: 0, width });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const h = el.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const left = Math.min(Math.max(10, anchor.x), vw - width - 10);
    let top = anchor.above ? anchor.y - h - 8 : anchor.y + 8;
    if (anchor.above && top < 10) top = anchor.y + 8;
    if (!anchor.above && top + h > vh - 10) top = anchor.y - h - 8;
    top = Math.min(Math.max(10, top), vh - h - 10);
    setStyle({ left, top, width });
  }, [anchor, width]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    // キャプチャ段階で受けて、途中の要素に止められないようにする
    document.addEventListener("keydown", k, true);
    return () => document.removeEventListener("keydown", k, true);
  }, [onClose]);

  return createPortal(
    <>
      <div
        className="pop-backdrop"
        onClick={onClose}
        onContextMenu={(e) => {
          e.preventDefault();
          onClose();
        }}
      />
      <div ref={ref} className={`pop ${className}`} style={style} role="menu">
        {children}
      </div>
    </>,
    document.body,
  );
}

function CodeBlock({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="code">
      <div className="code-head">
        <span className="code-title">
          <I.CodeIcon size={15} /> コード
        </span>
        <button
          className="copy"
          aria-label="コピー"
          onClick={async () => {
            await copyText(code);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? <I.CheckIcon size={16} /> : <I.CopyIcon size={16} />}
        </button>
      </div>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  );
}

function Formatted({ text }: { text: string }) {
  const parts = text.split(/```[\w-]*\n?/);
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <CodeBlock key={i} code={part.replace(/\n$/, "")} />
        ) : part.trim() ? (
          <p key={i}>{part.trim()}</p>
        ) : null,
      )}
    </>
  );
}

/* ==========================================================
   メッセージ
   ========================================================== */

function UserMessage({
  m,
  editing,
  h,
}: {
  m: Msg;
  editing: boolean;
  h: Handlers;
}) {
  const [draft, setDraft] = useState(m.text);
  const lp = useLongPress((x, y) => h.onMenu(m, x, y));

  useEffect(() => {
    if (editing) setDraft(m.text);
  }, [editing, m.text]);

  if (editing) {
    return (
      <div className="msg user editing">
        <textarea
          autoFocus
          rows={2}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") h.onCancelEdit();
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && draft.trim()) h.onSaveEdit(m.id, draft.trim());
          }}
        />
        <div className="edit-actions">
          <button className="ghost-pill sm" onClick={h.onCancelEdit}>
            キャンセル
          </button>
          <button className="pill-btn sm" disabled={!draft.trim()} onClick={() => h.onSaveEdit(m.id, draft.trim())}>
            保存して送信
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="msg user" {...lp}>
      {m.text}
    </div>
  );
}

function AssistantMessage({ m, h }: { m: Msg; h: Handlers }) {
  const [open, setOpen] = useState(false);
  const typing = !!m.animate && !m.text.includes("```");
  const [done, setDone] = useState(!typing);
  const [vote, setVote] = useState<null | "up" | "down">(null);
  const lp = useLongPress((x, y) => h.onMenu(m, x, y));

  return (
    <div className="msg assistant" {...lp}>
      {m.seconds !== undefined && (
        <>
          <button className="thought" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
            <I.BulbIcon size={15} />
            <span>考えた時間: {m.seconds}s</span>
            <I.ChevronRightIcon size={15} className={`chev ${open ? "rot" : ""}`} />
          </button>
          <div className={`collapse ${open ? "open" : ""}`}>
            <div className="inner">
              <p className="thought-body">入力内容を確認し、回答をまとめました。</p>
            </div>
          </div>
        </>
      )}
      <div className="answer">
        {typing ? (
          <Typewriter text={m.text} onDone={() => setDone(true)} />
        ) : (
          <Formatted text={m.text} />
        )}
      </div>

      {done && (
        <div className="actions">
          <button className="act" aria-label="コピー" title="コピー" onClick={() => h.onCopy(m.text)}>
            <I.CopyIcon size={16} />
          </button>
          <button className="act" aria-label="共有" title="共有" onClick={() => h.onShare(m.text)}>
            <I.ShareIcon size={16} />
          </button>
          <button className="act" aria-label="再生成" title="再生成" onClick={() => h.onRegen(m.id)}>
            <I.RefreshIcon size={16} />
          </button>
          <button
            className={`act ${vote === "up" ? "on" : ""}`}
            aria-label="良い回答"
            title="良い回答"
            onClick={() => setVote((v) => (v === "up" ? null : "up"))}
          >
            <I.ThumbUpIcon size={16} />
          </button>
          <button
            className={`act ${vote === "down" ? "on" : ""}`}
            aria-label="改善が必要"
            title="改善が必要"
            onClick={() => setVote((v) => (v === "down" ? null : "down"))}
          >
            <I.ThumbDownIcon size={16} />
          </button>
        </div>
      )}
    </div>
  );
}

function Hero({ onPick }: { onPick: (s: string) => void }) {
  return (
    <div className="hero">
      <div className="hero-orb">
        <ThinkingOrb state="breathing" size={64} theme="dark" />
      </div>
      <h2>今日は何を調べましょう？</h2>
      <p className="hero-sub">テキストでも音声でも、気軽に話しかけてください。</p>
      <div className="chips">
        {SUGGESTIONS.map((s, i) => (
          <button key={s} className="chip" style={{ "--i": i } as CSSProperties} onClick={() => onPick(s)}>
            <span>{s}</span>
            <I.ChevronRightIcon size={16} />
          </button>
        ))}
      </div>
    </div>
  );
}

/* ==========================================================
   サイドバー（検索つき）
   ========================================================== */

function Sidebar({
  chats,
  activeId,
  open,
  onSelect,
  onNew,
  searchOpen,
  onToggleSearch,
  query,
  onQuery,
}: {
  chats: Chat[];
  activeId: number;
  open: boolean;
  onSelect: (id: number) => void;
  onNew: () => void;
  searchOpen: boolean;
  onToggleSearch: () => void;
  query: string;
  onQuery: (q: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const q = query.trim();
  const list = q ? chats.filter((c) => c.title.includes(q) || c.messages.some((m) => m.text.includes(q))) : chats;

  useEffect(() => {
    if (!searchOpen) return;
    const t = window.setTimeout(() => inputRef.current?.focus(), 280);
    return () => window.clearTimeout(t);
  }, [searchOpen]);

  const snippet = (c: Chat) => {
    const m = c.messages.find((x) => x.text.includes(q));
    if (!m) return null;
    const i = m.text.indexOf(q);
    return m.text.slice(Math.max(0, i - 8), i + q.length + 16);
  };

  return (
    <aside className="sidebar" aria-hidden={!open}>
      <div className="side-top">
        <button
          className={`circle-btn ${searchOpen ? "on" : ""}`}
          onClick={onToggleSearch}
          aria-label={searchOpen ? "検索を閉じる" : "検索"}
          aria-expanded={searchOpen}
          tabIndex={open ? 0 : -1}
        >
          {searchOpen ? <I.CloseIcon size={19} /> : <I.SearchIcon size={19} />}
        </button>
      </div>

      <div className={`search ${searchOpen ? "open" : ""}`}>
        <div className="search-inner">
          <label className="search-field">
            <I.SearchIcon size={16} />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => onQuery(e.target.value)}
              placeholder="チャットを検索"
              tabIndex={searchOpen ? 0 : -1}
            />
            {query && (
              <button className="search-clear" onClick={() => onQuery("")} aria-label="入力を消す" tabIndex={searchOpen ? 0 : -1}>
                <I.CloseIcon size={14} />
              </button>
            )}
          </label>
        </div>
      </div>

      <nav className="side-nav">
        {NAV.map(({ label, Icon }, i) => (
          <button key={label} className="nav-item" style={{ "--i": i } as CSSProperties} tabIndex={open ? 0 : -1}>
            <Icon size={20} />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      <div className="premium" style={{ "--i": 4 } as CSSProperties}>
        <I.SparkIcon size={20} />
        <div className="premium-text">
          <b>33%オフで Premium</b>
          <small>新機能への早期アクセス</small>
        </div>
      </div>

      <div className="recent-label">{q ? `検索結果 ${list.length}件` : "最近"}</div>
      <ul className="recent">
        {list.map((c, i) => (
          <li key={`${c.id}-${q}`}>
            <button
              className={`recent-item ${c.id === activeId ? "active" : ""} ${q ? "hit" : ""}`}
              style={{ "--i": i } as CSSProperties}
              onClick={() => onSelect(c.id)}
              tabIndex={open ? 0 : -1}
            >
              <span className="recent-title">{c.title}</span>
              {q && snippet(c) && <small>{snippet(c)}</small>}
            </button>
          </li>
        ))}
        {q && list.length === 0 && <li className="empty">一致するチャットはありません</li>}
      </ul>

      <div className="side-foot">
        <button className="avatar" aria-label="アカウント" tabIndex={open ? 0 : -1}>
          <I.UserIcon size={20} />
        </button>
        <button className="new-chat" onClick={onNew} tabIndex={open ? 0 : -1}>
          <I.ComposeIcon size={18} />
          新しいチャット
        </button>
      </div>
    </aside>
  );
}

/* ==========================================================
   入力欄（1行の薄いバー・ドロップダウン）
   ========================================================== */

function Composer({ thinking, onSend, onVoice }: { thinking: boolean; onSend: (t: string) => void; onVoice: () => void }) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [plusAnchor, setPlusAnchor] = useState<Anchor | null>(null);
  const [modelAnchor, setModelAnchor] = useState<Anchor | null>(null);
  const [modelIdx, setModelIdx] = useState(0);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const plusRef = useRef<HTMLButtonElement>(null);
  const modelRef = useRef<HTMLButtonElement>(null);
  const mic = useMicrophone();
  const hasText = text.trim().length > 0;

  const resize = () => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = `${Math.min(ta.scrollHeight, 160)}px`;
  };

  const submit = () => {
    const t = text.trim();
    if (!t || thinking) return;
    onSend(t);
    setText("");
    setSending(true);
    window.setTimeout(() => setSending(false), 450);
    requestAnimationFrame(resize);
  };

  const openAt = (el: HTMLElement | null, set: (a: Anchor) => void) => {
    if (!el) return;
    const r = el.getBoundingClientRect();
    set({ x: r.left, y: r.top, above: true });
  };

  return (
    <footer className="composer">
      <VoiceBeam stream={mic.stream} type="mobile" theme="dark" strength={0.8}>
        <BorderBeam size="md" colorVariant="mono" strength={0.45} active={thinking} theme="dark">
          <div className={`card ${sending ? "sending" : ""}`}>
            <button
              ref={plusRef}
              className={`round plus ${plusAnchor ? "is-open" : ""}`}
              aria-label="追加"
              aria-expanded={!!plusAnchor}
              onClick={() => (plusAnchor ? setPlusAnchor(null) : openAt(plusRef.current, setPlusAnchor))}
            >
              <I.PlusIcon size={19} />
            </button>

            <textarea
              ref={taRef}
              rows={1}
              value={text}
              placeholder="何でも聞いてください"
              onChange={(e) => {
                setText(e.target.value);
                resize();
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  submit();
                }
              }}
            />

            <div className="right">
              <button
                ref={modelRef}
                className="model"
                aria-haspopup="menu"
                aria-expanded={!!modelAnchor}
                onClick={() => (modelAnchor ? setModelAnchor(null) : openAt(modelRef.current, setModelAnchor))}
              >
                <I.BoltIcon size={13} />
                <span className="model-label">{MODELS[modelIdx].label}</span>
                <I.ChevronDownIcon size={13} className={`chev ${modelAnchor ? "rot" : ""}`} />
              </button>

              {hasText ? (
                <button className="send-btn" onClick={submit} disabled={thinking} aria-label="送信">
                  <I.ArrowUpIcon size={18} />
                </button>
              ) : (
                <button className="voice-pill" onClick={onVoice} aria-label="音声チャットを開始">
                  <span className="wave" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                    <i />
                  </span>
                  <span className="lbl">話す</span>
                </button>
              )}
            </div>
          </div>
        </BorderBeam>
      </VoiceBeam>

      {plusAnchor && (
        <Popover anchor={plusAnchor} width={212} onClose={() => setPlusAnchor(null)} className="menu-pop">
          {ATTACH_ITEMS.map(({ label, Icon }) => (
            <button key={label} className="pop-item" role="menuitem" onClick={() => setPlusAnchor(null)}>
              <span className="pop-icon">
                <Icon size={17} />
              </span>
              <span>{label}</span>
            </button>
          ))}
        </Popover>
      )}

      {modelAnchor && (
        <Popover anchor={modelAnchor} width={228} onClose={() => setModelAnchor(null)} className="menu-pop">
          {MODELS.map((m, i) => (
            <button
              key={m.label}
              className={`pop-item ${i === modelIdx ? "sel" : ""}`}
              role="menuitemradio"
              aria-checked={i === modelIdx}
              onClick={() => {
                setModelIdx(i);
                setModelAnchor(null);
              }}
            >
              <span className="pop-text">
                <b>{m.label}</b>
                <small>{m.desc}</small>
              </span>
              {i === modelIdx && <I.CheckIcon size={16} />}
            </button>
          ))}
        </Popover>
      )}
    </footer>
  );
}

/* ==========================================================
   チャット画面
   ========================================================== */

function ChatScreen({
  chat,
  thinking,
  editingId,
  h,
}: {
  chat: Chat;
  thinking: boolean;
  editingId: number | null;
  h: Handlers;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scrollRef.current;
    el?.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [chat.messages.length, thinking]);

  return (
    <>
      <div className="messages" ref={scrollRef}>
        {chat.messages.length === 0 && !thinking && <Hero onPick={(s) => h.onSend(s)} />}

        {chat.messages.map((m) =>
          m.role === "user" ? (
            <UserMessage key={m.id} m={m} editing={editingId === m.id} h={h} />
          ) : (
            <AssistantMessage key={m.id} m={m} h={h} />
          ),
        )}

        {thinking && (
          <div className="msg thinking-row">
            <ThinkingOrb state="searching" size={20} theme="dark" />
            <span>考えています</span>
            <span className="dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          </div>
        )}
      </div>

      <Composer thinking={thinking} onSend={h.onSend} onVoice={h.onVoice} />
    </>
  );
}

/* ==========================================================
   音声チャット（会話形式）
   ========================================================== */

function VoiceSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const mic = useRingMic();
  const [phase, setPhase] = useState<VoicePhase>("idle");
  const [log, setLog] = useState<Msg[]>([]);
  const logRef = useRef<HTMLDivElement>(null);
  const turnRef = useRef(0);
  const timers = useRef<number[]>([]);

  const clearTimers = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
  };
  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  };

  const listen = () => {
    clearTimers();
    if (mic.state !== "live") mic.start();
    setPhase("listening");
    later(() => {
      const turn = VOICE_TURNS[turnRef.current % VOICE_TURNS.length];
      turnRef.current += 1;
      setLog((l) => [...l, { id: Date.now(), role: "user", text: turn.q }]);
      setPhase("thinking");
      later(() => {
        setLog((l) => [...l, { id: Date.now() + 1, role: "assistant", text: turn.a, animate: true }]);
        setPhase("speaking");
        later(listen, 900 + turn.a.length * 70);
      }, 1100);
    }, 2200);
  };

  const pause = () => {
    clearTimers();
    if (mic.state === "live") mic.stop();
    setPhase("idle");
  };

  useEffect(() => {
    if (open) {
      if (log.length === 0) listen();
    } else {
      clearTimers();
      if (mic.state === "live") mic.stop();
      setPhase("idle");
      setLog([]);
      turnRef.current = 0;
    }
    return clearTimers;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    const el = logRef.current;
    el?.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [log.length]);

  const label: Record<VoicePhase, string> = {
    idle: "一時停止中",
    listening: "聞いています",
    thinking: "考えています",
    speaking: "話しています",
  };

  return (
    <section className={`voice-sheet ${open ? "open" : ""}`} aria-hidden={!open}>
      <header className="voice-top">
        <span className="voice-label">音声チャット</span>
        <button className="circle-btn" onClick={onClose} aria-label="閉じる" tabIndex={open ? 0 : -1}>
          <I.CloseIcon size={19} />
        </button>
      </header>

      <div className="voice-log" ref={logRef}>
        {log.length === 0 && <p className="voice-empty">話しかけると、会話がここに表示されます</p>}
        {log.map((m) =>
          m.role === "user" ? (
            <div key={m.id} className="msg user">
              {m.text}
            </div>
          ) : (
            <div key={m.id} className="msg assistant voice-answer">
              {m.animate ? <Typewriter text={m.text} speed={28} /> : m.text}
            </div>
          ),
        )}
      </div>

      <div className="voice-dock">
        <button
          className="voice-orb"
          onClick={phase === "listening" ? pause : listen}
          aria-label={phase === "listening" ? "一時停止" : "再開・割り込み"}
        >
          {phase === "thinking" || phase === "speaking" ? (
            <span className="orb-scale">
              <ThinkingOrb state={phase === "thinking" ? "searching" : "breathing"} size={64} theme="dark" />
            </span>
          ) : (
            <VoiceRing size={150} state={phase === "listening" ? "listening" : "idle"} stream={mic.stream} theme="dark" />
          )}
        </button>
        <p className="voice-status" key={phase}>
          {label[phase]}
        </p>
        <button className="ghost-pill" onClick={onClose}>
          テキストに戻る
        </button>
      </div>
    </section>
  );
}

/* ==========================================================
   アプリ本体
   ========================================================== */

const isDesktop = () => window.matchMedia("(min-width: 900px)").matches;

export default function App() {
  const [chats, setChats] = useState<Chat[]>(seedChats);
  const [activeId, setActiveId] = useState(1);
  const [sideOpen, setSideOpen] = useState(() => {
    const p = new URLSearchParams(window.location.search).get("side");
    return p === "1" || (p === null && isDesktop());
  });
  const [voiceOpen, setVoiceOpen] = useState(() => new URLSearchParams(window.location.search).get("tab") === "voice");
  const [thinkingFor, setThinkingFor] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [menu, setMenu] = useState<{ msg: Msg; x: number; y: number } | null>(null);
  const [toast, setToast] = useState<{ t: string; k: number } | null>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const toastTimer = useRef<number | null>(null);
  const gesture = useRef<{ x0: number; y0: number; p0: number; decided: boolean; active: boolean; p: number } | null>(null);
  const active = chats.find((c) => c.id === activeId) ?? chats[0];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // PCではサイドバーは常に表示したままにする（スマホのみ閉じる）
        if (!isDesktop()) setSideOpen(false);
        setVoiceOpen(false);
        setSearchOpen(false);
        setQuery("");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const flash = (t: string) => {
    setToast({ t, k: Date.now() });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 1600);
  };

  /* ---- スワイプ：画面のどこからでも開閉（テキスト入力・コード欄は除外） ---- */
  const setP = (p: number) => shellRef.current?.style.setProperty("--p", String(p));

  const onTouchStart = (e: TouchEvent) => {
    if (voiceOpen) return;
    const target = e.target as HTMLElement;
    if (target.closest?.("textarea, input, pre, .code, .pop")) return;
    const t = e.touches[0];
    gesture.current = { x0: t.clientX, y0: t.clientY, p0: sideOpen ? 1 : 0, decided: false, active: false, p: sideOpen ? 1 : 0 };
  };

  const onTouchMove = (e: TouchEvent) => {
    const g = gesture.current;
    if (!g) return;
    const t = e.touches[0];
    const dx = t.clientX - g.x0;
    const dy = t.clientY - g.y0;
    if (!g.decided) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      g.decided = true;
      const horizontal = Math.abs(dx) > Math.abs(dy);
      const correctDir = sideOpen ? dx < 0 : dx > 0;
      if (!horizontal || !correctDir) {
        gesture.current = null;
        return;
      }
      g.active = true;
      setDragging(true);
    }
    if (!g.active) return;
    const w = document.querySelector<HTMLElement>(".sidebar")?.offsetWidth || 316;
    g.p = Math.min(1, Math.max(0, g.p0 + dx / w));
    setP(g.p);
  };

  const onTouchEnd = (e: TouchEvent) => {
    const g = gesture.current;
    gesture.current = null;
    if (!g || !g.active) return;
    const last = e.changedTouches[0];
    const dx = last.clientX - g.x0;
    const flick = Math.abs(dx) > 40 && (dx > 0) !== sideOpen;
    const open = flick ? !sideOpen : g.p > 0.4;
    setDragging(false);
    shellRef.current?.style.removeProperty("--p");
    setSideOpen(open);
  };

  /* ---- チャット操作 ---- */
  const newChat = () => {
    const id = Date.now();
    setChats((cs) => [{ id, title: "新しいチャット", messages: [] }, ...cs]);
    setActiveId(id);
    setEditingId(null);
  };

  const respond = (chatId: number, userText: string, replaceId?: number) => {
    setThinkingFor(chatId);
    const seconds = 2 + Math.floor(Math.random() * 3);
    window.setTimeout(() => {
      const reply = mockReply(userText);
      setChats((cs) =>
        cs.map((c) => {
          if (c.id !== chatId) return c;
          if (replaceId !== undefined) {
            // 新しいidにして、タイプライターを最初から再生させる
            return {
              ...c,
              messages: c.messages.map((m) =>
                m.id === replaceId ? { id: Date.now() + 2, role: "assistant", text: reply, seconds, animate: true } : m,
              ),
            };
          }
          return {
            ...c,
            messages: [...c.messages, { id: Date.now() + 1, role: "assistant", text: reply, seconds, animate: true }],
          };
        }),
      );
      setThinkingFor(null);
    }, 1800);
  };

  const send = (chatId: number, text: string) => {
    if (thinkingFor !== null) return;
    setChats((cs) =>
      cs.map((c) =>
        c.id === chatId
          ? {
              ...c,
              title: c.messages.length === 0 ? text.slice(0, 16) : c.title,
              messages: [...c.messages, { id: Date.now(), role: "user", text }],
            }
          : c,
      ),
    );
    respond(chatId, text);
  };

  const saveEdit = (msgId: number, text: string) => {
    if (!text || thinkingFor !== null) return;
    setEditingId(null);
    setChats((cs) =>
      cs.map((c) => {
        if (c.id !== active.id) return c;
        const idx = c.messages.findIndex((m) => m.id === msgId);
        if (idx < 0) return c;
        // 編集した発言より後ろは作り直すので削除
        return { ...c, messages: [...c.messages.slice(0, idx), { ...c.messages[idx], text }] };
      }),
    );
    respond(active.id, text);
  };

  const regen = (assistantId: number) => {
    if (thinkingFor !== null) return;
    const idx = active.messages.findIndex((m) => m.id === assistantId);
    const userMsg = active.messages.slice(0, idx).reverse().find((m) => m.role === "user");
    respond(active.id, userMsg?.text ?? "", assistantId);
    flash("再生成しています");
  };

  const copy = async (t: string) => {
    const ok = await copyText(t);
    flash(ok ? "コピーしました" : "コピーできませんでした");
  };

  const share = async (t: string) => {
    if (navigator.share) {
      try {
        await navigator.share({ text: t });
        return;
      } catch {
        return; // キャンセル
      }
    }
    const ok = await copyText(t);
    flash(ok ? "共有用にコピーしました" : "共有できませんでした");
  };

  const removeMsg = (id: number) => {
    setChats((cs) => cs.map((c) => (c.id === active.id ? { ...c, messages: c.messages.filter((m) => m.id !== id) } : c)));
    flash("削除しました");
  };

  const menuItems: MenuItem[] = menu
    ? menu.msg.role === "user"
      ? [
          { label: "編集", Icon: I.EditIcon, fn: () => setEditingId(menu.msg.id) },
          { label: "コピー", Icon: I.CopyIcon, fn: () => copy(menu.msg.text) },
          { label: "削除", Icon: I.TrashIcon, fn: () => removeMsg(menu.msg.id), danger: true },
        ]
      : [
          { label: "コピー", Icon: I.CopyIcon, fn: () => copy(menu.msg.text) },
          { label: "共有", Icon: I.ShareIcon, fn: () => share(menu.msg.text) },
          { label: "再生成", Icon: I.RefreshIcon, fn: () => regen(menu.msg.id) },
          { label: "削除", Icon: I.TrashIcon, fn: () => removeMsg(menu.msg.id), danger: true },
        ]
    : [];

  const handlers: Handlers = {
    onSend: (t) => send(active.id, t),
    onVoice: () => setVoiceOpen(true),
    onMenu: (m, x, y) => setMenu({ msg: m, x, y }),
    onSaveEdit: saveEdit,
    onCancelEdit: () => setEditingId(null),
    onCopy: copy,
    onShare: share,
    onRegen: regen,
  };

  return (
    <div
      ref={shellRef}
      className={`shell ${sideOpen ? "side-open" : ""} ${dragging ? "dragging" : ""}`}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onTouchCancel={onTouchEnd}
    >
      <Sidebar
        open={sideOpen}
        chats={chats}
        activeId={activeId}
        onSelect={(id) => {
          setActiveId(id);
          setEditingId(null);
          if (!isDesktop()) setSideOpen(false);
        }}
        onNew={() => {
          newChat();
          if (!isDesktop()) setSideOpen(false);
        }}
        searchOpen={searchOpen}
        onToggleSearch={() => {
          setSearchOpen((s) => !s);
          setQuery("");
        }}
        query={query}
        onQuery={setQuery}
      />
      <div className="scrim" onClick={() => setSideOpen(false)} aria-hidden="true" />

      <main className="panel" aria-hidden={voiceOpen}>
        <header className="topbar">
          <button className="circle-btn" onClick={() => setSideOpen((o) => !o)} aria-label="サイドバーを開閉">
            <I.MenuIcon size={19} />
          </button>
          <div className="title" key={active.title}>
            {active.title}
          </div>
          <button className="circle-btn" onClick={newChat} aria-label="新しいチャット">
            <I.ComposeIcon size={18} />
          </button>
        </header>

        <ChatScreen chat={active} thinking={thinkingFor === active.id} editingId={editingId} h={handlers} />
      </main>

      <VoiceSheet open={voiceOpen} onClose={() => setVoiceOpen(false)} />

      {menu && (
        <Popover
          anchor={{ x: menu.x, y: menu.y, above: false }}
          width={190}
          onClose={() => setMenu(null)}
          className="ctx-pop"
        >
          {menuItems.map(({ label, Icon, fn, danger }) => (
            <button
              key={label}
              className={`pop-item ${danger ? "danger" : ""}`}
              role="menuitem"
              onClick={() => {
                setMenu(null);
                fn();
              }}
            >
              <span className="pop-icon">
                <Icon size={16} />
              </span>
              <span>{label}</span>
            </button>
          ))}
        </Popover>
      )}

      {toast && (
        <div className="toast" key={toast.k} role="status">
          {toast.t}
        </div>
      )}
    </div>
  );
}
