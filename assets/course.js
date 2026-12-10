/* ==========================================================================
   課程資料與共用行為
   - 新增一週：在 WEEKS 裡加上該週（status: "ready"、標題、摘要、連結、圖片、meta），
     再照 weeks/week03/ 的結構放檔案（一頁 index.html：每支影片一段，影片、片段、幾則重點；
     影片檔放在 video/NN-slug/）。首頁膠捲會自動多一格已開放的畫面。
   - still 是膠捲畫格用的大圖、thumb 是清單用的小圖，通常用這週第一支影片的 poster.jpg、thumb.jpg；
     那支影片有英文版時，另外寫 stillEn、thumbEn（poster-en.jpg、thumb-en.jpg），英文介面會換用；
     meta 是首頁顯示的一行說明，例如「影片 1 分 23 秒・5 則重點」或「2 支影片・共 3 分鐘」。
   - i18n 放 title、summary、meta 的簡中、英文、越南文；已開放的週次三種都要有（tools/check.mjs 會檢查）。
     介面文字在 assets/i18n-strings.js，語言切換在 assets/i18n.js（要比這個檔案先載入）。
   - 每一頁的 <body data-root="..."> 指到網站根目錄（入口是 "./"，weeks/weekNN/ 是 "../../"）。
   ========================================================================== */
