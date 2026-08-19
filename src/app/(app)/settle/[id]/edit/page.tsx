import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { isGroupMember } from "@/lib/group-access";
import { decryptSettlement } from "@/lib/encrypted-fields";
import { SettleForm } from "../../settle-form";

export default async function EditSettlementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();

  const settlement = await prisma.settlement.findUnique({
    where: { id },
    include: { fromPerson: true, toPerson: true, group: true },
  });
  if (!settlement || settlement.deletedAt) notFound();
  if (!(await isGroupMember(settlement.groupId, user.id))) notFound();

  const decrypted = decryptSettlement(settlement);
  const otherPersonId = settlement.fromPersonId === user.id ? settlement.toPersonId : settlement.fromPersonId;
  const returnTo = settlement.group.isDirect ? `/people/${otherPersonId}` : `/groups/${settlement.groupId}`;

  return (
    <div className="mx-auto max-w-sm">
      <h1 className="text-2xl font-semibold">Edit payment</h1>
      <div className="mt-6">
        <SettleForm
          settlementId={settlement.id}
          fromPersonId={settlement.fromPersonId}
          toPersonId={settlement.toPersonId}
          fromName={settlement.fromPerson.name}
          toName={settlement.toPerson.name}
          amount={decrypted.amount}
          currency={settlement.currency}
          method={settlement.method}
          date={settlement.date.toISOString().slice(0, 10)}
          note={decrypted.note ?? undefined}
          groupId={settlement.group.isDirect ? undefined : settlement.groupId}
          returnTo={returnTo}
        />
      </div>
    </div>
  );
}
