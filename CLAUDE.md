# Workspace POC — Claude Code entrypoint
@AGENTS.md

## Claude Code project instructions
- AGENTS.md 是共用開發規範的唯一來源；如果 import 未載入，先明確讀取該檔案。
- 依 START_AI_AGENT.md 開始 Phase 0，或接續使用者已授權的 phase。
- 工作前讀取對應 OpenSpec change、實作計畫、Security 與驗收文件。
- 如已有前一位 Agent 的工作，依 START_AI_AGENT.md 的交接流程讀取目前 git diff、task 狀態與 verification reports。
- Claude Code memory / skills 僅作輔助，不得覆蓋 repo 規格與未經授權的 phase gate。
- 不將公司資料、Token、secret 或其他憑證存入 memory、專案檔案或 logs。
