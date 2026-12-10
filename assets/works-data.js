/* 作品集的資料：練習分類和每件作品。
   - 作品由 tools/add-works.mjs 匯入時自動加進來，通常不用手改；分類的標題、翻譯可以手改。
   - code 是遮蔽後的學號（網址和資料夾名稱），label 是畫面上顯示的樣子；完整學號不放進這個 repo。
   - 每件作品在 works/<分類>/<code>/，縮圖在 works/<分類>/_thumbs/<code>.jpg。
   - stars（可省略，1–3）：老師推薦的星數，手動加；頁面上有星的排在最前面，星多的在前，同星數照原本順序。重新匯入不會清掉。
   - was（可省略）：代號改過的作品留下舊代號；舊網址 ?s=舊代號 會自動換成新的（資料夾網址另由 _redirects 轉）。
   - kind: "grades"（可省略）：成績公告，不是作品，分類頁是一張成績表。items 留空，改放 grades：每一列有 code、label（和作品同一套遮蔽代號）、
     score（一位小數；60 分以下含 60 寫 null，頁面只顯示「≤60」，真實分數不放進 repo）、note（附註）和 i18n 三種語言的 note；分類另有 lede（頁首說明）。
     手動維護，tools/add-works.mjs 不會匯入。
   - 陣列的順序就是作品集首頁的順序（01、02…）。add-works.mjs 新增的分類加在最後，要放最前面就手動搬。 */
