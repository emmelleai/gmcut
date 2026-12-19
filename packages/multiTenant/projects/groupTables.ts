import { randomBytes, randomUUID } from "node:crypto";
import { changed, columnTypes, count, createIndex, engine, isDuplicate, like, numeric, openModule } from "@toonflow/multi-tenant-scaffold";
import type { Kysely, ModuleSchema } from "@toonflow/multi-tenant-scaffold";
import type { GroupAdminQuery, GroupCommand, GroupMembersQuery } from "./groups";

// 每个账号保留唯一的付款归属。个人付费用固定值，与团队的 UUID 分开。
const personalPayer = "personal";
const newInviteCode = () => randomBytes(12).toString("base64url");
type Tables = {
  multiTenantSponsorTeam: {
    id: string; scope: string; ownerUserId: string; successorId: string | null;
    name: string; inviteCode: string; createdAt: number; revision: number;
  };
  // gmcut：共享标识按成员记录，每个成员都能共享自己的项目；离队后作废，重新入队也不会重新开放旧项目。
  multiTenantSponsorMember: { scope: string; userId: string; teamId: string; limitMicros: number | null; sharingId: string | null };
  multiTenantSponsorLimit: { teamId: string; userId: string; limitMicros: number | null };
  // gmcut：GateMux 企业自动建的团队。enterpriseKey 是企业的 account_id；adminCaptain 表示队长是企业所有者或管理员。
  multiTenantSponsorEnterprise: { scope: string; enterpriseKey: string; teamId: string; adminCaptain: number };
  // gmcut：成员最近一次登录时所属的企业，用来提示“你所在的企业已有团队”。
  multiTenantSponsorEnterpriseMember: { scope: string; userId: string; enterpriseKey: string | null };
};
/** gmcut：成员这次登录所属的 GateMux 企业；为空表示这次授权没有记到企业或拿不到企业信息。 */
export type Enterprise = { key: string; name: string; admin: boolean } | null;
const schema: ModuleSchema = {
  name: "team",
  migrations: dialect => ({
    "0001Groups": {
      async up(db) {
        const type = columnTypes(dialect);
        await db.schema.createTable("multiTenantTeam").ifNotExists()
          .addColumn("id", type.varchar(36), c => c.primaryKey())
          .addColumn("scope", type.name(100), c => c.notNull())
          .addColumn("ownerUserId", type.varchar(36), c => c.notNull())
          .addColumn("name", type.name(100), c => c.notNull())
          .addColumn("createdAt", "bigint", c => c.notNull())
          .addColumn("revision", "integer", c => c.notNull())
          .addColumn("successorId", type.varchar(36))
          .addColumn("requestId", type.varchar(36))
          .addColumn("expiresAt", "bigint", c => c.notNull())
          .addColumn("manifest", type.json, c => c.notNull())
          .addColumn("closedAt", "bigint", c => c.notNull())
          .$call(engine(dialect)).execute();
        await db.schema.createTable("multiTenantTeamMember").ifNotExists()
          .addColumn("teamId", type.varchar(36), c => c.notNull())
          .addColumn("userId", type.varchar(36), c => c.notNull())
          .addColumn("role", type.varchar(8), c => c.notNull())
          .addPrimaryKeyConstraint("multiTenantTeamMemberKey", ["teamId", "userId"])
          .$call(engine(dialect)).execute();
        await createIndex(db, "multiTenantTeamMemberByUser", "multiTenantTeamMember", ["userId", "role"]);
        await createIndex(db, "multiTenantTeamByOwner", "multiTenantTeam", ["scope", "ownerUserId"]);
      },
    },
    // 原团队可以有多个，旧协作权限也未授权扣款。队长和成员均须主动建立新的付费关系。
    "0002SponsorTeams": {
      async up(db) {
        const type = columnTypes(dialect);
        await db.schema.createTable("multiTenantSponsorTeam").ifNotExists()
          .addColumn("id", type.varchar(36), c => c.primaryKey())
          .addColumn("scope", type.name(100), c => c.notNull())
          .addColumn("ownerUserId", type.varchar(36), c => c.notNull())
          .addColumn("name", type.name(60), c => c.notNull())
          .addColumn("inviteCode", type.name(16), c => c.notNull())
          .addColumn("createdAt", "bigint", c => c.notNull())
          .addColumn("revision", "integer", c => c.notNull())
          .addUniqueConstraint("multiTenantSponsorInvite", ["scope", "inviteCode"])
          .$call(engine(dialect)).execute();
        // 队长同样占用一条成员记录，由唯一键处理并发建队、入队。
        await db.schema.createTable("multiTenantSponsorMember").ifNotExists()
          .addColumn("scope", type.name(100), c => c.notNull())
          .addColumn("userId", type.varchar(36), c => c.notNull())
          .addColumn("teamId", type.varchar(36), c => c.notNull())
          .addColumn("limitMicros", "bigint")
          .addPrimaryKeyConstraint("multiTenantSponsorAccount", ["scope", "userId"])
          .$call(engine(dialect)).execute();
        await createIndex(db, "multiTenantMembersByTeam", "multiTenantSponsorMember", ["teamId", "userId"]);
      },
    },
    "0003ReturningMemberLimits": {
      async up(db) {
        const type = columnTypes(dialect);
        await db.schema.createTable("multiTenantSponsorLimit").ifNotExists()
          .addColumn("teamId", type.varchar(36), c => c.notNull())
          .addColumn("userId", type.varchar(36), c => c.notNull())
          .addColumn("limitMicros", "bigint")
          .addPrimaryKeyConstraint("multiTenantSponsorLimitKey", ["teamId", "userId"])
          .$call(engine(dialect)).execute();
      },
    },
    "0004CaptainTransfer": {
      async up(db) {
        const team = (await db.introspection.getTables()).find(table => table.name.toLowerCase() === "multitenantsponsorteam");
        if (!team?.columns.some(column => column.name.toLowerCase() === "successorid")) {
          await db.schema.alterTable("multiTenantSponsorTeam").addColumn("successorId", columnTypes(dialect).varchar(36)).execute();
        }
      },
    },
    "0005ProjectSharing": {
      async up(db) {
        const table = (await db.introspection.getTables()).find(item => item.name.toLowerCase() === "multitenantsponsorteam");
        if (!table?.columns.some(column => column.name.toLowerCase() === "sharingid")) {
          await db.schema.alterTable("multiTenantSponsorTeam").addColumn("sharingId", columnTypes(dialect).varchar(36)).execute();
        }
        await createIndex(db, "multiTenantSponsorSharing", "multiTenantSponsorTeam", ["sharingId", "ownerUserId"]);
      },
    },
    // gmcut：共享标识改为每个成员一份。队长已共享的项目沿用原标识，团队表上的旧列不再使用。
    "0006MemberSharing": {
      async up(db) {
        await db.schema.alterTable("multiTenantSponsorMember").addColumn("sharingId", columnTypes(dialect).varchar(36)).execute();
        const shared = await db.selectFrom("multiTenantSponsorTeam")
          .select(["id", "scope", "ownerUserId", "sharingId"]).where("sharingId", "is not", null).execute();
        for (const team of shared) {
          await db.updateTable("multiTenantSponsorMember").set({ sharingId: team.sharingId })
            .where("scope", "=", team.scope).where("teamId", "=", team.id).where("userId", "=", team.ownerUserId).execute();
        }
      },
    },
    "0007EnterpriseTeams": {
      async up(db) {
        const type = columnTypes(dialect);
        await db.schema.createTable("multiTenantSponsorEnterprise").ifNotExists()
          .addColumn("scope", type.name(100), c => c.notNull())
          .addColumn("enterpriseKey", type.name(100), c => c.notNull())
          .addColumn("teamId", type.varchar(36), c => c.notNull())
          .addColumn("adminCaptain", "integer", c => c.notNull())
          .addPrimaryKeyConstraint("multiTenantSponsorEnterpriseKey", ["scope", "enterpriseKey"])
          .$call(engine(dialect)).execute();
        await createIndex(db, "multiTenantSponsorEnterpriseTeam", "multiTenantSponsorEnterprise", ["teamId"]);
        await db.schema.createTable("multiTenantSponsorEnterpriseMember").ifNotExists()
          .addColumn("scope", type.name(100), c => c.notNull())
          .addColumn("userId", type.varchar(36), c => c.notNull())
          .addColumn("enterpriseKey", type.name(100))
          .addPrimaryKeyConstraint("multiTenantSponsorEnterpriseMemberKey", ["scope", "userId"])
          .$call(engine(dialect)).execute();
      },
    },
  }),
};

