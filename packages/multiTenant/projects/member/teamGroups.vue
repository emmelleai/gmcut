<template>
  <section class="teamGroups" :aria-label="translate('团队')" :aria-busy="loading">
    <div v-if="!dashboard" class="loading">
      <span v-if="loading">{{ translate("正在读取团队…") }}</span>
      <el-button v-else :icon="IconRefresh" @click="load()">{{ translate("重新加载") }}</el-button>
    </div>
    <div v-else-if="!team" class="welcome">
      <h2>{{ translate("团队") }}</h2>
      <!-- gmcut：费用由各成员的 GateMux 账户支付，团队只用来共享项目；GateMux 企业成员登录后自动加入企业团队。 -->
      <p>{{ translate("团队成员可以互相共享项目，费用由各自的 GateMux 账户支付。") }}</p>
      <p v-if="dashboard.enterpriseHint" class="enterpriseNote">{{ t`你所在的企业已有团队“${dashboard.enterpriseHint}”，重新用 GateMux 登录即可自动加入。` }}</p>
      <p v-else class="enterpriseNote">{{ translate("GateMux 企业成员：授权时选择记到企业，并由企业所有者在 GateMux 开启“允许应用读取成员信息”后，登录即自动加入企业团队。") }}</p>
      <div class="choices">
        <form @submit.prevent="join">
          <icon-ticket :size="26" stroke="1.7" aria-hidden="true" />
          <h3>{{ translate("加入团队") }}</h3>
          <el-input v-model="inviteCode" :placeholder="translate('输入 16 位邀请码')" :aria-label="translate('邀请码')" :disabled="locked"
            :maxlength="64" autocomplete="off" clearable />
          <el-button type="primary" nativeType="submit" :disabled="locked || !inviteCode.trim()">{{ translate("加入团队") }}</el-button>
        </form>
        <form @submit.prevent="load({ action: 'create', name: teamName.trim() })">
          <icon-users-group :size="26" stroke="1.7" aria-hidden="true" />
          <h3>{{ translate("创建团队") }}</h3>
          <el-input v-model="teamName" :placeholder="translate('输入团队名称')" :aria-label="translate('团队名称')" :disabled="locked"
            :maxlength="60" autocomplete="off" clearable />
          <el-button nativeType="submit" :disabled="locked || !teamName.trim()">{{ translate("创建团队") }}</el-button>
        </form>
      </div>
    </div>
    <template v-else>
      <header>
        <span class="teamIcon" aria-hidden="true"><icon-users-group :size="26" stroke="1.7" /></span>
        <div class="identity">
          <div class="teamName">
            <h2>{{ team.name }}</h2>
            <span v-if="owner" class="role"><icon-crown :size="14" aria-hidden="true" />{{ translate("队长") }}</span>
          </div>
          <p v-if="team.enterprise">{{ translate("由 GateMux 企业自动管理，费用和额度在 GateMux 企业后台设置") }}</p>
          <p v-else-if="owner">{{ t`共 ${team.members.length + 1} 人` }}</p>
          <p v-else>{{ t`队长 ${team.ownerName}` }}</p>
        </div>
        <div class="tools">
          <el-button v-if="owner && !team.enterprise" :icon="IconUserPlus" type="primary" :plain="showInvite" :disabled="locked"
            :aria-expanded="showInvite" @click="showInvite = !showInvite">
            {{ translate("邀请成员") }}
          </el-button>
          <el-dropdown trigger="click" placement="bottom-end" :disabled="locked">
            <el-button class="moreButton" text :icon="IconDots" :disabled="locked" :aria-label="translate('团队操作')" />
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item :icon="IconRefresh" @click="load()">{{ translate("刷新团队") }}</el-dropdown-item>
                <template v-if="!team.enterprise">
                  <el-dropdown-item v-if="owner" :icon="IconUsersMinus" divided @click="confirmAction({ action: 'disband' })">
                    <span class="dangerText">{{ translate("解散团队") }}</span>
                  </el-dropdown-item>
                  <el-dropdown-item v-else :icon="IconLogout" divided @click="confirmAction({ action: 'leave' })">{{ translate("退出团队") }}</el-dropdown-item>
                </template>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>
      </header>
      <div v-if="team.transfer" class="handover" role="status">
        <icon-crown :size="19" aria-hidden="true" />
        <div class="notice">
          <strong>{{ owner ? t`等待 ${successorName} 确认接任` : t`${team.ownerName} 邀请你接任队长` }}</strong>
          <p v-if="owner">{{ translate("请对方在侧栏的“团队”页确认。接任后，你将自动退出团队。") }}</p>
          <p v-else>{{ translate("接任后，你将管理团队成员和邀请码。") }}</p>
        </div>
        <div class="actions">
          <el-button v-if="owner" :disabled="locked" @click="change({ action: 'cancelTransfer' }, translate('已撤回转让'))">
            {{ translate("撤回转让") }}
          </el-button>
          <template v-else>
            <el-button :disabled="locked" @click="change({ action: 'declineTransfer' }, translate('已拒绝转让'))">{{ translate("拒绝") }}</el-button>
            <el-button type="primary" :disabled="locked" @click="confirmAction({ action: 'acceptTransfer' })">{{ translate("接任队长") }}</el-button>
          </template>
        </div>
      </div>
      <div v-if="owner && showInvite && team.inviteCode" class="invite">
        <div class="codeLine">
          <span>{{ translate("邀请码") }}</span>
          <code dir="ltr">{{ team.inviteCode }}</code>
          <el-button text type="primary" :icon="IconCopy" @click="copyCode(team.inviteCode)">{{ translate("复制邀请码") }}</el-button>
        </div>
        <p>{{ translate("持码即可加入，请只分享给信任的人。") }}</p>
      </div>
      <p v-if="dashboard.enterpriseHint" class="enterpriseNote">{{ t`你所在的企业已有团队“${dashboard.enterpriseHint}”。退出当前团队后重新用 GateMux 登录，即可自动加入。` }}</p>

      <teamProjects class="projects" :key="team.id" :projects="team.projects" :userId="dashboard?.userId ?? ''" :disabled="locked"
        @openProject="emit('openProject', $event)" @share="change({ action: 'share', projectId: $event }, translate('已共享项目'))"
        @unshare="confirmAction({ action: 'unshare', project: $event })">
        <template #projectCover="{ id }"><slot name="projectCover" :id="id" /></template>
      </teamProjects>

      <section v-if="owner && team.members.length" class="roster" :aria-label="translate('团队成员')">
        <h3>{{ translate("团队成员") }}<span>{{ team.members.length }}</span></h3>
        <div class="columns" aria-hidden="true">
          <span>{{ translate("成员") }}</span>
          <span v-if="!team.enterprise">{{ translate("操作") }}</span>
        </div>
        <article v-for="person in team.members" :key="person.userId" :aria-label="person.userName">
          <div class="memberLine">
            <div class="accountName">
              <span class="avatar" aria-hidden="true">{{ Array.from(person.userName)[0]?.toUpperCase() }}</span>
              <strong>{{ person.userName }}</strong>
            </div>
            <el-dropdown v-if="!team.enterprise" trigger="click" placement="bottom-end" :disabled="locked">
              <el-button text :disabled="locked" :aria-label="t`管理成员 ${person.userName}`">
                {{ translate("管理") }}<icon-chevron-down :size="14" aria-hidden="true" />
              </el-button>
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item :icon="IconCrown" :disabled="!!team.transfer" @click="confirmAction({ action: 'transfer', person })">
                    {{ translate("转让队长") }}
                  </el-dropdown-item>
                  <el-dropdown-item divided :icon="IconUserMinus" @click="confirmAction({ action: 'remove', person })">
                    <span class="dangerText">{{ translate("移除成员") }}</span>
                  </el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
          </div>
        </article>
      </section>
    </template>
    <p v-if="failure" class="failure" role="alert">{{ failure }}</p>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { ElButton, ElDropdown, ElDropdownItem, ElDropdownMenu, ElInput, ElMessage, ElMessageBox } from "element-plus";
