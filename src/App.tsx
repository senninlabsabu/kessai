import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as RMouseEvent,
  type PointerEvent as RPointerEvent,
  type ReactNode,
  type TouchEvent,
  type WheelEvent as RWheelEvent,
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
type Att = { id: number; name: string; kind: "image" | "file"; url?: string };
type ReplyRef = { id: number; role: "user" | "assistant"; text: string };
type Tip = { text: string; id: number; role: "user" | "assistant"; x: number; y: number };
type Msg = {
  id: number;
  role: "user" | "assistant";
  text: string;
  seconds?: number;
  animate?: boolean;
  atts?: Att[];
  reply?: ReplyRef;
};
type Chat = { id: number; title: string; messages: Msg[]; projectId?: number | null };
type Project = { id: number; name: string; desc: string };
type Automation = { id: number; name: string; desc: string; on: boolean };
type Plan = "free" | "plus" | "pro";
type View = "chat" | "automation" | "library" | "projects" | "bots" | "plans" | "settings" | "usage" | "help";
type VoicePhase = "idle" | "listening" | "thinking" | "speaking";
type Anchor = { x: number; y: number; above: boolean };
type MenuItem = { label: string; Icon: typeof I.CopyIcon; fn: () => void; danger?: boolean };
type MenuState = { msg: Msg; x: number; y: number };
type Handlers = {
  onSend: (t: string, atts?: Att[]) => void;
  onVoice: () => void;
  onMenu: (m: Msg, x: number, y: number) => void;
  onSaveEdit: (id: number, t: string) => void;
  onCancelEdit: () => void;
  onCopy: (t: string) => void;
  onShare: (t: string) => void;
  onRegen: (id: number) => void;
  replyTo: ReplyRef | null;
  onClearReply: () => void;
};

const NAV: { label: string; Icon: typeof I.AutomationIcon; view: View }[] = [
  { label: "自動化", Icon: I.AutomationIcon, view: "automation" },
  { label: "ライブラリ", Icon: I.LibraryIcon, view: "library" },
  { label: "プロジェクト", Icon: I.FolderIcon, view: "projects" },
  { label: "Bot", Icon: I.BotIcon, view: "bots" },
];

const VIEW_TITLE: Record<Exclude<View, "chat">, string> = {
  automation: "自動化",
  library: "ライブラリ",
  projects: "プロジェクト",
  bots: "Bot",
  plans: "プラン",
  settings: "設定",
  usage: "使用状況",
  help: "ヘルプ",
};

/* ThinkingOrb の状態名はここでまとめて管理する */
const ORB_STATE = { searching: "searching", breathing: "breathing" } as const;

const SUGGESTIONS = ["週末のおすすめの過ごし方", "この文章を要約して", "旅行の持ち物リスト"];

const MODELS = [
  { label: "ファスト", desc: "すばやく答えます" },
  { label: "思考", desc: "じっくり考えて答えます" },
  { label: "Pro", desc: "高度な推論を行います" },
];

const ATTACH_ITEMS: { label: string; desc: string; Icon: typeof I.ImageIcon; tone: string; pick: "photo" | "file" | "camera" }[] = [
  { label: "写真を追加", desc: "画像を選んで添付できます", Icon: I.ImageIcon, tone: "blue", pick: "photo" },
  { label: "ファイルを追加", desc: "PDF やドキュメントを添付します", Icon: I.FileIcon, tone: "violet", pick: "file" },
  { label: "カメラで撮影", desc: "その場で撮った写真を添付します", Icon: I.CameraIcon, tone: "amber", pick: "camera" },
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

/* ダブルタップ（スマホ）・ダブルクリック（PC）・右クリックで、メッセージのメニューを開く */
function useDoubleTap(onDouble: (x: number, y: number) => void) {
  const last = useRef<{ t: number; x: number; y: number } | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const moved = useRef(false);
  return {
    onPointerDown: (e: RPointerEvent) => {
      start.current = { x: e.clientX, y: e.clientY };
      moved.current = false;
    },
    onPointerMove: (e: RPointerEvent) => {
      const st = start.current;
      if (st && Math.hypot(e.clientX - st.x, e.clientY - st.y) > 10) moved.current = true;
    },
    onPointerUp: (e: RPointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      // 文字をドラッグして選んだときは、メニューを開かない
      if (moved.current) {
        last.current = null;
        return;
      }
      // ボタンやコードの中のタップは、普段どおり操作させる
      if ((e.target as HTMLElement).closest?.("button, a, textarea, input, pre, .code")) return;
      const now = Date.now();
      const prev = last.current;
      if (prev && now - prev.t < 320 && Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 40) {
        last.current = null;
        onDouble(e.clientX, e.clientY);
      } else {
        last.current = { t: now, x: e.clientX, y: e.clientY };
      }
    },
    onContextMenu: (e: RMouseEvent) => {
      e.preventDefault();
      onDouble(e.clientX, e.clientY);
    },
  };
}

/* 返信元の発言へ移動して、少しだけ光らせる */
function jumpTo(id: number) {
  const el = document.querySelector<HTMLElement>(`.messages [data-mid="${id}"]`);
  if (!el) return;
  el.scrollIntoView({ block: "center", behavior: "smooth" });
  el.classList.add("flash");
  window.setTimeout(() => el.classList.remove("flash"), 1500);
}

/* メニューを開くとき、ダブルクリックで選んだ単語の選択は解除する */
const openMenuFor = (h: Handlers, m: Msg, x: number, y: number) => {
  window.getSelection()?.removeAllRanges();
  h.onMenu(m, x, y);
};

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

/* アカウントのプルダウン（アバターの上に開く） */
function AccountPop({
  open,
  anchor,
  onClose,
  onView,
  plan,
  onLogout,
}: {
  open: boolean;
  anchor: Anchor;
  onClose: () => void;
  onView: (v: View) => void;
  plan: Plan;
  onLogout: () => void;
}) {
  const rows: { label: string; Icon: typeof I.GearIcon; view: View }[] = [
    { label: "設定", Icon: I.GearIcon, view: "settings" },
    { label: "使用状況", Icon: I.BoltIcon, view: "usage" },
    { label: "ヘルプ", Icon: I.HelpIcon, view: "help" },
  ];
  return (
    <Popover open={open} anchor={anchor} width={268} onClose={onClose} className="acct-pop">
      <div className="acct-head">
        <div className="acct-avatar">ユ</div>
        <div className="acct-id">
          <b>ユーザー</b>
          <small>user@example.com</small>
        </div>
      </div>

      <div className="plan">
        <div className="plan-text">
          <b>{PLAN_LABEL[plan]}</b>
          <small>{plan === "free" ? "基本機能をご利用中です" : "すべての機能をご利用中です"}</small>
        </div>
        <button
          className="pill-btn sm"
          onClick={() => {
            onView("plans");
            onClose();
          }}
        >
          {plan === "pro" ? "プランを管理" : "アップグレード"}
        </button>
      </div>

      {rows.map(({ label, Icon, view }) => (
        <button
          key={label}
          className="pop-item"
          role="menuitem"
          onClick={() => {
            onView(view);
            onClose();
          }}
        >
          <span className="pop-icon">
            <Icon size={16} />
          </span>
          <span>{label}</span>
        </button>
      ))}

      <div className="pop-sep" />

      <button
        className="pop-item danger"
        role="menuitem"
        onClick={() => {
          onClose();
          onLogout();
        }}
      >
        <span className="pop-icon">
          <I.LogoutIcon size={16} />
        </span>
        <span>ログアウト</span>
      </button>
    </Popover>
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
  const dt = useDoubleTap((x, y) => openMenuFor(h, m, x, y));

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
    <div className="msg user" data-mid={m.id} {...dt}>
      {m.reply && (
        <button className="msg-quote" onClick={() => jumpTo(m.reply!.id)}>
          <b>{m.reply.role === "user" ? "あなたのメッセージ" : "アシスタントの回答"}</b>
          <span>{m.reply.text}</span>
        </button>
      )}
      {m.atts && m.atts.length > 0 && <AttGrid atts={m.atts} />}
      {m.text}
    </div>
  );
}

function AssistantMessage({ m, h }: { m: Msg; h: Handlers }) {
  const [open, setOpen] = useState(false);
  const typing = !!m.animate && !m.text.includes("```");
  const [done, setDone] = useState(!typing);
  const [vote, setVote] = useState<null | "up" | "down">(null);
  const dt = useDoubleTap((x, y) => openMenuFor(h, m, x, y));

  return (
    <div className="msg assistant" data-mid={m.id} {...dt}>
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
        <I.LogoMark size={115} />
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

function RecentRow({
  chat,
  i,
  active,
  menuOn,
  renaming,
  tab,
  onSelect,
  onMore,
  onRename,
}: {
  chat: Chat;
  i: number;
  active: boolean;
  menuOn: boolean;
  renaming: boolean;
  tab: number;
  onSelect: (id: number) => void;
  onMore: (chat: Chat, r: DOMRect) => void;
  onRename: (id: number, title: string | null) => void;
}) {
  const [draft, setDraft] = useState(chat.title);
  const done = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!renaming) return;
    done.current = false;
    setDraft(chat.title);
    const t = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 40);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [renaming]);

  const commit = (value: string | null) => {
    if (done.current) return;
    done.current = true;
    onRename(chat.id, value);
  };

  if (renaming) {
    return (
      <li className="recent-row">
        <input
          ref={inputRef}
          className="recent-rename"
          value={draft}
          maxLength={40}
          aria-label="チャット名"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Enter") commit(draft.trim() || chat.title);
            if (e.key === "Escape") commit(null);
          }}
          onBlur={() => commit(draft.trim() || chat.title)}
        />
      </li>
    );
  }

  return (
    <li className={`recent-row ${menuOn ? "menu-on" : ""}`}>
      <button
        className={`recent-item ${active ? "active" : ""}`}
        style={{ "--i": i } as CSSProperties}
        onClick={() => onSelect(chat.id)}
        tabIndex={tab}
        title={chat.title}
      >
        <span className="recent-title">{chat.title}</span>
      </button>
      <button
        ref={moreRef}
        className="recent-more"
        aria-label="チャットのメニュー"
        tabIndex={tab}
        onClick={() => {
          if (moreRef.current) onMore(chat, moreRef.current.getBoundingClientRect());
        }}
      >
        <I.MoreIcon size={16} />
      </button>
    </li>
  );
}