function fail(message: string, status: number): never { throw Object.assign(new Error(message), { status }); }
const missing = () => fail("团队不存在", 404);
const stale = () => fail("团队信息已变更，请刷新后重试", 409);
const managed = () => fail("企业团队由 GateMux 企业管理，成员随 GateMux 登录自动加入或移出", 403);
type CheckAccount = (id: string, trx: unknown) => Promise<void>;
type CaptainCommand = Extract<GroupCommand, { action: "transfer" | "cancelTransfer" | "acceptTransfer" | "declineTransfer" }>;
type TeamChange = Partial<Pick<Tables["multiTenantSponsorTeam"], "ownerUserId" | "successorId" | "inviteCode" | "name">>;

export async function openGroups(directory: string, scope: string) {
  const database = await openModule<Tables>(directory, schema);
  if (!database) return;
  const { db, locked, mysql } = database;
  const teams = (trx: Kysely<Tables>) => trx.selectFrom("multiTenantSponsorTeam").where("scope", "=", scope);
  const members = (trx: Kysely<Tables>) => trx.selectFrom("multiTenantSponsorMember").where("scope", "=", scope);
  async function updateTeam(trx: Kysely<Tables>, teamId: string, revision: number, change: TeamChange) {
    const result = await trx.updateTable("multiTenantSponsorTeam").set({ ...change, revision: revision + 1 })
      .where("scope", "=", scope).where("id", "=", teamId).where("revision", "=", revision).executeTakeFirst();
    if (!changed(result)) stale();
  }
  // 已锁定团队行，队长不能单独离队。队长的付款归属不再指向该队时，原团队已解散。
  function findCaptain(trx: Kysely<Tables>, teamId: string, ownerUserId: string) {
    return members(trx).select("limitMicros").where("userId", "=", ownerUserId).where("teamId", "=", teamId).executeTakeFirst();
  }
  async function leaveTeam(trx: Kysely<Tables>, teamId: string, userId: string, limitMicros: number | null) {
    // 重新入队沿用原限额。成员接任队长期间本人的限额不生效，但随后转让离队时仍保留。
    const limit = trx.insertInto("multiTenantSponsorLimit").values({ teamId, userId, limitMicros });
    await (mysql ? limit.onDuplicateKeyUpdate({ limitMicros })
      : limit.onConflict(c => c.columns(["teamId", "userId"]).doUpdateSet({ limitMicros }))).execute();
    const result = await trx.updateTable("multiTenantSponsorMember").set({ teamId: personalPayer, limitMicros: null, sharingId: null })
      .where("scope", "=", scope).where("teamId", "=", teamId).where("userId", "=", userId).executeTakeFirst();
    if (!changed(result)) stale();
  }
  async function addMember(trx: Kysely<Tables>, teamId: string, userId: string) {
    const payer = await locked(members(trx).select("teamId").where("userId", "=", userId)).executeTakeFirst();
    if (payer) {
      if (payer.teamId !== personalPayer) fail("你已有团队，不能重复创建或加入", 409);
      const previous = await trx.selectFrom("multiTenantSponsorLimit").select("limitMicros")
        .where("teamId", "=", teamId).where("userId", "=", userId).executeTakeFirst();
      await trx.updateTable("multiTenantSponsorMember").set({ teamId, limitMicros: previous?.limitMicros ?? null, sharingId: null })
        .where("scope", "=", scope).where("userId", "=", userId).execute();
      return;
    }
    try {
      await trx.insertInto("multiTenantSponsorMember").values({ scope, teamId, userId, limitMicros: null, sharingId: null }).execute();
    } catch (cause) {
      if (isDuplicate(cause)) fail("你已有团队，不能重复创建或加入", 409);
      throw cause;
    }
  }
  const enterprises = (trx: Kysely<Tables>) => trx.selectFrom("multiTenantSponsorEnterprise").where("scope", "=", scope);
  async function assertManual(trx: Kysely<Tables>, teamId: string) {
    if (await enterprises(trx).select("teamId").where("teamId", "=", teamId).executeTakeFirst()) managed();
  }
  // 解散：成员全部回到个人，共享失效，邀请码作废。
  async function closeTeam(trx: Kysely<Tables>, teamId: string, revision: number) {
    await trx.updateTable("multiTenantSponsorMember").set({ teamId: personalPayer, limitMicros: null, sharingId: null })
      .where("scope", "=", scope).where("teamId", "=", teamId).execute();
    await updateTeam(trx, teamId, revision, { successorId: null, inviteCode: newInviteCode() });
  }
  return {
    async create(id: string, ownerUserId: string, name: string) {
      await db.transaction().execute(async trx => {
        await trx.insertInto("multiTenantSponsorTeam").values({
          id, scope, ownerUserId, successorId: null, name, inviteCode: newInviteCode(), createdAt: Date.now(), revision: 1,
        }).execute();
        await addMember(trx, id, ownerUserId);
      });
    },
    async join(userId: string, inviteCode: string, checkOwner: CheckAccount) {
      return db.transaction().execute(async trx => {
        const team = await locked(teams(trx).select(["id", "ownerUserId"]).where("inviteCode", "=", inviteCode)).executeTakeFirst();
        if (!team || !await findCaptain(trx, team.id, team.ownerUserId)) return fail("邀请码无效", 404);
        await assertManual(trx, team.id);
        // 同预占按成员、队长账号的次序加锁，队长不可用时整笔入队回滚。
        await addMember(trx, team.id, userId);
        await checkOwner(team.ownerUserId, trx);
        await trx.updateTable("multiTenantSponsorTeam").set(eb => ({ revision: eb("revision", "+", 1) }))
          .where("scope", "=", scope).where("id", "=", team.id).execute();
        return team.id;
      });
    },
    async disband(actor: string, teamId: string, revision: number) {
      await db.transaction().execute(async trx => {
        const team = await locked(teams(trx).select("revision").where("id", "=", teamId).where("ownerUserId", "=", actor)).executeTakeFirst();
        if (!team || !await findCaptain(trx, teamId, actor)) return missing();
        await assertManual(trx, teamId);
        if (team.revision !== revision) stale();
        // 和入队、调额按相同顺序锁团队和成员。批量切回个人付费，已预占的流水仍认原付款人。
        await closeTeam(trx, teamId, revision);
      });
    },
    async transferCaptain(actor: string, input: CaptainCommand, checkAccount: CheckAccount) {
      const { teamId, revision, action } = input;
      await db.transaction().execute(async trx => {
        const team = await locked(teams(trx).select(["ownerUserId", "successorId", "revision"]).where("id", "=", teamId)).executeTakeFirst();
        const byCaptain = action === "transfer" || action === "cancelTransfer";
        if (!team || actor !== (byCaptain ? team.ownerUserId : team.successorId)) {
          if (byCaptain) return missing();
          return fail("这份接任邀请已失效", 409);
        }
        const { ownerUserId, successorId } = team;
        const captain = await findCaptain(trx, teamId, ownerUserId);
        if (!captain) return missing();
        await assertManual(trx, teamId);
        if (team.revision !== revision) stale();
        if (action === "cancelTransfer" || action === "declineTransfer") {
          if (!successorId) stale();
          return updateTeam(trx, teamId, revision, { successorId: null });
        }
        if (action === "transfer" && successorId) fail("已有待确认的转让，请先撤回", 409);
        const next = action === "transfer" ? input.userId : actor;
        if (next === ownerUserId) fail("请选择其他团队成员", 400);
        const target = await locked(members(trx).select("userId").where("teamId", "=", teamId).where("userId", "=", next)).executeTakeFirst();
        if (!target) fail("团队成员不存在", 404);
        await checkAccount(ownerUserId, trx);
        await checkAccount(next, trx);
        if (action === "transfer") return updateTeam(trx, teamId, revision, { successorId: next });

        // 仅接任者能确认付款。换队长、原队长退出、旧邀请码失效必须一起提交。
        await leaveTeam(trx, teamId, ownerUserId, captain.limitMicros);
        await updateTeam(trx, teamId, revision, { ownerUserId: next, successorId: null, inviteCode: newInviteCode() });
      });
    },
    // gmcut：任何成员都能共享自己的项目。共享标识只在本人这次入队期间有效，离队、解散后即使重新入队，也不会重新开放旧项目。
    async updateSharing(actor: string, teamId: string, revision: number, transaction: unknown) {
      const trx = transaction as Kysely<Tables>;
      const team = await locked(teams(trx).select("revision").where("id", "=", teamId)).executeTakeFirst();
      if (!team) return missing();
      const member = await locked(members(trx).select("sharingId").where("userId", "=", actor).where("teamId", "=", teamId)).executeTakeFirst();
      if (!member) return missing();
      if (team.revision !== revision) stale();
      if (member.sharingId) return member.sharingId;
      const sharingId = randomUUID();
      await trx.updateTable("multiTenantSponsorMember").set({ sharingId })
        .where("scope", "=", scope).where("teamId", "=", teamId).where("userId", "=", actor).execute();
      return sharingId;
    },
    async canUseSharedProject(userId: string, ownerUserId: string, sharingId: string, transaction?: unknown) {
      const trx = transaction as Kysely<Tables> | undefined;
      const query = members(trx ?? db).select("teamId").where("userId", "=", ownerUserId).where("sharingId", "=", sharingId);
      const owner = await (trx ? locked(query) : query).executeTakeFirst();
      if (!owner || owner.teamId === personalPayer) return false;
      const membership = members(trx ?? db).select("teamId").where("userId", "=", userId).where("teamId", "=", owner.teamId);
      return !!await (trx ? locked(membership) : membership).executeTakeFirst();
    },
    async updateMember(actor: string, input: Extract<GroupCommand, { action: "leave" | "remove" | "limit" }>) {
      const { teamId, revision } = input;
      const userId = input.action === "leave" ? actor : input.userId;
      await db.transaction().execute(async trx => {
        const team = await locked(teams(trx).select(["revision", "ownerUserId", "successorId"]).where("id", "=", teamId)).executeTakeFirst();
        if (!team || (input.action !== "leave" && actor !== team.ownerUserId)) return missing();
        await assertManual(trx, teamId);
        if (userId === team.ownerUserId) fail(input.action === "leave" ? "请先转让队长或解散团队" : "队长不能对自己执行此操作", 403);
        const target = await locked(members(trx).select("limitMicros").where("teamId", "=", teamId).where("userId", "=", userId)).executeTakeFirst();
        if (!target) fail("团队成员不存在", 404);
        if (team.revision !== revision) stale();
        const change: TeamChange = {};
        if (input.action === "limit") {
          await trx.updateTable("multiTenantSponsorMember").set({ limitMicros: input.limitMicros })
            .where("scope", "=", scope).where("teamId", "=", teamId).where("userId", "=", userId).execute();
        } else {
          await leaveTeam(trx, teamId, userId, target.limitMicros);
          if (userId === team.successorId) change.successorId = null;
          if (input.action === "remove") change.inviteCode = newInviteCode();
        }
        await updateTeam(trx, teamId, revision, change);
      });
    },
    // gmcut：按成员这次 GateMux 登录所属的企业同步企业团队。
    // 不在企业或换了企业：移出原企业团队，队长被移出时整队解散，其他成员下次登录再自动成团。
    // 在企业：已在手动团队的保留原团队；否则加入企业团队，没有就以企业名新建。企业所有者或管理员登录时接任队长，原队长留在团队里。
    // ACT: 只在登录和安全事件时同步，离职后不再登录的员工要等 GateMux 吊销授权才移出；需要及时移出时再接企业通讯录。
    async syncEnterprise(userId: string, enterprise: Enterprise) {
      await db.transaction().execute(async trx => {
        // 与入队、转让相同，先锁团队再锁成员。
        const before = await members(trx).select("teamId").where("userId", "=", userId).executeTakeFirst();
        const current = before && before.teamId !== personalPayer
          ? await locked(teams(trx).select(["id", "ownerUserId", "revision"]).where("id", "=", before.teamId)).executeTakeFirst()
          : undefined;
        const link = current && await enterprises(trx).select(["enterpriseKey", "adminCaptain"]).where("teamId", "=", current.id).executeTakeFirst();
        const member = await locked(members(trx).select(["teamId", "limitMicros"]).where("userId", "=", userId)).executeTakeFirst();
        if (member?.teamId !== before?.teamId) stale();

        const enterpriseKey = enterprise?.key ?? null;
        const known = trx.insertInto("multiTenantSponsorEnterpriseMember").values({ scope, userId, enterpriseKey });
        await (mysql ? known.onDuplicateKeyUpdate({ enterpriseKey })
          : known.onConflict(c => c.columns(["scope", "userId"]).doUpdateSet({ enterpriseKey }))).execute();

        if (current && link && link.enterpriseKey === enterpriseKey && enterprise) {
          if (!enterprise.admin || link.adminCaptain) return;
          if (current.ownerUserId !== userId) await updateTeam(trx, current.id, current.revision, { ownerUserId: userId, successorId: null });
          await trx.updateTable("multiTenantSponsorEnterprise").set({ adminCaptain: 1 }).where("scope", "=", scope).where("teamId", "=", current.id).execute();
          return;
        }
        if (current && link) {
          if (current.ownerUserId === userId) await closeTeam(trx, current.id, current.revision);
          else {
            await leaveTeam(trx, current.id, userId, member?.limitMicros ?? null);
            await updateTeam(trx, current.id, current.revision, {});
          }
        } else if (current) return;
        if (!enterprise) return;

        const name = enterprise.name.trim().slice(0, 60) || "企业团队";
        const adminCaptain = enterprise.admin ? 1 : 0;
        const mapping = await locked(enterprises(trx).select(["teamId", "adminCaptain"]).where("enterpriseKey", "=", enterprise.key)).executeTakeFirst();
        if (!mapping) {
          const teamId = randomUUID();
          try {
            await trx.insertInto("multiTenantSponsorEnterprise").values({ scope, enterpriseKey: enterprise.key, teamId, adminCaptain }).execute();
          } catch (cause) {
            // 同一企业的两名员工同时首次登录：后提交的一方这次不入队，下次登录再加入。
            if (isDuplicate(cause)) stale();
            throw cause;
          }
          await trx.insertInto("multiTenantSponsorTeam").values({
            id: teamId, scope, ownerUserId: userId, successorId: null, name, inviteCode: newInviteCode(), createdAt: Date.now(), revision: 1,
          }).execute();
          await addMember(trx, teamId, userId);
          return;
        }
        const team = await locked(teams(trx).select(["ownerUserId", "revision"]).where("id", "=", mapping.teamId)).executeTakeFirst();
        if (!team) return missing();
        const captain = await findCaptain(trx, mapping.teamId, team.ownerUserId);
        await addMember(trx, mapping.teamId, userId);
        // 团队已解散（原队长被移出）或企业管理员首次登录时由本人接任队长。
        if (!captain || (enterprise.admin && !mapping.adminCaptain)) {
          await updateTeam(trx, mapping.teamId, team.revision, { ownerUserId: userId, successorId: null, name });
          await trx.updateTable("multiTenantSponsorEnterprise").set({ adminCaptain }).where("scope", "=", scope).where("teamId", "=", mapping.teamId).execute();
        } else await updateTeam(trx, mapping.teamId, team.revision, {});
      });
    },
    // gmcut：成员不在本企业团队、而本企业已有团队时，返回企业团队的名称。
    async enterpriseHint(userId: string, teamId: string | undefined) {
      const known = await db.selectFrom("multiTenantSponsorEnterpriseMember").select("enterpriseKey")
        .where("scope", "=", scope).where("userId", "=", userId).executeTakeFirst();
      if (!known?.enterpriseKey) return;
      const mapping = await enterprises(db).select("teamId").where("enterpriseKey", "=", known.enterpriseKey).executeTakeFirst();
      if (!mapping || mapping.teamId === teamId) return;
      const team = await teams(db).select(["name", "ownerUserId"]).where("id", "=", mapping.teamId).executeTakeFirst();
      if (team && await findCaptain(db, mapping.teamId, team.ownerUserId)) return team.name;
    },
    async resolveSponsor(userId: string, transaction: unknown) {
      const trx = transaction as Kysely<Tables>;
      // 和转让保持相同锁序。MySQL 先定位团队，再锁团队和成员，避免用旧快照扣前任队长的余额。
      const lookup = members(trx).select(["teamId", "limitMicros"]).where("userId", "=", userId);
      const before = await lookup.executeTakeFirst();
      const team = before && before.teamId !== personalPayer
        ? await locked(teams(trx).select("ownerUserId").where("id", "=", before.teamId)).executeTakeFirst()
        : undefined;
      const member = mysql ? await locked(lookup).executeTakeFirst() : before;
      if (before?.teamId !== member?.teamId) stale();
      if (!member || member.teamId === personalPayer) return;
      if (!team) return missing();
      if (team.ownerUserId === userId) return;
      return { ...member, payerUserId: team.ownerUserId };
    },
    async dashboard(userId: string) {
      return db.transaction().execute(async trx => {
        const member = await members(trx).select(["teamId", "limitMicros"]).where("userId", "=", userId).executeTakeFirst();
        if (!member || member.teamId === personalPayer) return null;
        const team = await teams(trx).where("id", "=", member.teamId)
          .select(["id", "name", "revision", "ownerUserId", "inviteCode", "successorId"]).executeTakeFirst();
        if (!team) return missing();
        const { inviteCode, successorId, ...rest } = team;
        // gmcut：成员各自的共享标识，用来列出本人的项目和其他成员共享的项目。
        const sharing = await members(trx).where("teamId", "=", team.id).where("sharingId", "is not", null)
          .select(["userId", "sharingId"]).execute() as { userId: string; sharingId: string }[];
        const enterprise = !!await enterprises(trx).select("teamId").where("teamId", "=", team.id).executeTakeFirst();
        const info = { ...rest, sharing, enterprise };
        const owner = team.ownerUserId === userId;
        // 接任前只给候选人展示将要代付的人数与不限额人数，不公开其他成员的账号和用量。
        let transfer;
        if (successorId && (owner || userId === successorId)) {
          const totals = await members(trx).where("teamId", "=", team.id).where("userId", "not in", [team.ownerUserId, successorId])
            .select(eb => [eb.fn.countAll().as("total"), eb.fn.count("limitMicros").as("limited")]).executeTakeFirstOrThrow();
          const memberCount = numeric(totals.total);
          transfer = { userId: successorId, memberCount, unlimitedCount: memberCount - numeric(totals.limited) };
        }
        if (!owner) return { ...info, transfer, members: [{ userId, limitMicros: member.limitMicros }] };
        const rows = await members(trx).where("teamId", "=", team.id).where("userId", "!=", userId)
          .select(["userId", "limitMicros"]).orderBy("userId").execute();
        return { ...info, inviteCode: enterprise ? undefined : inviteCode, transfer, members: rows };
      });
    },
    async admin({ page, pageSize, search }: GroupAdminQuery, ownerIds: string[]) {
      return db.transaction().execute(async trx => {
        let query = trx.selectFrom("multiTenantSponsorTeam as t").where("t.scope", "=", scope);
        if (search) query = query.where(eb => eb.or([
          like("t.name", search), like("t.id", search), like("t.ownerUserId", search),
          ...(ownerIds.length ? [eb("t.ownerUserId", "in", ownerIds)] : []),
        ]));
        const total = await count(query.select(eb => eb.fn.countAll().as("value")));
        const rows = await query.select(["t.id", "t.name", "t.revision", "t.ownerUserId", "t.createdAt"])
          .select(eb => eb.selectFrom("multiTenantSponsorMember as m").whereRef("m.scope", "=", "t.scope")
            .whereRef("m.teamId", "=", "t.id")
            .select(eb.fn.countAll().as("value")).as("accountCount"))
          .orderBy("t.createdAt", "desc").orderBy("t.id").offset((page - 1) * pageSize).limit(pageSize).execute();
        return { page, pageSize, total, items: rows.map(({ accountCount, ...row }) => {
          const size = numeric(accountCount);
          return { ...row, disbanded: size === 0, memberCount: Math.max(0, size - 1), createdAt: numeric(row.createdAt) };
        }) };
      });
    },
    async adminMembers({ teamId, revision, page, pageSize }: GroupMembersQuery) {
      return db.transaction().execute(async trx => {
        const team = await teams(trx).select(["revision", "ownerUserId"]).where("id", "=", teamId).executeTakeFirst();
        if (!team) return missing();
        if (team.revision !== revision) stale();
        const query = members(trx).where("teamId", "=", teamId).where("userId", "!=", team.ownerUserId);
        const total = await count(query.select(eb => eb.fn.countAll().as("value")));
        const items = await query.select(["userId", "limitMicros"]).orderBy("userId").offset((page - 1) * pageSize).limit(pageSize).execute();
        return { page, pageSize, total, items };
      });
    },
  };
}
