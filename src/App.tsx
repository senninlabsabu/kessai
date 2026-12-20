import { useEffect, useRef, useState, type CSSProperties, type TouchEvent } from "react";
import { ThinkingOrb } from "thinking-orbs";
import { BorderBeam } from "border-beam";
import { VoiceBeam, useMicrophone } from "voice-glow";
import { VoiceRing, useMicrophone as useRingMic } from "voice-ring";
import * as I from "./icons";

type Msg = { id: number; role: "user" | "assistant"; text: string; seconds?: number; animate?: boolean };
type Chat = { id: number; title: string; messages: Msg[] };
type VoicePhase = "idle" | "listening" | "thinking" | "speaking";

const NAV = [
  { label: "自動化", Icon: I.AutomationIcon },
  { label: "ライブラリ", Icon: I.LibraryIcon },
  { label: "プロジェクト", Icon: I.FolderIcon },
  { label: "Bot", Icon: I.BotIcon },
];

const SUGGESTIONS = ["週末のおすすめの過ごし方", "この文章を要約して", "旅行の持ち物リスト"];
const MODELS = ["ファスト", "思考", "Pro"];

// 音声チャットのモック会話（実装時は音声認識・応答に置き換え）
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

/* ---------- 小さな部品 ---------- */

function Typewriter({ text, speed = 22 }: { text: string; speed?: number }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (n >= text.length) return;
    const t = window.setTimeout(() => setN((x) => x + 1), speed);
    return () => window.clearTimeout(t);
  }, [n, text, speed]);
  return (
    <span className="pre">
      {text.slice(0, n)}
      {n < text.length && <span className="caret" />}
    </span>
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
          onClick={() => {
            navigator.clipboard?.writeText(code);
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

function AssistantMessage({ m }: { m: Msg }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="msg assistant">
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
        {m.animate && !m.text.includes("```") ? <Typewriter text={m.text} /> : <Formatted text={m.text} />}
      </div>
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

/* ---------- サイドバー ---------- */

function Sidebar({
  chats,
  activeId,
  onSelect,
  onNew,
  open,
}: {
  chats: Chat[];
  activeId: number;
  onSelect: (id: number) => void;
  onNew: () => void;
  open: boolean;
}) {
  return (
    <aside className="sidebar" aria-hidden={!open}>
      <div className="side-top">
        <button className="circle-btn" aria-label="検索" tabIndex={open ? 0 : -1}>
          <I.SearchIcon size={20} />
        </button>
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

      <div className="recent-label">最近</div>
      <ul className="recent">
        {chats.map((c, i) => (
          <li key={c.id}>
            <button
              className={`recent-item ${c.id === activeId ? "active" : ""}`}
              style={{ "--i": i + 5 } as CSSProperties}
              onClick={() => onSelect(c.id)}
              tabIndex={open ? 0 : -1}
            >
              {c.title}
            </button>
          </li>
        ))}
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

/* ---------- 入力欄 ---------- */

const ATTACH = [
  { label: "写真", Icon: I.ImageIcon },
  { label: "ファイル", Icon: I.LibraryIcon },
];

function Composer({
  thinking,
  onSend,
  onVoice,
}: {
  thinking: boolean;
  onSend: (text: string) => void;
  onVoice: () => void;
}) {
  const [text, setText] = useState("");
  const [attachOpen, setAttachOpen] = useState(false);
  const [modelIdx, setModelIdx] = useState(0);
  const [modelOpen, setModelOpen] = useState(false);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const mic = useMicrophone();
  const hasText = text.trim().length > 0;

  const resize = () => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = `${Math.min(ta.scrollHeight, 150)}px`;
  };

  const submit = () => {
    const t = text.trim();
    if (!t || thinking) return;
    onSend(t);
    setText("");
    requestAnimationFrame(resize);
  };

  return (
    <footer className="composer">
      <VoiceBeam stream={mic.stream} type="mobile" theme="dark" strength={0.8}>
        <BorderBeam size="md" colorVariant="mono" strength={0.45} active={thinking} theme="dark">
          <div className="card">
            <div className={`tray ${attachOpen ? "open" : ""}`} aria-hidden={!attachOpen}>
              <div className="tray-inner">
                {ATTACH.map(({ label, Icon }, i) => (
                  <button key={label} className="tray-item" tabIndex={attachOpen ? 0 : -1} style={{ "--i": i } as CSSProperties}>
                    <span className="tray-icon">
                      <Icon size={20} />
                    </span>
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>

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

            <div className="toolbar">
              <button
                className={`round ${attachOpen ? "is-open" : ""}`}
                onClick={() => setAttachOpen((o) => !o)}
                aria-label={attachOpen ? "閉じる" : "追加"}
                aria-expanded={attachOpen}
              >
                <I.PlusIcon size={20} />
              </button>

              <div className="model-wrap">
                <button
                  className="model"
                  onClick={() => setModelOpen((o) => !o)}
                  aria-haspopup="listbox"
                  aria-expanded={modelOpen}
                >
                  <I.BoltIcon size={14} />
                  <span>{MODELS[modelIdx]}</span>
                  <I.ChevronDownIcon size={14} className={`chev ${modelOpen ? "rot" : ""}`} />
                </button>
                <div className={`menu ${modelOpen ? "open" : ""}`} role="listbox">
                  {MODELS.map((m, i) => (
                    <button
                      key={m}
                      role="option"
                      aria-selected={i === modelIdx}
                      className={i === modelIdx ? "sel" : ""}
                      onClick={() => {
                        setModelIdx(i);
                        setModelOpen(false);
                      }}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <span className="spacer" />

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
                  <span>話す</span>
                </button>
              )}
            </div>
          </div>
        </BorderBeam>
      </VoiceBeam>
    </footer>
  );
}

/* ---------- チャット画面 ---------- */

function ChatScreen({
  chat,
  thinking,
  onSend,
  onVoice,
}: {
  chat: Chat;
  thinking: boolean;
  onSend: (text: string) => void;
  onVoice: () => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scrollRef.current;
    el?.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [chat.messages.length, thinking]);

  return (
    <>
      <div className="messages" ref={scrollRef}>
        {chat.messages.length === 0 && !thinking && <Hero onPick={(s) => onSend(s)} />}

        {chat.messages.map((m) =>
          m.role === "user" ? (
            <div key={m.id} className="msg user">
              {m.text}
            </div>
          ) : (
            <AssistantMessage key={m.id} m={m} />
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

      <Composer thinking={thinking} onSend={onSend} onVoice={onVoice} />
    </>
  );
}

/* ---------- 音声チャット（全画面・会話形式） ---------- */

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

  // 聞く → ユーザーの発話 → 考える → 話す → また聞く、を繰り返す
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

  const interrupt = () => listen();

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
          <I.CloseIcon size={20} />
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
          onClick={phase === "listening" ? pause : phase === "idle" ? listen : interrupt}
          aria-label={phase === "speaking" || phase === "thinking" ? "割り込んで話す" : "一時停止／再開"}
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

        <div className="voice-actions">
          <button className="ghost-pill" onClick={onClose}>
            テキストに戻る
          </button>
        </div>
      </div>
    </section>
  );
}

/* ---------- アプリ本体 ---------- */

const SIDE_MAX = 320;

export default function App() {
  const [chats, setChats] = useState<Chat[]>(seedChats);
  const [activeId, setActiveId] = useState(1);
  const [sideOpen, setSideOpen] = useState(() => new URLSearchParams(window.location.search).get("side") === "1");
  const [voiceOpen, setVoiceOpen] = useState(() => new URLSearchParams(window.location.search).get("tab") === "voice");
  const [thinkingFor, setThinkingFor] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const shellRef = useRef<HTMLDivElement>(null);
  const gesture = useRef<{ x0: number; y0: number; p0: number; active: boolean; decided: boolean; w: number; p: number } | null>(null);
  const active = chats.find((c) => c.id === activeId) ?? chats[0];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSideOpen(false);
        setVoiceOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /* スワイプでサイドバーを開閉。画面の左端から右へ：開く／開いている時に左へ：閉じる */
  const setP = (p: number) => shellRef.current?.style.setProperty("--p", String(p));

  const onTouchStart = (e: TouchEvent) => {
    if (voiceOpen) return;
    const t = e.touches[0];
    const fromEdge = t.clientX < 24;
    if (!sideOpen && !fromEdge) return;
    gesture.current = {
      x0: t.clientX,
      y0: t.clientY,
      p0: sideOpen ? 1 : 0,
      active: false,
      decided: false,
      w: SIDE_MAX,
      p: sideOpen ? 1 : 0,
    };
  };

  const onTouchMove = (e: TouchEvent) => {
    const g = gesture.current;
    if (!g) return;
    const t = e.touches[0];
    const dx = t.clientX - g.x0;
    const dy = t.clientY - g.y0;
    if (!g.decided) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      g.decided = true;
      // 縦方向のスクロールが優先されるときは何もしない
      if (Math.abs(dy) > Math.abs(dx)) {
        gesture.current = null;
        return;
      }
      g.active = true;
      setDragging(true);
    }
    if (!g.active) return;
    g.w = (sideOpen ? document.querySelector<HTMLElement>(".sidebar")?.offsetWidth : undefined) || SIDE_MAX;
    g.p = Math.min(1, Math.max(0, g.p0 + dx / g.w));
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

  const newChat = () => {
    const id = Date.now();
    setChats((cs) => [{ id, title: "新しいチャット", messages: [] }, ...cs]);
    setActiveId(id);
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
    setThinkingFor(chatId);
    const seconds = 2 + Math.floor(Math.random() * 3);
    window.setTimeout(() => {
      setChats((cs) =>
        cs.map((c) =>
          c.id === chatId
            ? {
                ...c,
                messages: [
                  ...c.messages,
                  { id: Date.now() + 1, role: "assistant", text: mockReply(text), seconds, animate: true },
                ],
              }
            : c,
        ),
      );
      setThinkingFor(null);
    }, 1800);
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
          setSideOpen(false);
        }}
        onNew={() => {
          newChat();
          setSideOpen(false);
        }}
      />
      <div className="scrim" onClick={() => setSideOpen(false)} aria-hidden="true" />

      <main className="panel" aria-hidden={voiceOpen}>
        <header className="topbar">
          <button className="circle-btn" onClick={() => setSideOpen(true)} aria-label="メニューを開く">
            <I.MenuIcon size={20} />
          </button>
          <div className="title" key={active.title}>
            {active.title}
          </div>
          <button className="circle-btn" onClick={newChat} aria-label="新しいチャット">
            <I.ComposeIcon size={19} />
          </button>
        </header>

        <ChatScreen
          chat={active}
          thinking={thinkingFor === active.id}
          onSend={(t) => send(active.id, t)}
          onVoice={() => setVoiceOpen(true)}
        />
      </main>

      <VoiceSheet open={voiceOpen} onClose={() => setVoiceOpen(false)} />
    </div>
  );
}