type MenuTarget = { chat: Chat; anchor: Anchor; step: "root" | "move" };

function Sidebar({
  open,
  searchOpen,
  onToggleSearch,
  query,
  onQuery,
  chats,
  activeId,
  onSelectChat,
  onOpenResult,
  onNew,
  onToggle,
  view,
  onView,
  projects,
  renamingId,
  onStartRename,
  onRename,
  onMoveChat,
  onDeleteChat,
  plan,
  onLogout,
}: {
  open: boolean;
  searchOpen: boolean;
  onToggleSearch: () => void;
  query: string;
  onQuery: (q: string) => void;
  chats: Chat[];
  activeId: number;
  onSelectChat: (id: number) => void;
  onOpenResult: (chatId: number, msgId: number | null) => void;
  onNew: () => void;
  onToggle: () => void;
  view: View;
  onView: (v: View) => void;
  projects: Project[];
  renamingId: number | null;
  onStartRename: (id: number) => void;
  onRename: (id: number, title: string | null) => void;
  onMoveChat: (id: number, projectId: number | null) => void;
  onDeleteChat: (id: number) => void;
  plan: Plan;
  onLogout: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const avatarRef = useRef<HTMLButtonElement>(null);
  const morphTimer = useRef<number | null>(null);
  const [morph, setMorph] = useState(false);
  const [acctOpen, setAcctOpen] = useState(false);
  const [acctAnchor, setAcctAnchor] = useState<Anchor>({ x: 0, y: 0, above: true });
  const [menu, setMenu] = useState<MenuTarget | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!searchOpen) return;
    const t = window.setTimeout(() => inputRef.current?.focus(), 320);
    return () => window.clearTimeout(t);
  }, [searchOpen]);

  useEffect(() => {
    return () => {
      if (morphTimer.current) window.clearTimeout(morphTimer.current);
    };
  }, []);

  const tab = open ? 0 : -1;

  // ロゴを押すと開閉し、その間ロゴが矢印に変わってから戻る
  const onLogo = () => {
    setMorph(true);
    if (morphTimer.current) window.clearTimeout(morphTimer.current);
    morphTimer.current = window.setTimeout(() => setMorph(false), 650);
    onToggle();
  };

  const openAccount = () => {
    const r = avatarRef.current?.getBoundingClientRect();
    if (r) setAcctAnchor({ x: r.left, y: r.top, above: true });
    setAcctOpen((o) => !o);
  };

  const openMore = (chat: Chat, r: DOMRect) => {
    setMenu({ chat, anchor: { x: r.right - 220, y: r.bottom + 6, above: false }, step: "root" });
    setMenuOpen(true);
  };

  return (
    <aside
      className="sidebar"
      aria-hidden={!open}
      onClick={(e) => {
        // PCでは、サイドバーの何もない場所をタップしても開閉する
        if (!isDesktop()) return;
        const t = e.target as HTMLElement;
        if (t.closest("button, input, textarea, .pop, .pop-backdrop, .modal-root, .search-morph, .results")) return;
        onToggle();
      }}
    >
      <div className="brand">
        <button
          className={`logo-tile logo-btn ${morph ? "morph" : ""} ${open ? "" : "closed"}`}
          onClick={onLogo}
          aria-label={open ? "サイドバーを閉じる" : "サイドバーを開く"}
          aria-expanded={open}
          title={open ? "サイドバーを閉じる" : "サイドバーを開く"}
        >
          <span className="logo-face">
            <I.LogoMark size={36} />
          </span>
          <span className="logo-arrow" aria-hidden="true">
            <I.ChevronLeftIcon size={22} />
          </span>
        </button>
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

      <div className="side-mid">
        {searchOpen ? (
          <SearchResults q={query} chats={chats} onOpen={onOpenResult} />
        ) : (
          <>
            <nav className="side-nav">
              {NAV.map(({ label, Icon, view: nv }, i) => (
                <button
                  key={label}
                  className={`nav-item ${view === nv ? "active" : ""}`}
                  title={label}
                  style={{ "--i": i } as CSSProperties}
                  tabIndex={tab}
                  onClick={() => onView(nv)}
                >
                  <Icon size={20} />
                  <span className="label">{label}</span>
                </button>
              ))}
            </nav>

            <div className="side-history">
              <div className="recent-label">最近のチャット</div>
              <ul className="recent">
                {chats.map((c, i) => (
                  <RecentRow
                    key={c.id}
                    chat={c}
                    i={i}
                    active={c.id === activeId}
                    menuOn={menuOpen && menu?.chat.id === c.id}
                    renaming={renamingId === c.id}
                    tab={tab}
                    onSelect={onSelectChat}
                    onMore={openMore}
                    onRename={onRename}
                  />
                ))}
              </ul>
            </div>
          </>
        )}
      </div>

      <div className="side-foot">
        <button ref={avatarRef} className="avatar" aria-label="アカウント" aria-expanded={acctOpen} onClick={openAccount} tabIndex={tab}>
          <I.UserIcon size={20} />
        </button>
        <button className="new-chat" onClick={onNew} tabIndex={tab} title="新しいチャット">
          <I.ComposeIcon size={18} />
          <span className="label">新しいチャット</span>
        </button>
      </div>

      <AccountPop
        open={acctOpen}
        anchor={acctAnchor}
        onClose={() => setAcctOpen(false)}
        onView={onView}
        plan={plan}
        onLogout={onLogout}
      />

      {menu && (
        <Popover
          key={`${menu.chat.id}-${menu.step}`}
          open={menuOpen}
          anchor={menu.anchor}
          width={228}
          onClose={() => setMenuOpen(false)}
          className="menu-pop recent-pop"
        >
          {menu.step === "root" ? (
            <>
              <button
                className="pop-item"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onStartRename(menu.chat.id);
                }}
              >
                <span className="pop-icon">
                  <I.EditIcon size={16} />
                </span>
                <span>名前を編集</span>
              </button>
              <button className="pop-item" role="menuitem" onClick={() => setMenu({ ...menu, step: "move" })}>
                <span className="pop-icon">
                  <I.FolderIcon size={16} />
                </span>
                <span className="pop-name">プロジェクトに移動</span>
                <I.ChevronRightIcon size={15} />
              </button>
              <div className="pop-sep" />
              <button
                className="pop-item danger"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onDeleteChat(menu.chat.id);
                }}
              >
                <span className="pop-icon">
                  <I.TrashIcon size={16} />
                </span>
                <span>削除</span>
              </button>
            </>
          ) : (
            <>
              <div className="pop-title">移動先</div>
              {projects.length === 0 && <p className="pop-empty">プロジェクトがありません</p>}
              {projects.map((p) => (
                <button
                  key={p.id}
                  className="pop-item"
                  role="menuitemradio"
                  aria-checked={menu.chat.projectId === p.id}
                  onClick={() => {
                    setMenuOpen(false);
                    onMoveChat(menu.chat.id, p.id);
                  }}
                >
                  <span className="pop-icon">
                    <I.FolderIcon size={16} />
                  </span>
                  <span className="pop-name">{p.name}</span>
                  {menu.chat.projectId === p.id && <I.CheckIcon size={16} />}
                </button>
              ))}
              {menu.chat.projectId != null && (
                <button
                  className="pop-item"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onMoveChat(menu.chat.id, null);
                  }}
                >
                  <span className="pop-icon">
                    <I.CloseIcon size={14} />
                  </span>
                  <span>プロジェクトから外す</span>
                </button>
              )}
              <div className="pop-sep" />
              <button className="pop-item" role="menuitem" onClick={() => setMenu({ ...menu, step: "root" })}>
                <span className="pop-icon">
                  <I.ChevronRightIcon size={15} className="flip" />
                </span>
                <span>戻る</span>
              </button>
            </>
          )}
        </Popover>
      )}
    </aside>
  );
}

