# JobSeeking

以 React 製作的公部門職缺查詢。首頁預設「桃園市政府衛生局」、「桃園市」、「資訊」，可依截止日或正取名額排序，並開啟各職缺的簡章與原公告。

## 本機測試

在專案目錄使用 Node.js 22.12 以上版本，執行以下指令後開啟 Vite 顯示的網址。

```sh
npm ci
npm test
npm run dev
```

使用 `npm run build` 產生正式版本，並以 `npm run preview` 預覽建置結果。

## 各科徵才紀錄

主要儲存庫透過 GitHub Actions 每 6 小時檢查人事行政總處的當期職缺 XML，成功後將資料發布到 job-feed 分支。線上首頁會在開啟時讀取這份資料，頁面保持開啟時每小時檢查一次。本機開發版直接讀取官方 XML。「資料截至」取自來源的公告日期。「職缺最近同步成功」採臺灣時間，顯示這批完整清單從官方取得並驗證成功的時間。瀏覽器會保留上次成功的資料。歷史補錄、已核對的科別及衛生局面試與錄取名單沿用既有資料。單檔離線版顯示封裝時保存的同步紀錄。

桃園市政府衛生局各科徵才紀錄位於首頁職缺列表與分頁下方。點首頁的「跳至各科徵才紀錄」可直達統計表，預設近一個月，可切換近三個月、近半年、近一年、近三年、近五年、近十年或全部（2016 年起）。近十年從資料日期往前推算十年，全部期間從 2016 年 1 月 1 日起算。點選「資格含『資訊』」的筆數可查看該科在所選期間符合條件的公告。「全部公告」欄可查看該科同期收錄的所有公告。統計依公告起日歸期，僅載截止日期時採截止日。跨科聯招會計入各參與科別。切換期間時，統計表和職缺列表同步更新。科別未載明的公告另列筆數，點選即可查看。

資料來自事求人開放資料及桃園市政府衛生局簡章，詳情頁附來源連結。較早年度僅計入可核對的公告。科別未載明的公告可在篩選器單獨查閱。已人工核對的 13 筆職缺，其詳情頁附有科別判讀理由，能從科室職掌交叉辨識者附佐證連結。

## 官方徵才公告對照

每筆桃園市政府衛生局職缺的詳情最下方依序列出徵才期間、面試時間、錄取公告日期、面試名單和錄取名單。職缺可依用人科別、計畫、職稱及梯次核對同次招考的官方公告或 PDF。衛生局直接在網頁公布名單時，可開啟原公告。首頁的「衛生局徵才訊息」提供獨立於資格篩選的官方公告與附件索引，由索引可前往已核對的職缺。僅確認公告標題時列出原公告連結，尚未核對的名單保留空缺說明。

### 開啟本地面試與錄取名單

職缺詳情底部的「開啟本地面試名單 PDF」和「開啟本地錄取名單 PDF」會開啟已保存的文件。按鈕標示「官方原檔」或「官網網頁另存」。聯合招考的文件可能包含同一梯次的多個職缺。尚未能對應至單一職缺的文件可在網頁首頁的「衛生局徵才訊息」查閱。

本機名單及其來源紀錄存放在專案的 `名單/`。更新官方附件時先執行 `python -m pip install pymupdf`，再執行 `python scripts/cache_rosters.py --scan-pages`。腳本檢查檔案格式，網站拒絕存取時會回報該則公告並保留已存檔案。重新建置即可將本機資料夾內的名單包入 App 或網頁。Git 儲存庫提供程式碼，名單檔案保存在本機。

## Windows、Android 與 iOS

Windows 固定備援於臺灣時間 03:15、09:15、15:15、21:15 執行。關機錯過排程時，開機補跑以當天第一次開機時間加 30 分鐘為準；若之後才登入，會在登入時檢查並補跑。同日再次開機不會重複補跑。Windows 與雲端共用最近一次成功發布的時間，未滿 6 小時的排程會跳過，跳過或失敗都不會延後下次可執行時間。

以目前的 Windows 帳號執行 `scripts/configure_backup_tasks.ps1` 可安裝排程。可在 Windows 工作排程器查看固定工作 `JobSeeking-OfficialFeed-Backup` 和開機補跑工作 `JobSeeking-OfficialFeed-StartupBackup`。兩者使用登入帳號的 Git 認證。電腦開機、已登入且連網時即可下載及發布。

GitHub 排在臺灣時間 03:47、09:47、15:47、21:47 檢查。Windows 剛發布時，GitHub 會在執行摘要列出該次發布時間。超過六小時才向官方重新下載。Windows 背景執行紀錄位於 `%LOCALAPPDATA%\JobSeeking\backup.log`。執行 `python scripts/backup_feed.py --dry-run` 可試跑下載、驗證及 Git 推送，正式資料及排程時間不受影響。

三個版本使用 Avalonia 與 .NET 10，共用網頁的公告資料及統計期間。資料內建於 App，可離線查詢。首次開啟與「清除全部篩選」都會回到桃園市政府衛生局、桃園市、資訊、近一個月與第一頁。可直接輸入其他資格關鍵字，再點各科筆數查看職缺。原始公告及科別佐證連結會開啟系統瀏覽器。

| 平台 | 建置或啟動 |
|---|---|
| Windows | `dotnet run --project native/JobSeeking.Desktop` |
| Android | 安裝 .NET Android 工作負載、Android SDK 36 和 JDK 17，執行 `dotnet publish native/JobSeeking.Android -c Release`。APK 位於該專案的 `bin/Release/net10.0-android/publish/`。 |
| iOS 模擬器 | 在搭配相容 Xcode 的 Apple Silicon Mac 安裝 .NET iOS 工作負載，執行 `dotnet build native/JobSeeking.iOS -r iossimulator-arm64 -t:Run`。GitHub Actions 的 iOS simulator 工作流程也可手動建置並測試啟動。 |
| iPhone | 在 Mac 以自己的 Apple 開發團隊簽署識別碼、App ID 與描述檔發行，執行 `dotnet publish native/JobSeeking.iOS -c Release -r ios-arm64 -p:ArchiveOnBuild=true`。 |
