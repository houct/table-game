# DEV_HANDOFF — 線上共同協力解謎桌遊（家齊童話世界：奧茲魔法師）

最後更新：2026-12-02

## 1. 部署與測試網址
- **GitHub 倉庫**：https://github.com/houct/table-game
- **Render 玩家入口**：https://table-game-12ua.onrender.com/
- **Render 玩家 Debug 一鍵測試**：https://table-game-12ua.onrender.com/?debug=1
- **Render 主持人／記分板入口**：https://table-game-12ua.onrender.com/gm
- **託管架構**：Node.js + Express + Socket.IO，部署於 Render 免費方案（[render.yaml](file:///d:/GitHub/table-game/render.yaml)，Singapore 節點；15 分鐘無連線會休眠，首次開啟需等候約 30～60 秒）。

## 2. 本機啟動與新電腦接續方式
```bash
git clone https://github.com/houct/table-game.git
cd table-game
npm install
node server.js
```
- 本機玩家入口：`http://localhost:3000/`（Debug 一鍵測試：`http://localhost:3000/?debug=1`）
- 本機主持人／記分板：`http://localhost:3000/gm`

## 3. 目前已完成功能總覽

### A. 劇本與雙模式引擎
- **`puzzles/oz-fairytale.json`（預設劇本：`badge` 識別證模式）**：
  - 完整收錄 **40 張童話角色識別證**（`ID01`～`ID40`）與 **20 道任務（A1～D5）**，編號均以實體識別證卡片為準。
  - 支援 **A3 小紅帽彩色文字**（`[red]`、`[blue]`、`[orange]`、`[green]`）。
  - 實體道具統一編號 **`P01`～`P22`**；GM 中控台「玩家持牌狀態」自動生成發放清單。
  - **B5 阿拉丁、D4 裁縫 2 號** 設為 `verifyType: "gm-approve"`（實體成品交給 GM 審核過關）。
  - **D2 阿里巴巴** 破關時自動觸發 `onSolveNotice`，通知 GM 發放 `[P21]` 鑽石摺紙給小木偶。
- **`puzzles/demo-20.json`（`puzzle` 模式）**：20 張測試卡牌，支援 `requiredClues`（0～2 條）開局防斷鏈動態掛載。

### B. 入口分離、GM 控場與大螢幕記分板
- **`/`（玩家）與 `/gm`（主持人）分離**，改用 `sessionStorage` 隔離多分頁／無痕視窗身分，重整仍可斷線重連。
- **QR Code 現場掃碼**：內建 `qrcode` 套件（`/api/qrcode`），全員皆可秀 QR Code 拉人進房。
- **GM 大廳備戰**：預設全選＋隨機平均發牌（可折疊展開自選題卡與手動指定發牌）。
- **GM 雙機同步 ＋ 16:9 大螢幕記分板**：
  - 支援 4 碼 **GM 同步碼**，手機與電腦可同時控場。
  - `/gm` 內建免密碼唯讀「📺 投放大螢幕記分板」（絕不外洩答案），大廳顯示巨型 QR Code，遊戲中顯示案件牆、MVP 排行榜、即時戰報、破案全螢幕慶祝動畫與 Web Audio 合成音效。
- **權限收斂**：僅持有該任務卡牌的玩家本人可提交答案；已取消玩家端「幫全隊開提示」按鈕，提示統一由 GM 主動推送。

### C. 手機直式 UI（Mobile-First）與童話繪本卡牌
- **393×852（iPhone 16）零整頁滑桿**：`100dvh` 三層滿版鎖定＋隱藏捲軸軌道，底部固定 4 格導覽列（`🃏 手牌`／`🖥️ 桌面`／`🗺️ 總覽`／`💬 互動`）。
- **童話繪本風固定高度卡牌**：家齊小熊娃娃柔光浮水印背景（`public/images/bear-bg.jpg`）、去膠囊化 4 區固定座標排版、上方角色膠囊自動居中、左右滑動翻牌動畫、卡內直接輸入解鎖、收合式 `✏️` 筆記。

### D. 圖片道具燈箱、5 色觸控畫筆與 `?debug=1`
- **已整合圖片道具（`public/images/props/`）**：
  - **D5 睡美人（P11 / P12）**：`p11-fib-clock.jpg`、`p12-fib-hint.jpg`（已去邊優化）。
  - **C5 芭雷舞者（P16）**：`p16-heart-animals.jpg`（童話手繪羊皮紙重製版）。
  - **D2 阿里巴巴（P19 / P20）**：`p19-brave-cipher.png`（高解析向量羊皮紙重製版）。
- **🖼️ 看圖 ＋ 5 色觸控畫筆 ＋ 🎨 塗鴉草稿紙**：支援黑／紅／藍／綠／橘 5 色、復原、清空、隱藏筆跡，筆跡自動存於 `localStorage`。
- **`?debug=1` 測試模式**：首頁支援一鍵免開房直接測試（只發 20 張任務卡／全部 40 張），遊戲中可過濾只看任務卡、調取指定任務卡、查看答案。

### E. 教師測試文件與原料備份（`docs/`）
- `docs/道具編號對照表.pdf`（A4 單頁 P01～P22 對照與發放勾選表）
- `docs/使用說明.pdf`（給原創老師的 2 頁 A4 精簡實測指南）
- 另含老師提供的原始題目／道具素材檔備份。

## 4. 下一階段待辦事項（Next Steps）
1. **持續將剩餘實體道具圖片化／互動化**：
   - 可依教師測試回饋，陸續處理並掛入其他 `P01`～`P22` 圖片（例如 `P01` 北國鬼腳圖、`P02/P03` 飛鞋卡、`P04/P05` 迷宮森林、`P06` 四色地圖、`P07` 25 字四洞卡、`P08` 錯置文字、`P09` 古老時鐘、`P10` 小胖、`P13` 小豬密碼、`P14` 顏色密碼、`P15` 大腦三視圖、`P17` 門口拓印圖等）。
   - 若要做成**網頁互動小遊戲**（例如可旋轉的 `P07` 四洞卡、可拖曳疊合的 `P02/P03` 飛鞋卡、可填色的 `P06` 四色地圖、轉輪鎖／迷宮／開關），可掛進已預留的 `#puzzle-minigame-slot` 與獨立 `public/minigames.js`。
2. **依教師實測回饋微調**：勘誤題目文字、補充多組可接受答案（`answers` 陣列）等。
