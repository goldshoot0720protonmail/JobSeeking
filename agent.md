# JobSeeking 協作指引

## 本機驗證

本專案使用 React 與 Vite。先執行 `npm ci`，再執行 `npm test` 及 `npm run build`。使用 `npm run dev` 開啟終端顯示的本機網址，檢查本次變更涉及的頁面。

首頁預設機關為「桃園市政府衛生局」、工作地點為「桃園市」、條件資格為「資訊」。保留近一年、近三年及近五年各科徵才紀錄的獨立入口。資料更新時同步核對來源、統計期間、截止日、正取名額及詳情連結，並更新測試用的快照數字。

## 自動提交與推送

完成每次專案變更並通過本機驗證後，自動提交此次相關的程式、資料與文件，並推送到以下兩個儲存庫的預設分支。

1. 主要儲存庫 [goldshoot0720protonmail/JobSeeking](https://github.com/goldshoot0720protonmail/JobSeeking)
2. 同步儲存庫 [subser111t/JobSeeking](https://github.com/subser111t/JobSeeking)

提交前檢查各遠端預設分支、最新提交及工作目錄差異。兩邊若有獨立歷史，分別以各自最新分支為基底套用此次變更並保留原有內容。使用一般推送，排除相依套件、建置輸出與憑證。推送後用 `git ls-remote` 核對兩個遠端的提交，分別回報結果。