window.WORKS = [
  {
    "slug": "hw3",
    "title": "HW3 成績",
    "week": 12,
    "kind": "grades",
    "lede": "Week 12「聖誕市集總召」第 1 回合的成績。回合成績 ＝ 0.7 × 開幕週 5 天正式分數的平均 ＋ 0.3 × 最差的一天。60 分以下不公布分數，排在最後，照學號排。學號的遮法和 HW1 一樣，只露出前 2 碼和最後幾碼。",
    "i18n": {
      "zh-Hans": {
        "title": "HW3 成绩",
        "lede": "Week 12“圣诞市集总负责人”第 1 回合的成绩。回合成绩 ＝ 0.7 × 开幕周 5 天正式分数的平均 ＋ 0.3 × 最差的一天。60 分以下不公布分数，排在最后，按学号排。学号的遮法和 HW1 一样，只露出前 2 位和最后几位。"
      },
      "en": {
        "title": "HW3 Grades",
        "lede": "Round 1 grades for Week 12, Christmas Market Manager. Round score = 0.7 × the average official score over the 5 opening-week days + 0.3 × the worst day. Scores of 60 or below are not published; those rows come last, in student-ID order. Student IDs are masked as in HW1: only the first 2 and the last few characters show."
      },
      "vi": {
        "title": "Điểm HW3",
        "lede": "Điểm vòng 1 của Tuần 12, Quản lý chợ Giáng sinh. Điểm vòng = 0,7 × điểm chính thức trung bình của 5 ngày tuần khai mạc + 0,3 × ngày thấp nhất. Điểm từ 60 trở xuống không công bố; các dòng này xếp cuối, theo thứ tự mã số sinh viên. Mã số sinh viên được che giống HW1: chỉ hiện 2 ký tự đầu và vài ký tự cuối."
      }
    },
    "items": [],
    "grades": [
      {
        "code": "41xxxx09e",
        "label": "41••••09E",
        "score": 84.7,
        "note": "全班最高，用電留了餘裕",
        "i18n": {
          "zh-Hans": {
            "note": "全班最高，用电留了余量"
          },
          "en": {
            "note": "Top of the class; left headroom on power"
          },
          "vi": {
            "note": "Cao nhất lớp; chừa dư công suất điện"
          }
        }
      },
      {
        "code": "41xxxx04e",
        "label": "41••••04E",
        "score": 84,
        "note": "寒流、團客日都有 87–89 分",
        "i18n": {
          "zh-Hans": {
            "note": "寒流、团客日都有 87–89 分"
          },
          "en": {
            "note": "87–89 on both the cold-snap and tour-group days"
          },
          "vi": {
            "note": "Đạt 87–89 điểm cả ngày đợt rét lẫn ngày khách đoàn"
          }
        }
      },
      {
        "code": "41xxxx16h",
        "label": "41••••16H",
        "score": 82,
        "note": "預測完全命中",
        "i18n": {
          "zh-Hans": {
            "note": "预测完全命中"
          },
          "en": {
            "note": "Prediction spot on"
          },
          "vi": {
            "note": "Dự đoán hoàn toàn chính xác"
          }
        }
      },
      {
        "code": "41xxxx44h",
        "label": "41••••44H",
        "score": 78.7,
        "note": "從去年冠軍方案改起，有修正違規",
        "i18n": {
          "zh-Hans": {
            "note": "从去年冠军方案改起，有修正违规"
          },
          "en": {
            "note": "Started from last year's winning plan and fixed its violations"
          },
          "vi": {
            "note": "Sửa từ phương án vô địch năm ngoái và khắc phục các vi phạm"
          }
        }
      },
      {
        "code": "41xxxx09h",
        "label": "41••••09H",
        "score": 78.1,
        "note": "不設酒攤，避開酒類規定",
        "i18n": {
          "zh-Hans": {
            "note": "不设酒摊，避开酒类规定"
          },
          "en": {
            "note": "No alcohol stall, so the alcohol rules never applied"
          },
          "vi": {
            "note": "Không mở quầy rượu nên tránh được các quy định về rượu"
          }
        }
      },
      {
        "code": "41xxxx02h",
        "label": "41••••02H",
        "score": 76.3,
        "note": "酒攤收得早，預測全對",
        "i18n": {
          "zh-Hans": {
            "note": "酒摊收得早，预测全对"
          },
          "en": {
            "note": "Closed the alcohol stall early; both predictions right"
          },
          "vi": {
            "note": "Đóng quầy rượu sớm; cả hai dự đoán đều đúng"
          }
        }
      },
      {
        "code": "41xxxx30h",
        "label": "41••••30H",
        "score": 73,
        "note": "設備和人力多，人少的日子成本高",
        "i18n": {
          "zh-Hans": {
            "note": "设备和人力多，人少的日子成本高"
          },
          "en": {
            "note": "Lots of equipment and staff; costly on quiet days"
          },
          "vi": {
            "note": "Nhiều thiết bị và nhân lực; tốn kém vào ngày vắng khách"
          }
        }
      },
      {
        "code": "41xxxx02e",
        "label": "41••••02E",
        "score": 72.1,
        "note": "開場庫存偏少",
        "i18n": {
          "zh-Hans": {
            "note": "开场库存偏少"
          },
          "en": {
            "note": "Opening stock on the low side"
          },
          "vi": {
            "note": "Hàng tồn lúc mở cửa hơi ít"
          }
        }
      },
      {
        "code": "41xxxx43o",
        "label": "41••••43O",
        "score": 72,
        "note": "幾乎全靠緊急補貨",
        "i18n": {
          "zh-Hans": {
            "note": "几乎全靠紧急补货"
          },
          "en": {
            "note": "Relied almost entirely on emergency restocks"
          },
          "vi": {
            "note": "Gần như chỉ dựa vào nhập hàng khẩn cấp"
          }
        }
      },
      {
        "code": "41xxxx33h",
        "label": "41••••33H",
        "score": 70.2,
        "note": "庫存偏少，獲利分只拿一半",
        "i18n": {
          "zh-Hans": {
            "note": "库存偏少，获利分只拿一半"
          },
          "en": {
            "note": "Stock on the low side; earned about half the profit points"
          },
          "vi": {
            "note": "Hàng tồn hơi ít; chỉ được khoảng nửa điểm lợi nhuận"
          }
        }
      },
      {
        "code": "41xxxx29h",
        "label": "41••••29H",
        "score": 68.5,
        "note": "售價全訂在上限，栗子備太少",
        "i18n": {
          "zh-Hans": {
            "note": "售价全定在上限，栗子备太少"
          },
          "en": {
            "note": "Every price at the cap; too few chestnuts"
          },
          "vi": {
            "note": "Mọi giá đều ở mức trần; chuẩn bị quá ít hạt dẻ"
          }
        }
      },
      {
        "code": "41xxxx08l",
        "label": "41••••08L",
        "score": 64,
        "note": "去年 6 天 89.3 分全班最高，寒流跳電",
        "i18n": {
          "zh-Hans": {
            "note": "去年 6 天 89.3 分全班最高，寒流跳闸"
          },
          "en": {
            "note": "89.3 on last year's 6 days, the class's best, but the power tripped in the cold snap"
          },
          "vi": {
            "note": "89,3 điểm trên 6 ngày năm ngoái, cao nhất lớp, nhưng bị nhảy cầu dao trong đợt rét"
          }
        }
      },
      {
        "code": "41xxxx40h",
        "label": "41••••40H",
        "score": 61.8,
        "note": "從去年冠軍方案改起，栗子和薑餅不夠賣",
        "i18n": {
          "zh-Hans": {
            "note": "从去年冠军方案改起，栗子和姜饼不够卖"
          },
          "en": {
            "note": "Started from last year's winning plan; ran short of chestnuts and gingerbread"
          },
          "vi": {
            "note": "Sửa từ phương án vô địch năm ngoái; thiếu hạt dẻ và bánh gừng"
          }
        }
      },
      {
        "code": "41xxx002e",
        "label": "41•••002E",
        "score": null,
        "note": "售價低，緊急補貨多",
        "i18n": {
          "zh-Hans": {
            "note": "售价低，紧急补货多"
          },
          "en": {
            "note": "Low prices and many emergency restocks"
          },
          "vi": {
            "note": "Giá thấp, nhập hàng khẩn cấp nhiều"
          }
        }
      },
      {
        "code": "41xxxx13h",
        "label": "41••••13H",
        "score": null,
        "note": "出餐太慢，預測高估了",
        "i18n": {
          "zh-Hans": {
            "note": "出餐太慢，预测高估了"
          },
          "en": {
            "note": "Service too slow; the prediction was too high"
          },
          "vi": {
            "note": "Phục vụ quá chậm; dự đoán quá cao"
          }
        }
      },
      {
        "code": "41xxxx15h",
        "label": "41••••15H",
        "score": null,
        "note": "3 天在 21:30 後出酒，寒流也跳電",
        "i18n": {
          "zh-Hans": {
            "note": "3 天在 21:30 后出酒，寒流也跳闸"
          },
          "en": {
            "note": "Served alcohol after 21:30 on 3 days; the power also tripped in the cold snap"
          },
          "vi": {
            "note": "Bán rượu sau 21:30 trong 3 ngày; còn bị nhảy cầu dao trong đợt rét"
          }
        }
      },
      {
        "code": "41xxxx16l",
        "label": "41••••16L",
        "score": null,
        "note": "人力和庫存都少",
        "i18n": {
          "zh-Hans": {
            "note": "人力和库存都少"
          },
          "en": {
            "note": "Too little staff and stock"
          },
          "vi": {
            "note": "Ít nhân lực và hàng tồn"
          }
        }
      },
      {
        "code": "41xxxx28l",
        "label": "41••••28L",
        "score": null,
        "note": "整晚都排 2 人，沒有補貨",
        "i18n": {
          "zh-Hans": {
            "note": "整晚都排 2 人，没有补货"
          },
          "en": {
            "note": "Two staff per stall all night; no restocking"
          },
          "vi": {
            "note": "Mỗi quầy cả tối chỉ xếp 2 người, không nhập thêm hàng"
          }
        }
      },
      {
        "code": "41xxxx32h",
        "label": "41••••32H",
        "score": null,
        "note": "用電壓在上限，寒流跳電",
        "i18n": {
          "zh-Hans": {
            "note": "用电压在上限，寒流跳闸"
          },
          "en": {
            "note": "Power right at the limit; it tripped in the cold snap"
          },
          "vi": {
            "note": "Công suất sát mức trần; bị nhảy cầu dao trong đợt rét"
          }
        }
      },
      {
        "code": "41xxxx33l",
        "label": "41••••33L",
        "score": null,
        "note": "接近範本",
        "i18n": {
          "zh-Hans": {
            "note": "接近范本"
          },
          "en": {
            "note": "Close to the template plan"
          },
          "vi": {
            "note": "Gần với phương án mẫu"
          }
        }
      },
      {
        "code": "41xxxx38h",
        "label": "41••••38H",
        "score": null,
        "note": "熱水果茶和薑餅太早賣完",
        "i18n": {
          "zh-Hans": {
            "note": "热水果茶和姜饼太早卖完"
          },
          "en": {
            "note": "Hot fruit tea and gingerbread sold out too early"
          },
          "vi": {
            "note": "Trà trái cây nóng và bánh gừng bán hết quá sớm"
          }
        }
      },
      {
        "code": "41xxxx44e",
        "label": "41••••44E",
        "score": null,
        "note": "幾乎就是範本",
        "i18n": {
          "zh-Hans": {
            "note": "几乎就是范本"
          },
          "en": {
            "note": "Almost the template plan as given"
          },
          "vi": {
            "note": "Gần như giữ nguyên phương án mẫu"
          }
        }
      }
    ]
  },
  {
    "slug": "hw1",
    "title": "HW1",
    "week": 4,
    "i18n": {
      "zh-Hans": {
        "title": "HW1"
      },
      "en": {
        "title": "HW1"
      },
      "vi": {
        "title": "HW1"
      }
    },
    "items": [
      {
        "code": "41xxxx25o",
        "label": "41••••25O"
      },
      {
        "code": "41xxxx25h",
        "label": "41••••25H",
        "stars": 1,
        "was": [
          "41xxxxx5h"
        ]
      },
      {
        "code": "41xxxx37l",
        "label": "41••••37L"
      },
      {
        "code": "41xxxx35l",
        "label": "41••••35L"
      },
      {
        "code": "41xxxx01s",
        "label": "41••••01S",
        "was": [
          "41xxxxx1s"
        ]
      },
      {
        "code": "41xxxx43o",
        "label": "41••••43O"
      },
      {
        "code": "41xxxx16h",
        "label": "41••••16H"
      },
      {
        "code": "41xxxx08l",
        "label": "41••••08L"
      },
      {
        "code": "41xxxx33l",
        "label": "41••••33L",
        "stars": 1,
        "was": [
          "41xxxxx3l"
        ]
      },
      {
        "code": "41xxxx05h",
        "label": "41••••05H"
      },
      {
        "code": "41xxxx10h",
        "label": "41••••10H"
      },
      {
        "code": "41xxxx44h",
        "label": "41••••44H",
        "stars": 1
      },
      {
        "code": "41xxxx31e",
        "label": "41••••31E"
      },
      {
        "code": "41xxx002e",
        "label": "41•••002E"
      },
      {
        "code": "41xxxx06e",
        "label": "41••••06E",
        "stars": 1
      },
      {
        "code": "41xxxx09e",
        "label": "41••••09E",
        "stars": 1
      },
      {
        "code": "41xxxx04e",
        "label": "41••••04E"
      },
      {
        "code": "41xxxx16l",
        "label": "41••••16L",
        "stars": 1
      },
      {
        "code": "41xxxx13h",
        "label": "41••••13H",
        "stars": 1
      },
      {
        "code": "41xxxx38h",
        "label": "41••••38H",
        "stars": 2
      },
      {
        "code": "41xxxx40h",
        "label": "41••••40H",
        "stars": 1
      },
      {
        "code": "41xxxx30h",
        "label": "41••••30H"
      },
      {
        "code": "41xxxx02e",
        "label": "41••••02E",
        "stars": 1,
        "was": [
          "41xxxxx2e"
        ]
      },
      {
        "code": "41xxxx28l",
        "label": "41••••28L"
      },
      {
        "code": "41xxxx09h",
        "label": "41••••09H"
      },
      {
        "code": "41xxxx15h",
        "label": "41••••15H",
        "stars": 1
      },
      {
        "code": "41xxxx29h",
        "label": "41••••29H"
      },
      {
        "code": "41xxxx02h",
        "label": "41••••02H"
      },
      {
        "code": "41xxxx33h",
        "label": "41••••33H"
      }
    ]
  }
];
