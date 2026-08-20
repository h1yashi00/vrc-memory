# VRC Memory

VRChat と並行して動かす、自分専用の会話メモリです。自分のマイクだけを書き起こして保存し、検索・質問・ネタ出しができます。短い文は公式 Chatbox に出せますが、既定は自分だけが確認する下書きです。

## デプロイは Vercel ではありません

これは Web アプリではなく、VRChat の横で動かす **PC 常駐アプリ（Electron）** です。マイク、ローカル Whisper、SQLite、`127.0.0.1:9000` への OSC が必要なので、Vercel には載せられません。

Vercel を使うのは **AI Gateway の API キー発行** だけです。配布は GitHub です。

## Windows での取得

### ソースから動かす（確実）

1. [Node.js 22](https://nodejs.org/) を入れる
2. このリポジトリを Clone するか、Code → Download ZIP
3. 展開したフォルダで:

```bat
copy .env.example .env
notepad .env
npm install
npm run dev
```

`.env` に [AI Gateway API キー](https://vercel.com/d?to=%2F%5Bteam%5D%2F%7E%2Fai-gateway%2Fapi-keys&title=AI+Gateway+API+Keys) を書いてください。

### ポータブル exe（ビルド成果物）

GitHub Actions が Windows 向け exe を作ります。

1. Actions を開く
2. `windows-build` の成功したランを開く
3. Artifacts から `vrc-memory-windows` をダウンロード

手動で再ビルドする場合は Actions の `Run workflow` を押してください。

## 必要なもの

- PC 版 VRChat（OSC）。Quest 単体では動きません
- Node.js 22+（ソースから動かす場合）
- [Vercel AI Gateway API キー](https://vercel.com/d?to=%2F%5Bteam%5D%2F%7E%2Fai-gateway%2Fapi-keys&title=AI+Gateway+API+Keys)
- VRChat で OSC を有効化（Action Menu → OSC → Enabled）

ローカル常駐アプリなので、24時間で切れる OIDC トークンより `AI_GATEWAY_API_KEY` を使います。

## セットアップ（macOS / 開発）

```bash
cp .env.example .env
# .env に AI_GATEWAY_API_KEY を書く
npm install
npm run dev
```

初回起動時に Whisper モデル（Xenova/whisper-base）をダウンロードします。

## VRChat 側の設定（自分で確認するため）

1. Action Menu → OSC → Enabled
2. Chatbox 設定で「自分のChatboxを表示」を On
3. Chatbox Position を Forward（前方）にする

## ホットキー

| キー | 動作 |
| --- | --- |
| Ctrl/Cmd + Shift + R | 記録の開始/停止 |
| Ctrl/Cmd + Shift + A | 質問欄にフォーカス |
| Ctrl/Cmd + Shift + T | ネタ出し |
| Ctrl/Cmd + Shift + D | Chatbox に下書き（未公開） |
| Ctrl/Cmd + Shift + P | Chatbox に公開（周囲に見える） |

公開の前に確認ダイアログが出ます。検索結果の全文は窓だけに出します。

## データの場所

会話ログはアプリの userData 配下の `memory.sqlite` です。画面からセッション削除または全削除できます。生音声は保存しません。
