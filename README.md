# callwell

通話コパイロット。Google Meet で話しながら、自分と相手の文字起こしと、次に話せる回答候補を Web 画面で見る。

設計は [docs/design/conversation-copilot-mvp.md](docs/design/conversation-copilot-mvp.md)。

今あるのは、文字起こしの検証(スパイク)の画面だけである。回答候補はまだない。

## 動かす

```bash
mise install
bun install
cp .dev.vars.example .dev.vars   # OPENAI_API_KEY を書く。このファイルはコミットしない
bun run dev                      # http://localhost:5173
```

`.dev.vars` を書き換えたら、開発サーバーを起動し直す。

### 1. テスト音声で確かめる(Meet なし)

「テスト音声で開始」を押す。録音した相手の発話 4 つ(`public/test-audio/questions.wav`、約 18 秒)が流れ、文字起こしと時間が出る。OpenAI との接続と、暫定結果の出方は、これで確かめられる。

### 2. Meet で確かめる

1. Chrome で Meet の通話に入る。イヤホンを使う
2. 別のウィンドウで画面を開き、モデルを選んで「開始」を押す
3. Meet のタブを選び、「タブの音声も共有する」を入れて共有する

見るところは 3 つある。

- **話者**: 自分だけが話したとき、「相手」のメーターが動かず、発話が「自分」にだけ出ること。「相手」に出るなら、タブの音声に自分の声が入っている
- **発話の検出**: メーターの赤い線がしきい値である。黙っているときに線を超えるなら、しきい値を上げる。話しても「発話中」にならないなら、下げる
- **時間**: 発話ごとに 2 つ出る
  - 開始→暫定: 話し始めてから、最初の文字が出るまで(目標 1000 ms)
  - 終了→確定: 話し終えてから、文字起こしが確定するまで

発話の開始と終了は、ブラウザが音量で判定している。

## コマンド

```bash
bun run typecheck
bun test
bun run build
```