/* ==========================================================
   入力欄（1行バー・ドロップダウン・送信アニメーション）
   ========================================================== */

type PendingAtt = Att & { leaving?: boolean };

function Composer({
  thinking,
  offline,
  onSend,
  onVoice,
  replyTo,
  onClearReply,
}: {
  thinking: boolean;
  offline: boolean;
  onSend: (t: string, atts?: Att[]) => void;
  onVoice: () => void;
  replyTo: ReplyRef | null;
  onClearReply: () => void;
}) {
  const [text, setText] = useState("");
  const [atts, setAtts] = useState<PendingAtt[]>([]);
  const [plusOpen, setPlusOpen] = useState(false);
  const [plusAnchor, setPlusAnchor] = useState<Anchor>({ x: 0, y: 0, above: true });
  const [modelOpen, setModelOpen] = useState(false);
  const [modelAnchor, setModelAnchor] = useState<Anchor>({ x: 0, y: 0, above: true });
  const [modelIdx, setModelIdx] = useState(0);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const plusRef = useRef<HTMLButtonElement>(null);
  const modelRef = useRef<HTMLButtonElement>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const pending = useRef(false);
  const seq = useRef(0);
  const mic = useMicrophone();
  const preview = useContext(PreviewCtx);
  const hasText = text.trim().length > 0;

  // 返信先が決まったら、すぐ入力できるように入力欄へフォーカスする
  useEffect(() => {
    if (replyTo) taRef.current?.focus();
  }, [replyTo]);
  const canSend = hasText || atts.length > 0;

  const resize = () => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = `${Math.min(ta.scrollHeight, 160)}px`;
  };

  const addFiles = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    const added: PendingAtt[] = Array.from(list).map((f) => {
      seq.current += 1;
      const isImg = f.type.startsWith("image/");
      return {
        id: Date.now() + seq.current,
        name: f.name,
        kind: isImg ? "image" : "file",
        url: isImg ? URL.createObjectURL(f) : undefined,
      };
    });
    setAtts((xs) => [...xs, ...added]);
  };

  const removeAtt = (id: number) => {
    setAtts((xs) => xs.map((a) => (a.id === id ? { ...a, leaving: true } : a)));
    window.setTimeout(() => setAtts((xs) => xs.filter((a) => a.id !== id)), 220);
  };

  const submit = () => {
    const t = text.trim();
    if ((!t && atts.length === 0) || thinking || pending.current || offline) return;
    pending.current = true;
    const sent: Att[] = atts
      .filter((a) => !a.leaving)
      .map((a) => ({ id: a.id, name: a.name, kind: a.kind, url: a.url }));
    if (t) flyGhost(t, taRef.current);
    setText("");
    setAtts([]);
    requestAnimationFrame(resize);
    // 文字が飛んでいく途中で、メッセージ本体を表示する
    window.setTimeout(
      () => {
        onSend(t, sent.length > 0 ? sent : undefined);
        pending.current = false;
      },
      t ? 240 : 0,
    );
  };

  const anchorOf = (el: HTMLElement | null): Anchor | null => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left, y: r.top, above: true };
  };

  const inputs = { photo: photoRef, file: fileRef, camera: cameraRef } as const;

  return (
    <footer className="composer">
      <VoiceBeam stream={mic.stream} type="mobile" theme="dark" strength={0.8}>
        <BorderBeam size="md" colorVariant="mono" strength={0.45} active={thinking} theme="dark">
          <div className="card">
            {replyTo && (
              <div className="reply-chip">
                <span className="reply-bar" />
                <div className="reply-text">
                  <b>{replyTo.role === "user" ? "あなたのメッセージに返信" : "アシスタントの回答に返信"}</b>
                  <small>{replyTo.text}</small>
                </div>
                <button className="reply-x" onClick={onClearReply} aria-label="返信を取り消す">
                  <I.CloseIcon size={10} />
                </button>
              </div>
            )}
            {atts.length > 0 && (
              <div className="att-tray">
                {atts.map((a) => (
                  <div key={a.id} className={`att-chip ${a.leaving ? "leaving" : ""}`}>
                    {a.kind === "image" && a.url ? (
                      <button className="att-thumb" onClick={() => preview(a)} aria-label={`${a.name}を拡大`}>
                        <img src={a.url} alt={a.name} />
                      </button>
                    ) : (
                      <span className="att-doc">
                        <I.FileIcon size={18} />
                        <small>{a.name}</small>
                      </span>
                    )}
                    <button className="att-x" onClick={() => removeAtt(a.id)} aria-label="取り消す">
                      <I.CloseIcon size={10} />
                    </button>
                  </div>
                ))}
              </div>
            )}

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
                  className={`send-btn ${canSend ? "" : "is-off"}`}
                  onClick={submit}
                  disabled={thinking || !canSend || offline}
                  aria-label="送信"
                  tabIndex={canSend ? 0 : -1}
                >
                  <I.ArrowUpIcon size={18} />
                </button>
                <button
                  className={`voice-pill ${canSend ? "is-off" : ""}`}
                  onClick={onVoice}
                  aria-label="音声チャットを開始"
                  tabIndex={canSend ? -1 : 0}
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

      <input ref={photoRef} type="file" accept="image/*" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
      <input ref={fileRef} type="file" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />

      <Popover open={plusOpen} anchor={plusAnchor} width={276} onClose={() => setPlusOpen(false)} className="menu-pop plus-pop">
        <div className="pop-title">添付</div>
        {ATTACH_ITEMS.map(({ label, desc, Icon, tone, pick }) => (
          <button
            key={label}
            className="pop-item rich"
            role="menuitem"
            onClick={() => {
              setPlusOpen(false);
              inputs[pick].current?.click();
            }}
          >
            <span className={`pop-icon tone-${tone}`}>
              <Icon size={18} />
            </span>
            <span className="pop-text">
              <b>{label}</b>
              <small>{desc}</small>
            </span>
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
            <ThinkingOrb state={ORB_STATE.searching} size={20} theme="dark" />
            <span>考えています</span>
            <span className="dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          </div>
        )}
      </div>

      <Composer
        thinking={thinking}
        offline={offline}
        onSend={h.onSend}
        onVoice={h.onVoice}
        replyTo={h.replyTo}
        onClearReply={h.onClearReply}
      />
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
              <ThinkingOrb state={phase === "thinking" ? ORB_STATE.searching : ORB_STATE.breathing} size={64} theme="dark" />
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
   v13：ページ・モーダル・ライトボックス・添付の表示
   ========================================================== */

const PLAN_LABEL: Record<Plan, string> = {
  free: "無料プラン",
  plus: "Plus プラン",
  pro: "Pro プラン",
};

const PLANS: { id: Plan; name: string; price: string; note: string; items: string[] }[] = [
  { id: "free", name: "無料", price: "¥0", note: "まずはお試しに", items: ["基本のチャット", "音声チャット（1日10分）", "画像の添付（1日5枚）"] },
  { id: "plus", name: "Plus", price: "¥2,900", note: "/月（表示用の仮の価格）", items: ["高速モデルを優先", "音声チャット 無制限", "自動化 10件まで", "プロジェクト 無制限"] },
  { id: "pro", name: "Pro", price: "¥4,900", note: "/月（表示用の仮の価格）", items: ["すべてのモデル", "自動化 無制限", "新機能への早期アクセス", "優先サポート"] },
];

const AUTOMATIONS: Automation[] = [
  { id: 1, name: "毎朝の天気チェック", desc: "毎日 7:00 ・ その日の天気を通知します", on: true },
  { id: 2, name: "ニュースの要約", desc: "平日 8:00 ・ 気になる話題を3件まとめます", on: true },
  { id: 3, name: "週末の振り返り", desc: "毎週金曜 17:00 ・ 今週のメモを整理します", on: false },
];
const FREQS = ["毎日", "平日", "毎週金曜"];

const LIBRARY = [
  { id: 1, kind: "文書", title: "旅行の持ち物リスト", date: "12/18" },
  { id: 2, kind: "コード", title: "APIキーの保存方法", date: "12/16" },
  { id: 3, kind: "メモ", title: "週末の過ごし方", date: "12/10" },
  { id: 4, kind: "文書", title: "引っ越しの手続きメモ", date: "11/28" },
  { id: 5, kind: "画像", title: "部屋のレイアウト案", date: "11/20" },
];
const LIB_KINDS = ["すべて", "文書", "コード", "メモ", "画像"];
const KIND_ICON: Record<string, typeof I.FileIcon> = {
  文書: I.FileIcon,
  コード: I.CodeIcon,
  メモ: I.BulbIcon,
  画像: I.ImageIcon,
};

const PROJECT_SEED: Project[] = [
  { id: 1, name: "引っ越し準備", desc: "物件探しと手続きのまとめ" },
  { id: 2, name: "英語学習", desc: "毎日の表現と復習メモ" },
  { id: 3, name: "家庭菜園", desc: "育てている野菜の記録" },
];

const BOTS = [
  { id: 1, name: "旅行アシスタント", desc: "旅程づくりや移動手段の相談に", tag: "旅行" },
  { id: 2, name: "文章校正", desc: "メールや文書の言い回しを整えます", tag: "仕事" },
  { id: 3, name: "レシピ提案", desc: "冷蔵庫の材料から献立を考えます", tag: "料理" },
];

const FAQ = [
  { q: "チャットを削除するには？", a: "最近のチャットの「…」から削除できます。メッセージを長押し（PCは右クリック）して消すこともできます。" },
  { q: "音声チャットの使い方は？", a: "入力欄の「話す」を押すと、音声で会話できます。「テキストに戻る」で元に戻せます。" },
  { q: "プランを変更するには？", a: "左下のアカウントを開き、「アップグレード」から変更できます。" },
  { q: "回答が途中で止まるときは？", a: "ネットの接続を確認してから、回答の下の再生成ボタンを押してください。" },
];

/* 添付画像の拡大表示（メッセージや入力欄のどこからでも呼べるように） */
const PreviewCtx = createContext<(a: Att) => void>(() => {});

function AttGrid({ atts }: { atts: Att[] }) {
  const preview = useContext(PreviewCtx);
  return (
    <div className="att-grid">
      {atts.map((a, i) =>
        a.kind === "image" && a.url ? (
          <button
            key={a.id}
            className="att-img"
            style={{ "--i": i } as CSSProperties}
            onClick={() => preview(a)}
            aria-label={`${a.name}を拡大`}
          >
            <img src={a.url} alt={a.name} />
          </button>
        ) : (
          <span key={a.id} className="att-file-pill" style={{ "--i": i } as CSSProperties}>
            <I.FileIcon size={15} />
            <span>{a.name}</span>
          </span>
        ),
      )}
    </div>
  );
}

function Lightbox({ att, onClose }: { att: Att | null; onClose: () => void }) {
  const [last, setLast] = useState<Att | null>(att);
  const [zoom, setZoom] = useState(false);
  const { present, leaving } = usePresence(!!att, 240);
  if (att && att !== last) {
    setLast(att);
    setZoom(false);
  }

  useEffect(() => {
    if (!att) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [att, onClose]);

  if (!present || !last) return null;
  const isImg = last.kind === "image" && !!last.url;

  return createPortal(
    <div className={`lightbox ${leaving ? "leaving" : ""}`} role="dialog" aria-modal="true" aria-label={last.name}>
      <div
        className={`lb-stage ${zoom ? "zoomed" : ""}`}
        onClick={(e) => {
          // 画像をタップで拡大・縮小、それ以外の場所をタップで閉じる
          if (isImg && e.target instanceof HTMLImageElement) setZoom((z) => !z);
          else onClose();
        }}
      >
        {isImg ? (
          <img src={last.url} alt={last.name} draggable={false} />
        ) : (
          <div className="lb-file">
            <I.FileIcon size={44} />
            <b>{last.name}</b>
          </div>
        )}
      </div>
      <button className="lb-close" onClick={onClose} aria-label="閉じる">
        <I.CloseIcon size={13} />
      </button>
      <p className="lb-hint">{isImg ? (zoom ? "タップで元に戻す" : "画像をタップで拡大") : ""}</p>
    </div>,
    document.body,
  );
}

function Modal({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const { present, leaving } = usePresence(open, 260);

  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);

  if (!present) return null;
  return createPortal(
    <div className={`modal-root ${leaving ? "leaving" : ""}`}>
      <div className="modal-backdrop" onClick={onClose} />
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-title">
          <h3>{title}</h3>
          <button className="circle-btn sm" onClick={onClose} aria-label="閉じる">
            <I.CloseIcon size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="field">
      <span>{label}</span>
      {children}
    </div>
  );
}

function PageShell({ title, desc, action, children }: { title: string; desc: string; action?: ReactNode; children: ReactNode }) {
  return (
    <div className="page-scroll">
      <div className="page-inner">
        <div className="page-head">
          <div className="page-head-text">
            <h2>{title}</h2>
            <p>{desc}</p>
          </div>
          {action}
        </div>
        {children}
      </div>
    </div>
  );
}

function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button role="switch" aria-checked={on} aria-label={label} className={`switch ${on ? "on" : ""}`} onClick={() => onChange(!on)}>
      <span className="knob" />
    </button>
  );
}

function SetGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="set-group">
      <h3>{title}</h3>
      <div className="set-card">{children}</div>
    </section>
  );
}