import {
  IconChevronDown, IconCopy, IconCrown, IconDots, IconLogout,
  IconTicket, IconRefresh, IconUserMinus, IconUserPlus, IconUsersGroup, IconUsersMinus,
} from "@tabler/icons-vue";
import { t, translate } from "@toonflow/i18n/vue";
import type { MemberContext } from "@toonflow/multi-tenant-scaffold/member/types";
import teamProjects from "./teamProjects.vue";
import type { TeamDashboard, TeamMember, TeamProject } from "../teamAdmin/contract";
import "element-plus/es/components/button/style/css";
import "element-plus/es/components/dropdown/style/css";
import "element-plus/es/components/dropdown-menu/style/css";
import "element-plus/es/components/dropdown-item/style/css";
import "element-plus/es/components/input/style/css";
import "element-plus/es/components/message/style/css";
import "element-plus/es/components/message-box/style/css";

const props = defineProps<MemberContext & { disabled: boolean }>();
const emit = defineEmits<{ openProject: [id: string] }>();
const dashboard = ref<TeamDashboard>();
const team = computed(() => dashboard.value?.team);
const owner = computed(() => !!team.value && team.value.ownerUserId === dashboard.value?.userId);
const successorName = computed(() => team.value?.members.find(person => person.userId === team.value?.transfer?.userId)?.userName);
const showInvite = ref(false);
const teamName = ref("");
const inviteCode = ref("");
const loading = ref(false);
const locked = computed(() => props.disabled || loading.value);
const failure = ref("");
const url = "/api/multiTenant/team/groups";
let controller: AbortController | undefined;
let confirming = false;

