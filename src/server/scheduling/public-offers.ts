import { db } from "../db";
import { availableStarts } from "./availability";
import { policySchema } from "../../lib/cancellation-policy";

export async function publishedWorkspace(slug: string, now = Date.now()) {
  const org = await db().organization.findUnique({
    where: { slug }, select: { name: true, zone: true, testSubaccount: true, policy: true, memberships: {
      where: { mentor: { offers: { some: {} } } },
      select: { mentor: { select: { userId: true, displayName: true, rules: true, timeOff: {
        where: { end: { gt: new Date(now) } }, select: { start: true, end: true },
      }, offers: { orderBy: [{ title: "asc" }, { id: "asc" }] } } } },
    } },
  });
  if (!org) return null;
  const mentors = org.memberships.flatMap(member => member.mentor ? [member.mentor] : []);
  const blocks = await db().timeBlock.findMany({
    where: { userId: { in: mentors.map(mentor => mentor.userId) }, releasedAt: null,
      busyEnd: { gt: new Date(now - 120 * 60000) }, busyStart: { lt: new Date(now + 90 * 86400000) } },
    select: { userId: true, offerId: true, start: true, busyStart: true, busyEnd: true, capacity: true,
      _count: { select: { bookings: { where: { OR: [{ state: "CONFIRMED" }, { state: "HELD", expiresAt: { gt: new Date(now) } }] } } } } },
  });
  const offers = mentors.flatMap(mentor => mentor.offers.map(offer => {
    const busy = mentor.timeOff.map(range => ({ start: +range.start, end: +range.end }));
    const groups = new Set<number>();
    for (const block of blocks) {
      if (block.userId !== mentor.userId) continue;
      if (offer.capacity > 1 && block.offerId === offer.id) {
        if (block._count.bookings < block.capacity) groups.add(+block.start);
      } else if (block.capacity > 1 || block._count.bookings > 0) {
        busy.push({ start: +block.busyStart, end: +block.busyEnd });
      }
    }
    const starts = availableStarts({ ...offer, zone: org.zone, rules: mentor.rules, busy, now });
    return { id: offer.id, title: offer.title, currency: offer.currency, priceMinor: offer.priceMinor, duration: offer.duration, capacity: offer.capacity,
      bundleSize: offer.bundleSize, bundlePrice: offer.bundlePrice, mentor: mentor.displayName, starts: offer.capacity === 1 ? starts : starts.filter(start => groups.has(start)) };
  }));
  return offers.length ? { name: org.name, zone: org.zone, policy: policySchema.parse(org.policy), testCheckout: Boolean(org.testSubaccount && process.env.PAYSTACK_TEST_SECRET_KEY?.startsWith("sk_test_")), offers } : null;
}

export type PublishedWorkspace = NonNullable<Awaited<ReturnType<typeof publishedWorkspace>>>;
