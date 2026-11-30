import { markMessages } from "@toonflow/i18n";
import type { updateSteps as upstreamSteps } from "./updateNotes";

// gmcut 使用独立的更新说明；上游 updateNotes.ts 保持原样，便于同步。
export const updateSteps = markMessages<typeof upstreamSteps>([
  {
    title: "修复",
    sections: [
      {
        notes: [
          { label: "媒体模型", text: "修复 1.0.1 中 GateMux 图片、视频和配音模型无法选择的问题。" },
        ],
      },
    ],
  },
  {
    title: "新增",
    sections: [
      {
        notes: [
          { label: "视频编辑与延长", text: "Seedance 2.5 与新增的 Seedance 2.5 Flash 支持添加 1 段参考视频，可选择编辑原视频、延长原视频或仅作为参考。带参考视频时按含视频单价估算费用。" },
          { label: "国内下载与更新", text: "官网 gmcut.gatemux.cn 上线，安装包与自动更新默认使用国内线路，GitHub 线路可在设置中切换。" },
        ],
      },
    ],
  },
  {
    title: "优化",
    sections: [
      {
        notes: [
          { label: "审核提示", text: "内容未通过 GateMux 审核时，直接显示原因与涉及的词语。提交被拒或任务明确失败时不再提示“结果未知”，可直接修改后重新生成。" },
        ],
      },
    ],
  },
]);