(function () {
  "use strict";

  const COURSE = {
    title: "AI Agent Literacy",
    subtitle: "An open course on working with AI coding agents (first piloted at NTNU: Learning Analytics Tools Implementation Applications)",
    repo: "https://github.com/bigmoumou/AI-Agent-Literacy",
    firstWeek: 1,
    lastWeek: 16,
  };

  /* 每週資料。沒列出來的週次會顯示「準備中」。 */
  const WEEKS = {
    // 2026-10-21 Week 1（Week 1 + 2 對話窗）：影片 01 AI Agent Literacy、02 這門課怎麼上；由 製作/week01/tools/site_week1.py 產生
    1: {
      status: "ready",
      title: "為什麼要學 AI Agent Literacy",
      summary: "AI 從聊天走到做事：這門課練的是帶 AI 做事的素養，你給方向、設界線、驗收，AI 動手做。再看這門課怎麼上：Codex 桌面版＋VS Code、很多實作、評分看過程、卡住了照三步自學、用母語就好。最後是 AI Agent 初次體驗：交代、看它做、驗收、請它修，成品就在你的電腦裡。",
      href: "weeks/week01/",
      thumb: "weeks/week01/video/01-agent-literacy/thumb.jpg",
      still: "weeks/week01/video/01-agent-literacy/poster.jpg",
      thumbEn: "weeks/week01/video/01-agent-literacy/thumb-en.jpg",
      stillEn: "weeks/week01/video/01-agent-literacy/poster-en.jpg",
      meta: "3 支影片＋2 支補充・共 9 分 49 秒",
      i18n: {
        "zh-Hans": {
          title: "为什么要学 AI Agent Literacy",
          summary: "AI 从聊天走到做事：这门课练的是带 AI 做事的素养，你给方向、设界线、验收，AI 动手做。再看这门课怎么上：Codex 桌面版＋VS Code、很多动手任务、评分看过程、卡住了照三步自学、用母语就好。最后是 AI Agent 初次体验：交代、看它做、验收、请它修，成品就在你的电脑里。",
          meta: "3 个视频＋2 个补充・共 9 分 49 秒",
        },
        en: {
          title: "Why Learn AI Agent Literacy",
          summary: "AI has moved from chatting to doing: this course trains the literacy of leading AI to do the work, where you give direction, set limits and check the result. Then how the course runs: the Codex desktop app plus VS Code, lots of hands-on work graded on the process, three steps when you are stuck, and your own language is fine. Finally, a first run with an AI agent: instruct, watch it work, check, ask for fixes, and the result is on your computer.",
          meta: "3 videos + 2 extras · 9 min 49 s in total",
        },
        vi: {
          title: "Vì sao cần học AI Agent Literacy",
          summary: "AI đã chuyển từ trò chuyện sang làm việc: môn học này luyện năng lực dẫn AI làm việc, bạn định hướng, đặt giới hạn, nghiệm thu, còn AI tự tay làm. Tiếp theo là cách học môn này: Codex bản desktop cùng VS Code, nhiều bài thực hành chấm theo quá trình, bị kẹt thì theo ba bước, dùng tiếng mẹ đẻ là được. Cuối cùng là lần đầu dùng thử AI Agent: dặn việc, xem nó làm, nghiệm thu, nhờ sửa, thành phẩm nằm ngay trong máy bạn.",
          meta: "3 video + 2 bổ sung · tổng cộng 9 phút 49 giây",
        },
      },
    },
    // 2026-10-22 Week 2（Week 1 + 2 對話窗）：影片 01 交代清楚、02 核准與權限、補充 1 VS Code 和 Markdown、補充 2 AI 為什麼會說錯；由 製作/week02/tools/site_week2.py 產生
    2: {
      status: "ready",
      title: "開始用 Codex",
      summary: "開始用 Codex：交代清楚四件事（目標、資料來源、界線、怎樣算做好），它就不用猜，你驗收也有標準；它動你的電腦之前會先問你，看懂再按，剛開始用 Ask for approval，密碼和別人的個資不要交給它。補充：用 VS Code 看、改 .md；AI 為什麼會很有把握地說錯；說不清楚的，就截圖、拖檔案、複製路徑給它看。",
      href: "weeks/week02/",
      thumb: "weeks/week02/video/01-clear-ask/thumb.jpg",
      still: "weeks/week02/video/01-clear-ask/poster.jpg",
      thumbEn: "weeks/week02/video/01-clear-ask/thumb-en.jpg",
      stillEn: "weeks/week02/video/01-clear-ask/poster-en.jpg",
      meta: "2 支影片＋3 支補充・共 9 分 24 秒",
      i18n: {
        "zh-Hans": {
          title: "开始用 Codex",
          summary: "开始用 Codex：交代清楚四件事（目标、资料来源、界线、怎样算做好），它就不用猜，你验收也有标准；它动你的电脑之前会先问你，看懂再按，刚开始用 Ask for approval，密码和别人的个人资料不要交给它。补充：用 VS Code 看、改 .md；AI 为什么会很有把握地说错；说不清楚的，就截图、拖文件、复制路径给它看。",
          meta: "2 个视频＋3 个补充・共 9 分 24 秒",
        },
        en: {
          title: "Getting Started with Codex",
          summary: "Getting started with Codex: state four things clearly (goal, data sources, limits, what counts as done) so it does not have to guess and you have a standard to check against; before it acts on your computer it asks you first, so understand before you approve, start with Ask for approval, and never hand it passwords or other people's personal data. Extras: reading and editing .md files in VS Code; why AI can be confidently wrong; and when words are not enough, a screenshot, a file or a path.",
          meta: "2 videos + 3 extras · 9 min 24 s in total",
        },
        vi: {
          title: "Bắt đầu dùng Codex",
          summary: "Bắt đầu dùng Codex: nói rõ bốn điều (mục tiêu, nguồn dữ liệu, giới hạn, thế nào là xong) thì nó không phải đoán, bạn cũng có tiêu chuẩn để nghiệm thu; trước khi tác động lên máy tính, nó sẽ hỏi bạn trước, hiểu rồi mới bấm, lúc đầu dùng Ask for approval, đừng đưa nó mật khẩu hay dữ liệu cá nhân của người khác. Bổ sung: xem và sửa tệp .md bằng VS Code; vì sao AI có thể nói sai rất tự tin; và khi khó nói rõ thì đưa ảnh chụp màn hình, tệp hoặc đường dẫn.",
          meta: "2 video + 3 bổ sung · tổng cộng 9 phút 24 giây",
        },
      },
    },
    3: {
      status: "ready",
      title: "AI Agent 的工作資料夾",
      summary: "Codex 為什麼以資料夾為工作單位：路徑、四個窗口、找回檔案；再用 AGENTS.md 當長期記憶，管理上下文；最後是作業：只用 Codex 收集佛羅倫斯美術館資料。",
      href: "weeks/week03/",
      thumb: "weeks/week03/video/01-report-journey/thumb.jpg",
      still: "weeks/week03/video/01-report-journey/poster.jpg",
      thumbEn: "weeks/week03/video/01-report-journey/thumb-en.jpg",
      stillEn: "weeks/week03/video/01-report-journey/poster-en.jpg",
      meta: "3 支影片＋2 支補充・共 18 分 45 秒",
      i18n: {
        "zh-Hans": {
          title: "AI Agent 的工作文件夹",
          summary: "Codex 为什么以文件夹为工作单位：路径、四个窗口、找回文件；再用 AGENTS.md 当长期记忆，管理上下文；最后是作业：只用 Codex 收集佛罗伦萨美术馆数据。",
          meta: "3 个视频＋2 个补充・共 18 分 45 秒",
        },
        en: {
          title: "The AI Agent's Working Folder",
          summary: "Why Codex works inside one folder: paths, four windows and finding files again; then AGENTS.md as long-term memory, and managing the context; and finally the homework: collecting Florence museum data with Codex only.",
          meta: "3 videos + 2 extras · 18 min 45 s in total",
        },
        vi: {
          title: "Thư mục làm việc của AI Agent",
          summary: "Vì sao Codex làm việc trong một thư mục: đường dẫn, bốn cửa sổ, cách tìm lại tệp; rồi dùng AGENTS.md làm bộ nhớ dài hạn và quản lý ngữ cảnh; cuối cùng là bài tập: chỉ dùng Codex để thu thập dữ liệu bảo tàng ở Florence.",
          meta: "3 video + 2 bổ sung · tổng cộng 18 phút 45 giây",
        },
      },
    },
    4: {
      status: "ready",
      title: "AI Agent 內建瀏覽器",
      summary: "AI Agent 控制瀏覽器的五種方法；用 Codex 內建瀏覽器開網頁、修好卡住的連線，實際做出方塊桌椅。",
      href: "weeks/week04/",
      thumb: "weeks/week04/video/01-built-in-browser/thumb.jpg",
      still: "weeks/week04/video/01-built-in-browser/poster.jpg",
      thumbEn: "weeks/week04/video/01-built-in-browser/thumb-en.jpg",
      stillEn: "weeks/week04/video/01-built-in-browser/poster-en.jpg",
      meta: "4 支影片＋2 支補充・共 19 分 1 秒",
      i18n: {
        "zh-Hans": {
          title: "AI Agent 内置浏览器",
          summary: "AI Agent 控制浏览器的五种方法；用 Codex 内置浏览器打开网页、修好卡住的连接，实际做出方块桌椅。",
          meta: "4 个视频＋2 个补充・共 19 分 1 秒",
        },
        en: {
          title: "AI Agent Built-in Browser",
          summary: "Five ways an AI agent can control a browser; using Codex's built-in browser to open pages, fix a stuck connection and build a block table and chair.",
          meta: "4 videos + 2 extras · 19 min 1 s in total",
        },
        vi: {
          title: "Trình duyệt tích hợp của AI Agent",
          summary: "Năm cách AI Agent điều khiển trình duyệt; dùng trình duyệt tích hợp của Codex để mở trang web, sửa kết nối bị kẹt và làm bộ bàn ghế khối.",
          meta: "4 video + 2 bổ sung · tổng cộng 19 phút 1 giây",
        },
      },
    },
    5: {
      status: "ready",
      title: "讓 Codex 做對：驗證與 context window",
      summary: "先寫一份驗證清單，讓 Codex 知道怎樣才算做好、做完自己檢查。每個模型有自己的 context window；中途換模型，新模型要整段重讀、快取失效，用量一次跳高。開工前選好模型，真的要換就帶交接摘要開新對話。",
      href: "weeks/week05/",
      thumb: "weeks/week05/video/01-verify-md/thumb.jpg",
      still: "weeks/week05/video/01-verify-md/poster.jpg",
      thumbEn: "weeks/week05/video/01-verify-md/thumb-en.jpg",
      stillEn: "weeks/week05/video/01-verify-md/poster-en.jpg",
      meta: "3 支影片＋2 支補充・共 13 分 42 秒",
      i18n: {
        "zh-Hans": {
          title: "让 Codex 做对：验证与 context window",
          summary: "先写一份验证清单，让 Codex 知道怎样才算做好、做完自己检查。每个模型有自己的 context window；中途换模型，新模型要整段重读、缓存失效，用量一下子跳高。开工前选好模型，真的要换就带交接摘要开新对话。",
          meta: "3 个视频＋2 个补充・共 13 分 42 秒",
        },
        en: {
          title: "Getting It Right with Codex: Verification and the Context Window",
          summary: "First, write a verification checklist so Codex knows what counts as done and checks its own work. Each model has its own context window; switching mid-chat makes the new model reread everything and breaks the cache, so usage jumps. Pick the model before you start, and if you must switch, open a new chat with a hand-off summary.",
          meta: "3 videos + 2 extras · 13 min 42 s in total",
        },
        vi: {
          title: "Để Codex làm đúng: kiểm chứng và context window",
          summary: "Trước hết, viết danh sách kiểm tra để Codex biết thế nào là xong và tự kiểm tra. Mỗi mô hình có context window riêng; đổi mô hình giữa chừng khiến mô hình mới phải đọc lại toàn bộ và bộ nhớ đệm mất hiệu lực, nên mức sử dụng tăng vọt. Hãy chọn mô hình trước khi bắt đầu; nếu buộc phải đổi, mở cuộc hội thoại mới kèm bản tóm tắt bàn giao.",
          meta: "3 video + 2 bổ sung · tổng cộng 13 phút 42 giây",
        },
      },
    },
    6: {
      status: "ready",
      exam: true,          // 考試週：首頁畫格右上角寫 TEST、按鈕寫「進入考場」、舞台光變藍（home.js、home.css）
      title: "TEST",
      summary: "沒有提示，只有任務：連到一台遠端電腦（Mac 或 Windows），靠自己完成指定的事。",
      href: "weeks/week06/",
      thumb: "weeks/week06/thumb.jpg",
      still: "weeks/week06/poster.jpg",
      meta: "考試・沒有提示，只有任務",
      i18n: {
        "zh-Hans": {
          title: "TEST",
          summary: "没有提示，只有任务：连到一台远程电脑（Mac 或 Windows），靠自己完成指定的事。",
          meta: "考试・没有提示，只有任务",
        },
        en: {
          title: "TEST",
          summary: "No hints, only missions: connect to a remote computer (Mac or Windows) and finish the assigned tasks on your own.",
          meta: "Test · No hints, only missions",
        },
        vi: {
          title: "TEST",
          summary: "Không có gợi ý, chỉ có nhiệm vụ: kết nối tới một máy tính từ xa (Mac hoặc Windows) và tự hoàn thành những việc được giao.",
          meta: "Bài kiểm tra · Không gợi ý, chỉ có nhiệm vụ",
        },
      },
    },
    // 2026-10-19 先上兩支補充（週名是暫名）；影片 01、02 和作業之後加，summary、meta 到時候一起改
    7: {
      status: "ready",
      title: "像工程師一樣開發：規劃與測試",
      summary: "瀑布式開發一階一階往下，錯在需求就得逆流；測試驅動開發（TDD）先寫測試、再寫程式，就是我們一直在用的 VERIFY.md。PLANS.md：大任務先規劃，Codex 起草、你審方向。補充：拆開自己的網站，以及用 Git 的版本管理當安全網。作業：規劃並做出自己的「空中之島」。",
      href: "weeks/week07/",
      thumb: "weeks/week07/video/01-se-tdd/thumb.jpg",
      still: "weeks/week07/video/01-se-tdd/poster.jpg",
      thumbEn: "weeks/week07/video/01-se-tdd/thumb-en.jpg",
      stillEn: "weeks/week07/video/01-se-tdd/poster-en.jpg",
      meta: "3 支影片＋2 支補充・共 17 分 13 秒",
      i18n: {
        "zh-Hans": {
          title: "像工程师一样开发：规划与测试",
          summary: "瀑布式开发一阶一阶往下，错在需求就得逆流；测试驱动开发（TDD）先写测试、再写程序，就是我们一直在用的 VERIFY.md。PLANS.md：大任务先规划，Codex 起草、你审方向。补充：拆开自己的网站，以及用 Git 的版本管理当安全网。作业：规划并做出自己的“空中之岛”。",
          meta: "3 个视频＋2 个补充・共 17 分 13 秒",
        },
        en: {
          title: "Developing Like an Engineer: Planning and Testing",
          summary: "The waterfall model flows down one step at a time, and a mistake in the requirements means going back upstream; test-driven development (TDD) writes the tests first and the code second, which is the VERIFY.md we have been using all along. PLANS.md: plan big tasks first; Codex drafts, you review the direction. Extras: take your own website apart, and use Git’s version control as a safety net. Homework: plan and build your own “Sky Island”.",
          meta: "3 videos + 2 extras · 17 min 13 s in total",
        },
        vi: {
          title: "Phát triển như một kỹ sư: lập kế hoạch và kiểm thử",
          summary: "Mô hình thác nước chảy xuống từng bậc, sai ở yêu cầu thì phải ngược dòng; phát triển hướng kiểm thử (TDD) viết kiểm thử trước rồi mới viết code, chính là VERIFY.md mà chúng ta vẫn dùng. PLANS.md: việc lớn thì lập kế hoạch trước, Codex viết nháp, bạn duyệt hướng đi. Bổ sung: tháo rời trang web của bạn, và dùng quản lý phiên bản của Git làm lưới an toàn. Bài tập: lập kế hoạch và làm “Đảo trên trời” của riêng bạn.",
          meta: "3 video + 2 bổ sung · tổng cộng 17 phút 13 giây",
        },
      },
    },
    // 2026-10-21 Week 8（教學影片製作對話窗）：影片 01–04（04 期中說明，2026-10-29）、補充 1–2；由 製作/week08/tools/site_week8.py 產生
    8: {
      status: "ready",
      title: "把測試做紮實：更貼近業界的測試方式 TESTS.md",
      summary: "VERIFY 是驗收；TESTS.md 由 AI 從每一條展開成細部測試（邊界、沒想到的情況、組合、順序、迴歸），每一條都追得回來，你用三個問題審。測試全部通過，就代表測得好嗎？故意把程式弄壞一行，看測試抓不抓得到。最後照著使用者故事親自玩一遍，找出你和 AI 都沒想到的問題。影片 04 說明期中：三個人怎麼分工做一間密室。",
      href: "weeks/week08/",
      thumb: "weeks/week08/video/01-tests/thumb.jpg",
      still: "weeks/week08/video/01-tests/poster.jpg",
      thumbEn: "weeks/week08/video/01-tests/thumb-en.jpg",
      stillEn: "weeks/week08/video/01-tests/poster-en.jpg",
      meta: "4 支影片＋2 支補充・共 23 分 45 秒",
      i18n: {
        "zh-Hans": {
          title: "把测试做扎实：更贴近业界的测试方式 TESTS.md",
          summary: "VERIFY 是验收；TESTS.md 由 AI 从每一条展开成细部测试（边界、没想到的情况、组合、顺序、回归），每一条都追得回来，你用三个问题审。测试全部通过，就代表测得好吗？故意把程序弄坏一行，看测试抓不抓得到。最后照着用户故事亲自玩一遍，找出你和 AI 都没想到的问题。视频 04 说明期中：三个人怎么分工做一间密室。",
          meta: "4 个视频＋2 个补充・共 23 分 45 秒",
        },
        en: {
          title: "Making Tests Solid: TESTS.md, Closer to How the Industry Tests",
          summary: "VERIFY is the acceptance check; in TESTS.md the AI expands each item into detailed tests (boundaries, cases nobody thought of, combinations, order, regression), each traceable to its source, and you review it with three questions. If every test passes, are the tests good? Break one line of the program on purpose and see whether the tests catch it. Finally, play it yourself along user stories to find what neither you nor the AI thought of. Video 04 briefs the midterm: how three people split the work on an escape room.",
          meta: "4 videos + 2 extras · 23 min 45 s in total",
        },
        vi: {
          title: "Làm kiểm thử thật chắc: TESTS.md, cách kiểm thử gần với thực tế ngành",
          summary: "VERIFY là nghiệm thu; trong TESTS.md, AI mở rộng mỗi mục thành kiểm thử chi tiết (biên, trường hợp chưa ai nghĩ tới, kết hợp, thứ tự, hồi quy), dòng nào cũng truy được nguồn, và bạn duyệt bằng ba câu hỏi. Kiểm thử qua hết thì có nghĩa là kiểm thử tốt không? Cố ý làm hỏng một dòng code để xem kiểm thử có bắt được không. Cuối cùng, tự tay chơi theo các user story để tìm ra điều cả bạn lẫn AI đều không nghĩ tới. Video 04 hướng dẫn bài giữa kỳ: ba người phân công thế nào để cùng làm một phòng thoát hiểm.",
          meta: "4 video + 2 bổ sung · tổng cộng 23 phút 45 giây",
        },
      },
    },
    // 2026-10-28 Week 9 期中「時空密室」：15 組的作品格；2026-11-10 起點一格就另開新分頁進入那一組的遊戲（作品站 time-rift-rooms）；頁面由 製作/week09/page/build_week9.py 產生
    9: {
      status: "ready",
      title: "期中：時空密室",
      summary: "課程走到這裡，分成 15 條平行時空：每一組三個人帶著 AI 代理，各自做出一間網頁版密室逃脫。點一格作品，進入那一組的時空。",
      href: "weeks/week09/",
      thumb: "weeks/week09/thumb.jpg",
      still: "weeks/week09/poster.jpg",
      thumbEn: "weeks/week09/thumb-en.jpg",
      stillEn: "weeks/week09/poster-en.jpg",
      meta: "期中作品・已開放",
      i18n: {
        "zh-Hans": {
          title: "期中：时空密室",
          summary: "课程走到这里，分成 15 条平行时空：每一组三个人带着 AI 智能体，各自做出一间网页版密室逃脱。点一格作品，进入那一组的时空。",
          meta: "期中作品・已开放",
        },
        en: {
          title: "Midterm: Time-Rift Escape Rooms",
          summary: "Here the course splits into 15 parallel timelines: each team of three, working with an AI agent, builds its own escape room on the web. Click a frame to enter that team’s timeline.",
          meta: "Midterm projects · now open",
        },
        vi: {
          title: "Giữa kỳ: Phòng thoát hiểm thời không",
          summary: "Đến đây, khóa học tách thành 15 dòng thời gian song song: mỗi nhóm ba người cùng một AI agent làm ra một phòng thoát hiểm trên web. Nhấp vào một khung để vào dòng thời gian của nhóm đó.",
          meta: "Tác phẩm giữa kỳ · đã mở",
        },
      },
    },
    // 2026-11-12 Week 10：影片 01 你做的都是前端（登入網站的例子）；由 製作/week10/tools/site_week10.py 產生
    10: {
      status: "ready",
      title: "東西該放在哪裡：前端、後端、資料庫",
      summary: "你做的都是前端：瀏覽器把檔案 GET 到你的電腦上跑，所以看得到、改得了、只在這台、各跑各的；登入和註冊要交給後端。",
      href: "weeks/week10/",
      thumb: "weeks/week10/video/01-frontend/thumb.jpg",
      still: "weeks/week10/video/01-frontend/poster.jpg",
      meta: "4 支影片＋1 支補充・共 15 分 39 秒",
      i18n: {
        "zh-Hans": {
          title: "东西该放在哪里：前端、后端、数据库",
          summary: "你做的都是前端：浏览器把文件 GET 到你的电脑上跑，所以看得到、改得了、只在这台、各跑各的；登录和注册要交给后端。",
          meta: "4 个视频＋1 个补充・共 15 分 39 秒",
        },
        en: {
          title: "Where Things Belong: Front-end, Back-end, Database",
          summary: "Everything you have built is front-end: the browser GETs the files and runs them on your computer, so they can be seen, changed, stay on one machine and run separately; login and sign-up belong to the back-end.",
          meta: "4 videos + 1 extra · 15 min 39 s in total",
        },
        vi: {
          title: "Mọi thứ nên đặt ở đâu: front-end, back-end, cơ sở dữ liệu",
          summary: "Những gì bạn đã làm đều là front-end: trình duyệt GET tệp về và chạy trên máy bạn, nên xem được, sửa được, chỉ ở máy này, mỗi người một bản; đăng nhập và đăng ký phải giao cho back-end.",
          meta: "4 video + 1 bổ sung · tổng cộng 15 phút 39 giây",
        },
      },
    },
    // 2026-12-03 Week 11：Next.js 後端（影片 01 API、影片 02 登入、補充 1 .env）；由 製作/week11/tools/site_week11.py 產生
    11: {
      status: "ready",
      title: "讓它是真的：後端、API 與登入",
      summary: "重要的決定放後端：app/api 開 API、GET 和 POST、狀態碼、登入的通行證；資料放在資料庫，只有後端拿得到。",
      href: "weeks/week11/",
      thumb: "weeks/week11/video/01-api/thumb.jpg",
      still: "weeks/week11/video/01-api/poster.jpg",
      meta: "2 支影片＋3 支補充・共 11 分 12 秒",
      i18n: {
        "zh-Hans": {
          title: "让它是真的：后端、API 与登录",
          summary: "重要的决定放后端：app/api 开 API、GET 和 POST、状态码、登录的通行证；数据放在数据库，只有后端拿得到。",
          meta: "2 个视频＋3 个补充・共 11 分 12 秒",
        },
        en: {
          title: "Making It Real: Back-end, API and Login",
          summary: "Important decisions go to the back-end: APIs under app/api, GET and POST, status codes, the pass issued at login; data sits in a database only the back-end can reach.",
          meta: "2 videos + 3 extras · 11 min 12 s in total",
        },
        vi: {
          title: "Làm cho thật: back-end, API và đăng nhập",
          summary: "Quyết định quan trọng đặt ở back-end: mở API trong app/api, GET và POST, mã trạng thái, giấy thông hành khi đăng nhập; dữ liệu nằm trong cơ sở dữ liệu mà chỉ back-end tới được.",
          meta: "2 video + 3 bổ sung · tổng cộng 11 phút 12 giây",
        },
      },
    },
    // Week 12：由 製作/week12/tools/site_week12.py 產生
    12: {
      status: "ready",
      href: "weeks/week12/",
      thumb: "weeks/week12/thumb.jpg",
      still: "weeks/week12/poster.jpg",
      title: "一個人，帶一隊 AI：聖誕市集總召",
      summary: "帶一隊 AI 為聖誕市集美食區訂方案，用去年的 6 天試跑。正式成績用今年開幕週的 5 天算。",
      meta: "2 支影片＋3 支補充・共 17 分 52 秒・1 個題目",
      i18n: {
        "zh-Hans": {
          title: "一个人，带一队 AI：圣诞市集总负责人",
          summary: "带一队 AI 为圣诞市集美食区制订方案，用去年的 6 天试跑。正式成绩用今年开幕周的 5 天计算。",
          meta: "2 个视频＋3 个补充・共 17 分 52 秒・1 个任务",
        },
        en: {
          title: "One Person Leads an AI Team: Christmas Market Manager",
          summary: "Lead an AI team to plan a Christmas market food area and try the plan on six days from last year. Official scoring uses five days from this year’s opening week.",
          meta: "2 videos + 3 extras · 17 min 52 s in total · 1 assignment",
        },
        vi: {
          title: "Một người dẫn dắt một đội AI: Quản lý chợ Giáng sinh",
          summary: "Dẫn dắt một đội AI lập phương án cho khu ẩm thực chợ Giáng sinh và chạy thử với 6 ngày của năm ngoái. Điểm chính thức tính trên 5 ngày trong tuần khai mạc năm nay.",
          meta: "2 video + 3 bổ sung · tổng cộng 17 phút 52 giây · 1 đề bài",
        },
      },
    },
    // 2026-12-09 Week 13：動手做一次（Next.js 的註冊、登入、資料庫；已上線：影片 01、影片 02）；由 製作/week13/tools/site_week13.py 產生
    13: {
      status: "ready",
      title: "動手做一次：註冊、登入、資料庫",
      summary: "照著做一次：從空資料夾開始，用 Codex 做一個能註冊、登入的 Next.js 網站。你只做三種事：說一句話、打開網址看、打開「網路」分頁看。",
      href: "weeks/week13/",
      thumb: "weeks/week13/video/01-setup/thumb.jpg",
      still: "weeks/week13/video/01-setup/poster.jpg",
      meta: "2 支影片・共 12 分 36 秒",
      i18n: {
        "zh-Hans": {
          title: "动手做一次：注册、登录、数据库",
          summary: "照着做一次：从空文件夹开始，用 Codex 做一个能注册、登录的 Next.js 网站。你只做三件事：说一句话、打开网址看、打开“网络”面板看。",
          meta: "2 个视频・共 12 分 36 秒",
        },
        en: {
          title: "Build It Once: Sign-up, Login and a Database",
          summary: "Build it once, step by step: from an empty folder to a Next.js site with sign-up and login, made with Codex. You do only three things: say one sentence, open the URL, and look at the Network tab.",
          meta: "2 videos · 12 min 36 s in total",
        },
        vi: {
          title: "Tự tay làm một lần: đăng ký, đăng nhập, cơ sở dữ liệu",
          summary: "Làm theo một lượt: từ một thư mục trống, dùng Codex làm một trang Next.js đăng ký, đăng nhập được. Bạn chỉ làm ba việc: nói một câu, mở địa chỉ ra xem, xem thẻ Network.",
          meta: "2 video · tổng cộng 12 phút 36 giây",
        },
      },
    },
  };

  // 英文版（2026-10-22）：有 thumbEn／stillEn 的週次，英文介面的首頁膠捲、全部週次清單、換頁列用英文封面。
  // 語言是頁面載入時決定的（首頁換語言會整頁重新載入）；其他語言照舊用 thumb／still。
  if (window.I18N && window.I18N.lang === "en") Object.values(WEEKS).forEach((w) => { if (w.thumbEn) w.thumb = w.thumbEn; if (w.stillEn) w.still = w.stillEn; });

  window.COURSE = COURSE;
  window.WEEKS = WEEKS;

  const $ = (sel) => document.querySelector(sel);
  const root = () => (document.body && document.body.dataset.root) || "./";
  const pad = (n) => String(n).padStart(2, "0");

  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  window.courseUtil = { pad, esc, root };

  // 多語系（assets/i18n.js）；萬一沒載入就用繁中
  const I18N = window.I18N;
  const t = (key, vars, zh) => (I18N ? I18N.t(key, vars) : zh);
  const pick = (w, field) => (I18N ? I18N.pick(w, field) : w[field]);

  /* ---------- 主題切換（和 Week 3 教材共用同一個設定） ---------- */
  const ICON_SUN = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
  const ICON_MOON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';
  function isDark() {
    const t = document.documentElement.dataset.theme;
    if (t) return t === "dark";
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  }
  let paintTheme = () => {};
  function initTheme() {
    try {
      const saved = localStorage.getItem("lesson-theme");
      if (saved === "dark" || saved === "light") document.documentElement.dataset.theme = saved;
    } catch (e) { /* 無法讀取也沒關係 */ }
    const btn = $("#themeBtn");
    if (!btn) return;
    const paint = (paintTheme = () => {
      const d = isDark();
      btn.innerHTML = (d ? ICON_SUN : ICON_MOON) + `<span>${esc(d ? t("theme.light", null, "淺色") : t("theme.dark", null, "深色"))}</span>`;
      btn.setAttribute("aria-label", d ? t("theme.toLight", null, "切換成淺色") : t("theme.toDark", null, "切換成深色"));
    });
    paint();
    const changed = () => document.dispatchEvent(new CustomEvent("themechange"));
    btn.addEventListener("click", () => {
      const next = isDark() ? "light" : "dark";
      document.documentElement.dataset.theme = next;
      try { localStorage.setItem("lesson-theme", next); } catch (e) { /* 無法儲存也沒關係 */ }
      paint();
      changed();
    });
    if (window.matchMedia) {
      const mq = window.matchMedia("(prefers-color-scheme: dark)");
      const onSystem = () => { if (!document.documentElement.dataset.theme) { paint(); changed(); } };
      if (mq.addEventListener) mq.addEventListener("change", onSystem);
    }
  }

  /* ---------- 每週頁：上一週／下一週 ---------- */
  function renderPager() {
    const el = $("#pager");
    if (!el) return;
    const n = Number(el.dataset.week);
    const r = root();
    const zh = !I18N || I18N.lang.startsWith("zh");
    const link = (m, dir) => {
      if (m < COURSE.firstWeek || m > COURSE.lastWeek) return "<span></span>";
      const w = WEEKS[m];
      const wk = t("week.n", { n: m }, `Week ${m}`);
      const label = dir < 0 ? `← ${wk}` : `${wk} →`;
      if (w && w.status === "ready") return `<a href="${r}${w.href}">${esc(label)}${zh ? "　" : " · "}${esc(pick(w, "title"))}</a>`;
      return `<span>${esc(t("pager.soon", { a: label }, `${label}（準備中）`))}</span>`;
    };
    el.innerHTML = link(n - 1, -1) + link(n + 1, 1);
  }

  function start() {
    initTheme();
    renderPager();
    document.addEventListener("langchange", () => { paintTheme(); renderPager(); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
