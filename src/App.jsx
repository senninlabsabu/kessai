import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion, useMotionValue, useSpring, useTransform, animate } from 'motion/react'
import { BorderBeam } from 'border-beam'

/* ---------- データ ---------- */

const TRANSACTIONS = [
  { id: 1, name: 'カフェ 青葉', category: 'food', amount: -980, time: '今日 08:42', icon: '☕' },
  { id: 2, name: '給与振込', category: 'income', amount: 320000, time: '今日 09:00', icon: '💼' },
  { id: 3, name: 'Netflix', category: 'service', amount: -1490, time: '12/18', icon: '🎬' },
  { id: 4, name: 'スーパー 三和', category: 'shopping', amount: -4278, time: '12/17', icon: '🛒' },
  { id: 5, name: '電車 (JR東日本)', category: 'transport', amount: -360, time: '12/17', icon: '🚃' },
]

const CONTACTS = [
  { name: '佐藤', color: '#f97316' },
  { name: '田中', color: '#8b5cf6' },
  { name: '鈴木', color: '#06b6d4' },
  { name: '高橋', color: '#10b981' },
]

const yen = (n) => `¥${Math.abs(n).toLocaleString('ja-JP')}`

/* ---------- 共通パーツ ---------- */

// 数値がふわっとカウントアップするコンポーネント
function CountUp({ value }) {
  const [display, setDisplay] = useState(0)
  useEffect(() => {
    const controls = animate(0, value, {
      duration: 1.2,
      ease: 'easeOut',
      onUpdate: (v) => setDisplay(Math.round(v)),
    })
    return () => controls.stop()
  }, [value])
  return <>{yen(display)}</>
}

// マウス追従で傾くカード（Motion Primitives 風）
function TiltCard({ children, className = '' }) {
  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const rx = useSpring(useTransform(y, [-0.5, 0.5], [6, -6]), { stiffness: 200, damping: 20 })
  const ry = useSpring(useTransform(x, [-0.5, 0.5], [-6, 6]), { stiffness: 200, damping: 20 })

  const onMove = (e) => {
    const r = e.currentTarget.getBoundingClientRect()
    x.set((e.clientX - r.left) / r.width - 0.5)
    y.set((e.clientY - r.top) / r.height - 0.5)
  }
  const onLeave = () => { x.set(0); y.set(0) }

  return (
    <motion.div
      className={className}
      onMouseMove={onMove}
      onMouseLeave={onLeave}
      style={{ rotateX: rx, rotateY: ry, transformPerspective: 800 }}
    >
      {children}
    </motion.div>
  )
}

// ボタンを押した時に波紋が広がる
function RippleButton({ children, onClick, className = '', ...rest }) {
  const [ripples, setRipples] = useState([])
  const handle = (e) => {
    const r = e.currentTarget.getBoundingClientRect()
    const id = Date.now()
    setRipples((rs) => [...rs, { id, x: e.clientX - r.left, y: e.clientY - r.top }])
    setTimeout(() => setRipples((rs) => rs.filter((p) => p.id !== id)), 600)
    onClick?.(e)
  }
  return (
    <motion.button
      whileTap={{ scale: 0.96 }}
      className={`ripple ${className}`}
      onClick={handle}
      {...rest}
    >
      {children}
      {ripples.map((p) => (
        <motion.span
          key={p.id}
          className="ripple-dot"
          style={{ left: p.x, top: p.y }}
          initial={{ scale: 0, opacity: 0.5 }}
          animate={{ scale: 12, opacity: 0 }}
          transition={{ duration: 0.6, ease: 'easeOut' }}
        />
      ))}
    </motion.button>
  )
}

/* ---------- 画面 ---------- */

function HomeScreen({ balance, onNavigate }) {
  return (
    <motion.div className="screen" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }}>
      <header className="topbar">
        <div>
          <p className="muted small">おかえりなさい</p>
          <h2>Kaito</h2>
        </div>
        <div className="avatar">K</div>
      </header>

      <TiltCard className="card-wrap">
        <BorderBeam size="md" colorVariant="ocean" theme="dark" className="balance-card">
          <p className="muted small">総残高</p>
          <div className="balance"><CountUp value={balance} /></div>
          <div className="card-row">
            <span className="chip">•••• 4821</span>
            <span className="chip ghost">VISA</span>
          </div>
        </BorderBeam>
      </TiltCard>

      <div className="actions">
        {[
          { label: '送る', icon: '↗', to: 'send' },
          { label: '請求', icon: '↙', to: 'request' },
          { label: 'QR決済', icon: '▦', to: 'qr' },
          { label: 'チャージ', icon: '+', to: 'charge' },
        ].map((a, i) => (
          <motion.div key={a.label} initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.1 + i * 0.06 }}>
            <RippleButton className="action" onClick={() => onNavigate(a.to)}>
              <span className="action-icon">{a.icon}</span>
              <span className="small">{a.label}</span>
            </RippleButton>
          </motion.div>
        ))}
      </div>

      <section>
        <div className="section-head">
          <h3>最近の取引</h3>
          <button className="link">すべて見る</button>
        </div>
        <motion.ul className="tx-list" initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.07 } } }}>
          {TRANSACTIONS.map((t) => (
            <motion.li
              key={t.id}
              className="tx"
              variants={{ hidden: { opacity: 0, x: -16 }, show: { opacity: 1, x: 0 } }}
            >
              <span className="tx-icon">{t.icon}</span>
              <div className="tx-meta">
                <strong>{t.name}</strong>
                <span className="muted small">{t.time}</span>
              </div>
              <span className={`tx-amount ${t.amount > 0 ? 'pos' : ''}`}>
                {t.amount > 0 ? '+' : '−'}{yen(t.amount)}
              </span>
            </motion.li>
          ))}
        </motion.ul>
      </section>
    </motion.div>
  )
}