function SetRow({
  label,
  desc,
  value,
  right,
  onClick,
  danger,
  Icon,
}: {
  label: string;
  desc?: string;
  value?: string;
  right?: ReactNode;
  onClick?: () => void;
  danger?: boolean;
  Icon?: typeof I.GearIcon;
}) {
  const inner = (
    <>
      {Icon && (
        <span className="row-icon">
          <Icon size={17} />
        </span>
      )}
      <span className="row-text">
        <b>{label}</b>
        {desc && <small>{desc}</small>}
      </span>
      {value && <span className="row-value">{value}</span>}
      {right}
      {onClick && !right && <I.ChevronRightIcon size={16} className="row-chev" />}
    </>
  );
  const cls = `set-row ${danger ? "danger" : ""}`;
  return onClick ? (
    <button className={cls} onClick={onClick}>
      {inner}
    </button>
  ) : (
    <div className={cls}>{inner}</div>
  );
}

function AutomationPage({
  automations,
  setAutomations,
  flash,
}: {
  automations: Automation[];
  setAutomations: (f: (xs: Automation[]) => Automation[]) => void;
  flash: (t: string) => void;
}) {
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [freq, setFreq] = useState(FREQS[0]);
  const [time, setTime] = useState("08:00");

  const close = () => setCreating(false);
  const create = () => {
    const n = name.trim();
    if (!n) return;
    const detail = note.trim() ? ` ・ ${note.trim()}` : "";
    setAutomations((xs) => [{ id: Date.now(), name: n, desc: `${freq} ${time}${detail}`, on: true }, ...xs]);
    setName("");
    setNote("");
    setCreating(false);
    flash("自動化を作成しました");
  };

  return (
    <PageShell
      title="自動化"
      desc="決まった時間に、Claude が自動で作業します"
      action={
        <button className="pill-btn sm" onClick={() => setCreating(true)}>
          <I.PlusIcon size={15} />
          <span>新規作成</span>
        </button>
      }
    >
      {automations.length === 0 ? (
        <p className="page-empty">自動化はまだありません</p>
      ) : (
        <div className="set-card">
          {automations.map((a, i) => (
            <div key={a.id} className="set-row" style={{ "--i": i } as CSSProperties}>
              <span className="row-icon">
                <I.AutomationIcon size={17} />
              </span>
              <span className="row-text">
                <b>{a.name}</b>
                <small>{a.desc}</small>
              </span>
              <Switch
                label={a.name}
                on={a.on}
                onChange={(v) => setAutomations((xs) => xs.map((x) => (x.id === a.id ? { ...x, on: v } : x)))}
              />
            </div>
          ))}
        </div>
      )}

      <Modal open={creating} title="自動化を作成" onClose={close}>
        <Field label="名前">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="例：毎朝のニュース" maxLength={30} autoFocus />
        </Field>
        <Field label="内容">
          <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="例：気になる話題を3件まとめる" />
        </Field>
        <Field label="頻度">
          <div className="seg">
            {FREQS.map((f) => (
              <button key={f} className={freq === f ? "on" : ""} onClick={() => setFreq(f)}>
                {f}
              </button>
            ))}
          </div>
        </Field>
        <Field label="時刻">
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </Field>
        <div className="modal-actions">
          <button className="ghost-pill sm" onClick={close}>
            キャンセル
          </button>
          <button className="pill-btn sm" disabled={!name.trim()} onClick={create}>
            作成する
          </button>
        </div>
      </Modal>
    </PageShell>
  );
}