function cancel() {
  teamName.value = inviteCode.value = "";
  failure.value = "";
}
function join() {
  const code = inviteCode.value.trim();
  if (!/^[A-Za-z0-9_-]{16}$/.test(code)) {
    failure.value = translate("请输入完整的 16 位邀请码。");
    return;
  }
  void load({ action: "join", inviteCode: code });
}
async function copyCode(code: string) {
  try {
    await navigator.clipboard.writeText(code);
    ElMessage.success(translate("已复制邀请码"));
  } catch {
    ElMessage.warning(translate("浏览器未允许复制，请选中邀请码手动复制。"));
  }
}

type ConfirmAction = { action: "unshare"; project: TeamProject } | { action: "transfer" | "remove"; person: TeamMember } | { action: "disband" | "leave" | "acceptTransfer" };
function actionDialog(input: ConfirmAction, current: NonNullable<TeamDashboard["team"]>) {
  switch (input.action) {
    case "unshare": return {
      title: translate("撤销共享"), confirm: translate("撤销共享"), success: translate("已撤销共享"),
      message: t`成员将无法继续访问或保存“${input.project.name}”。请先让成员保存修改。项目仍保留在你的个人项目中。`,
    };
    case "transfer": return {
      title: translate("转让队长并退出"), confirm: translate("发送邀请"), success: translate("已发送邀请，等待对方确认"),
      message: t`邀请“${input.person.userName}”接任队长？对方确认后，你将退出“${current.name}”，你共享的项目也会停止共享，旧邀请码失效。`,
    };
    case "acceptTransfer": return {
      title: translate("接任队长"), confirm: translate("确认接任"), success: translate("你已接任队长，邀请码已更新"),
      message: t`“${current.name}”的原队长 ${current.ownerName} 将退出，他共享的项目也会停止共享。接任后，你将管理团队成员和邀请码。`,
    };
    case "remove": return {
      title: translate("移除成员"), confirm: translate("确认移除"), success: translate("已移除成员，邀请码已更新"),
      message: t`移除“${input.person.userName}”后，对方共享的项目也会停止共享。旧邀请码立即失效。`,
    };
    case "leave": return {
      title: translate("退出团队"), confirm: translate("确认退出"), success: translate("已退出团队"),
      message: t`退出“${current.name}”后，你共享的项目会停止共享，你也无法再打开其他成员共享的项目。`,
    };
    case "disband": return {
      title: translate("解散团队"), confirm: translate("确认解散"), success: translate("团队已解散"),
      message: current.members.length
        ? t`解散“${current.name}”后，你和 ${current.members.length} 名成员都将退出。邀请码和项目共享立即失效。此操作无法撤销。`
        : t`解散“${current.name}”后，邀请码立即失效，你可以加入其他团队。此操作无法撤销。`,
    };
  }
}
async function confirmAction(input: ConfirmAction) {
  const current = team.value;
  const actor = dashboard.value?.userId;
  if (!current || !actor || locked.value || confirming) return;
  const dialog = actionDialog(input, current);
  confirming = true;
  try {
    await ElMessageBox.confirm(dialog.message, dialog.title, {
      confirmButtonText: dialog.confirm, cancelButtonText: translate("取消"), autofocus: false,
      confirmButtonType: input.action === "transfer" || input.action === "acceptTransfer" ? "primary" : "danger",
    });
  } catch { return; } finally { confirming = false; }
  if (controller?.signal.aborted || actor !== dashboard.value?.userId || current.id !== team.value?.id) return;
  const command = "project" in input ? { action: input.action, projectId: input.project.id }
    : "person" in input ? { action: input.action, userId: input.person.userId } : input;
  await change(command, dialog.success, current);
}
function change(command: Record<string, unknown>, success?: string, current = team.value) {
  if (current) return load({ ...command, teamId: current.id, revision: current.revision }, success);
}
async function submitCommand(data: Record<string, unknown>, signal: AbortSignal, success?: string) {
  try {
    await props.request({ method: "POST", url, data, signal });
  } catch (cause) {
    // 另一端可能已撤回、接任或退出。保留错误提示并读回最新状态，不重放写请求。
    if (signal.aborted || !data.teamId) throw cause;
    ElMessage.error(cause instanceof Error ? cause.message : translate("团队操作失败"));
    return;
  }
  if (signal.aborted) return;
  if (success) ElMessage.success(success);
  if (data.action === "leave" || data.action === "disband" || data.action === "remove" || data.action === "acceptTransfer") {
    dashboard.value = undefined;
  }
  cancel();
}
async function load(data?: Record<string, unknown>, success?: string, quiet = false) {
  if (locked.value || props.signal.aborted || confirming || (quiet && controller)) return;
  controller?.abort();
  loading.value = !quiet;
  failure.value = "";
  controller = new AbortController();
  const { signal } = controller;
  try {
    if (data) await submitCommand(data, signal, success);
    if (signal.aborted) return;
    const result = await props.request<TeamDashboard>({ method: "GET", url, signal });
    if (signal.aborted || (quiet && confirming)) return;
    if (result.team?.id !== team.value?.id || result.team?.ownerUserId !== team.value?.ownerUserId) {
      cancel();
      showInvite.value = !!result.team?.inviteCode && !result.team.members.length;
    }
    dashboard.value = result;
  } catch (cause) {
    if (!signal.aborted) failure.value = cause instanceof Error ? cause.message : translate("团队操作失败，请刷新重试");
  } finally {
    if (!signal.aborted) {
      loading.value = false;
      controller = undefined;
    }
  }
}
function refresh() {
  if (team.value && !document.hidden) void load(undefined, undefined, true);
}
let timer: number;
onMounted(() => {
  void load();
  timer = window.setInterval(refresh, 10000);
  window.addEventListener("focus", refresh);
  document.addEventListener("visibilitychange", refresh);
});
onBeforeUnmount(() => {
  controller?.abort();
  window.clearInterval(timer);
  window.removeEventListener("focus", refresh);
  document.removeEventListener("visibilitychange", refresh);
});
</script>

