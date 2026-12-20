import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as RMouseEvent,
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
type MenuState = { msg: Msg; x: number; y: number };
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
  {
    id: 3,
    title: "週末の過ごし方",
    messages: [
      { id: 5, role: "user", text: "週末に東京でできる軽いアクティビティを教えて" },
      { id: 6, role: "assistant", text: "代々木公園の散歩や、谷根千エリアの古い街並みの散策がおすすめです。", seconds: 2 },
    ],
  },
  { id: 4, title: "文章の要約", messages: [] },
];

const mockReply = (q: string) =>
  `「${q}」について確認しました。\n\nこれはモックの返信です。実際の回答がここに、文字が順番に現れるように表示されます。`;

const isDesktop = () => window.matchMedia("(min-width: 900px)").matches;

const copyText = async (t: string) => {
  try {
    await navigator.clipboard.writeText(t);
    return true;
  } catch {
    return false;
  }
};

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/* 表示・非表示のアニメーション用：閉じる動きが終わるまで要素を残す */
function usePresence(open: boolean, ms: number) {
  const [present, setPresent] = useState(open);
  useLayoutEffect(() => {
    if (open) {
      setPresent(true);
      return;
    }
    const t = window.setTimeout(() => setPresent(false), ms);
    return () => window.clearTimeout(t);
  }, [open, ms]);
  return { present: present || open, leaving: !open && present };
}

/* ネットに繋がっているかを監視する */
function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return online;
}

/* 送信時に、入力欄の文字が右上へ「ぴゅっ」と飛んでいく */
function flyGhost(text: string, from: HTMLElement | null) {
  if (!from) return;
  const r = from.getBoundingClientRect();
  const target = document.querySelector(".messages")?.getBoundingClientRect();
  const width = Math.min(r.width - 14, 420);
  const left = r.left + 14;
  const top = r.top + 9;
  const tx = (target?.right ?? window.innerWidth) - 26;
  const ty = (target?.bottom ?? r.top) - 64;
  const g = document.createElement("div");
  g.className = "ghost-send";
  g.textContent = text;
  g.style.left = `${left}px`;
  g.style.top = `${top}px`;
  g.style.width = `${width}px`;
  document.body.appendChild(g);
  const dx = tx - (left + width);
  const dy = ty - top;
  g.animate(
    [
      { transform: "translate3d(0,0,0) scale(1)", opacity: 1 },
      { transform: `translate3d(${dx * 0.7}px, ${dy * 0.85}px, 0) scale(0.97)`, opacity: 1, offset: 0.7 },
      { transform: `translate3d(${dx}px, ${dy}px, 0) scale(0.55)`, opacity: 0 },
    ],
    { duration: 430, easing: "cubic-bezier(0.55, 0, 0.9, 0.5)", fill: "forwards" },
  ).onfinish = () => g.remove();
}

/* 検索語を黄色くハイライト */
function Highlight({ text, q }: { text: string; q: string }) {
  if (!q) return <>{text}</>;
  const parts = text.split(new RegExp(`(${escapeRe(q)})`, "gi"));
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? <mark key={i}>{p}</mark> : <span key={i}>{p}</span>,
      )}
    </>
  );
}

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
    onContextMenu: (e: RMouseEvent) => {
      e.preventDefault();
      clear();
      if (!fired.current) onLong(e.clientX, e.clientY);
      fired.current = false;
    },
  };
}

/* ドロップダウン：body直下に描画し、開閉どちらもアニメーションする */
function Popover({
  open,
  anchor,
  width = 220,
  onClose,
  className = "",
  children,
}: {
  open: boolean;
  anchor: Anchor;
  width?: number;
  onClose: () => void;
  className?: string;
  children: ReactNode;
}) {
  const { present, leaving } = usePresence(open, 200);
  const ref = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<CSSProperties>({ visibility: "hidden", left: 0, top: 0, width });

  useLayoutEffect(() => {
    if (!present) return;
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
  }, [anchor, width, present]);

  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    // キャプチャ段階で受けて、途中の要素に止められないようにする
    document.addEventListener("keydown", k, true);
    return () => document.removeEventListener("keydown", k, true);
  }, [open, onClose]);

  if (!present) return null;

  return createPortal(
    <>
      <div
        className={`pop-backdrop ${leaving ? "leaving" : ""}`}
        onClick={onClose}
        onContextMenu={(e) => {
          e.preventDefault();
          onClose();
        }}
      />
      <div ref={ref} className={`pop ${className} ${leaving ? "leaving" : ""}`} style={style} role="menu">
        {children}
      </div>
    </>,
    document.body,
  );
}