function LibraryPage() {
  const [kind, setKind] = useState("すべて");
  const [q, setQ] = useState("");
  const list = LIBRARY.filter((x) => (kind === "すべて" || x.kind === kind) && x.title.includes(q.trim()));
  return (
    <PageShell title="ライブラリ" desc="保存したファイルや回答をまとめて見られます">
      <label className="lib-search">
        <I.SearchIcon size={16} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ライブラリを検索" />
      </label>
      <div className="tabs-row">
        {LIB_KINDS.map((k) => (
          <button key={k} className={`tab ${kind === k ? "on" : ""}`} onClick={() => setKind(k)}>
            {k}
          </button>
        ))}
      </div>
      {list.length === 0 ? (
        <p className="page-empty">該当するものがありません</p>
      ) : (
        <div className="card-grid">
          {list.map((x, i) => {
            const Icon = KIND_ICON[x.kind];
            return (
              <button key={x.id} className="card-item" style={{ "--i": i } as CSSProperties}>
                <span className="tile tone-blue">
                  <Icon size={18} />
                </span>
                <b>{x.title}</b>
                <small>
                  {x.kind} ・ {x.date}
                </small>
              </button>
            );
          })}
        </div>
      )}
    </PageShell>
  );
}

function ProjectCard({
  p,
  i,
  chats,
  onNewChat,
  onOpenChat,
}: {
  p: Project;
  i: number;
  chats: Chat[];
  onNewChat: (projectId: number) => void;
  onOpenChat: (id: number) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="card-item" style={{ "--i": i } as CSSProperties}>
      <div className="card-top">
        <span className="tile tone-violet">
          <I.FolderIcon size={18} />
        </span>
        <span className="meta">{chats.length}件</span>
      </div>
      <b>{p.name}</b>
      <small>{p.desc}</small>
      <div className={`collapse ${open ? "open" : ""} proj-collapse`}>
        <div className="inner">
          {chats.length === 0 ? (
            <p className="proj-empty">まだチャットがありません</p>
          ) : (
            <ul className="proj-chats">
              {chats.map((c) => (
                <li key={c.id}>
                  <button onClick={() => onOpenChat(c.id)}>{c.title}</button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <div className="card-foot">
        <button className="ghost-pill sm" onClick={() => setOpen((o) => !o)}>
          {open ? "閉じる" : "チャット一覧"}
        </button>
        <button className="ghost-pill sm" onClick={() => onNewChat(p.id)}>
          チャットを開始
        </button>
      </div>
    </div>
  );
}

function ProjectsPage({
  projects,
  chats,
  onCreate,
  onNewChat,
  onOpenChat,
  flash,
}: {
  projects: Project[];
  chats: Chat[];
  onCreate: (name: string) => void;
  onNewChat: (projectId: number) => void;
  onOpenChat: (id: number) => void;
  flash: (t: string) => void;
}) {
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const close = () => setCreating(false);
  const create = () => {
    const n = name.trim();
    if (!n) return;
    onCreate(n);
    flash(`「${n}」を作成しました`);
    setName("");
    setCreating(false);
  };

  return (
    <PageShell
      title="プロジェクト"
      desc="テーマごとにチャットをまとめます"
      action={
        <button className="pill-btn sm" onClick={() => setCreating(true)}>
          <I.PlusIcon size={15} />
          <span>新規作成</span>
        </button>
      }
    >
      {projects.length === 0 ? (
        <p className="page-empty">プロジェクトはまだありません</p>
      ) : (
        <div className="card-grid">
          {projects.map((p, i) => (
            <ProjectCard
              key={p.id}
              p={p}
              i={i}
              chats={chats.filter((c) => c.projectId === p.id)}
              onNewChat={onNewChat}
              onOpenChat={onOpenChat}
            />
          ))}
        </div>
      )}

      <Modal open={creating} title="プロジェクトを作成" onClose={close}>
        <Field label="名前">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="例：旅行の計画" maxLength={30} autoFocus />
        </Field>
        <div className="modal-actions">
          <button className="ghost-pill sm" onClick={close}>
            キャンセル
          </button>
          <button className="pill-btn sm" disabled={!name.trim()} onClick={create}>
            作成する
          </button>
        </div>
      </Modal>
    </PageShell>
  );
}

function BotsPage({ onNewChat }: { onNewChat: () => void }) {
  return (
    <PageShell title="Bot" desc="目的に合わせた専用の Bot と話せます">
      <div className="card-grid">
        {BOTS.map((b, i) => (
          <div key={b.id} className="card-item" style={{ "--i": i } as CSSProperties}>
            <div className="card-top">
              <span className="tile tone-amber">
                <I.BotIcon size={18} />
              </span>
              <span className="tag">{b.tag}</span>
            </div>
            <b>{b.name}</b>
            <small>{b.desc}</small>
            <div className="card-foot">
              <span />
              <button className="ghost-pill sm" onClick={() => onNewChat()}>
                話しかける
              </button>
            </div>
          </div>
        ))}
      </div>
    </PageShell>
  );
}

function PlansPage({ plan, onPlan }: { plan: Plan; onPlan: (p: Plan) => void }) {
  return (
    <PageShell title="プラン" desc="使い方に合わせて選べます">
      <div className="card-grid">
        {PLANS.map((p, i) => {
          const current = p.id === plan;
          return (
            <div key={p.id} className={`card-item plan-card ${current ? "current" : ""}`} style={{ "--i": i } as CSSProperties}>
              <div className="card-top">
                <span className="plan-name">{p.name}</span>
                {current && <span className="tag on-tag">利用中</span>}
              </div>
              <div className="plan-price">
                <b>{p.price}</b>
                <small>{p.note}</small>
              </div>
              <ul className="plan-items">
                {p.items.map((t) => (
                  <li key={t}>
                    <I.CheckIcon size={14} />
                    <span>{t}</span>
                  </li>
                ))}
              </ul>
              <div className="card-foot">
                <span />
                <button className={`${current ? "ghost-pill" : "pill-btn"} sm`} disabled={current} onClick={() => onPlan(p.id)}>
                  {current ? "現在のプラン" : "このプランにする"}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </PageShell>
  );
}

function SettingsPage({ flash }: { flash: (t: string) => void }) {
  const [voice, setVoice] = useState(true);
  const [notifyReply, setNotifyReply] = useState(true);
  const [notifyAuto, setNotifyAuto] = useState(false);
  const [saveHistory, setSaveHistory] = useState(true);
  return (
    <PageShell title="設定" desc="表示・通知・データの設定を変更できます">
      <SetGroup title="一般">
        <SetRow Icon={I.GearIcon} label="言語" value="日本語" onClick={() => flash("言語の変更は準備中です")} />
        <SetRow label="テーマ" value="ダーク" onClick={() => flash("テーマの変更は準備中です")} />
        <SetRow label="既定のモデル" value="ファスト" onClick={() => flash("既定のモデルの変更は準備中です")} />
      </SetGroup>
      <SetGroup title="回答と音声">
        <SetRow label="回答を読み上げる" desc="音声チャットで、回答を声で聞けます" right={<Switch label="回答を読み上げる" on={voice} onChange={setVoice} />} />
      </SetGroup>
      <SetGroup title="通知">
        <SetRow label="新しい返信の通知" right={<Switch label="新しい返信の通知" on={notifyReply} onChange={setNotifyReply} />} />
        <SetRow label="自動化の結果の通知" right={<Switch label="自動化の結果の通知" on={notifyAuto} onChange={setNotifyAuto} />} />
      </SetGroup>
      <SetGroup title="データ">
        <SetRow
          label="チャット履歴を保存"
          desc="オフにすると、新しい会話は履歴に残りません"
          right={<Switch label="チャット履歴を保存" on={saveHistory} onChange={setSaveHistory} />}
        />
        <SetRow label="すべての履歴を削除" danger onClick={() => flash("履歴を削除しました（モック）")} />
      </SetGroup>
    </PageShell>
  );
}

function UsagePage() {
  return (
    <PageShell title="使用状況" desc="今月の利用量と、プランの上限">
      <div className="meter-card">
        <div className="meter-top">
          <b>無料プラン</b>
          <span>62%</span>
        </div>
        <div className="meter">
          <span style={{ width: "62%" }} />
        </div>
        <small>今月の上限のうち 62% を使っています。1月1日にリセットされます。</small>
      </div>
      <div className="stat-grid">
        {[
          ["42", "チャット"],
          ["1h 20m", "音声チャット"],
          ["6", "画像の解析"],
        ].map(([n, l]) => (
          <div key={l} className="stat">
            <b>{n}</b>
            <small>{l}</small>
          </div>
        ))}
      </div>
    </PageShell>
  );
}

function HelpPage({ flash }: { flash: (t: string) => void }) {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <PageShell title="ヘルプ" desc="よくある質問">
      <div className="set-card">
        {FAQ.map((f, i) => (
          <div key={f.q} className="faq">
            <button className="set-row faq-q" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
              <span className="row-text">
                <b>{f.q}</b>
              </span>
              <I.ChevronDownIcon size={15} className={`row-chev chev ${open === i ? "rot" : ""}`} />
            </button>
            <div className={`collapse ${open === i ? "open" : ""}`}>
              <div className="inner">
                <p className="faq-a">{f.a}</p>
              </div>
            </div>
          </div>
        ))}
      </div>
      <div className="set-group" style={{ marginTop: 18 }}>
        <div className="set-card">
          <SetRow label="お問い合わせ" desc="解決しないときは、こちらから" onClick={() => flash("お問い合わせフォームは準備中です")} />
        </div>
      </div>
    </PageShell>
  );
}

type PagesProps = {
  view: Exclude<View, "chat">;
  chats: Chat[];
  projects: Project[];
  onCreateProject: (name: string) => void;
  automations: Automation[];
  setAutomations: (f: (xs: Automation[]) => Automation[]) => void;
  plan: Plan;
  onPlan: (p: Plan) => void;
  onNewChat: (projectId?: number | null) => void;
  onOpenChat: (id: number) => void;
  flash: (t: string) => void;
};

function Pages(p: PagesProps) {
  switch (p.view) {
    case "automation":
      return <AutomationPage automations={p.automations} setAutomations={p.setAutomations} flash={p.flash} />;
    case "library":
      return <LibraryPage />;
    case "projects":
      return (
        <ProjectsPage
          projects={p.projects}
          chats={p.chats}
          onCreate={p.onCreateProject}
          onNewChat={(pid) => p.onNewChat(pid)}
          onOpenChat={p.onOpenChat}
          flash={p.flash}
        />
      );
    case "bots":
      return <BotsPage onNewChat={() => p.onNewChat()} />;
    case "plans":
      return <PlansPage plan={p.plan} onPlan={p.onPlan} />;
    case "settings":
      return <SettingsPage flash={p.flash} />;
    case "usage":
      return <UsagePage />;
    case "help":
      return <HelpPage flash={p.flash} />;
  }
}

/* ==========================================================
   アプリ本体
   ========================================================== */

export default function App() {
  const [chats, setChats] = useState<Chat[]>(() => [{ id: 0, title: "新しいチャット", messages: [] }, ...seedChats]);
  const [activeId, setActiveId] = useState(0);
  const [view, setView] = useState<View>("chat");
  const [projects, setProjects] = useState<Project[]>(() => PROJECT_SEED);
  const [automations, setAutomations] = useState<Automation[]>(() => AUTOMATIONS);
  const [plan, setPlan] = useState<Plan>("free");
  const [loggedIn, setLoggedIn] = useState(true);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [lightbox, setLightbox] = useState<Att | null>(null);
  const [renamingId, setRenamingId] = useState<number | null>(null);
  const [replyTo, setReplyTo] = useState<ReplyRef | null>(null);
  const [tip, setTip] = useState<Tip | null>(null);
  const [sideOpen, setSideOpen] = useState(() => {
    const p = new URLSearchParams(window.location.search).get("side");
    return p === "1" || (p === null && isDesktop());
  });
  const [voiceOpen, setVoiceOpen] = useState(() => new URLSearchParams(window.location.search).get("tab") === "voice");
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
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const wheelAt = useRef(0);
  const active = chats.find((c) => c.id === activeId) ?? chats[0];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (!isDesktop()) setSideOpen(false);
      setVoiceOpen(false);
      setSearchOpen(false);
      setQuery("");
      setRenamingId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const flash = (t: string) => {
    setToast({ t, k: Date.now() });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 1600);
  };

  /* ---- スワイプ：スマホは画面のどこからでも、PCはサイドバー上で ---- */
  const setP = (p: number) => shellRef.current?.style.setProperty("--p", String(p));

  const onTouchStart = (e: TouchEvent) => {
    if (isDesktop()) {
      const tg = e.target as HTMLElement;
      if (!tg.closest?.(".sidebar") || tg.closest?.("input, textarea")) return;
      const t = e.touches[0];
      swipe.current = { x: t.clientX, y: t.clientY };
      return;
    }
    if (voiceOpen) return;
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
    if (isDesktop()) {
      const s = swipe.current;
      swipe.current = null;
      if (!s) return;
      const last = e.changedTouches[0];
      const dx = last.clientX - s.x;
      const dy = last.clientY - s.y;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) setSideOpen(dx > 0);
      return;
    }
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

  /* PCでトラックパッドの横スワイプでも開閉する（サイドバー上で） */
  const onWheel = (e: RWheelEvent<HTMLDivElement>) => {
    if (!isDesktop()) return;
    if (!(e.target as HTMLElement).closest(".sidebar")) return;
    if (Math.abs(e.deltaX) < 24 || Math.abs(e.deltaX) < Math.abs(e.deltaY)) return;
    const now = Date.now();
    if (now - wheelAt.current < 700) return;
    wheelAt.current = now;
    setSideOpen(e.deltaX < 0);
  };

  /* ---- チャット操作 ---- */
  const newChat = (projectId: number | null = null) => {
    const id = Date.now();
    setChats((cs) => [{ id, title: "新しいチャット", messages: [], projectId }, ...cs]);
    setActiveId(id);
    setView("chat");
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

  const send = (chatId: number, text: string, atts?: Att[], reply?: ReplyRef) => {
    if (thinkingFor !== null) return;
    setChats((cs) =>
      cs.map((c) =>
        c.id === chatId
          ? {
              ...c,
              title: c.messages.length === 0 ? (text || "添付ファイル").slice(0, 16) : c.title,
              messages: [...c.messages, { id: Date.now(), role: "user", text, atts, reply }],
            }
          : c,
      ),
    );
    respond(chatId, text || "添付ファイル");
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

  /* ---- 最近のチャットの「…」メニューの操作 ---- */
  const renameChat = (id: number, title: string | null) => {
    if (title !== null && title.trim()) {
      const t = title.trim();
      setChats((cs) => cs.map((c) => (c.id === id ? { ...c, title: t } : c)));
    }
    setRenamingId(null);
  };

  const moveChat = (id: number, projectId: number | null) => {
    setChats((cs) => cs.map((c) => (c.id === id ? { ...c, projectId } : c)));
    const name = projectId === null ? null : projects.find((p) => p.id === projectId)?.name;
    flash(name ? `「${name}」に移動しました` : "プロジェクトから外しました");
  };

  const deleteChat = (id: number) => {
    const rest = chats.filter((c) => c.id !== id);
    const fresh: Chat = { id: Date.now(), title: "新しいチャット", messages: [], projectId: null };
    const list = rest.length > 0 ? rest : [fresh];
    setChats(list);
    if (activeId === id) setActiveId(list[0].id);
    setRenamingId(null);
    flash("削除しました");
  };

  const menuItems: MenuItem[] = menu
    ? menu.msg.role === "user"
      ? [
          { label: "返信", Icon: I.ReplyIcon, fn: () => setReplyTo({ id: menu.msg.id, role: menu.msg.role, text: menu.msg.text.slice(0, 160) }) },
          { label: "編集", Icon: I.EditIcon, fn: () => setEditingId(menu.msg.id) },
          { label: "コピー", Icon: I.CopyIcon, fn: () => copy(menu.msg.text) },
          { label: "削除", Icon: I.TrashIcon, fn: () => removeMsg(menu.msg.id), danger: true },
        ]
      : [
          { label: "返信", Icon: I.ReplyIcon, fn: () => setReplyTo({ id: menu.msg.id, role: menu.msg.role, text: menu.msg.text.slice(0, 160) }) },
          { label: "コピー", Icon: I.CopyIcon, fn: () => copy(menu.msg.text) },
          { label: "共有", Icon: I.ShareIcon, fn: () => share(menu.msg.text) },
          { label: "再生成", Icon: I.RefreshIcon, fn: () => regen(menu.msg.id) },
          { label: "削除", Icon: I.TrashIcon, fn: () => removeMsg(menu.msg.id), danger: true },
        ]
    : [];

  const preview = (a: Att) => setLightbox(a);

  /* 文字を選ぶと、近くに「返信」が出る */
  useEffect(() => {
    const onSel = () => {
      const sel = window.getSelection();
      const an = sel?.anchorNode;
      const el = an instanceof Element ? an : an?.parentElement;
      const mEl = el?.closest<HTMLElement>("[data-mid]");
      const text = sel?.toString().trim() ?? "";
      const focusedField = document.activeElement?.matches("textarea, input");
      if (!sel || sel.isCollapsed || !text || !mEl || !mEl.closest(".messages") || focusedField) {
        setTip(null);
        return;
      }
      const rect = sel.getRangeAt(0).getBoundingClientRect();
      setTip({
        text: text.slice(0, 160),
        id: Number(mEl.dataset.mid),
        role: mEl.classList.contains("user") ? "user" : "assistant",
        x: rect.left + rect.width / 2,
        y: rect.top,
      });
    };
    // スクロールしたら位置がずれるので消す
    const onScroll = () => setTip(null);
    document.addEventListener("selectionchange", onSel);
    document.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("selectionchange", onSel);
      document.removeEventListener("scroll", onScroll, true);
    };
  }, []);

  const handlers: Handlers = {
    onSend: (t, atts) => {
      send(active.id, t, atts, replyTo ?? undefined);
      setReplyTo(null);
    },
    replyTo,
    onClearReply: () => setReplyTo(null),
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
    setView("chat");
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
    <PreviewCtx.Provider value={preview}>
      <div
        ref={shellRef}
        className={`shell ${sideOpen ? "side-open" : ""} ${dragging ? "dragging" : ""}`}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchEnd}
        onWheel={onWheel}
      >
        <Sidebar
          open={sideOpen}
          searchOpen={searchOpen}
          onToggleSearch={toggleSearch}
          query={query}
          onQuery={setQuery}
          chats={chats}
          activeId={active.id}
          onSelectChat={(id) => {
            setActiveId(id);
            setView("chat");
            setFocusId(null);
            setEditingId(null);
            setRenamingId(null);
            if (!isDesktop()) setSideOpen(false);
          }}
          onOpenResult={openResult}
          onToggle={() => setSideOpen((o) => !o)}
          onNew={() => {
            newChat();
            if (!isDesktop()) setSideOpen(false);
          }}
          view={view}
          onView={(v) => {
            setView(v);
            if (!isDesktop()) setSideOpen(false);
          }}
          projects={projects}
          renamingId={renamingId}
          onStartRename={(id) => setRenamingId(id)}
          onRename={renameChat}
          onMoveChat={moveChat}
          onDeleteChat={deleteChat}
          plan={plan}
          onLogout={() => setLogoutOpen(true)}
        />
        <div className="scrim" onClick={() => setSideOpen(false)} aria-hidden="true" />

        <main className="panel" aria-hidden={voiceOpen}>
          <header className="topbar">
            <button className="circle-btn menu-btn" onClick={() => setSideOpen((o) => !o)} aria-label="サイドバーを開閉">
              <I.MenuIcon size={19} />
            </button>
            <div className="title" key={view === "chat" ? active.title : view}>
              {view === "chat" ? active.title : VIEW_TITLE[view]}
            </div>
            <button className="circle-btn" onClick={() => newChat()} aria-label="新しいチャット">
              <I.ComposeIcon size={18} />
            </button>
          </header>

          {view === "chat" ? (
            <ChatScreen
              chat={active}
              thinking={thinkingFor === active.id}
              editingId={editingId}
              focusId={focusId}
              offline={!online}
              h={handlers}
            />
          ) : (
            <Pages
              view={view}
              chats={chats}
              projects={projects}
              onCreateProject={(name) =>
                setProjects((ps) => [...ps, { id: Date.now(), name, desc: "チャットを整理するプロジェクト" }])
              }
              automations={automations}
              setAutomations={setAutomations}
              plan={plan}
              onPlan={(p) => {
                setPlan(p);
                flash(`${PLAN_LABEL[p]}に変更しました`);
              }}
              onNewChat={(pid) => newChat(pid ?? null)}
              onOpenChat={(id) => {
                setActiveId(id);
                setView("chat");
                setFocusId(null);
                setEditingId(null);
              }}
              flash={flash}
            />
          )}
        </main>

        <VoiceSheet open={voiceOpen} onClose={() => setVoiceOpen(false)} />

        <Lightbox att={lightbox} onClose={() => setLightbox(null)} />

        <Modal open={logoutOpen} title="ログアウトしますか？" onClose={() => setLogoutOpen(false)}>
          <p className="modal-text">ログアウトすると、この端末からアカウントが外れます。</p>
          <div className="modal-actions">
            <button className="ghost-pill sm" onClick={() => setLogoutOpen(false)}>
              キャンセル
            </button>
            <button
              className="pill-btn sm danger-btn"
              onClick={() => {
                setLogoutOpen(false);
                setLoggedIn(false);
              }}
            >
              ログアウト
            </button>
          </div>
        </Modal>

        {!loggedIn && (
          <div className="logged-out" role="dialog" aria-label="ログアウト">
            <div className="lo-logo">
              <I.LogoMark size={96} />
            </div>
            <h2>ログアウトしました</h2>
            <p>またのご利用をお待ちしています</p>
            <button
              className="pill-btn"
              onClick={() => {
                setLoggedIn(true);
                flash("ログインしました");
              }}
            >
              ログイン
            </button>
          </div>
        )}

        {menu && (
          <Popover open={menuOpen} anchor={{ x: menu.x, y: menu.y, above: false }} width={190} onClose={() => setMenuOpen(false)} className="ctx-pop">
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

        {tip && (
          <div className="reply-tip" style={{ left: tip.x, top: tip.y }}>
            <button
              className="reply-tip-btn"
              onMouseDown={(e) => e.preventDefault()}
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => {
                setReplyTo({ id: tip.id, role: tip.role, text: tip.text });
                setTip(null);
                window.getSelection()?.removeAllRanges();
              }}
            >
              <I.ReplyIcon size={15} />
              <span>返信</span>
            </button>
          </div>
        )}

        {toast && (
          <div className="toast" key={toast.k} role="status">
            {toast.t}
          </div>
        )}
      </div>
    </PreviewCtx.Provider>
  );
}
