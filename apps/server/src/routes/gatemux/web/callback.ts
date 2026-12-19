import { Router } from "express";
import u from "@/utils";

// GateMux 授权后跳回这里，登录成功或失败都重定向回首页。
export default Router().get("/", async (req, res) => {
  await u.gatemuxWebAuth.finishWebLogin(req, res);
});
