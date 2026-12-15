import { APP_THEME } from '../theme';
// src/pages/TopologyBuilder/constants.js
// 所有常數集中在這裡，其他檔案從這裡 import，不要各自定義

export const COLORS = {
  bg:      APP_THEME.bg,
  surface: APP_THEME.panel,
  card:    APP_THEME.panel,
  border:  APP_THEME.border,
  accent:  APP_THEME.cyan,
  accent2: APP_THEME.purple,
  accent3: APP_THEME.green,
  warn:    APP_THEME.yellow,
  text:    APP_THEME.text,
  muted:   APP_THEME.t2,
  ru:      APP_THEME.cyan,
  ue:      APP_THEME.green,
  link:    APP_THEME.purple,
};
 
// 頻率 + SCS 混合下拉選項
export const freqScsOptions = [
  { value: "FR1_15",  label: "FR1 (Sub-6) | μ: 0 (15 kHz)"  },
  { value: "FR1_30",  label: "FR1 (Sub-6) | μ: 1 (30 kHz)"  },
  { value: "FR1_60",  label: "FR1 (Sub-6) | μ: 2 (60 kHz)"  },
  { value: "FR2_60",  label: "FR2 (mmWave) | μ: 2 (60 kHz)" },
  { value: "FR2_120", label: "FR2 (mmWave) | μ: 3 (120 kHz)"},
];
 
// 3GPP 38.104 頻寬與 PRB 對應表
export const THREEGPP_BW_MAP = {
  FR1_15: [
    { value: "5 MHz",  label: "5 MHz (PRB: 25)",  prb: 25  },
    { value: "10 MHz", label: "10 MHz (PRB: 52)",  prb: 52  },
    { value: "15 MHz", label: "15 MHz (PRB: 79)",  prb: 79  },
    { value: "20 MHz", label: "20 MHz (PRB: 106)", prb: 106 },
    { value: "25 MHz", label: "25 MHz (PRB: 133)", prb: 133 },
    { value: "30 MHz", label: "30 MHz (PRB: 160)", prb: 160 },
    { value: "35 MHz", label: "35 MHz (PRB: 188)", prb: 188 },
    { value: "40 MHz", label: "40 MHz (PRB: 216)", prb: 216 },
    { value: "45 MHz", label: "45 MHz (PRB: 242)", prb: 242 },
    { value: "50 MHz", label: "50 MHz (PRB: 270)", prb: 270 },
  ],
  FR1_30: [
    { value: "5 MHz",   label: "5 MHz (PRB: 11)",   prb: 11  },
    { value: "10 MHz",  label: "10 MHz (PRB: 24)",  prb: 24  },
    { value: "15 MHz",  label: "15 MHz (PRB: 38)",  prb: 38  },
    { value: "20 MHz",  label: "20 MHz (PRB: 51)",  prb: 51  },
    { value: "25 MHz",  label: "25 MHz (PRB: 65)",  prb: 65  },
    { value: "30 MHz",  label: "30 MHz (PRB: 78)",  prb: 78  },
    { value: "35 MHz",  label: "35 MHz (PRB: 92)",  prb: 92  },
    { value: "40 MHz",  label: "40 MHz (PRB: 106)", prb: 106 },
    { value: "45 MHz",  label: "45 MHz (PRB: 119)", prb: 119 },
    { value: "50 MHz",  label: "50 MHz (PRB: 133)", prb: 133 },
    { value: "60 MHz",  label: "60 MHz (PRB: 162)", prb: 162 },
    { value: "70 MHz",  label: "70 MHz (PRB: 189)", prb: 189 },
    { value: "80 MHz",  label: "80 MHz (PRB: 217)", prb: 217 },
    { value: "90 MHz",  label: "90 MHz (PRB: 245)", prb: 245 },
    { value: "100 MHz", label: "100 MHz (PRB: 273)", prb: 273},
  ],
  FR1_60: [
    { value: "10 MHz",  label: "10 MHz (PRB: 11)",  prb: 11  },
    { value: "15 MHz",  label: "15 MHz (PRB: 18)",  prb: 18  },
    { value: "20 MHz",  label: "20 MHz (PRB: 24)",  prb: 24  },
    { value: "25 MHz",  label: "25 MHz (PRB: 31)",  prb: 31  },
    { value: "30 MHz",  label: "30 MHz (PRB: 38)",  prb: 38  },
    { value: "40 MHz",  label: "40 MHz (PRB: 51)",  prb: 51  },
    { value: "45 MHz",  label: "45 MHz (PRB: 58)",  prb: 58  },
    { value: "50 MHz",  label: "50 MHz (PRB: 65)",  prb: 65  },
    { value: "60 MHz",  label: "60 MHz (PRB: 79)",  prb: 79  },
    { value: "70 MHz",  label: "70 MHz (PRB: 93)",  prb: 93  },
    { value: "80 MHz",  label: "80 MHz (PRB: 107)", prb: 107 },
    { value: "90 MHz",  label: "90 MHz (PRB: 121)", prb: 121 },
    { value: "100 MHz", label: "100 MHz (PRB: 135)", prb: 135},
  ],
  FR2_60: [
    { value: "50 MHz",  label: "50 MHz (PRB: 66)",  prb: 66  },
    { value: "100 MHz", label: "100 MHz (PRB: 132)", prb: 132 },
    { value: "200 MHz", label: "200 MHz (PRB: 264)", prb: 264 },
  ],
  FR2_120: [
    { value: "50 MHz",  label: "50 MHz (PRB: 32)",  prb: 32  },
    { value: "100 MHz", label: "100 MHz (PRB: 66)",  prb: 66  },
    { value: "200 MHz", label: "200 MHz (PRB: 132)", prb: 132 },
    { value: "400 MHz", label: "400 MHz (PRB: 264)", prb: 264 },
  ],
};
 
export const modulationOptions = [
  { value: "QPSK",    label: "QPSK (Qm=2)"    },
  { value: "16QAM",   label: "16QAM (Qm=4)"   },
  { value: "64QAM",   label: "64QAM (Qm=6)"   },
  { value: "256QAM",  label: "256QAM (Qm=8)"  },
];
 
export const caOptions = [
  { value: "1", label: "1 載波（單載波）" },
  { value: "2", label: "2 CC 聚合"        },
  { value: "3", label: "3 CC 聚合"        },
  { value: "4", label: "4 CC 聚合"        },
];
 
export const scalingFactorOptions = [
  { value: "1",    label: "1.0（無縮放）" },
  { value: "0.85", label: "0.85"          },
  { value: "0.75", label: "0.75"          },
  { value: "0.4",  label: "0.4"           },
];
 
// 新建場景時的預設值
export const DEFAULT_SCENE = {
  label:           "自訂",
  icon:            "⚙️",
  area_w:          100,
  area_h:          60,
  freq:            "4850 MHz",
  freq_scs_config: "FR1_30",
  bandwidth:       "100 MHz",
  tdd_pattern:     "DDDSU",
  tx_power:        23,
  scs_khz:         30,
  mimo_dl:         4,
  mimo_ul:         2,
  modulation:      "256QAM",
  ca_count:        1,
  scaling_factor:  1.0,
  env:             "InH",
};
 
// API 請求共用 header
export const API_HEADERS = {
  "Content-Type":              "application/json; charset=UTF-8",
  "ngrok-skip-browser-warning": "true",
};
 