<style lang="scss" scoped>
.teamGroups {
  --teamPadding: 20px;
  --teamTint: color-mix(in srgb, var(--el-color-primary) 7%, var(--el-bg-color));
  --teamGrid: minmax(0, 1fr) auto;
  container-type: inline-size;
  max-width: 1120px;
  margin: 10px auto;
  min-width: 0;
  color: var(--el-text-color-regular);
  font-size: 14px;
  line-height: 1.5;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
  h2, h3, p, dl, dd { margin: 0; }
  h2, h3, strong, dd { font-weight: 600; color: var(--el-text-color-primary); }
  p { line-height: 1.6; text-wrap: pretty; }
  h2 { font-size: clamp(21px, 3cqi, 26px); line-height: 1.35; }
  h3 { font-size: 17px; }
  .welcome {
    max-width: 840px;
    margin: clamp(20px, 10vh, 96px) auto 0;
    > p { margin-top: 8px; }
    .choices {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 310px), 1fr));
      gap: 20px;
      margin-top: 28px;
      form {
        margin: 0;
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: 14px;
        border: 1px solid var(--el-border-color-light);
        border-radius: var(--ui-radius-large);
        background: linear-gradient(140deg, var(--teamTint), var(--el-bg-color) 62%);
        padding: clamp(16px, 4cqi, 32px);
        > svg { color: var(--el-color-primary); }
        h3 { margin-bottom: 6px; font-size: 19px; }
        .el-input, .el-button { height: 42px; }
      }
    }
  }
  .projects, .roster { margin-top: 32px; }
  .el-button {
    margin: 0;
    min-height: 34px;
    height: auto;
    white-space: normal;
    line-height: 1.4;
    &:focus-visible { outline: 2px solid var(--el-color-primary); }
  }
  .tools, .actions { display: flex; gap: 8px; align-items: center; margin-inline-start: auto; }
  header {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
    .teamIcon {
      display: grid;
      place-items: center;
      width: 50px;
      height: 50px;
      border-radius: 14px;
      color: var(--el-color-primary);
      background: color-mix(in srgb, var(--el-color-primary) 13%, var(--el-bg-color));
      border: 1px solid color-mix(in srgb, var(--el-color-primary) 18%, transparent);
    }
    .identity {
      flex: 1 1 185px;
      min-width: 0;
      .teamName {
        display: flex;
        flex-wrap: wrap;
        gap: 4px 9px;
        align-items: center;
        h2 { min-width: 0; }
        .role {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          padding: 1px 7px;
          border-radius: 6px;
          color: color-mix(in srgb, var(--el-color-warning) 78%, var(--el-text-color-primary));
          background: color-mix(in srgb, var(--el-color-warning) 12%, transparent);
          font-size: 12px;
          font-weight: 500;
        }
      }
      p { margin-top: 3px; }
    }
    .moreButton { width: 34px; padding: 0; font-size: 18px; }
  }
  .handover, .invite {
    margin-top: 16px;
    border-radius: var(--ui-radius);
    padding: 14px 16px;
  }
  .handover {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    background: var(--teamTint);
    border: 1px solid color-mix(in srgb, var(--el-color-primary) 25%, transparent);
    > svg { color: var(--el-color-primary); flex-shrink: 0; }
    .notice { flex: 1 1 210px; min-width: 0; p { margin-top: 3px; } }
  }
  .invite {
    background: var(--el-fill-color-light);
    .codeLine {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 4px 14px;
      code {
        user-select: all;
        font: 600 15px/1.5 ui-monospace, Consolas, monospace;
        letter-spacing: .065em;
        color: var(--el-text-color-primary);
      }
      .el-button { margin-inline-start: auto; }
    }
    p { margin-top: 3px; font-size: 12px; }
  }
  .roster {
    > h3 {
      margin-bottom: 16px;
      span { margin-inline-start: 8px; color: var(--el-text-color-secondary); font-size: 14px; font-weight: 500; }
    }
    .columns, article {
      background: var(--el-bg-color);
      border-inline: 1px solid var(--el-border-color-lighter);
    }
    .columns, .memberLine {
      display: grid;
      grid-template-columns: var(--teamGrid);
      column-gap: 16px;
      align-items: center;
    }
    .columns {
      padding: 9px var(--teamPadding);
      font-size: 12px;
      background: color-mix(in srgb, var(--el-bg-color) 94%, var(--el-text-color-regular));
      border-radius: var(--ui-radius-large) var(--ui-radius-large) 0 0;
      border-block-start: 1px solid var(--el-border-color-lighter);
      span:last-child { min-width: 72px; text-align: center; }
    }
    article {
      padding: 14px var(--teamPadding);
      border-bottom: 1px solid var(--el-border-color-lighter);
      &:last-child { border-radius: 0 0 var(--ui-radius-large) var(--ui-radius-large); }
      &:nth-of-type(3n + 2) { --avatarColor: var(--el-color-success); }
      &:nth-of-type(3n) { --avatarColor: var(--el-color-warning); }
      .memberLine {
        .accountName {
          min-width: 0;
          display: flex;
          align-items: center;
          gap: 10px;
          .avatar {
            flex: none;
            width: 32px;
            line-height: 32px;
            text-align: center;
            border-radius: 50%;
            color: color-mix(in srgb, var(--avatarColor, var(--el-color-primary)) 74%, var(--el-text-color-primary));
            background: color-mix(in srgb, var(--avatarColor, var(--el-color-primary)) 13%, transparent);
            font-weight: 600;
          }
        }
        .el-button { min-width: 72px; padding-inline: 8px; svg { margin-inline-start: 4px; } }
      }
    }
  }
  .enterpriseNote { margin-top: 10px; font-size: 12px; color: var(--el-text-color-secondary); }
  .failure { margin-top: 12px; color: var(--el-color-danger); }
  @container (max-width: 506px) {
    .roster { --teamPadding: 12px; }
    .welcome { margin-top: 0; .choices { gap: 12px; } }
    .projects, .roster { margin-top: 24px; }
    header {
      gap: 10px;
      .identity { flex-basis: 98px; }
      .teamIcon { width: 38px; height: 38px; border-radius: 11px; }
    }
    .actions { flex: 1 1 100%; .el-button { flex: 1; padding-inline: 8px; } }
    .invite, .handover { padding: 12px; }
    .invite .codeLine { .el-button { margin-inline-start: 0; padding-inline: 0; } }
    .roster {
      margin-top: 14px;
      .columns { display: none; }
      article:first-of-type { border-radius: var(--ui-radius-large) var(--ui-radius-large) 0 0; border-top: 1px solid var(--el-border-color-lighter); }
      article:only-of-type { border-radius: var(--ui-radius-large); }
      article .memberLine {
        grid-template-columns: minmax(0, 1fr) auto;
        gap: 8px 12px;
      }
    }
  }
  @container (max-width: 414px) {
    header .tools:has(> .el-button) { flex-basis: 100%; > .el-button { flex: 1; } }
  }
  @container (max-width: 276px) {
    header .teamIcon { display: none; }
  }
}
.dangerText { color: var(--el-color-danger); }
</style>
