import { markMessages } from "@toonflow/i18n";
import type { updateSteps as upstreamSteps } from "./updateNotes";

// gmcut 使用独立的更新说明；上游 updateNotes.ts 保持原样，便于同步。
export const updateSteps = markMessages<typeof upstreamSteps>([
  {
    title: "新增",
    sections: [
      {
        notes: [
          { label: "HappyWan 视频模型", text: "新增 HappyWan 与 HappyWan Prime（优速版），支持文生、首尾帧和参考图生成视频，时长 2–45 秒，最高 1080P。" },
          { label: "视频编辑与延长", text: "HappyWan 系列可添加 1 段参考视频，在参数中选择编辑原视频、延长原视频或仅作为参考。带参考视频时，参考视频时长按输入单价计入预估费用。" },
        ],
      },
    ],
  },
]);
