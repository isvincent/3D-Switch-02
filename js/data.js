/* =============================================================================
 * data.js — 教學內容資料（元件、終端設備、測驗、導覽、語音課程）
 * 想修改教學內容只要編輯此檔，不需更動 3D 程式。
 * ========================================================================== */
(function (global) {
  'use strict';

  const PARTS_DATA = [
    {
      id: 'topCover',
      name: '上蓋金屬機殼',
      en: 'Top Steel Enclosure',
      badge: '防護與屏蔽',
      offset: [0, 2.35, 0],
      camOffset: [3.5, 4.2, 4.8],
      desc: '採用 1U 鍍鋅冷軋鋼板打造，提供機械保護、電磁干擾（EMI）屏蔽，並結合側邊散熱百葉窗形成強制前後對流風道。',
      specs: [['材質', '1.2mm 冷軋鋼板'], ['標準尺寸', '1U (19吋機架)'], ['屏蔽等級', 'FCC Class A EMI'], ['散熱設計', '前後對流風道']]
    },
    {
      id: 'frontPanel',
      name: '前面板與連接埠陣列',
      en: '24x RJ45 + 4x SFP+ Ports',
      badge: '實體介面層',
      offset: [0, 0.15, 1.95],
      camOffset: [0.3, 2.6, 5.4],
      desc: '配置 24 個 1Gbps RJ45 乙太網路埠與 4 個 10Gbps SFP+ 光纖上鏈埠。每個埠皆具雙色 Link/Act LED，即時顯示連線速率與封包傳輸狀態。',
      specs: [['電口介面', '24× 1G RJ45 (PoE+)'], ['光纖上鏈', '4× 10G SFP+'], ['管理介面', 'RJ45 Console 埠'], ['雙工模式', '全雙工自動協商']]
    },
    {
      id: 'asicModule',
      name: '主交換晶片與散熱片',
      en: 'Switching ASIC & Heatsink',
      badge: '線速交換核心',
      offset: [0, 1.28, 0.05],
      camOffset: [2.6, 3.6, 3.2],
      desc: '交換器的「大腦與高速公路」！專用積體電路（ASIC）以純硬體邏輯查閱 MAC 表並進行封包緩衝與線速交換，延遲僅數微秒。',
      specs: [['背板頻寬', '128 Gbps'], ['轉發率', '95.2 Mpps'], ['交換方式', 'Store-and-Forward'], ['散熱模組', '高密度鋁擠鰭片']]
    },
    {
      id: 'cpuMemory',
      name: '控制平面 CPU 與記憶體',
      en: 'Control CPU, RAM & CAM',
      badge: '控制與表單',
      offset: [-1.55, 0.95, -0.35],
      camOffset: [-3.8, 3.3, 3.3],
      desc: '控制 CPU 負責執行管理介面（CLI/Web）、STP 防迴圈與 VLAN 設定；CAM 內容定址記憶體則儲存高達 16K 筆 MAC 位址表，支援 O(1) 瞬間查詢。',
      specs: [['控制核心', '雙核 ARM 1.2GHz'], ['系統記憶體', '512MB DDR4'], ['MAC 表容量', '16,384 筆 CAM'], ['支援協定', '802.1Q / RSTP / SNMP']]
    },
    {
      id: 'mainPCB',
      name: '主機板與高速背板匯流排',
      en: 'Multi-Layer PCB & PHY Array',
      badge: '高速訊號骨幹',
      offset: [0, 0.08, 0],
      camOffset: [3.2, 3.1, 3.8],
      desc: '8 層高頻電路板整合實體層收發晶片（PHY）與阻抗匹配銅箔走線，將網路線的類比電訊號轉為數位訊框，並匯聚至交換核心。',
      specs: [['PCB 層數', '8 層高頻阻抗板'], ['PHY 晶片', '6× 四埠千兆 PHY'], ['緩衝佇列', '2MB 共享封包緩衝'], ['訊號完整性', '差分對抗干擾走線']]
    },
    {
      id: 'psuModule',
      name: '雙冗餘電源與 PoE+ 供電',
      en: 'Redundant PSU & PoE+ Rails',
      badge: '電力核心',
      offset: [1.68, 0.68, -0.55],
      camOffset: [4.5, 3.0, 2.5],
      desc: '將市電 AC 轉換為穩定的直流 12V（主板）與 54V（IEEE 802.3at PoE+），可透過網路線直接為無線 AP 與監視攝影機供電。',
      specs: [['總供電預算', '370W PoE+'], ['單埠上限', '30W (802.3at)'], ['轉換效率', '80 Plus 金牌 91%'], ['保護機制', '過載/短路自動斷電']]
    },
    {
      id: 'fanArray',
      name: '主動式散熱風扇陣列',
      en: '3× PWM High-RPM Fans',
      badge: '智慧溫控',
      offset: [0, 0.45, -1.85],
      camOffset: [2.2, 2.9, -4.6],
      desc: '三組支援 PWM 智慧調速的高風壓軸流風扇，依據 ASIC 溫度感測器動態調整轉速，確保 24/7 全年無休機房運轉不降頻。',
      specs: [['風扇數量', '3× 40mm 雙滾珠'], ['轉速範圍', '2,500–8,500 RPM'], ['控制方式', 'PWM 溫控曲線'], ['熱插拔', '支援模組化抽換']]
    },
    {
      id: 'bottomChassis',
      name: '底部機殼與機架耳片',
      en: 'Bottom Chassis & Rack Mount',
      badge: '結構基底',
      offset: [0, -1.02, 0],
      camOffset: [3.6, 1.3, 4.4],
      desc: '承載主板與電源的剛性底座，兩側附有標準 19 吋機櫃固定耳片與 ESD 靜電接地螺柱，確保機房設備安全可靠接地。',
      specs: [['固定方式', '標準 19 吋機櫃'], ['接地保護', '獨立 ESD 接地柱'], ['承重設計', '防變形加強肋'], ['防震腳墊', '可拆式矽膠止滑']]
    }
  ];

  const END_DEVICES = [
    { id: 'pcA', name: 'PC-A 研發主機', port: 1, vlan: 10, mac: '00:1A:2B:3C:4D:01', color: 0x38bdf8, pos: [-4.6, 0.9, 1.4], portIdx: 0 },
    { id: 'pcB', name: 'PC-B 設計工作站', port: 5, vlan: 10, mac: '00:1A:2B:3C:4D:02', color: 0x22d3ee, pos: [-4.2, 0.9, -1.4], portIdx: 4 },
    { id: 'srvC', name: 'Server-C 資料庫', port: 12, vlan: 10, mac: '00:1A:2B:3C:4D:03', color: 0x34d399, pos: [4.4, 1.3, -1.5], portIdx: 11 },
    { id: 'pcD', name: 'PC-D 財務終端', port: 18, vlan: 20, mac: '00:1A:2B:3C:4D:04', color: 0xfbbf24, pos: [4.6, 0.9, 1.4], portIdx: 17 }
  ];

  const QUIZ_QUESTIONS = [
    {
      q: '標準網路交換器（L2 Switch）主要運作於 OSI 模型的哪一層，並依據什麼位址轉發資料？',
      opts: ['實體層 (L1)，依據電訊號強度', '資料連結層 (L2)，依據 MAC 位址', '網路層 (L3)，依據 IP 位址', '傳輸層 (L4)，依據 TCP 埠號'],
      ans: 1,
      exp: '標準交換器運作於 OSI 第二層（資料連結層），透過查閱內部的 MAC 位址表（CAM Table）來決定訊框該從哪一個連接埠送出。'
    },
    {
      q: '相較於傳統集線器（Hub），交換器最關鍵的效能優勢是什麼？',
      opts: ['每個連接埠皆為獨立碰撞網域，支援全雙工同時收發', '完全不需要網路線即可無線傳輸', '可以自動取代防火牆阻擋所有駭客攻擊', '運作時完全不會產生熱量'],
      ans: 0,
      exp: 'Hub 的所有連接埠共用同一個碰撞網域；交換器讓每個連接埠成為獨立碰撞網域並支援全雙工，大幅提升區網頻寬利用率。'
    },
    {
      q: '當交換器收到一個目的 MAC 位址「尚未記錄在 CAM 表中」的單播訊框時，會執行什麼動作？',
      opts: ['直接將該訊框丟棄', '重新開機以更新記憶體', '泛洪（Flooding）：向同 VLAN 內除了來源埠以外的所有埠送出', '將訊框轉交給散熱風扇模組'],
      ans: 2,
      exp: '面對未知單播（Unknown Unicast），交換器會執行泛洪（Flooding），將訊框複製並送到同一 VLAN 內除了進入埠以外的所有其他連接埠。'
    },
    {
      q: '交換器內部哪一個硬體元件負責以微秒級「線速」執行封包查表與交換轉發？',
      opts: ['PoE+ 電源轉換器', '主交換晶片（Switching ASIC）', '上蓋鍍鋅鋼板', 'Console 序列管理埠'],
      ans: 1,
      exp: 'Switching ASIC 是專為封包交換設計的硬體晶片，能以純硬體電路平行查表與轉發，達到線速（Wire-Speed）與超低延遲。'
    },
    {
      q: '在交換器上設定 VLAN（虛擬區域網路，如 VLAN 10 與 VLAN 20）的主要目的是什麼？',
      opts: ['讓冷卻風扇轉速加倍', '將單一台實體交換器邏輯切割成多個獨立廣播域，提升安全與效能', '增加實體 RJ45 連接埠的數量', '把 1Gbps 網路線自動升級成光纖'],
      ans: 1,
      exp: 'VLAN 能在同一台交換器上邏輯隔離不同部門（如研發部與財務部）的廣播流量，防止廣播風暴並強化資安隔離。'
    }
  ];

  // 快速導覽（6 站，約 1.5 分鐘）
  const TOUR_STOPS = [
    {
      title: '機房全景與交換器定位',
      narration: '歡迎來到交換器 3D 立體拆解實驗室！中央展示台上是企業級 24 埠 PoE+ 交換器，周圍連接研發、設計、資料庫與財務終端，後方則是即時 NOC 戰情顯示幕。',
      explode: 0.25,
      cam: { theta: 0.55, phi: 1.08, radius: 13.5, target: [0, 1.9, 0] }
    },
    {
      title: '前面板 RJ45 與 SFP+ 光纖埠',
      narration: '前面板提供 24 個 1G RJ45 電口與 4 個 10G SFP+ 光纖上鏈口。每埠皆為獨立碰撞網域，上方雙色 LED 燈會隨封包流量即時閃爍。',
      explode: 0.45,
      cam: { theta: 0.08, phi: 1.22, radius: 6.2, target: [0, 1.95, 1.2] }
    },
    {
      title: '全拆解：透視 ASIC 交換核心',
      narration: '展開立體拆解！中央配備鋁製散熱鰭片的是 Switching ASIC 晶片，旁邊是控制 CPU 與儲存 MAC 位址表的 CAM 記憶體，所有訊框都在此完成微秒級轉發。',
      explode: 1.0,
      cam: { theta: 0.72, phi: 0.92, radius: 7.4, target: [0, 2.3, 0] }
    },
    {
      title: '雙冗餘電源與 PWM 散熱風扇',
      narration: '右側為支援 370W PoE+ 的電源模組，後方三組 PWM 軸流風扇會依據 ASIC 溫度即時調速，並由實驗室內的熱像機器人持續巡檢。',
      explode: 0.85,
      cam: { theta: 2.35, phi: 1.02, radius: 7.6, target: [0.3, 2.1, -0.5] }
    },
    {
      title: '實境演示：單播線速轉發',
      narration: '觀察網路線上的發光訊框！當 PC-A 傳送資料給 Server-C 時，交換器查閱 CAM 表命中 Port 12，精準建立點對點通道，絕不干擾其他連接埠。',
      explode: 0.35,
      cam: { theta: -0.35, phi: 1.0, radius: 10.8, target: [0, 1.7, 0] },
      actions: [['sim:unicast', 600]]
    },
    {
      title: 'NOC 戰情監控與工程師團隊',
      narration: '後方大螢幕即時繪製吞吐量與 24 埠狀態，兩側螢幕顯示 MAC 表與溫控數據。點擊林工程師、陳技師或巡檢機器人，還能開啟專屬互動對話！',
      explode: 0.15,
      cam: { theta: -0.68, phi: 1.12, radius: 12.8, target: [0, 2.3, -1.2] }
    }
  ];

  /*
   * 完整語音教學課程（13 章）
   * 每章欄位：
   *   title     章節標題
   *   goal      學習重點（顯示在播放器）
   *   narration 旁白稿（會自動切句並同步字幕）
   *   tab       切換到的教學面板分頁
   *   explode   拆解程度 0–1
   *   cam       鏡頭位置（可省略，改用 part 聚焦元件）
   *   part      聚焦的 3D 元件 id
   *   actions   [動作, 延遲毫秒]；動作：sim:<模式>、part:<元件>、explode:<0-100>、flushCam、resetCam
   */
  const LESSON_CHAPTERS = [
    {
      title: '課程導覽：今天要學什麼？',
      goal: '認識課程架構與 3D 實驗室操作方式',
      tab: 'lesson',
      explode: 0.2,
      cam: { theta: 0.52, phi: 1.06, radius: 13.2, target: [0, 1.9, 0] },
      narration: '各位同學好，歡迎來到交換器 3D 立體拆解實驗室。這堂課我們會用大約六分鐘，認識網路交換器的角色、拆開它的八大硬體模組，並親眼觀察資料訊框在交換器裡面如何被學習、泛洪、轉發與隔離。上課期間，你可以隨時用滑鼠拖曳或手指滑動來旋轉畫面，雙指或滾輪可以縮放。按下暫停鍵，就能停下來自己探索。'
    },
    {
      title: '交換器的角色：OSI 第二層',
      goal: '交換器運作於資料連結層，依 MAC 位址轉發',
      tab: 'role',
      explode: 0.25,
      cam: { theta: 0.3, phi: 1.12, radius: 9.5, target: [0, 1.9, 0.4] },
      narration: '首先，交換器是什麼？交換器是區域網路的核心設備，運作在 OSI 參考模型的第二層，也就是資料連結層。它負責把辦公室或機房裡的電腦、伺服器、無線基地台串接起來。交換器判斷資料要送去哪裡的依據，是每張網路卡獨一無二的 MAC 位址，而不是 IP 位址。請記住這個關鍵：第二層、看 MAC 位址。'
    },
    {
      title: '集線器 vs 交換器：碰撞與獨立通道',
      goal: 'Hub 共享碰撞網域；Switch 每埠獨立、全雙工',
      tab: 'role',
      explode: 0.3,
      cam: { theta: -0.2, phi: 1.0, radius: 11.5, target: [0, 1.6, 0] },
      actions: [['sim:hub', 900], ['sim:unicast', 9500]],
      narration: '為什麼現在不用集線器了呢？請看畫面中紅色的訊框。集線器沒有位址表，收到資料就送往所有連接埠，大家共用同一個碰撞網域，兩台電腦同時傳送就會互相碰撞。接著看綠色的訊框，換成交換器之後，它只把資料送到目的地的那一個埠，每個埠都是獨立的碰撞網域，而且可以同時收發，也就是全雙工。'
    },
    {
      title: '前面板：RJ45 與 SFP+ 連接埠',
      goal: '24 個 1G 電口、4 個 10G 光纖上鏈、LED 狀態燈',
      tab: 'structure',
      explode: 0.45,
      part: 'frontPanel',
      narration: '現在我們開始拆解。最先看到的是前面板，上面有二十四個 RJ45 網路孔，每個速度是 1 Gbps，右側還有四個 SFP 加光纖插槽，速度達到 10 Gbps，用來連接上層的核心交換器。每個埠上方的 LED 燈，綠色代表連線，閃爍代表正在傳輸資料。'
    },
    {
      title: '交換核心：Switching ASIC',
      goal: 'ASIC 以硬體電路線速查表與轉發，延遲僅數微秒',
      tab: 'structure',
      explode: 1.0,
      part: 'asicModule',
      narration: '把機殼完全拆開，正中央覆蓋著鋁製散熱鰭片的，就是整台交換器最重要的零件，主交換晶片，簡稱 ASIC。ASIC 是專門為交換封包設計的硬體電路，它可以同時查詢位址表並轉發所有連接埠的訊框，延遲只有幾微秒，這就是我們說的線速交換。'
    },
    {
      title: '控制平面：CPU 與 CAM 記憶體',
      goal: 'CPU 負責管理與協定；CAM 儲存 MAC 位址表',
      tab: 'structure',
      explode: 1.0,
      part: 'cpuMemory',
      narration: '左邊這一組是控制平面。CPU 負責執行管理介面、生成樹防迴圈協定和 VLAN 設定等工作。旁邊發出紫色光芒的是 CAM 記憶體，它專門儲存 MAC 位址表，可以容納一萬六千多筆記錄，而且查詢只需要一個步驟就能找到答案。簡單說，CPU 負責管理，ASIC 負責搬運資料。'
    },
    {
      title: '主機板與 PHY 收發晶片',
      goal: 'PHY 將電訊號轉成數位訊框，經走線匯入 ASIC',
      tab: 'structure',
      explode: 0.9,
      part: 'mainPCB',
      narration: '底下綠色的是八層高頻主機板。靠近前面板的一排黑色小晶片叫做 PHY，也就是實體層收發器，它們負責把網路線上的電訊號轉換成數位訊框，再透過金色的銅箔走線送進 ASIC 處理。'
    },
    {
      title: '電源 PoE+ 與智慧散熱',
      goal: 'PoE+ 經網路線供電；PWM 風扇依溫度調速',
      tab: 'structure',
      explode: 0.9,
      part: 'psuModule',
      actions: [['part:fanArray', 9000]],
      narration: '右側是電源模組，它把市電轉換成主機板用的 12 伏特，以及 PoE 加用的 54 伏特。PoE 的意思是用網路線同時傳送資料和電力，所以無線基地台和監視攝影機只要插一條網路線就能運作。機身後方則是三組 PWM 智慧風扇，會依照 ASIC 的溫度自動調整轉速。'
    },
    {
      title: '動作原理一：MAC 位址學習',
      goal: '交換器記錄「來源 MAC ↔ 進入埠」到 CAM 表',
      tab: 'principle',
      explode: 0.3,
      cam: { theta: 0.35, phi: 1.02, radius: 12.0, target: [-1.2, 1.5, 0] },
      actions: [['flushCam', 200], ['sim:learn', 1800]],
      narration: '接下來看交換器的四大動作原理。第一個是 MAC 位址學習。我們先把位址表清空。現在 PC-B 從第五埠送出一個訊框，交換器會讀取訊框裡的來源 MAC 位址，並記錄下來：這個位址在第五埠。請看右側面板的位址表，多了一筆新資料。交換器就是這樣一邊轉發、一邊自動學習的。'
    },
    {
      title: '動作原理二：未知單播泛洪',
      goal: '目的 MAC 不在表中 → 送往同 VLAN 其他所有埠',
      tab: 'principle',
      explode: 0.3,
      cam: { theta: 0.1, phi: 1.0, radius: 12.5, target: [0, 1.5, 0] },
      actions: [['sim:flood', 1200]],
      narration: '第二個是泛洪。如果交換器收到的訊框，目的 MAC 位址還不在位址表裡，它不知道該送往哪一個埠，怎麼辦呢？請看黃色的訊框，交換器會把它複製一份，送往同一個 VLAN 裡、除了來源埠以外的所有連接埠。等目的設備回應之後，交換器就學到它的位置了。'
    },
    {
      title: '動作原理三：精準單播轉發',
      goal: '查表命中 → 只送往目的埠，其他埠不受干擾',
      tab: 'principle',
      explode: 0.3,
      cam: { theta: -0.35, phi: 1.0, radius: 10.8, target: [0, 1.7, 0] },
      actions: [['sim:unicast', 1200]],
      narration: '第三個是單播轉發。當 PC-A 要傳資料給 Server-C，交換器查詢位址表，發現 Server-C 在第十二埠，於是 ASIC 直接建立第一埠到第十二埠的專屬通道。綠色訊框只會出現在這兩條線上，其他電腦完全不受影響，這就是交換器效率高的原因。'
    },
    {
      title: '動作原理四：VLAN 邏輯隔離',
      goal: 'VLAN 將一台交換器切成多個獨立廣播域',
      tab: 'principle',
      explode: 0.3,
      cam: { theta: -0.75, phi: 1.02, radius: 10.5, target: [2.2, 1.5, 0.6] },
      actions: [['sim:vlan', 1200]],
      narration: '第四個是 VLAN，虛擬區域網路。財務部的 PC-D 被設定在 VLAN 20，研發部和資料庫在 VLAN 10。請看紫色的廣播訊框，它被交換器擋了回來，無法進入 VLAN 10。VLAN 可以把一台實體交換器切成好幾個互相隔離的網路，既能防止廣播風暴，也能保護部門的資訊安全。'
    },
    {
      title: '課程總結與隨堂測驗',
      goal: '複習重點，完成 5 題隨堂測驗',
      tab: 'quiz',
      explode: 0.35,
      cam: { theta: 0.52, phi: 1.06, radius: 12.6, target: [0, 1.9, 0] },
      narration: '最後幫大家整理重點。第一，交換器運作在第二層，依據 MAC 位址轉發。第二，ASIC 負責線速交換，CAM 負責儲存位址表。第三，交換器會學習、泛洪、單播轉發，並用 VLAN 隔離網路。現在請打開右側的隨堂測驗，挑戰五道題目，每題都可以按朗讀題目聽題。祝大家學習愉快！'
    }
  ];

  global.SwitchLab = global.SwitchLab || {};
  global.SwitchLab.data = { PARTS_DATA, END_DEVICES, QUIZ_QUESTIONS, TOUR_STOPS, LESSON_CHAPTERS };
})(window);
