import { Router } from "express";
import u from "@/utils";

// GateMux 安全事件回调：授权撤销、应用暂停与恢复等，验签后处理。
export default Router().post("/", async (req, res) => {
  await u.gatemuxSecurityEvents.receiveSecurityEvent(req, res);
});
