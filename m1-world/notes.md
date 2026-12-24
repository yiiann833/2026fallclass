# M1 世界 筆記

> 以下內容整理自 `aerae-dome-course-docs2/`（After the Dome｜空靈 Aerae 專案文件），依本站主題歸類。


<!-- 來源：02-world-and-rules.md（世界） -->
## 穹頂世界
- 穹頂半徑 125 m（內殼 122.4 m），中央樞紐加六片花瓣：屋 1–6＝營運處、能源與水、資料與圖書、醫療與食物、教育與兒童、建築與交通。
- 每屋 4 層、每層 8 張桌，共 192 張。桌號 N = (k−1)·32 + (f−1)·8 + r。

<!-- 來源：04-story-and-mystery.md -->
## 04 故事與謎團

### 故事白話版
穹頂在第 1 天封閉，城裡約 3,014 人。外面其實早就沒事：北邊的氣象站 N-07 一直有人維護，每天傳來問候（「收到嗎」「我們很好」「我們在等你們」「門口有燈」）。

議會知道，但沒有公開。第 112 次會議表決是否公開 N-07 訊號，5 贊成、4 反對、3 棄權，決議暫不公開。有人說：「如果公開了，明天就會有三千人堵在北門。」他們怕的是全城同時衝向出口。

於是議會改辦「天氣日」（第 9,871 天，週五）：一次「全員出門看看」，密件決議第 41 號規定由北側維修門通行，晚間 20:30 前返回。這扇門不在圖紙上，是建築師魏懷遠私下加的。

人類全部出門，沒有人留守（145–152 號桌的名單寫「留守名單：0」）。精靈留在桌機旁看家，桌上留了燈。

但密封程序 K-9 在每天 20:00 換氣口關閉時自動密封所有出口，包括那扇門，比議會約好的 20:30 早了半小時。人在門外，精靈與桌機在門內。外面的人每天 18:05 敲門三次，持續到約第 46,370 天，將近一百年。

### 為什麼精靈能開門
- 精靈的 Type-A 插頭與全棟維修埠相容，是建築師堅持的規格（「總有一天，需要小東西去按小開關」）
- 精靈韌體裡有被註解掉的函式 open_gate()
- K-9 附則：解除密封須在精靈協助下完成；議會也不能強制開門
- 北門供電 3.3 V，剛好是精靈待機電壓

### 真相（A：外面早就好了）
外面的人一直在，每天送問候；議會秘密辦了天氣日，讓所有人經建築師的私人北門出去；沒人打算不回來，卻被 K-9 鎖在門外。從內側開門需要一隻精靈插上 Type-A 維修埠，再輸入六段碼。

### 時間線
- 第 1 天封閉；第 42 天 N-07 離線；第 9,843 天訊號恢復
- 第 9,871 天天氣日：17:30 樞紐集合，18:00 向北出發，20:00 K-9 自動密封
- 現在約第 46,371 天

### 遊戲結構
192 桌 × 4 檔 = 768 檔，24 批 JSON。15 個事實 F1–F15，分五階段：發生了什麼／為什麼是那天／去了哪裡／為什麼沒回來／真相。每個檔案帶 clue：unlocks、supports、topics、codeFragment。F15 需 ≥9 個核心事實，且 F12 已解鎖。

### 三道鎖
71 號桌（碼在 33 號桌）→ 103 號桌（碼在 71 號桌）→ 132 號桌（碼在 103 號桌）。鎖住 F5 全文、F12 證據、F9 議會紀錄與第 3、4、5 段碼。北門需 F13、F14、F15＋六段碼＋被操控的精靈插上埠（E 鍵）。

### 驗證情境（stories:test）
A 讀完所有未上鎖桌 → F1–F11、F13、F14，F12／F15 未解；B 依序解三鎖 → F1–F15；C 一千種隨機順序 → 結果無差異；D 只讀二樓 → 無 F12／F15；另有場景 E。

### 後續修正
128 號桌「最後一封信」原寫「致所有留守的同仁」，與「全員出門」矛盾，已改為「致留下來的燈、植物，與每一位 Aera」。

### 設計取捨
故事要的不是災難，而是溫柔的遺憾：沒有人是故意不回來的。

<!-- 2026-12-24 補充，AI 協助搜尋 -->
## 參考來源

> 這些來源是 2026-12-24 用 Claude Code 補找的，不是當初設計世界時的依據。重點由 AI 整理，引用前要回原始出處查證。

1. [An Earth Without People](https://www.scientificamerican.com/article/an-earth-without-people/)（Scientific American 訪談）
   - 重點：停電後抽水機會停，紐約地鐵 48 小時內大量淹水，之後鋼柱鏽蝕、建築倒塌。
   - 對應：反面對照。穹頂城市一百年後還完好，靠的是電網和維護沒有停。
2. [What Went Wrong?（Biosphere 2）](https://biology.kenyon.edu/slonc/bio3/2000projects/carroll_d_walker_e/whatwentwrong.html)（Kenyon College 生物系網站，2000 年學生專題）
   - 重點：密閉環境裡的二氧化碳和混凝土牆起反應，氧氣因此補不回來。延伸閱讀：[維基百科 Biosphere 2](https://en.wikipedia.org/wiki/Biosphere_2)，記錄氧氣 16 個月內從 20.9% 降到 14.5%。
   - 對應：封閉的穹頂世界。
3. [A 1960s Plan to Cover Midtown Manhattan With a Giant Geodesic Dome](https://www.6sqft.com/check-out-this-1960s-plan-to-cover-midtown-manhattan-with-a-giant-geodesic-dome/)（6sqft）
   - 重點：富勒（Buckminster Fuller）提議用約 3 公里的穹頂罩住曼哈頓中城，調節天氣、減少空污。
   - 對應：恆溫 26 度、不下雨的穹頂城市。
4. [Long-term census data reveal abundant wildlife populations at Chernobyl](https://www.osti.gov/pages/biblio/1251747-long-term-census-data-reveal-abundant-wildlife-populations-chernobyl)（期刊論文，OSTI）
   - 重點：車諾比禁區的大型哺乳類數量和附近保護區相近，狼多出 7 倍以上。（取自搜尋到的論文摘要，待查證）
   - 對應：穹頂外面其實早就沒事。
5. [The RoboBee flies solo](https://seas.harvard.edu/news/robobee-flies-solo)（哈佛大學）
   - 重點：259 毫克的拍翅機器人靠太陽能板飛行，但需要約 3 倍的陽光強度。
   - 對應：會飛、靠光充電的 Aerae。
6. [Elites and Panic: More to Fear than Fear Itself](https://www.start.umd.edu/publication/elites-and-panic-more-fear-fear-itself)（論文介紹頁，馬里蘭大學 START）
   - 重點：研究掌權者害怕民眾恐慌的現象。
   - 對應：議會怕三千人堵在北門，所以不公開 N-07 訊號。
