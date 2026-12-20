# 決済アプリ モックアップ

React + Vite + Motion で作成した決済アプリの UI モックアップです。

## 使用ライブラリ

- **Border Beam**（Libraries.dev / `border-beam`）: 残高カードの光る縁
- **Motion**（`motion/react`）: 画面遷移、カウントアップ、取引リストの順次表示、チェックマークのアニメーション、タップ時の波紋
- **Motion Primitives 風 / Aceternity 風の考え方**: マウス追従で傾くカード（`TiltCard`）

※ React Bits / Aceternity UI / Cult UI / Animate UI は公開されているコードを参考にした
  スタイルで実装しています。各サイトのコンポーネントをそのまま取り込む場合は、
  各サイトのインストール手順（CLI や copy-paste）で `src/` に追加してください。

## 起動方法

```bash
npm install
npm run dev
```

ブラウザで表示された URL を開いてください。

## 画面構成

1. **ホーム**: 残高カード、クイックアクション、最近の取引、タブバー
2. **送金**: 送り先の選択、テンキーでの金額入力、送金ボタン
3. **完了**: 送金完了アニメーション → ホームへ戻る

## ファイル構成

```
index.html
vite.config.js
src/
  main.jsx      エントリポイント
  App.jsx       画面・コンポーネント
  styles.css    スタイル
```
