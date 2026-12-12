# JobSeeking

開始修改或收到「自動提交」時，先讀 [agent.md](agent.md)，執行 `git status --short --branch` 並辨識其他工作留下的變更。

主要儲存庫使用 `origin`，同步儲存庫使用 `sync`。首次設定時，依指引中的 GitHub 網址加上 `.git`，用 `git remote add` 補上缺少的遠端。保留既有的遠端設定，若網址不符先核對來源。

## 每次完成變更時

1. 依 [agent.md](agent.md) 核對功能與受影響的頁面。修改 Python 腳本時也執行 `python3 -B -m unittest discover -s test`。只暫存這次完成的檔案或區塊，檢查 `git diff --cached`。其他工作、憑證、相依套件和建置輸出留在提交之外。
2. 除非使用者另有指示，主動執行 `python3 scripts/auto_commit.py -m "說明這次變更" -- 檔案路徑…`。從專案根目錄逐一列出這次暫存的相對路徑，包含新增與刪除的檔案。腳本會在暫存目錄驗證待提交的版本，通過後提交並分別推送兩個儲存庫的 `main`。沒有變更時略過提交。
3. 依腳本核對的遠端 SHA 分別回報結果。遇到其他工作的暫存內容、遠端更新或衝突時，保留現況，核對差異後再處理。禁止強制推送。

推送中斷時，用 `git for-each-ref refs/jobseeking/pending` 核對待推送的兩筆提交。確認屬於本次工作後，執行 `python3 scripts/auto_commit.py --resume`。腳本只補推尚未成功的提交，不會納入後續修改。若遠端有其他新提交，先比對並整合差異，再驗證及推送。