function SendScreen({ balance, onBack, onDone }) {
  const [contact, setContact] = useState(null)
  const [amountStr, setAmountStr] = useState('')
  const amount = Number(amountStr || 0)
  const canPay = contact && amount > 0 && amount <= balance

  const press = (k) => {
    if (k === 'del') return setAmountStr((s) => s.slice(0, -1))
    if (amountStr.length >= 7) return
    if (amountStr === '' && k === '0') return
    setAmountStr((s) => s + k)
  }

  return (
    <motion.div className="screen" initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 40 }}>
      <header className="topbar">
        <button className="link" onClick={onBack}>← 戻る</button>
        <h3>送金</h3>
        <span style={{ width: 40 }} />
      </header>

      <p className="muted small">送り先</p>
      <div className="contacts">
        {CONTACTS.map((c) => (
          <motion.button
            key={c.name}
            className={`contact ${contact?.name === c.name ? 'selected' : ''}`}
            onClick={() => setContact(c)}
            whileHover={{ y: -3 }}
            whileTap={{ scale: 0.94 }}
          >
            <span className="contact-avatar" style={{ background: c.color }}>{c.name[0]}</span>
            <span className="small">{c.name}さん</span>
          </motion.button>
        ))}
      </div>

      <div className="amount-box">
        <motion.div
          key={amountStr || 'empty'}
          initial={{ scale: 0.92, opacity: 0.6 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 400, damping: 22 }}
          className="amount"
        >
          {amountStr ? yen(amount) : '¥0'}
        </motion.div>
        <p className="muted small">残高 {yen(balance)}</p>
      </div>

      <div className="keypad">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map((k, i) =>
          k === '' ? <span key={i} /> : (
            <RippleButton key={k} className="key" onClick={() => press(k)}>
              {k === 'del' ? '⌫' : k}
            </RippleButton>
          ),
        )}
      </div>

      <RippleButton className="primary full" disabled={!canPay} onClick={() => onDone(amount, contact)}>
        {canPay ? `${contact.name}さんに${yen(amount)}を送る` : '送り先と金額を選択'}
      </RippleButton>
    </motion.div>
  )
}

function SuccessScreen({ amount, contact, onHome }) {
  return (
    <motion.div className="screen center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.div
        className="check"
        initial={{ scale: 0, rotate: -90 }}
        animate={{ scale: 1, rotate: 0 }}
        transition={{ type: 'spring', stiffness: 260, damping: 14 }}
      >
        <svg viewBox="0 0 24 24" width="56" height="56">
          <motion.path
            d="M5 12.5l4.5 4.5L19 7.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ delay: 0.3, duration: 0.5 }}
          />
        </svg>
      </motion.div>
      <motion.h2 initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5 }}>
        送金が完了しました
      </motion.h2>
      <motion.p className="muted" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.7 }}>
        {contact?.name}さんに {yen(amount)} を送りました
      </motion.p>
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.9 }} style={{ width: '100%' }}>
        <RippleButton className="primary full" onClick={onHome}>ホームに戻る</RippleButton>
      </motion.div>
    </motion.div>
  )
}

/* ---------- ルート ---------- */

export default function App() {
  const [screen, setScreen] = useState('home')
  const [balance, setBalance] = useState(248_732)
  const [last, setLast] = useState({ amount: 0, contact: null })
  const [toast, setToast] = useState(null)

  const handleDone = (amount, contact) => {
    setBalance((b) => b - amount)
    setLast({ amount, contact })
    setScreen('success')
  }

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 2200)
    return () => clearTimeout(t)
  }, [toast])

  const navigate = (to) => {
    if (to === 'send') setScreen('send')
    else setToast(`「${({ request: '請求', qr: 'QR決済', charge: 'チャージ' })[to]}」は準備中です`)
  }

  return (
    <div className="phone-stage">
      <div className="phone">
        <div className="notch" />
        <div className="content">
          <AnimatePresence mode="wait">
            {screen === 'home' && <HomeScreen key="home" balance={balance} onNavigate={navigate} />}
            {screen === 'send' && (
              <SendScreen key="send" balance={balance} onBack={() => setScreen('home')} onDone={handleDone} />
            )}
            {screen === 'success' && (
              <SuccessScreen key="success" amount={last.amount} contact={last.contact} onHome={() => setScreen('home')} />
            )}
          </AnimatePresence>
        </div>

        {screen === 'home' && (
          <nav className="tabbar">
            {['ホーム', '履歴', 'スキャン', 'カード', 'マイpage'].map((t, i) => (
              <button key={t} className={`tab ${i === 0 ? 'active' : ''}`}>
                <span className="tab-dot" />
                <span className="small">{t}</span>
              </button>
            ))}
          </nav>
        )}

        <AnimatePresence>
          {toast && (
            <motion.div
              className="toast"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 20 }}
            >
              {toast}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}
