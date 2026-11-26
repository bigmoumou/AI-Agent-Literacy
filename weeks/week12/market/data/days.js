window.MARKET_DATA = window.MARKET_DATA || {};
MARKET_DATA.days = [
  {
    "id": "2025-12-02",
    "label": "去年 12/2（二）",
    "weekday": 2,
    "temp_c": 14,
    "rain_mm": 0,
    "crowd_pct": 80,
    "lighting": "18:30",
    "east_share": 55,
    "arrivals": [
      36,
      48,
      72,
      92,
      157,
      118,
      138,
      104,
      88,
      76,
      60,
      36
    ],
    "mix": {
      "student": 25,
      "office": 30,
      "family": 10,
      "couple": 18,
      "tourist": 7,
      "senior": 10
    },
    "groups": [],
    "par": {
      "base_profit": 46220,
      "ref_profit": 87220
    },
    "sim_version": "s1.1.0"
  },
  {
    "id": "2025-12-04",
    "label": "去年 12/4（四）",
    "weekday": 4,
    "temp_c": 12,
    "rain_mm": 1,
    "crowd_pct": 85,
    "lighting": "18:30",
    "east_share": 55,
    "arrivals": [
      38,
      51,
      77,
      98,
      167,
      125,
      147,
      111,
      94,
      81,
      64,
      38
    ],
    "mix": {
      "student": 25,
      "office": 30,
      "family": 10,
      "couple": 18,
      "tourist": 7,
      "senior": 10
    },
    "groups": [],
    "par": {
      "base_profit": 56168,
      "ref_profit": 99808
    },
    "sim_version": "s1.1.0"
  },
  {
    "id": "2025-12-05",
    "label": "去年 12/5（五）",
    "weekday": 5,
    "temp_c": 13,
    "rain_mm": 0,
    "crowd_pct": 110,
    "lighting": "18:30",
    "east_share": 60,
    "arrivals": [
      50,
      66,
      99,
      127,
      216,
      162,
      190,
      143,
      121,
      105,
      83,
      50
    ],
    "mix": {
      "student": 22,
      "office": 25,
      "family": 15,
      "couple": 22,
      "tourist": 8,
      "senior": 8
    },
    "groups": [],
    "par": {
      "base_profit": 90959,
      "ref_profit": 147439
    },
    "sim_version": "s1.1.0"
  },
  {
    "id": "2025-12-06",
    "label": "去年 12/6（六）",
    "weekday": 6,
    "temp_c": 11,
    "rain_mm": 0,
    "crowd_pct": 135,
    "lighting": "18:30",
    "east_share": 65,
    "arrivals": [
      101,
      135,
      155,
      169,
      246,
      180,
      202,
      162,
      149,
      135,
      115,
      74
    ],
    "mix": {
      "student": 20,
      "office": 10,
      "family": 30,
      "couple": 20,
      "tourist": 12,
      "senior": 8
    },
    "groups": [],
    "par": {
      "base_profit": 119717,
      "ref_profit": 192637
    },
    "sim_version": "s1.1.0"
  },
  {
    "id": "2025-12-07",
    "label": "去年 12/7（日）",
    "weekday": 7,
    "temp_c": 12,
    "rain_mm": 0,
    "crowd_pct": 125,
    "lighting": "18:30",
    "east_share": 65,
    "arrivals": [
      94,
      125,
      144,
      156,
      228,
      166,
      187,
      150,
      138,
      125,
      106,
      69
    ],
    "mix": {
      "student": 15,
      "office": 8,
      "family": 35,
      "couple": 15,
      "tourist": 14,
      "senior": 13
    },
    "groups": [],
    "par": {
      "base_profit": 116793,
      "ref_profit": 184313
    },
    "sim_version": "s1.1.0"
  },
  {
    "id": "2025-12-10",
    "label": "去年 12/10（三）",
    "weekday": 3,
    "temp_c": 9,
    "rain_mm": 0,
    "crowd_pct": 90,
    "lighting": "18:30",
    "east_share": 55,
    "arrivals": [
      41,
      54,
      81,
      104,
      176,
      133,
      155,
      117,
      99,
      86,
      68,
      41
    ],
    "mix": {
      "student": 25,
      "office": 30,
      "family": 10,
      "couple": 18,
      "tourist": 7,
      "senior": 10
    },
    "groups": [],
    "par": {
      "base_profit": 60042,
      "ref_profit": 106242
    },
    "sim_version": "s1.1.0"
  }
];
MARKET_DATA.baseline = {
  "version": "s1",
  "nickname": "範本方案",
  "predict": {
    "round_score": 45,
    "weakest": "cold_snap"
  },
  "stalls": [
    {
      "slot": "F1",
      "type": "hot_cocoa",
      "equipment": 2,
      "queue": "west",
      "menu": [
        {
          "item": "hot_cocoa_cup",
          "price": 75
        },
        {
          "item": "marshmallow_cocoa",
          "price": 90
        }
      ],
      "staff": [
        1,
        1,
        2,
        2,
        2,
        2,
        2,
        2,
        2,
        1,
        1,
        1
      ],
      "stock": {
        "hot_cocoa_cup": 420,
        "marshmallow_cocoa": 260
      },
      "restock": [],
      "rules": []
    },
    {
      "slot": "F2",
      "type": "baked_potato",
      "equipment": 2,
      "queue": "east",
      "menu": [
        {
          "item": "baked_potato",
          "price": 95
        },
        {
          "item": "cheese_potato",
          "price": 115
        }
      ],
      "staff": [
        1,
        1,
        2,
        2,
        2,
        2,
        2,
        2,
        2,
        1,
        1,
        1
      ],
      "stock": {
        "baked_potato": 280,
        "cheese_potato": 200
      },
      "restock": [],
      "rules": []
    },
    {
      "slot": "F3",
      "type": "pretzel",
      "equipment": 2,
      "queue": "south",
      "menu": [
        {
          "item": "pretzel",
          "price": 65
        },
        {
          "item": "cheese_pretzel",
          "price": 85
        }
      ],
      "staff": [
        1,
        1,
        2,
        2,
        2,
        2,
        2,
        2,
        2,
        1,
        1,
        1
      ],
      "stock": {
        "pretzel": 250,
        "cheese_pretzel": 190
      },
      "restock": [],
      "rules": []
    },
    {
      "slot": "F4",
      "type": "mulled_wine",
      "equipment": 2,
      "queue": "west",
      "menu": [
        {
          "item": "mulled_wine_cup",
          "price": 120
        },
        {
          "item": "fruit_punch_cup",
          "price": 70
        }
      ],
      "staff": [
        2,
        2,
        2,
        2,
        2,
        2,
        2,
        2,
        2,
        2,
        2,
        0
      ],
      "stock": {
        "mulled_wine_cup": 450,
        "fruit_punch_cup": 200
      },
      "restock": [],
      "rules": [
        {
          "when": "time >= 21:00",
          "then": "close_queue"
        }
      ]
    },
    {
      "slot": "F5",
      "type": "bratwurst",
      "equipment": 1,
      "queue": "east",
      "menu": [
        {
          "item": "bratwurst_bun",
          "price": 130
        },
        {
          "item": "currywurst",
          "price": 120
        }
      ],
      "staff": [
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1
      ],
      "stock": {
        "bratwurst_bun": 160,
        "currywurst": 150
      },
      "restock": [],
      "rules": []
    },
    {
      "slot": "F6",
      "type": "roasted_chestnut",
      "equipment": 1,
      "queue": "east",
      "menu": [
        {
          "item": "chestnut_bag",
          "price": 100
        },
        {
          "item": "chestnut_bag_large",
          "price": 160
        }
      ],
      "staff": [
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1
      ],
      "stock": {
        "chestnut_bag": 240,
        "chestnut_bag_large": 110
      },
      "restock": [],
      "rules": []
    }
  ]
};
MARKET_DATA.last_year_best = {
  "version": "s1",
  "nickname": "去年冠軍",
  "predict": {
    "round_score": 75,
    "weakest": "tour_group"
  },
  "stalls": [
    {
      "slot": "F1",
      "type": "churros",
      "equipment": 2,
      "queue": "west",
      "menu": [
        {
          "item": "churros",
          "price": 80
        },
        {
          "item": "choco_churros",
          "price": 95
        }
      ],
      "staff": [
        1,
        4,
        3,
        2,
        1,
        2,
        2,
        2,
        2,
        2,
        2,
        1
      ],
      "stock": {
        "churros": 260,
        "choco_churros": 250
      },
      "restock": [],
      "rules": []
    },
    {
      "slot": "F2",
      "type": "mulled_wine",
      "equipment": 2,
      "queue": "south",
      "menu": [
        {
          "item": "mulled_wine_cup",
          "price": 150
        },
        {
          "item": "fruit_punch_cup",
          "price": 85
        }
      ],
      "staff": [
        3,
        4,
        2,
        3,
        2,
        3,
        2,
        2,
        4,
        2,
        2,
        2
      ],
      "stock": {
        "mulled_wine_cup": 290,
        "fruit_punch_cup": 100
      },
      "restock": [
        {
          "at": "20:30",
          "item": "mulled_wine_cup",
          "qty": 80
        },
        {
          "at": "16:30",
          "item": "fruit_punch_cup",
          "qty": 50
        }
      ],
      "rules": [
        {
          "when": "queue >= 5",
          "then": "open_second_window"
        },
        {
          "when": "time >= 21:20",
          "then": "close_queue"
        },
        {
          "when": "stock fruit_punch_cup <= 25",
          "then": "emergency_restock fruit_punch_cup 80"
        }
      ]
    },
    {
      "slot": "F3",
      "type": "roasted_chestnut",
      "equipment": 3,
      "queue": "east",
      "menu": [
        {
          "item": "chestnut_bag",
          "price": 110
        },
        {
          "item": "chestnut_bag_large",
          "price": 165
        }
      ],
      "staff": [
        4,
        2,
        0,
        4,
        3,
        3,
        3,
        1,
        3,
        3,
        3,
        1
      ],
      "stock": {
        "chestnut_bag": 120,
        "chestnut_bag_large": 190
      },
      "restock": [
        {
          "at": "19:00",
          "item": "chestnut_bag",
          "qty": 80
        },
        {
          "at": "18:30",
          "item": "chestnut_bag_large",
          "qty": 50
        },
        {
          "at": "19:00",
          "item": "chestnut_bag",
          "qty": 30
        }
      ],
      "rules": []
    },
    {
      "slot": "F4",
      "type": "bratwurst",
      "equipment": 1,
      "queue": "west",
      "menu": [
        {
          "item": "currywurst",
          "price": 125
        }
      ],
      "staff": [
        3,
        0,
        3,
        3,
        0,
        1,
        1,
        2,
        2,
        3,
        0,
        1
      ],
      "stock": {
        "currywurst": 80
      },
      "restock": [],
      "rules": [
        {
          "when": "time >= 21:20",
          "then": "stop_item currywurst"
        }
      ]
    },
    {
      "slot": "F5",
      "type": "veggie_soup",
      "equipment": 2,
      "queue": "west",
      "menu": [
        {
          "item": "veggie_soup_bowl",
          "price": 100
        },
        {
          "item": "bread_soup_bowl",
          "price": 125
        }
      ],
      "staff": [
        0,
        3,
        4,
        1,
        4,
        4,
        3,
        2,
        2,
        1,
        2,
        2
      ],
      "stock": {
        "veggie_soup_bowl": 180,
        "bread_soup_bowl": 80
      },
      "restock": [
        {
          "at": "17:00",
          "item": "bread_soup_bowl",
          "qty": 100
        },
        {
          "at": "17:30",
          "item": "veggie_soup_bowl",
          "qty": 80
        },
        {
          "at": "20:00",
          "item": "veggie_soup_bowl",
          "qty": 30
        }
      ],
      "rules": [
        {
          "when": "queue >= 2",
          "then": "open_second_window"
        }
      ]
    },
    {
      "slot": "F6",
      "type": "hot_cocoa",
      "equipment": 1,
      "queue": "east",
      "menu": [
        {
          "item": "hot_cocoa_cup",
          "price": 90
        },
        {
          "item": "marshmallow_cocoa",
          "price": 100
        }
      ],
      "staff": [
        0,
        1,
        0,
        3,
        1,
        0,
        2,
        1,
        1,
        1,
        0,
        3
      ],
      "stock": {
        "hot_cocoa_cup": 100,
        "marshmallow_cocoa": 100
      },
      "restock": [],
      "rules": [
        {
          "when": "queue >= 11",
          "then": "close_queue"
        }
      ]
    }
  ]
};
