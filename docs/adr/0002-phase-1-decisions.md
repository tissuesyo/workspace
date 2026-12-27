# ADR-0002 — Phase 1 決策
Status: Accepted for POC
Date: 2026-12-27

| 決策 | 替代方案 | 理由與取捨 | 重新評估時機 |
|---|---|---|---|
| Registry 提供雙語 `label` 與 `icon` 名稱 | Host 內建翻譯 key | 新增 module 不需重新 build Host；文字改由 registry 管理 | 語言超過兩種 |
| `entry` 含版本目錄，registry 是唯一切換點 | 覆寫固定路徑的 manifest | 發布與 rollback 只改 registry；版本目錄不可覆寫，需定期清理 | 正式 release pipeline |
| 共享 react、react-dom、react-router singleton | 只用 props 導航 | Spike 證實可行，remote 可使用巢狀路由；Router 主版本必須一致 | React Router 升主版本 |
| Remote 的 utilities 包在 `@scope ([data-module])` | Tailwind prefix、Shadow DOM | 避免後載入的 `.hidden` 蓋過 Shell 的 `.md:flex`；需要支援 `@scope` 的瀏覽器 | 需支援舊版瀏覽器 |
| 每個 remote 有自己的 QueryClient、i18n、Context | 跨模組共享 | 模組可獨立升級；套件程式碼會重複下載 | bundle 大小成為問題 |
| CSP `script-src 'self'`；`style-src` 允許 inline | 完全禁止 inline style | Radix dialog 會插入樣式；script 仍維持嚴格 | 改用 nonce |
| TypeScript 6.0.3 | 7.x | typescript-eslint 8.77 尚不支援 7.x | typescript-eslint 支援後 |
| 套件發布滿一天才可安裝 | 直接使用最新版 | 降低供應鏈風險；最新修正會晚一天取得 | — |
| 登出不帶 `id_token_hint` | URL 帶 ID token、legacy 後端登出 | Token 不進瀏覽器；使用者可能看到 Keycloak 確認頁 | Phase 3 實測後 |
| 以本機 Node 程式模擬 Nginx 與 API | 提前使用 Docker | Phase 1 可驗證真實 HTTP 載入；Phase 2 換成 Nginx 與 Go | Phase 2 |
| 規則以 lint、測試與 gate 執行 | 只寫在文件 | 不同 Agent 都得到相同且可執行的回饋；規則本身也需要維護 | 規則出現誤判 |
