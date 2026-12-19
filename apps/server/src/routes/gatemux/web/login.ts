import { Router } from "express";
import u from "@/utils";

// 多租户成员的“用 GateMux 登录”：跳转到 GateMux 授权页。
export default Router().get("/", async (req, res) => {
  await u.gatemuxWebAuth.startWebLogin(req, res);
});
