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

桃園市政府衛生局各科徵才紀錄位於首頁職缺列表與分頁下方。點首頁的「跳至各科徵才紀錄」可直達統計表，預設近一個月，可切換近三個月、近半年、近一年、近三年、近五年、近十年或全部（2016 年起）。近十年從 2016 年 12 月 8 日起算，全部期間從 2016 年 1 月 1 日起算，兩者皆截至資料日 2026 年 12 月 8 日。點選「資格含『資訊』」的筆數可查看該科在所選期間符合條件的公告。「全部公告」欄可查看該科同期收錄的所有公告。統計依公告起日歸期，僅載截止日期時採截止日。跨科聯招會計入各參與科別。切換期間時，統計表和職缺列表同步更新。科別未載明的公告另列筆數，點選即可查看。

資料來自事求人開放資料及桃園市政府衛生局簡章，詳情頁附來源連結。較早年度僅計入可核對的公告。科別未載明的公告可在篩選器單獨查閱。已人工核對的 13 筆職缺，其詳情頁附有科別判讀理由，能從科室職掌交叉辨識者附佐證連結。

## 官方徵才公告對照

每筆桃園市政府衛生局職缺的詳情最下方依序列出徵才期間、面試時間、錄取公告日期、面試名單和錄取名單。職缺可依用人科別、計畫、職稱及梯次核對同次招考的官方公告或 PDF。衛生局直接在網頁公布名單時，可開啟原公告。首頁的「衛生局徵才訊息」提供獨立於資格篩選的官方公告與附件索引，由索引可前往已核對的職缺。僅確認公告標題時列出原公告連結，尚未核對的名單保留空缺說明。

## Windows、Android 與 iOS

三個版本使用 Avalonia 與 .NET 10，共用網頁的公告資料及統計期間。資料內建於 App，可離線查詢。首次開啟與「清除全部篩選」都會回到桃園市政府衛生局、桃園市、資訊、近一個月與第一頁。可直接輸入其他資格關鍵字，再點各科筆數查看職缺。原始公告及科別佐證連結會開啟系統瀏覽器。

| 平台 | 建置或啟動 |
|---|---|
| Windows | `dotnet run --project native/JobSeeking.Desktop` |
| Android | 安裝 .NET Android 工作負載、Android SDK 36 和 JDK 17，執行 `dotnet publish native/JobSeeking.Android -c Release`。APK 位於該專案的 `bin/Release/net10.0-android/publish/`。 |
| iOS 模擬器 | 在搭配相容 Xcode 的 Apple Silicon Mac 安裝 .NET iOS 工作負載，執行 `dotnet build native/JobSeeking.iOS -r iossimulator-arm64 -t:Run`。GitHub Actions 的 iOS simulator 工作流程也可手動建置並測試啟動。 |
| iPhone | 在 Mac 以自己的 Apple 開發團隊簽署識別碼、App ID 與描述檔發行，執行 `dotnet publish native/JobSeeking.iOS -c Release -r ios-arm64 -p:ArchiveOnBuild=true`。 |
