import { DateTime } from "luxon";
import { Prisma } from "@prisma/client";
import { db } from "../db";
import type { StudioCommand } from "./input";

export class StudioError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export async function workspaces(userId: string) {
  return db().membership.findMany({
    where: { userId }, orderBy: { organization: { name: "asc" } },
    select: { role: true, availabilitySetupComplete: true, organization: { select: { id: true, slug: true, name: true, currency: true, zone: true, testSubaccount: true, policy: true } },
      mentor: { select: { displayName: true, rules: true, timeOff: true, offers: { orderBy: { title: "asc" } } } } },
  });
}

export async function applyCommand(user: { id: string; name: string }, input: StudioCommand) {
  const database = db();
  if (input.action === "create") {
    const org = await database.organization.create({ data: {
      name: input.name, slug: input.slug, zone: input.zone,
      memberships: { create: { userId: user.id, role: "OWNER", mentor: { create: { displayName: user.name } } } },
    } });
    return org.id;
  }

  const key = { orgId: input.orgId, userId: user.id };
  await database.$transaction(async tx => {
    const membership = await tx.membership.findUnique({ where: { orgId_userId: key }, include: { organization: true } });
    if (!membership) throw new StudioError("Workspace unavailable.", 403);
    if (input.action === "skipAvailability") {
      await tx.membership.update({ where: { orgId_userId: key }, data: { availabilitySetupComplete: true } });
      return;
    }
    if (input.action === "policy" || input.action === "package") {
      if (membership.role !== "OWNER") throw new StudioError("Organization owner access required.", 403);
      if (input.action === "policy") {
        await tx.organization.update({ where: { id: input.orgId }, data: { policy: input.policy } });
      } else {
        const saved = await tx.offer.updateMany({ where: { id: input.offerId, orgId: input.orgId, priceMinor: { gt: 0 } }, data: { bundleSize: input.size, bundlePrice: input.price } });
        if (!saved.count) throw new StudioError("Choose a paid offer in this organization.", 400);
      }
      await tx.policyAudit.create({ data: { orgId: input.orgId, actor: user.id, action: input.action === "policy" ? "POLICY_CHANGED" : "PACKAGE_PUBLISHED", details: input } });
      return;
    }
    if (input.action === "currency") {
      if (membership.role !== "OWNER") throw new StudioError("Only an owner can change the workspace currency.", 403);
      await tx.organization.update({ where: { id: input.orgId }, data: { currency: input.currency } });
      return;
    }
    if (input.action === "payout") {
      if (membership.role !== "OWNER") throw new StudioError("Only an owner can configure payouts.", 403);
      await tx.organization.update({ where: { id: input.orgId }, data: { testSubaccount: input.code } });
      return;
    }
    if (input.action === "member") {
      if (membership.role !== "OWNER") throw new StudioError("Only an owner can add mentors.", 403);
      const member = await tx.user.findUnique({ where: { id: input.memberId }, select: { name: true } });
      if (!member) throw new StudioError("Check the mentor's account ID.", 400);
      await tx.membership.create({ data: { orgId: input.orgId, userId: input.memberId, role: "MENTOR",
        mentor: { create: { displayName: member.name } } } });
      return;
    }
    if (input.action === "publish") {
      const { title, priceMinor, duration, buffer, horizon, notice } = input;
      if (input.currency !== membership.organization.currency) throw new StudioError("The workspace currency changed. Reload and review your price.", 409);
      await tx.offer.create({ data: { ...key, title, currency: input.currency, priceMinor, duration, buffer, horizon, notice, capacity: input.capacity ?? 1 } });
      return;
    }
    // Updating the profile locks this mentor before replacing its schedule.
    await tx.mentor.update({ where: { orgId_userId: key }, data: { displayName: input.displayName } });
    await tx.membership.update({ where: { orgId_userId: key }, data: { availabilitySetupComplete: true } });
    await tx.weeklyRule.deleteMany({ where: key });
    await tx.timeOff.deleteMany({ where: key });
    await tx.weeklyRule.createMany({ data: input.rules.map(rule => ({ ...key, ...rule })) });
    const zone = membership.organization.zone;
    await tx.timeOff.createMany({ data: input.timeOff.map(range => ({
      ...key, start: DateTime.fromISO(range.first, { zone }).startOf("day").toJSDate(),
      end: DateTime.fromISO(range.last, { zone }).plus({ days: 1 }).startOf("day").toJSDate(),
    })) });
  });
  return input.orgId;
}

export function isConflict(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}