/* アカウントのモーダル */
function AccountModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { present, leaving } = usePresence(open, 260);
  if (!present) return null;
  return createPortal(
    <div className={`modal-root ${leaving ? "leaving" : ""}`}>
      <div className="modal-backdrop" onClick={onClose} />
      <div className="modal" role="dialog" aria-modal="true" aria-label="アカウント">
        <div className="modal-head">
          <div className="acct-avatar">ユ</div>
          <div className="acct-id">
            <b>ユーザー</b>
            <small>user@example.com</small>
          </div>
          <button className="circle-btn sm" onClick={onClose} aria-label="閉じる">
            <I.CloseIcon size={16} />
          </button>
        </div>

        <div className="plan">
          <div className="plan-text">
            <b>無料プラン</b>
            <small>基本機能をご利用中です</small>
          </div>
          <button className="pill-btn sm">アップグレード</button>
        </div>

        <div className="acct-list">
          <button className="acct-row" onClick={onClose}>
            <I.GearIcon size={17} />
            <span>設定</span>
          </button>
          <button className="acct-row" onClick={onClose}>
            <I.BoltIcon size={17} />
            <span>使用状況</span>
          </button>
          <button className="acct-row" onClick={onClose}>
            <I.HelpIcon size={17} />
            <span>ヘルプ</span>
          </button>
        </div>

        <button className="acct-row danger" onClick={onClose}>
          <I.LogoutIcon size={17} />
          <span>ログアウト</span>
        </button>
      </div>
    </div>,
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

function UserMessage({ m, editing, h }: { m: Msg; editing: boolean; h: Handlers }) {
  const [draft, setDraft] = useState(m.text);
  const lp = useLongPress((x, y) => h.onMenu(m, x, y));

  useEffect(() => {
    if (editing) setDraft(m.text);
  }, [editing, m.text]);

  if (editing) {
    return (
      <div className="msg user editing" data-mid={m.id}>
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
    <div className="msg user" data-mid={m.id} {...lp}>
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
    <div className="msg assistant" data-mid={m.id} {...lp}>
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
        {typing ? <Typewriter text={m.text} onDone={() => setDone(true)} /> : <Formatted text={m.text} />}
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
      <div className="hero-logo">
        <I.LogoMark size={96} />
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
   サイドバー（PCは縮小表示・スマホはスライド）
   ========================================================== */

function Sidebar({
  open,
  searchOpen,
  onToggleSearch,
  query,
  onQuery,
  onAccount,
  onNew,
  onToggle,
}: {
  open: boolean;
  searchOpen: boolean;
  onToggleSearch: () => void;
  query: string;
  onQuery: (q: string) => void;
  onAccount: () => void;
  onNew: () => void;
  onToggle: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!searchOpen) return;
    const t = window.setTimeout(() => inputRef.current?.focus(), 320);
    return () => window.clearTimeout(t);
  }, [searchOpen]);

  const tab = open ? 0 : -1;

  return (
    <aside
      className="sidebar"
      aria-hidden={!open}
      onClick={(e) => {
        // PCではサイドバーの何もない場所を押すと開閉する（ボタン・入力欄は除く）
        if (!isDesktop()) return;
        if ((e.target as HTMLElement).closest("button, input, .search-morph")) return;
        onToggle();
      }}
    >
      <div className="brand">
        <span className="logo-tile">
          <I.LogoMark size={36} />
        </span>
      </div>

      <div className="side-top">
        <div
          className={`search-morph ${searchOpen ? "open" : ""}`}
          onClick={() => {
            if (!searchOpen) onToggleSearch();
          }}
        >
          <button
            className="search-trigger"
            onClick={(e) => {
              e.stopPropagation();
              onToggleSearch();
            }}
            aria-label={searchOpen ? "検索を閉じる" : "検索"}
            aria-expanded={searchOpen}
            tabIndex={tab}
          >
            {searchOpen ? <I.CloseIcon size={18} /> : <I.SearchIcon size={18} />}
          </button>
          <input
            ref={inputRef}
            className="search-input"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            placeholder="チャットを検索"
            tabIndex={searchOpen ? 0 : -1}
          />
          <button
            className={`search-clear ${query ? "show" : ""}`}
            onClick={() => onQuery("")}
            aria-label="入力を消す"
            tabIndex={searchOpen && query ? 0 : -1}
          >
            <I.CloseIcon size={13} />
          </button>
        </div>
      </div>

      <nav className="side-nav">
        {NAV.map(({ label, Icon }, i) => (
          <button key={label} className="nav-item" title={label} style={{ "--i": i } as CSSProperties} tabIndex={tab}>
            <Icon size={20} />
            <span className="label">{label}</span>
          </button>
        ))}
      </nav>

      <div className="premium" style={{ "--i": 4 } as CSSProperties}>
        <I.SparkIcon size={20} />
        <div className="premium-text label">
          <b>33%オフで Premium</b>
          <small>新機能への早期アクセス</small>
        </div>
      </div>

      <div className="side-foot">
        <button className="avatar" aria-label="アカウント" onClick={onAccount} tabIndex={tab}>
          <I.UserIcon size={20} />
        </button>
        <button className="new-chat" onClick={onNew} tabIndex={tab} title="新しいチャット">
          <I.ComposeIcon size={18} />
          <span className="label">新しいチャット</span>
        </button>
      </div>
    </aside>
  );
}

/* ==========================================================
   入力欄（1行バー・ドロップダウン・送信アニメーション）
   ========================================================== */

function Composer({
  thinking,
  offline,
  onSend,
  onVoice,
}: {
  thinking: boolean;
  offline: boolean;
  onSend: (t: string) => void;
  onVoice: () => void;
}) {
  const [text, setText] = useState("");
  const [plusOpen, setPlusOpen] = useState(false);
  const [plusAnchor, setPlusAnchor] = useState<Anchor>({ x: 0, y: 0, above: true });
  const [modelOpen, setModelOpen] = useState(false);
  const [modelAnchor, setModelAnchor] = useState<Anchor>({ x: 0, y: 0, above: true });
  const [modelIdx, setModelIdx] = useState(0);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const plusRef = useRef<HTMLButtonElement>(null);
  const modelRef = useRef<HTMLButtonElement>(null);
  const pending = useRef(false);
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
    if (!t || thinking || pending.current || offline) return;
    pending.current = true;
    flyGhost(t, taRef.current);
    setText("");
    requestAnimationFrame(resize);
    // 文字が飛んでいく途中で、メッセージ本体を表示する
    window.setTimeout(() => {
      onSend(t);
      pending.current = false;
    }, 240);
  };

  const anchorOf = (el: HTMLElement | null): Anchor | null => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left, y: r.top, above: true };
  };

  return (
    <footer className="composer">
      <VoiceBeam stream={mic.stream} type="mobile" theme="dark" strength={0.8}>
        <BorderBeam size="md" colorVariant="mono" strength={0.45} active={thinking} theme="dark">
          <div className="card">
            <button
              ref={plusRef}
              className={`round plus ${plusOpen ? "is-open" : ""}`}
              aria-label="追加"
              aria-expanded={plusOpen}
              onClick={() => {
                const a = anchorOf(plusRef.current);
                if (a) setPlusAnchor(a);
                setPlusOpen((o) => !o);
              }}
            >
              <I.PlusIcon size={19} />
            </button>

            <textarea
              ref={taRef}
              rows={1}
              value={text}
              placeholder={offline ? "繋げてください" : "何でも聞いてください"}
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
                aria-expanded={modelOpen}
                onClick={() => {
                  const a = anchorOf(modelRef.current);
                  if (a) setModelAnchor(a);
                  setModelOpen((o) => !o);
                }}
              >
                <I.BoltIcon size={13} />
                <span className="model-label">{MODELS[modelIdx].label}</span>
                <I.ChevronDownIcon size={13} className={`chev ${modelOpen ? "rot" : ""}`} />
              </button>

              <div className="swap">
                <button
                  className={`send-btn ${hasText ? "" : "is-off"}`}
                  onClick={submit}
                  disabled={thinking || !hasText || offline}
                  aria-label="送信"
                  tabIndex={hasText ? 0 : -1}
                >
                  <I.ArrowUpIcon size={18} />
                </button>
                <button
                  className={`voice-pill ${hasText ? "is-off" : ""}`}
                  onClick={onVoice}
                  aria-label="音声チャットを開始"
                  tabIndex={hasText ? -1 : 0}
                >
                  <span className="wave" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                    <i />
                  </span>
                  <span className="lbl">話す</span>
                </button>
              </div>
            </div>
          </div>
        </BorderBeam>
      </VoiceBeam>

      <Popover open={plusOpen} anchor={plusAnchor} width={212} onClose={() => setPlusOpen(false)} className="menu-pop">
        {ATTACH_ITEMS.map(({ label, Icon }) => (
          <button key={label} className="pop-item" role="menuitem" onClick={() => setPlusOpen(false)}>
            <span className="pop-icon">
              <Icon size={17} />
            </span>
            <span>{label}</span>
          </button>
        ))}
      </Popover>

      <Popover open={modelOpen} anchor={modelAnchor} width={228} onClose={() => setModelOpen(false)} className="menu-pop">
        {MODELS.map((m, i) => (
          <button
            key={m.label}
            className={`pop-item ${i === modelIdx ? "sel" : ""}`}
            role="menuitemradio"
            aria-checked={i === modelIdx}
            onClick={() => {
              setModelIdx(i);
              setModelOpen(false);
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
    </footer>
  );
}

/* ==========================================================
   検索結果
   ========================================================== */

function snip(text: string, q: string) {
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx < 0) return text.slice(0, 60);
  const start = Math.max(0, idx - 24);
  return (start > 0 ? "…" : "") + text.slice(start, idx + q.length + 40) + (idx + q.length + 40 < text.length ? "…" : "");
}

function SearchResults({ q, chats, onOpen }: { q: string; chats: Chat[]; onOpen: (chatId: number, msgId: number | null) => void }) {
  const term = q.trim();
  const items: { chat: Chat; msg: Msg | null }[] = [];
  if (term) {
    chats.forEach((c) => {
      if (c.title.includes(term)) items.push({ chat: c, msg: null });
      c.messages.forEach((m) => {
        if (m.text.toLowerCase().includes(term.toLowerCase())) items.push({ chat: c, msg: m });
      });
    });
  }

  return (
    <section className="results">
      <div className="results-head">
        <h2>{term ? <>「{term}」の検索結果</> : "検索"}</h2>
        {term && <span>{items.length}件</span>}
      </div>

      {!term && (
        <div className="results-empty">
          <div className="results-icon">
            <I.SearchIcon size={22} />
          </div>
          <p>キーワードを入力してください</p>
          <small>チャットのタイトルと会話の中から探せます</small>
        </div>
      )}

      {term && items.length === 0 && (
        <div className="results-empty">
          <div className="results-icon">
            <I.SearchIcon size={22} />
          </div>
          <p>一致する結果はありません</p>
          <small>別の言葉で試してみてください</small>
        </div>
      )}

      <ul className="results-list">
        {items.map((it, i) => (
          <li key={`${it.chat.id}-${it.msg?.id ?? "title"}`}>
            <button
              className="result"
              style={{ "--i": i } as CSSProperties}
              onClick={() => onOpen(it.chat.id, it.msg?.id ?? null)}
            >
              <span className="result-top">
                <span className="result-title">
                  <Highlight text={it.chat.title} q={term} />
                </span>
                {it.msg ? (
                  <span className={`result-role ${it.msg.role}`}>{it.msg.role === "user" ? "あなた" : "アシスタント"}</span>
                ) : (
                  <span className="result-role">タイトル</span>
                )}
              </span>
              {it.msg && (
                <span className="result-snip">
                  <Highlight text={snip(it.msg.text, term)} q={term} />
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ==========================================================
   チャット画面
   ========================================================== */

function ChatScreen({
  chat,
  thinking,
  editingId,
  focusId,
  offline,
  h,
}: {
  chat: Chat;
  thinking: boolean;
  editingId: number | null;
  focusId: number | null;
  offline: boolean;
  h: Handlers;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scrollRef.current;
    el?.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [chat.messages.length, thinking]);

  // 検索結果から開いた時、その発言へ移動して少し光らせる
  useEffect(() => {
    if (focusId === null) return;
    const el = scrollRef.current?.querySelector<HTMLElement>(`[data-mid="${focusId}"]`);
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    el.classList.add("flash");
    const t = window.setTimeout(() => el.classList.remove("flash"), 1500);
    return () => window.clearTimeout(t);
  }, [focusId, chat.id]);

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

      <Composer thinking={thinking} offline={offline} onSend={h.onSend} onVoice={h.onVoice} />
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

export default function App() {
  const [chats, setChats] = useState<Chat[]>(seedChats);
  const [activeId, setActiveId] = useState(1);
  const [sideOpen, setSideOpen] = useState(() => {
    const p = new URLSearchParams(window.location.search).get("side");
    return p === "1" || (p === null && isDesktop());
  });
  const [voiceOpen, setVoiceOpen] = useState(() => new URLSearchParams(window.location.search).get("tab") === "voice");
  const [accountOpen, setAccountOpen] = useState(false);
  const [thinkingFor, setThinkingFor] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [focusId, setFocusId] = useState<number | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [toast, setToast] = useState<{ t: string; k: number } | null>(null);
  const online = useOnline();
  const offlineBar = usePresence(!online, 320);
  const [retryNote, setRetryNote] = useState(false);
  const shellRef = useRef<HTMLDivElement>(null);
  const toastTimer = useRef<number | null>(null);
  const gesture = useRef<{ x0: number; y0: number; p0: number; decided: boolean; active: boolean; p: number } | null>(null);
  const active = chats.find((c) => c.id === activeId) ?? chats[0];
  const searchMode = searchOpen;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (!isDesktop()) setSideOpen(false);
      setVoiceOpen(false);
      setAccountOpen(false);
      setSearchOpen(false);
      setQuery("");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const flash = (t: string) => {
    setToast({ t, k: Date.now() });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 1600);
  };

  /* ---- スワイプ：画面のどこからでも開閉（スマホのみ） ---- */
  const setP = (p: number) => shellRef.current?.style.setProperty("--p", String(p));

  const onTouchStart = (e: TouchEvent) => {
    if (voiceOpen || accountOpen || isDesktop()) return;
    const target = e.target as HTMLElement;
    if (target.closest?.("textarea, input, pre, .code, .pop, .modal")) return;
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
    setFocusId(null);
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
        return;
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
    onMenu: (m, x, y) => {
      setMenu({ msg: m, x, y });
      setMenuOpen(true);
    },
    onSaveEdit: saveEdit,
    onCancelEdit: () => setEditingId(null),
    onCopy: copy,
    onShare: share,
    onRegen: regen,
  };

  const openResult = (chatId: number, msgId: number | null) => {
    setActiveId(chatId);
    setFocusId(msgId);
    setEditingId(null);
    setSearchOpen(false);
    setQuery("");
    if (!isDesktop()) setSideOpen(false);
  };

  const toggleSearch = () => {
    if (!searchOpen && isDesktop()) setSideOpen(true);
    setSearchOpen((s) => !s);
    setQuery("");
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
        searchOpen={searchOpen}
        onToggleSearch={toggleSearch}
        query={query}
        onQuery={setQuery}
        onAccount={() => setAccountOpen(true)}
        onToggle={() => setSideOpen((o) => !o)}
        onNew={() => {
          newChat();
          if (!isDesktop()) setSideOpen(false);
        }}
      />
      <div className="scrim" onClick={() => setSideOpen(false)} aria-hidden="true" />

      <main className="panel" aria-hidden={voiceOpen}>
        <header className="topbar">
          <button className="circle-btn menu-btn" onClick={() => setSideOpen((o) => !o)} aria-label="サイドバーを開閉">
            <I.MenuIcon size={19} />
          </button>
          <div className="title" key={searchMode ? "search" : active.title}>
            {searchMode ? "検索" : active.title}
          </div>
          <button className="circle-btn" onClick={newChat} aria-label="新しいチャット">
            <I.ComposeIcon size={18} />
          </button>
        </header>

        {searchMode ? (
          <SearchResults q={query} chats={chats} onOpen={openResult} />
        ) : (
          <ChatScreen
            chat={active}
            thinking={thinkingFor === active.id}
            editingId={editingId}
            focusId={focusId}
            offline={!online}
            h={handlers}
          />
        )}
      </main>

      <VoiceSheet open={voiceOpen} onClose={() => setVoiceOpen(false)} />

      <AccountModal open={accountOpen} onClose={() => setAccountOpen(false)} />

      {menu && (
        <Popover
          open={menuOpen}
          anchor={{ x: menu.x, y: menu.y, above: false }}
          width={190}
          onClose={() => setMenuOpen(false)}
          className="ctx-pop"
        >
          {menuItems.map(({ label, Icon, fn, danger }) => (
            <button
              key={label}
              className={`pop-item ${danger ? "danger" : ""}`}
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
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

      {offlineBar.present && (
        <div className={`offline-bar ${offlineBar.leaving ? "leaving" : ""}`} role="alert">
          <span className="offline-icon">
            <I.WifiOffIcon size={17} />
          </span>
          <span className="offline-text">
            <b>ネットに繋がってないです</b>
            <small>{retryNote ? "まだ繋がっていません。繋げてからもう一度お試しください" : "繋げてください"}</small>
          </span>
          <button
            className="offline-btn"
            onClick={() => {
              if (navigator.onLine) return;
              setRetryNote(true);
            }}
          >
            再接続を確認
          </button>
        </div>
      )}

      {toast && (
        <div className="toast" key={toast.k} role="status">
          {toast.t}
        </div>
      )}
    </div>
  );
}
